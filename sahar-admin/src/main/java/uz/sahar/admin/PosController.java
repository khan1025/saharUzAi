package uz.sahar.admin;

import java.security.Principal;
import java.util.*;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/v1/pos/sales")
public class PosController {
    private final JdbcTemplate db;
    @org.springframework.beans.factory.annotation.Value("${SAHAR_POS_LIMIT:0}")
    private long limit;
    public PosController(JdbcTemplate db) { this.db = db; }

    record Sale(@NotNull UUID saleId, @NotNull @PositiveOrZero Integer employee,
                @NotNull @PositiveOrZero Integer site, @Positive long shiftStart,
                @NotBlank @Pattern(regexp="S-[0-9]{1,40}") String receipt,
                @Positive @Max(1000000000000L) long amount, @PositiveOrZero long cash,
                @NotNull JsonNode detail) {}

    @Transactional
    @PostMapping
    public Map<String,Object> recordSale(@Valid @RequestBody Sale sale, Principal user) {
        PosControl.check(db,user);
        var d = sale.detail();
        var payments = d.path("pays");
        if (sale.cash()>sale.amount() || !d.isObject() || !d.path("q").isObject()
                || d.path("q").isEmpty() || !payments.isObject() || payments.isEmpty()
                || d.toString().length()>200000) throw new ResponseStatusException(BAD_REQUEST);
        long total=0;
        for (var value : payments) {
            if (!value.isIntegralNumber() || !value.canConvertToLong()
                    || value.longValue()<0 || value.longValue()>sale.amount()-total)
                throw new ResponseStatusException(BAD_REQUEST);
            total+=value.longValue();
        }
        if(total!=sale.amount() || payments.path("Naqd").asLong(0)!=sale.cash())
            throw new ResponseStatusException(BAD_REQUEST);
        int added=db.update("""
            insert into pos_sale(sale_id,actor,employee_id,full_name,site_id,shift_start,receipt,amount,cash,payload)
            select ?,username,employee_id,full_name,site_id,?,?,?,?,cast(? as jsonb)
            from cashier_account where username=? and employee_id=? and site_id=?
            on conflict(sale_id) do nothing
            """,sale.saleId(),sale.shiftStart(),sale.receipt(),sale.amount(),sale.cash(),
            d.toString(),user.getName(),sale.employee(),sale.site());
        if (added==0) {
            Boolean same=db.queryForObject("""
                select exists(select 1 from pos_sale where sale_id=? and actor=? and employee_id=?
                 and site_id=? and shift_start=? and receipt=? and amount=? and cash=? and payload=cast(? as jsonb))
                """,Boolean.class,sale.saleId(),user.getName(),sale.employee(),sale.site(),
                sale.shiftStart(),sale.receipt(),sale.amount(),sale.cash(),d.toString());
            if (!Boolean.TRUE.equals(same)) throw new ResponseStatusException(CONFLICT);
        }
        if (added==1) {
            if(d.has("campaign")&&db.queryForList("""
                select 1 from campaign_hold h join owner_campaign c on c.id=h.campaign_id
                where h.sale_id=? and h.actor=? and c.id::text=? and h.discount=? and c.site=?
                  and h.released_at is null for update of h
                """,sale.saleId(),user.getName(),d.path("campaign").asText(),d.path("discount").asLong(),sale.site()).isEmpty())
                throw new ResponseStatusException(CONFLICT);
            int limitPct=db.queryForObject("select discount_limit from cashier_account where username=?",Integer.class,user.getName());
            long base=sale.amount();
            for(String key:List.of("discount","used")){
                var value=d.path(key);
                if(!value.isIntegralNumber()||!value.canConvertToLong()||value.longValue()<0||value.longValue()>1000000000000L)
                    throw new ResponseStatusException(BAD_REQUEST);
                base+=value.longValue();
            }
            if(d.path("discount").longValue()*100>base*limitPct)throw new ResponseStatusException(UNPROCESSABLE_ENTITY);
            PosControl.log(db,user.getName(),"Savdo",sale.receipt()+" · "+sale.amount()+" · "+sale.saleId());
            boolean high=limit>0 && sale.amount()>=limit;
            db.update("""
                insert into pos_notice(sale_id,reason)
                select ?,? where ? or exists (
                  select 1 from pos_sale where employee_id=? and sale_id<>? and amount=?
                  and received_at>=now()-interval '60 seconds'
                  and payload->'q'=cast(? as jsonb)
                  and payload->>'date'=? and payload->>'time'=?)
                """,sale.saleId(),high?"Belgilangan summaga yetgan chek":"Bir xil savat va summa takrorlandi",
                high,sale.employee(),sale.saleId(),sale.amount(),d.path("q").toString(),
                d.path("date").asText(),d.path("time").asText());
        }
        return Map.of("saleId",sale.saleId(),"created",added==1);
    }

    @GetMapping
    public List<Map<String,Object>> search(@RequestParam(defaultValue="") @Size(max=48) String code) {
        return db.queryForList("""
            select sale_id,receipt,actor,employee_id,site_id,full_name,amount,cash,received_at,
                (select reason from pos_notice n where n.sale_id=pos_sale.sale_id) as warning, payload->>'position' as position, payload->>'shift' as shift_number
            from pos_sale where ?='' or receipt=? or left(sale_id::text,8)=lower(?) or sale_id::text=lower(?)
            order by received_at desc limit 100
            """,code,code,code,code);
    }
}

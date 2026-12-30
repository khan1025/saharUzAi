package uz.sahar.admin;

import java.security.Principal;
import java.time.*;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name="sahar.campaigns",havingValue="yes")
@RequestMapping("/api/v1/pos/campaigns")
public class CampaignController {
    private final JdbcTemplate db;
    public CampaignController(JdbcTemplate db){this.db=db;}
    record Proposal(@NotNull UUID id,@NotNull LocalDate day,@Min(0) int site,@Min(0) int item,
                    @NotBlank @Size(max=100) String sku,@Positive @Max(1000000000000L) long base,
                    @Positive long price,@Min(5) @Max(10) int rate,@Positive @Max(1000000000000L) long budget){}
    @PostMapping
    @Transactional
    public Map<String,Object> activate(@RequestBody @Valid Proposal p, Principal user){
        var now=ZonedDateTime.now(ZoneId.of("Asia/Tashkent"));
        if(!p.day().equals(now.toLocalDate())||now.getHour()<8||now.getHour()>=20
                ||(p.rate()!=5&&p.rate()!=10)||p.budget()<p.base()-p.price()||p.price()!=p.base()*(100-p.rate())/100)
            throw new ResponseStatusException(BAD_REQUEST);
        int n=db.update("""
            insert into owner_campaign(id,promo_day,site,item,sku,base_price,promo_price,budget,created_by)
            values(?,?,?,?,?,?,?,?,?) on conflict do nothing
            """,p.id(),p.day(),p.site(),p.item(),p.sku(),p.base(),p.price(),p.budget(),user.getName());
        if(n==1)PosControl.log(db,user.getName(),"Aksiya boshlandi",p.id()+" · "+p.sku()+" · "+p.price());
        if(n==0&&db.queryForList("""
            select id from owner_campaign where id=? and promo_day=? and site=? and item=? and sku=? and base_price=? and promo_price=? and budget=? and stopped_at is null
            """,p.id(),p.day(),p.site(),p.item(),p.sku(),p.base(),p.price(),p.budget()).isEmpty())
            throw new ResponseStatusException(CONFLICT);
        return Map.of("id",p.id());
    }
    record Hold(@NotNull UUID id,@NotNull UUID saleId,@Positive @Max(1000000000000L) long discount,
                @Positive @Max(1000000) int quantity){}
    @PostMapping("/reserve")
    @Transactional
    public Map<String,Object> reserve(@Valid @RequestBody Hold h,Principal user){
        PosControl.check(db,user);
        var rows=db.queryForList("""
            select c.* from owner_campaign c join cashier_account a on c.site=a.site_id
            where c.id=? and a.username=? and c.stopped_at is null
             and c.promo_day=(clock_timestamp() at time zone 'Asia/Tashkent')::date
             and extract(hour from clock_timestamp() at time zone 'Asia/Tashkent') between 8 and 19
             and (c.base_price-c.promo_price)*?=? and (c.base_price-c.promo_price)*100<=a.discount_limit*c.base_price
            for update of c
            """,h.id(),user.getName(),h.quantity(),h.discount());
        if(rows.isEmpty())throw new ResponseStatusException(CONFLICT);
        int inserted=db.update("""
            insert into campaign_hold(sale_id,campaign_id,actor,discount) values(?,?,?,?) on conflict do nothing
            """,h.saleId(),h.id(),user.getName(),h.discount());
        if(inserted==1){
            if(db.update("update owner_campaign set reserved=reserved+? where id=? and reserved+?<=budget and stopped_at is null",
                    h.discount(),h.id(),h.discount())!=1) throw new ResponseStatusException(CONFLICT);
        }else if(db.queryForList("select 1 from campaign_hold where sale_id=? and campaign_id=? and actor=? and discount=? and released_at is null",
                h.saleId(),h.id(),user.getName(),h.discount()).isEmpty())throw new ResponseStatusException(CONFLICT);
        return Map.of("saleId",h.saleId(),"remaining",db.queryForObject("select budget-reserved from owner_campaign where id=?",Long.class,h.id()));
    }
    @PostMapping("/{id}/stop")
    @Transactional
    public Map<String,Object> stop(@PathVariable UUID id,Principal user){
        if(db.update("update owner_campaign set stopped_at=clock_timestamp() where id=? and stopped_at is null",id)==1)
            PosControl.log(db,user.getName(),"Aksiya to‘xtatildi",id.toString());
        else if(db.queryForList("select 1 from owner_campaign where id=?",id).isEmpty())
            throw new ResponseStatusException(NOT_FOUND);
        return Map.of("id",id,"stopped",true);
    }
    @GetMapping("/{id}")
    public Map<String,Object> result(@PathVariable UUID id){
        return db.queryForMap("select * from campaign_balance where id=?",id);
    }
    @GetMapping("/{id}/pending")
    public List<Map<String,Object>> pending(@PathVariable UUID id){
        return db.queryForList("""
            select h.sale_id,h.actor,h.discount,h.created_at from campaign_hold h
            where h.campaign_id=? and h.released_at is null
              and not exists(select 1 from pos_sale s where s.sale_id=h.sale_id)
            order by h.created_at
            """,id);
    }
    record Release(@NotBlank @Size(max=500) String reason){}
    @PostMapping("/{id}/release/{saleId}")
    @Transactional
    public Map<String,Object> release(@PathVariable UUID id,@PathVariable UUID saleId,
                                       @Valid @RequestBody Release release,Principal user){
        var rows=db.queryForList("""
            select discount,released_at from campaign_hold where campaign_id=? and sale_id=?
            for update
            """,id,saleId);
        if(rows.isEmpty())throw new ResponseStatusException(NOT_FOUND);
        var row=rows.get(0);
        if(row.get("released_at")==null){
            int changed=db.update("""
                update campaign_hold set released_at=now(),released_by=?,release_reason=?
                where sale_id=? and released_at is null
                  and not exists(select 1 from pos_sale s where s.sale_id=?)
                """,user.getName(),release.reason().trim(),saleId,saleId);
            if(changed!=1||db.update("update owner_campaign set reserved=reserved-? where id=? and reserved>=?",
                    row.get("discount"),id,row.get("discount"))!=1)throw new ResponseStatusException(CONFLICT);
            PosControl.log(db,user.getName(),"Band bekor qilindi",id+" · "+saleId);
        }
        return Map.of("saleId",saleId,"released",true);
    }
}

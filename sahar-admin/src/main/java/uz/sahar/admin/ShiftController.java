package uz.sahar.admin;

import java.util.*;
import java.security.Principal;
import java.time.LocalDate;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/v1/pos/shifts")
public class ShiftController {
    private final JdbcTemplate db;
    private final TillSummary summary;
    public ShiftController(JdbcTemplate db,TillSummary summary){this.db=db;this.summary=summary;}

    record Refund(@NotNull UUID id,@NotNull UUID saleId,@Positive long amount,
                  @PositiveOrZero long cash,@NotBlank @Size(max=500) String reason,@Positive long occurred){}
    record Shift(@Positive long started,@PositiveOrZero int site,@PositiveOrZero long opening,
                 @Positive Long ended,@PositiveOrZero Long counted,Long difference,
                 @NotNull @Size(max=2000) List<@NotNull @Valid Refund> refunds){}

    @PostMapping
    @Transactional
    public Map<String,Object> save(@RequestBody @Valid Shift s,Principal principal){
        PosControl.check(db,principal);
        String actor=principal.getName();
        if((s.ended()==null)!=(s.counted()==null)||(s.ended()==null)!=(s.difference()==null)
            ||s.ended()!=null && s.ended()<s.started())throw new ResponseStatusException(BAD_REQUEST);
        int inserted=db.update("""
            insert into pos_shift(actor,started,site_id,full_name,opening)
            select username,?,site_id,full_name,? from cashier_account where username=? and site_id=?
            on conflict do nothing
            """,s.started(),s.opening(),actor,s.site());
        var rows=db.queryForList("""
            select ended,counted,difference from pos_shift where actor=? and started=? and site_id=? and opening=? for update
            """,actor,s.started(),s.site(),s.opening());
        if(rows.isEmpty())throw new ResponseStatusException(CONFLICT);
        var old=rows.get(0);
        boolean closed=old.get("ended")!=null;
        if(closed&&(!Objects.equals(old.get("ended"),s.ended())||!Objects.equals(old.get("counted"),s.counted())
                ||!Objects.equals(old.get("difference"),s.difference())))throw new ResponseStatusException(CONFLICT);
        var refunds=new ArrayList<>(s.refunds());
        refunds.sort(Comparator.comparing(Refund::saleId));
        for(Refund r:refunds){
            if(r.cash()>r.amount()||r.occurred()<s.started()||s.ended()!=null&&r.occurred()>s.ended())
                throw new ResponseStatusException(BAD_REQUEST);
            var sales=db.queryForList("select amount,cash from pos_sale where sale_id=? and site_id=? for update",r.saleId(),s.site());
            if(sales.isEmpty())throw new ResponseStatusException(CONFLICT);
            int n=db.update("""
                insert into pos_refund(refund_id,actor,started,sale_id,amount,cash,reason,occurred)
                values(?,?,?,?,?,?,?,?) on conflict do nothing
                """,r.id(),actor,s.started(),r.saleId(),r.amount(),r.cash(),r.reason(),r.occurred());
            if(n==1){
                if(db.update("""
                    update pos_approval set used_at=now() where id=? and actor=? and sale_id=? and amount=?
                      and cash=? and reason=? and used_at is null
                    """,r.id(),actor,r.saleId(),r.amount(),r.cash(),r.reason())!=1)
                    throw new ResponseStatusException(FORBIDDEN);
                PosControl.log(db,actor,"Qaytarish",r.amount()+" · "+r.id());
            }
            if(n==0){
                if(!Boolean.TRUE.equals(db.queryForObject("""
                    select exists(select 1 from pos_refund where refund_id=? and actor=? and started=? and sale_id=?
                        and amount=? and cash=? and reason=? and occurred=?)
                    """,Boolean.class,r.id(),actor,s.started(),r.saleId(),r.amount(),r.cash(),r.reason(),r.occurred())))
                    throw new ResponseStatusException(CONFLICT);
            }else if(closed||!Boolean.TRUE.equals(db.queryForObject("""
                select sum(cash)<=? and sum(amount-cash)<=? from pos_refund where sale_id=?
                """,Boolean.class,sales.get(0).get("cash"),(long)sales.get(0).get("amount")-(long)sales.get(0).get("cash"),r.saleId())))
                throw new ResponseStatusException(CONFLICT);
        }
        if(!closed)db.update("update pos_shift set ended=?,counted=?,difference=?,last_seen=now() where actor=? and started=?",
                s.ended(),s.counted(),s.difference(),actor,s.started());
        if(inserted==1)PosControl.log(db,actor,"Smena ochildi",s.started()+" · "+s.opening());
        if(!closed&&s.ended()!=null)PosControl.log(db,actor,"Smena yopildi",s.started()+" · Farq "+s.difference());
        return Map.of("started",s.started(),"refunds",refunds.size(),"closed",s.ended()!=null);
    }

    @GetMapping
    public Map<String,Object> monitor(@RequestParam LocalDate day){
        var shifts=db.queryForList("""
            select s.*,extract(epoch from now()-last_seen)::bigint as age_seconds,
              (select count(*) from pos_sale a where a.actor=s.actor and a.shift_start=s.started) as checks,
              (select coalesce(sum(amount),0) from pos_sale a where a.actor=s.actor and a.shift_start=s.started) as gross,
              (select coalesce(sum(amount),0) from pos_refund r where r.actor=s.actor and r.started=s.started) as returned
            from pos_shift s where ended is null or (to_timestamp(ended/1000.0) at time zone 'Asia/Tashkent')::date=?
            order by ended nulls first,last_seen desc
            """,day);
        return Map.of("shifts",shifts,"summary",summary.daily(day));
    }
}

@Service
class TillSummary {
    private final JdbcTemplate db;
    TillSummary(JdbcTemplate db){this.db=db;}
    Map<String,Object> daily(LocalDate date){
        return db.queryForMap("""
            with sales as (select * from pos_sale where (received_at at time zone 'Asia/Tashkent')::date=?),
            refunds as (select * from pos_refund where (received_at at time zone 'Asia/Tashkent')::date=?)
            select (select count(*) from sales) as checks,
             (select coalesce(sum(amount),0) from sales) as gross,
             (select coalesce(sum(amount),0) from refunds) as returned,
             (select count(*) from pos_notice join sales using(sale_id)) as warnings,
             (select count(*) from pos_shift where difference<>0 and (to_timestamp(ended/1000.0) at time zone 'Asia/Tashkent')::date=?) as discrepancies
            """,date,date,date);
    }
}

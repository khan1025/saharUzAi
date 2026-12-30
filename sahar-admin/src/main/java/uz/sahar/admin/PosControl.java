package uz.sahar.admin;

import java.util.*;
import java.security.Principal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/v1/pos/control")
public class PosControl {
    private final JdbcTemplate db;
    public PosControl(JdbcTemplate db){ this.db=db; }

    static String session(Principal user){
        if(user instanceof JwtAuthenticationToken jwt && jwt.getToken().getId()!=null)
            return jwt.getToken().getId();
        throw new ResponseStatusException(UNAUTHORIZED);
    }
    static void check(JdbcTemplate db,Principal user){
        if(db.queryForList("select actor from pos_lease where actor=? and session_id=? and expires_at>now() for update",
                user.getName(),session(user)).isEmpty())throw new ResponseStatusException(FORBIDDEN);
    }
    static void log(JdbcTemplate db,String user,String action,String detail){
        db.update("insert into pos_audit(actor,action,detail) values(?,?,?)",user,action,detail);
    }
    private Map<String,Object> settings(String name){
        var settings=db.queryForMap("select discount_limit from cashier_account where username=?",name);
        settings.put("campaigns",db.queryForList("""
            select c.id::text as id,c.site,c.item,c.sku,c.base_price,c.promo_price,c.budget-c.reserved as remaining,c.promo_day::text as day
            from owner_campaign c join cashier_account a on a.site_id=c.site
            where a.username=? and c.stopped_at is null and c.budget-c.reserved>=c.base_price-c.promo_price and c.promo_day=(now() at time zone 'Asia/Tashkent')::date
            and extract(hour from now() at time zone 'Asia/Tashkent') between 8 and 19
            """,name));
        return settings;
    }
    @PostMapping("/enter")
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public Map<String,Object> enter(Principal user){
        int n=db.update("""
            insert into pos_lease(actor,session_id,expires_at) values(?,?,now()+interval '60 seconds')
            on conflict(actor) do update set session_id=excluded.session_id, expires_at=excluded.expires_at
            where pos_lease.expires_at<=now() or pos_lease.session_id=excluded.session_id
            """,user.getName(),session(user));
        if(n==0){
            log(db,user.getName(),"Takroriy kirish bloklandi","Akkaunt boshqa kassada ochiq");
            throw new ResponseStatusException(CONFLICT);
        }
        log(db,user.getName(),"Kassaga kirish","Sessiya ochildi");
        return settings(user.getName());
    }
    @PostMapping("/renew")
    @Transactional
    public Map<String,Object> renew(Principal user){
        check(db,user);
        db.update("update pos_lease set expires_at=now()+interval '60 seconds' where actor=?",user.getName());
        return settings(user.getName());
    }
    @PostMapping("/leave")
    @Transactional
    public Map<String,Object> leave(Principal user){
        if(db.update("delete from pos_lease where actor=? and session_id=?",user.getName(),session(user))==1)
            log(db,user.getName(),"Kassadan chiqish","Sessiya yopildi");
        return Map.of("ok",true);
    }

    record Limit(@NotNull @PositiveOrZero Integer employee,@NotNull @Min(0) @Max(100) Integer percent){}
    @PostMapping("/limit")
    @Transactional
    public Map<String,Object> limit(@Valid @RequestBody Limit body,Principal user){
        var rows=db.queryForList("update cashier_account set discount_limit=? where employee_id=? returning username",body.percent(),body.employee());
        if(rows.isEmpty())throw new ResponseStatusException(NOT_FOUND);
        log(db,user.getName(),"Chegirma limiti",rows.get(0).get("username")+" · "+body.percent()+"%");
        return Map.of("percent",body.percent());
    }
    @GetMapping
    public Map<String,Object> list(){
        return Map.of("accounts",db.queryForList("""
            select a.employee_id,a.full_name,a.username,a.discount_limit,l.expires_at>now() as active
            from cashier_account a left join pos_lease l on l.actor=a.username order by a.full_name
            """),"events",db.queryForList("select * from pos_audit order by id desc limit 100"));
    }

    record Approval(@NotNull UUID saleId,@NotBlank String actor,@Positive long amount,
                    @PositiveOrZero long cash,@NotBlank @Size(max=500) String reason){}
    @PostMapping("/approve")
    @Transactional
    public Map<String,Object> approve(@Valid @RequestBody Approval a,Principal user){
        if(a.cash()>a.amount()||user.getName().equals(a.actor()))throw new ResponseStatusException(BAD_REQUEST);
        var id=UUID.randomUUID();
        if(db.queryForList("select sale_id from pos_sale where sale_id=? for update",a.saleId()).isEmpty())
            throw new ResponseStatusException(NOT_FOUND);
        if(db.update("""
            insert into pos_approval(id,sale_id,actor,approver,amount,cash,reason)
            select ?,s.sale_id,c.username,?,?,?,? from pos_sale s join cashier_account c on c.site_id=s.site_id
            where s.sale_id=? and c.username=? and s.cash>=?+(select coalesce(sum(cash),0) from pos_refund where sale_id=s.sale_id)
              and s.amount-s.cash>=?+(select coalesce(sum(amount-cash),0) from pos_refund where sale_id=s.sale_id)
            """,id,user.getName(),a.amount(),a.cash(),a.reason(),a.saleId(),a.actor(),a.cash(),a.amount()-a.cash())!=1)
            throw new ResponseStatusException(CONFLICT);
        log(db,user.getName(),"Qaytarishga ruxsat",a.actor()+" · "+a.amount()+" · "+id);
        return Map.of("id",id,"approver",user.getName());
    }
}

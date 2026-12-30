package uz.sahar.admin;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** Internal ADMIN routes. The browser never gets a Java session. */
@RestController
@ConditionalOnProperty(name="sahar.campaigns",havingValue="yes")
@RequestMapping("/api/v1/web-campaign")
public class WebCampaignController {
    private final JdbcTemplate db;
    public WebCampaignController(JdbcTemplate db){ this.db=db; }

    private static final String ACTIVE="""
        select id,site,sku,base_price,promo_price,budget-reserved as remaining
        from owner_campaign
        where stopped_at is null
        and promo_day=(clock_timestamp() at time zone 'Asia/Tashkent')::date
        and extract(hour from clock_timestamp() at time zone 'Asia/Tashkent') between 8 and 19
        """;

    @GetMapping
    public Map<String,Object> offer(){
        return db.queryForList(ACTIVE).stream().findFirst().orElse(Map.of());
    }

    record Hold(@NotNull UUID orderKey,@NotNull UUID id,@Min(0) int site,
                @NotBlank @Size(max=100) String sku,@Positive long base,@Positive long price,
                @Positive @Max(1000000) int quantity) {}

    @PostMapping
    @Transactional
    public Map<String,Object> reserve(@RequestBody @Valid Hold h){
        var rows=db.queryForList(ACTIVE+"""
            and id=? and site=? and sku=? and base_price=? and promo_price=? for update
            """,h.id(),h.site(),h.sku(),h.base(),h.price());
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT);
        long discount=Math.multiplyExact(h.base()-h.price(),(long)h.quantity());
        int added=db.update("""
            insert into web_campaign_hold(order_key,campaign_id,quantity,discount)
            values(?,?,?,?) on conflict do nothing
            """,h.orderKey(),h.id(),h.quantity(),discount);
        if(added==1){
            if(db.update("update owner_campaign set reserved=reserved+? where id=? and budget-reserved>=?",
                    discount,h.id(),discount)!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        }else if(db.queryForList("""
            select 1 from web_campaign_hold where order_key=? and campaign_id=? and quantity=? and discount=? and released_at is null
            """,h.orderKey(),h.id(),h.quantity(),discount).isEmpty()){
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        return Map.of("id",h.id(),"orderKey",h.orderKey(),"discount",discount,"replay",added==0);
    }

    @GetMapping("/pending")
    public List<Map<String,Object>> pending(@RequestParam(required=false) UUID after){
        return db.queryForList("""
            select order_key, campaign_id, discount from web_campaign_hold
            where released_at is null and (cast(? as uuid) is null or order_key>?)
            order by order_key limit 200
            """,after,after);
    }

    record Release(@NotNull UUID orderKey,@NotNull UUID id,@Positive long discount,
                   @NotNull @Pattern(regexp="CANCELLED|REJECTED") String reason){}

    @PostMapping("/release")
    @Transactional
    public Map<String,Object> release(@Valid @RequestBody Release r){
        // Always lock campaign before hold, just like reserve.
        if(db.queryForList("select id from owner_campaign where id=? for update",r.id()).isEmpty())
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        int changed=db.update("""
            update web_campaign_hold set released_at=clock_timestamp(),release_reason=?
            where order_key=? and campaign_id=? and discount=? and released_at is null
            """,r.reason(),r.orderKey(),r.id(),r.discount());
        if(changed==1){
            if(db.update("update owner_campaign set reserved=reserved-? where id=? and reserved>=?",
                    r.discount(),r.id(),r.discount())!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
        }else if(db.queryForList("""
            select 1 from web_campaign_hold where order_key=? and campaign_id=? and discount=? and released_at is not null
            """,r.orderKey(),r.id(),r.discount()).isEmpty())throw new ResponseStatusException(HttpStatus.CONFLICT);
        return Map.of("orderKey",r.orderKey(),"released",changed==1);
    }
}

package uz.sahar.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/v1/site-sales")
public class SiteSalesController {
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    public SiteSalesController(JdbcTemplate db, ObjectMapper mapper) {
        this.db = db;
        this.mapper = mapper;
    }
    record Entry(@NotBlank @Size(max=160) String id, @NotNull @Pattern(regexp="ONLINE|OFFLINE") String channel,
                 @NotBlank @Size(max=200) String branch, @NotNull LocalDate day,
                 @NotNull @PositiveOrZero @Max(1000000000000L) Long net,
                 @NotNull @PositiveOrZero @Max(1000000000000L) Long returned,
                 @NotNull Boolean counted) {}
    record Snapshot(@NotNull @PositiveOrZero Long revision, @NotNull @PositiveOrZero Long offline,
                    @NotNull @PositiveOrZero Long online, @NotNull @PositiveOrZero Long returned,
                    @NotNull @PositiveOrZero Integer checks,
                    @NotNull @Size(max=50000) List<@NotNull @Valid Entry> entries) {}
    @GetMapping("/{day}")
    public Map<String,Object> report(@PathVariable LocalDate day) {
        var rows=db.queryForList("""
            select revision, checked_at, r->>'branch' as branch,
                   sum((r->>'net')::bigint) as net, sum((r->>'returned')::bigint) as returned,
                   count(*) filter (where (r->>'counted')::boolean) as checks
            from site_sales_day left join lateral jsonb_array_elements(entries) r on true
            where business_day=? group by revision,checked_at,r->>'branch' order by net desc
            """,day);
        if(rows.isEmpty())return Map.of("day",day,"revision",0,"branches",List.of());
        var first=rows.get(0);
        return Map.of("day",day,"revision",first.get("revision"),"checkedAt",first.get("checked_at"),
                "branches",first.get("branch")==null?List.of():rows);
    }
    @PostMapping("/{day}")
    @Transactional
    public Map<String,Object> sync(@PathVariable LocalDate day, @Valid @RequestBody Snapshot input, Principal user) {
        long online=0, offline=0, returned=0;
        int checks=0;
        var ids=new HashSet<String>();
        for(var r:input.entries()){
            if(!r.day().equals(day)||!ids.add(r.channel()+":"+r.id())||(!r.counted()&&r.net()!=0))
                throw new ResponseStatusException(BAD_REQUEST);
            if(r.channel().equals("ONLINE"))online+=r.net(); else offline+=r.net();
            returned+=r.returned();
            if(r.counted())checks++;
        }
        if(offline!=input.offline()||online!=input.online()||checks!=input.checks()||returned!=input.returned())
            throw new ResponseStatusException(BAD_REQUEST);
        var sorted=input.entries().stream().sorted(Comparator.comparing(Entry::channel).thenComparing(Entry::id)).toList();
        String body;
        try { body=mapper.writeValueAsString(sorted); }
        catch(com.fasterxml.jackson.core.JsonProcessingException ex){throw new ResponseStatusException(BAD_REQUEST);}
        db.update("insert into site_sales_day(business_day,checked_by) values(?,?) on conflict do nothing",day,user.getName());
        var current=db.queryForMap("select revision, entries=?::jsonb as same from site_sales_day where business_day=? for update",body,day);
        long rev=((Number)current.get("revision")).longValue();
        if(rev!=input.revision())throw new ResponseStatusException(CONFLICT);
        boolean changed=rev==0||!Boolean.TRUE.equals(current.get("same"));
        if(changed&&rev!=0&&Boolean.TRUE.equals(db.queryForObject("""
            select exists(
              select v->>'channel',v->>'id' from site_sales_day,jsonb_array_elements(entries) v where business_day=?
              except select n->>'channel',n->>'id' from jsonb_array_elements(?::jsonb) n
            )
            """,Boolean.class,day,body)))throw new ResponseStatusException(CONFLICT);
        if(changed){
            db.update("update site_sales_day set entries=?::jsonb,revision=revision+1 where business_day=?",body,day);
            PosControl.log(db,user.getName(),"Sayt savdosi",day+" · "+checks+" · "+(online+offline));
        }
        db.update("update site_sales_day set checked_at=now(),checked_by=? where business_day=?",user.getName(),day);
        return report(day);
    }
}

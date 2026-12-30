package uz.sahar.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/v1/site-operations")
public class SiteOperationsController {
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    public SiteOperationsController(JdbcTemplate db,ObjectMapper mapper){this.db=db;this.mapper=mapper;}

    record Stock(@NotBlank @Size(max=160) String id,@NotBlank @Size(max=300) String name,
                 @NotBlank @Size(max=50) String unit,@NotNull @PositiveOrZero BigDecimal price,
                 @NotNull @PositiveOrZero BigDecimal quantity,@NotNull @PositiveOrZero BigDecimal reserved,
                 @NotNull @PositiveOrZero BigDecimal available,@NotNull @PositiveOrZero BigDecimal threshold,
                 @NotNull Boolean active){}
    record Branch(@NotBlank @Size(max=160) String id,@NotBlank @Size(max=200) String name,
                  @NotNull @Size(max=50000) List<@Valid @NotNull Stock> items){}
    record Employee(@NotBlank @Size(max=160) String id,@NotBlank @Size(max=200) String name,
                    @NotBlank @Size(max=120) String position,@NotBlank @Size(max=60) String status){}
    record Shift(@NotBlank @Size(max=160) String id,@NotBlank @Size(max=160) String cashier,
                 @NotBlank @Size(max=200) String name,@NotBlank @Size(max=200) String branch,
                 @NotNull LocalDate day,@NotNull Instant opened,Instant closed,
                 @NotNull @PositiveOrZero Long sales,@NotNull @PositiveOrZero Long refunds){}
    record Data(@NotEmpty @Size(max=500) List<@Valid @NotNull Branch> branches,
                @NotNull @Size(max=20000) List<@Valid @NotNull Employee> employees,
                @NotNull @Size(max=50000) List<@Valid @NotNull Shift> shifts){}
    record Upload(@NotNull @PositiveOrZero Long revision,@Valid @NotNull Data data){}
    private static void require(boolean valid){if(!valid)throw new ResponseStatusException(BAD_REQUEST);}
    @GetMapping
    public Map<String,Object> read(@RequestParam(defaultValue="false") boolean full){
        var result=db.queryForMap("select revision,checked_at as \"checkedAt\",case when ? then payload::text end as data from site_operations where singleton",full);
        if(full)try{result.put("data",mapper.readTree((String)result.get("data")));}
        catch(com.fasterxml.jackson.core.JsonProcessingException ex){throw new IllegalStateException(ex);}
        return result;
    }
    @Transactional
    @PostMapping
    public Map<String,Object> write(@RequestBody @Valid Upload input, Principal user){
        Data d=input.data();
        var ids=new HashSet<String>();
        Set<String> catalog=null;
        for(var b:d.branches()){
            require(ids.add(b.id()));
            var products=new HashSet<String>();
            for(var p:b.items()){
                require(products.add(p.id()));
                require(p.available().add(p.reserved()).compareTo(p.quantity())<=0);
            }
            if(catalog!=null)require(catalog.equals(products));
            catalog=products;
        }
        ids.clear();
        for(var e:d.employees())require(ids.add(e.id()));
        ids.clear();
        for(var s:d.shifts())require(ids.add(s.id())&&(s.closed()==null||!s.closed().isBefore(s.opened())));
        String json;
        try{json=mapper.writeValueAsString(d);}
        catch(com.fasterxml.jackson.core.JsonProcessingException ex){throw new ResponseStatusException(BAD_REQUEST);}
        var old=db.queryForMap("select revision,payload=?::jsonb as same from site_operations where singleton for update",json);
        if(!input.revision().equals(old.get("revision")))throw new ResponseStatusException(CONFLICT);
        if(Boolean.TRUE.equals(old.get("same")))db.update("update site_operations set checked_at=now() where singleton");
        else {
            if(input.revision()>0 && Boolean.TRUE.equals(db.queryForObject("""
                select exists(select s->>'id' from site_operations,jsonb_array_elements(payload->'shifts') s
                              except select n->>'id' from jsonb_array_elements(?::jsonb->'shifts') n)
                    or (jsonb_array_length(payload->'employees')>0 and ?=0)
                    or (jsonb_array_length(payload->'branches'->0->'items')>0 and ?=0)
                from site_operations where singleton
                """,Boolean.class,json,d.employees().size(),d.branches().get(0).items().size())))
                throw new ResponseStatusException(CONFLICT);
            db.update("update site_operations set revision=revision+1,checked_at=now(),payload=?::jsonb where singleton",json);
            PosControl.log(db,user.getName(),"Sayt ombori va smenalar","Versiya "+(input.revision()+1));
        }
        return read(false);
    }
}

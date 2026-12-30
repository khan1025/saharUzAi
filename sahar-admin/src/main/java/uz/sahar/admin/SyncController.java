package uz.sahar.admin;
import java.util.Map;
import java.util.List;
import java.security.Principal;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
@RestController @RequestMapping("/api/v1/snapshot")
public class SyncController {
 private final JdbcTemplate db;
 public SyncController(JdbcTemplate db){this.db=db;}
 record Snapshot(@PositiveOrZero long revision,@NotNull JsonNode data){}
 @GetMapping Map<String,Object> read(){return db.queryForMap("select revision, saved_by, changed_at, payload::text as data from frontend_snapshot where id=1");}
 @GetMapping("/history")
 List<Map<String,Object>> history() {
  return db.queryForList("""
      select revision, saved_by, changed_at, saved_at as archived_at
      from frontend_snapshot_history
      where revision > 0 and payload <> '{}'::jsonb
      order by revision desc limit 30
      """);
 }
 @GetMapping("/history/{revision}")
 Map<String,Object> version(@PathVariable long revision) {
  var rows = db.queryForList("""
      select revision, saved_by, changed_at, payload::text as data
      from frontend_snapshot_history where revision = ? and revision > 0
      """, revision);
  if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
  return rows.get(0);
 }
 @org.springframework.transaction.annotation.Transactional
 @PutMapping Map<String,Object> save(@Valid @RequestBody Snapshot s, Principal principal){
  if(!s.data().isObject() || s.data().isEmpty() || s.data().toString().length()>2_000_000) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid snapshot");
  var fields=s.data().fields(); while(fields.hasNext()){var e=fields.next();if(!e.getKey().matches("SaharCatalog30|SaharDispatch30|saharAI29|sahar30-\\d{2}\\.\\d{2}\\.\\d{4}|saharCatalogPOS25-POS-\\d{2,}") || !e.getValue().isObject())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid key or value");}
  db.update("insert into frontend_snapshot_history(revision,payload,saved_by,changed_at) select revision,payload,saved_by,changed_at from frontend_snapshot where id=1 and revision=? on conflict do nothing",s.revision());
  if(db.update("update frontend_snapshot set payload=cast(? as jsonb), revision=revision+1, saved_by=?, changed_at=now() where id=1 and revision=?",s.data().toString(),principal.getName(),s.revision())!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Snapshot changed");
  return Map.of("revision",s.revision()+1);
 }
}

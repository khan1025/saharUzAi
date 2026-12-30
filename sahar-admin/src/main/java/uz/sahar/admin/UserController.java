package uz.sahar.admin;
import java.util.*;
import java.nio.charset.StandardCharsets;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
@RestController @RequestMapping("/api/v1/users")
public class UserController {
 private final JdbcTemplate db; private final BCryptPasswordEncoder encoder;
 public UserController(JdbcTemplate db, BCryptPasswordEncoder encoder){this.db=db;this.encoder=encoder;}
 record Create(@NotBlank @Pattern(regexp="[a-zA-Z0-9_.-]{3,100}") String username,@NotBlank @Size(min=12,max=72) String password,@NotBlank @Pattern(regexp="ADMIN|VIEWER|MANAGER") String role){}
 record Enabled(@NotNull Boolean enabled){}
 record Password(@NotBlank @Size(min=12,max=72) String password){}
 private String hash(String password){if(password.getBytes(StandardCharsets.UTF_8).length>72)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Password exceeds 72 bytes");return encoder.encode(password);}
 @GetMapping List<Map<String,Object>> list(){return db.queryForList("select username,role,enabled from app_user order by username");}
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 @org.springframework.transaction.annotation.Transactional
 public Map<String,Object> create(@Valid @RequestBody Create c,java.security.Principal actor){if(db.update("insert into app_user(username,password_hash,role) values (?,?,?) on conflict do nothing",c.username(),hash(c.password()),c.role())!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Username exists");PosControl.log(db,actor.getName(),"Akkaunt yaratildi",c.username()+" · "+c.role());return Map.of("username",c.username(),"role",c.role(),"enabled",true);}
 @PatchMapping("/{username}/enabled") Map<String,Object> enabled(@PathVariable String username,@Valid @RequestBody Enabled e){if(username.equals("admin"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Bootstrap administrator is protected");if(db.update("update app_user set enabled=?, token_version=token_version+1 where username=?",e.enabled(),username)!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);return Map.of("username",username,"enabled",e.enabled());}
 @PutMapping("/{username}/password") Map<String,Object> password(@PathVariable String username,@Valid @RequestBody Password p){if(db.update("update app_user set password_hash=?, token_version=token_version+1 where username=?",hash(p.password()),username)!=1)throw new ResponseStatusException(HttpStatus.NOT_FOUND);return Map.of("username",username,"updated",true);}

 record Cashier(@NotBlank @Pattern(regexp="[a-zA-Z0-9_.-]{3,100}") String username,
                @NotBlank @Size(min=12,max=72) String password,
                @NotNull @PositiveOrZero Integer employeeId,
                @NotNull @PositiveOrZero Integer siteId,
                @NotBlank @Size(max=150) String fullName) {}

 @PostMapping("/cashier")
 @ResponseStatus(HttpStatus.CREATED)
 @org.springframework.transaction.annotation.Transactional
 public Map<String,Object> addCashier(@Valid @RequestBody Cashier c,java.security.Principal actor) {
  int created = db.update("""
      insert into app_user(username,password_hash,role)
      values (?,?,'CASHIER') on conflict do nothing
      """, c.username(), hash(c.password()));
  if (created != 1) throw new ResponseStatusException(HttpStatus.CONFLICT);
  int linked = db.update("""
      insert into cashier_account(username,employee_id,site_id,full_name)
      values (?,?,?,?) on conflict do nothing
      """, c.username(), c.employeeId(), c.siteId(), c.fullName().strip());
  if (linked != 1) throw new ResponseStatusException(HttpStatus.CONFLICT);
  PosControl.log(db,actor.getName(),"Kassir yaratildi",c.username());
  return Map.of("username",c.username(),"employeeId",c.employeeId());
 }

 @GetMapping("/cashier/me")
 public Map<String,Object> currentCashier(java.security.Principal principal) {
  var rows=db.queryForList("""
      select username,employee_id,site_id,full_name
      from cashier_account where username=?
      """,principal.getName());
  if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
  return rows.get(0);
 }
}

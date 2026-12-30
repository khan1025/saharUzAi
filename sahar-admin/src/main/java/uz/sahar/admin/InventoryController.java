package uz.sahar.admin;
import java.math.BigDecimal;
import java.security.Principal;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
@RestController @RequestMapping("/api/v1") public class InventoryController {
 private final JdbcTemplate db; public InventoryController(JdbcTemplate db){this.db=db;}
 record Branch(@NotBlank @Size(max=150) String name){}
 record Product(@NotBlank @Size(max=80) String sku,@NotBlank @Size(max=200) String name,@NotNull @PositiveOrZero @Digits(integer=16,fraction=2) BigDecimal price){}
 record Movement(@Positive long branchId,@Positive long productId,@NotNull @Digits(integer=15,fraction=3) BigDecimal delta){}
 @GetMapping("/branches") List<Map<String,Object>> branches(){return db.queryForList("select * from branch order by id");}
 @PostMapping("/branches") Map<String,Object> branch(@Valid @RequestBody Branch b){return db.queryForMap("insert into branch(name) values (?) returning *",b.name());}
 @GetMapping("/products") List<Map<String,Object>> products(){return db.queryForList("select * from product order by id");}
 @PostMapping("/products") Map<String,Object> product(@Valid @RequestBody Product p){return db.queryForMap("insert into product(sku,name,price) values (?,?,?) returning *",p.sku(),p.name(),p.price());}
 @GetMapping("/stock") List<Map<String,Object>> stock(){return db.queryForList("select * from stock order by branch_id,product_id");}
 @PostMapping("/stock/movements") @Transactional public Map<String,Object> movement(@Valid @RequestBody Movement m,Principal principal){if(m.delta().signum()==0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Zero movement");db.update("insert into stock(branch_id,product_id,quantity) values (?,?,0) on conflict do nothing",m.branchId(),m.productId());int changed=db.update("update stock set quantity=quantity+? where branch_id=? and product_id=? and quantity+?>=0",m.delta(),m.branchId(),m.productId(),m.delta());if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT,"Insufficient stock");return db.queryForMap("insert into stock_movement(branch_id,product_id,delta,actor) values (?,?,?,?) returning *",m.branchId(),m.productId(),m.delta(),principal.getName());}
}

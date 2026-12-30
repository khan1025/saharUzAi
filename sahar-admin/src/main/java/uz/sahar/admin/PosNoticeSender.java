package uz.sahar.admin;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.Map;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@EnableScheduling
@ConditionalOnProperty(name="sahar.pos.telegram",havingValue="true")
public class PosNoticeSender {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final TillSummary summary;
    @Value("${SAHAR_POS_DAILY:false}") private boolean daily;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    @Value("${SAHAR_POS_BOT_TOKEN:}") private String token;
    @Value("${SAHAR_POS_CHAT_ID:}") private String chat;
    public PosNoticeSender(JdbcTemplate db,ObjectMapper json,TillSummary summary){this.db=db;this.json=json;this.summary=summary;}

    @Scheduled(fixedDelay=10000)
    public void sendNext(){
        if(token.isBlank() || chat.isBlank()) return;
        var rows=db.queryForList("""
            update pos_notice n set attempts=attempts+1,retry_at=now()+interval '2 minutes'
            from pos_sale s where s.sale_id=n.sale_id and n.sale_id=(
                select sale_id from pos_notice where sent_at is null and attempts<5 and retry_at<=now()
                order by retry_at limit 1 for update skip locked)
            returning n.sale_id,n.reason,s.receipt,s.amount,s.site_id
            """);
        if(rows.isEmpty())return;
        var row=rows.get(0);
        String text="SAHAR · Tekshirish kerak\n"+row.get("reason")+"\nFilial ID "+row.get("site_id")
            +" · "+row.get("receipt")+" · "+row.get("sale_id").toString().substring(0,8)
            +" · "+row.get("amount")+" so‘m";
        if(deliver(text))db.update("update pos_notice set sent_at=now() where sale_id=?",row.get("sale_id"));
    }

    @Scheduled(fixedDelay=60000)
    public void dailyReport(){
        if(!daily||token.isBlank()||chat.isBlank())return;
        var now=java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Tashkent"));
        if(now.getHour()==0&&now.getMinute()<5)return;
        var day=now.toLocalDate().minusDays(1);
        db.update("insert into pos_digest(day_key) values(?) on conflict do nothing",day);
        if(db.update("""
            update pos_digest set attempts=attempts+1,retry_at=now()+interval '5 minutes'
            where day_key=? and sent_at is null and attempts<5 and retry_at<=now()
            """,day)!=1)return;
        var data=summary.daily(day);
        var net=new java.math.BigDecimal(data.get("gross").toString()).subtract(new java.math.BigDecimal(data.get("returned").toString()));
        String text="SAHAR · "+day+" · Serverga kelgan yozuvlar\nCheklar "+data.get("checks")
            +" · Savdo "+data.get("gross")+" so‘m\nQaytarish "+data.get("returned")+" so‘m · Sof "+net
            +" so‘m\nFarqli smenalar "+data.get("discrepancies")+" · Ogohlantirishlar "+data.get("warnings");
        if(deliver(text))db.update("update pos_digest set sent_at=now() where day_key=?",day);
    }

    private boolean deliver(String text){
        try {
            var request=HttpRequest.newBuilder(URI.create("https://api.telegram.org/bot"+token+"/sendMessage"))
                .header("Content-Type","application/json").timeout(Duration.ofSeconds(8))
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of("chat_id",chat,"text",text)))).build();
            var result=client.send(request,HttpResponse.BodyHandlers.ofString());
            return result.statusCode()==200 && json.readTree(result.body()).path("ok").asBoolean();
        } catch(InterruptedException e){Thread.currentThread().interrupt();}
          catch(java.io.IOException | IllegalArgumentException ignored){ /* Retry without logging token-bearing URLs. */ }
        return false;
    }
}

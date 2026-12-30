-- Run in a clean, migrated test database only.
BEGIN;
INSERT INTO app_user(username,password_hash,role) VALUES('demo-check','unused','CASHIER');
INSERT INTO cashier_account(username,employee_id,site_id,full_name) VALUES('demo-check',734,0,'Test');
INSERT INTO owner_campaign(id,promo_day,site,item,sku,base_price,promo_price,budget,reserved,created_by)
 VALUES('00000000-0000-4000-8000-000000000001',current_date,0,1,'A',10000,9000,5000,3000,'demo');
INSERT INTO campaign_hold(sale_id,campaign_id,actor,discount) SELECT gen_random_uuid(),id,'demo-check',v FROM owner_campaign CROSS JOIN (values(1000),(2000)) t(v) WHERE sku='A';
INSERT INTO pos_sale(sale_id,actor,employee_id,full_name,site_id,shift_start,receipt,amount,cash,payload)
 SELECT sale_id,actor,734,'Test',0,1,'S-1',38000,38000,jsonb_build_object('campaign',campaign_id) FROM campaign_hold WHERE actor='demo-check' AND discount=1000;
INSERT INTO pos_shift(actor,started,site_id,full_name,opening) VALUES('demo-check',1,0,'Test',0);
INSERT INTO pos_refund(refund_id,actor,started,sale_id,amount,cash,reason,occurred)
 SELECT gen_random_uuid(),actor,1,sale_id,v,v,'Test',2 FROM pos_sale CROSS JOIN (values(3000),(5000)) t(v) WHERE actor='demo-check';
DO $$
DECLARE r record;
BEGIN
 SELECT * INTO STRICT r FROM campaign_balance WHERE id='00000000-0000-4000-8000-000000000001';
 IF (r.checks,r.baskets,r.returned,r.net,r.discounts,r.pending_count,r.pending_amount,r.reserved)
 IS DISTINCT FROM (1::bigint,38000::numeric,8000::numeric,30000::numeric,1000::numeric,1::bigint,2000::numeric,3000::bigint)
 THEN RAISE EXCEPTION 'Incorrect balance %',r; END IF;
END $$;
SELECT checks,baskets,returned,net,discounts,pending_count,pending_amount,reserved FROM campaign_balance;
ROLLBACK;

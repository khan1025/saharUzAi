\if :{?sahar_isolated_test}
\else
\echo Isolated test flag required
\quit
\endif
INSERT INTO app_user(username,password_hash,role) SELECT 'cash_test',password_hash,'CASHIER' FROM app_user WHERE username='admin';
INSERT INTO cashier_account(username,employee_id,site_id,full_name) VALUES('cash_test',734,0,'Test');
INSERT INTO owner_campaign(id,promo_day,site,item,sku,base_price,promo_price,budget,reserved,created_by)
 VALUES('00000000-0000-4000-8000-000000000001',(now() at time zone 'Asia/Tashkent')::date,0,1,'A',10000,9000,5000,3000,'admin');
INSERT INTO campaign_hold(sale_id,campaign_id,actor,discount) VALUES
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','cash_test',1000),
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','cash_test',2000);
INSERT INTO app_user(username,password_hash,role) SELECT 'second_cash',password_hash,'CASHIER' FROM app_user WHERE username='admin';
INSERT INTO cashier_account(username,employee_id,site_id,full_name) VALUES('second_cash',735,0,'Second');
-- Only in the ephemeral test cluster. Exercise the daytime reservation window even at night.
CREATE FUNCTION public.clock_timestamp() RETURNS timestamptz LANGUAGE sql AS $$
 SELECT (((now() at time zone 'Asia/Tashkent')::date + time '12:00') at time zone 'Asia/Tashkent')
$$;

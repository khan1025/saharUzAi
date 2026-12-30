--liquibase formatted sql
--changeset sahar:001
CREATE TABLE branch(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name varchar(150) NOT NULL UNIQUE);
CREATE TABLE product(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, sku varchar(80) NOT NULL UNIQUE, name varchar(200) NOT NULL, price numeric(18,2) NOT NULL CHECK(price >= 0));
CREATE TABLE stock(branch_id bigint REFERENCES branch(id), product_id bigint REFERENCES product(id), quantity numeric(18,3) NOT NULL CHECK(quantity >= 0), PRIMARY KEY(branch_id,product_id));
CREATE TABLE stock_movement(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, branch_id bigint NOT NULL REFERENCES branch(id), product_id bigint NOT NULL REFERENCES product(id), delta numeric(18,3) NOT NULL CHECK(delta <> 0), created_at timestamptz NOT NULL DEFAULT now(), actor varchar(150) NOT NULL);
--changeset sahar:002
CREATE TABLE frontend_snapshot(id integer PRIMARY KEY CHECK(id=1), revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0), payload jsonb NOT NULL DEFAULT '{}'::jsonb);
INSERT INTO frontend_snapshot(id) VALUES (1);

--changeset sahar:003
CREATE TABLE frontend_snapshot_history(revision bigint PRIMARY KEY, payload jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now());

--changeset sahar:004
CREATE TABLE app_user(username varchar(100) PRIMARY KEY, password_hash varchar(100) NOT NULL, role varchar(20) NOT NULL CHECK(role IN ('ADMIN','VIEWER')), enabled boolean NOT NULL DEFAULT true);

--changeset sahar:005
ALTER TABLE app_user
ADD COLUMN token_version bigint NOT NULL DEFAULT 0
CHECK (token_version >= 0);

--changeset sahar:006
ALTER TABLE frontend_snapshot ADD COLUMN saved_by varchar(100);
ALTER TABLE frontend_snapshot ADD COLUMN changed_at timestamptz;
ALTER TABLE frontend_snapshot_history ADD COLUMN saved_by varchar(100);
ALTER TABLE frontend_snapshot_history ADD COLUMN changed_at timestamptz;

--changeset sahar:007
ALTER TABLE app_user DROP CONSTRAINT app_user_role_check;
ALTER TABLE app_user ADD CONSTRAINT app_user_role_check CHECK(role IN ('ADMIN','VIEWER','CASHIER'));
CREATE TABLE cashier_account (
 username varchar(100) PRIMARY KEY REFERENCES app_user(username),
 employee_id integer NOT NULL UNIQUE CHECK(employee_id >= 0),
 site_id integer NOT NULL CHECK(site_id >= 0),
 full_name varchar(150) NOT NULL CHECK(length(trim(full_name)) > 0)
);

--changeset sahar:008
CREATE TABLE pos_sale (
 sale_id uuid PRIMARY KEY,
 actor varchar(100) NOT NULL REFERENCES cashier_account(username),
 employee_id integer NOT NULL,
 full_name varchar(150) NOT NULL,
 site_id integer NOT NULL,
 shift_start bigint NOT NULL,
 receipt varchar(48) NOT NULL,
 amount bigint NOT NULL CHECK(amount>0),
 cash bigint NOT NULL CHECK(cash BETWEEN 0 AND amount),
 payload jsonb NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pos_sale_employee_time ON pos_sale(employee_id,received_at DESC);
CREATE INDEX pos_sale_receipt ON pos_sale(receipt);

--changeset sahar:009
CREATE TABLE pos_notice (
 sale_id uuid PRIMARY KEY REFERENCES pos_sale(sale_id),
 reason varchar(80) NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 retry_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz
);

--changeset sahar:010
CREATE TABLE pos_shift(
 actor varchar(100) NOT NULL REFERENCES cashier_account(username),
 started bigint NOT NULL, site_id integer NOT NULL, full_name varchar(150) NOT NULL,
 opening bigint NOT NULL, ended bigint, counted bigint, difference bigint,
 last_seen timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor,started)
);
CREATE INDEX pos_shift_seen ON pos_shift(last_seen DESC);
CREATE TABLE pos_refund(
 refund_id uuid PRIMARY KEY, actor varchar(100) NOT NULL, started bigint NOT NULL,
 sale_id uuid NOT NULL REFERENCES pos_sale(sale_id), amount bigint NOT NULL CHECK(amount>0),
 cash bigint NOT NULL CHECK(cash BETWEEN 0 AND amount), reason varchar(500) NOT NULL,
 occurred bigint NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(actor,started) REFERENCES pos_shift(actor,started)
);
CREATE INDEX pos_refund_sale ON pos_refund(sale_id);
CREATE INDEX pos_refund_shift ON pos_refund(actor,started);
CREATE TABLE pos_digest(day_key date PRIMARY KEY, sent_at timestamptz, attempts integer NOT NULL DEFAULT 0, retry_at timestamptz NOT NULL DEFAULT now());

--changeset sahar:011
ALTER TABLE app_user DROP CONSTRAINT app_user_role_check;
ALTER TABLE app_user ADD CONSTRAINT app_user_role_check CHECK(role IN ('ADMIN','VIEWER','MANAGER','CASHIER'));
ALTER TABLE cashier_account ADD COLUMN discount_limit integer NOT NULL DEFAULT 100 CHECK(discount_limit BETWEEN 0 AND 100);
CREATE TABLE pos_lease(actor varchar(100) PRIMARY KEY REFERENCES cashier_account(username),session_id varchar(64) NOT NULL,expires_at timestamptz NOT NULL);
CREATE TABLE pos_approval(
 id uuid PRIMARY KEY, sale_id uuid NOT NULL REFERENCES pos_sale(sale_id), actor varchar(100) NOT NULL REFERENCES cashier_account(username),
 approver varchar(100) NOT NULL REFERENCES app_user(username), amount bigint NOT NULL CHECK(amount>0),
 cash bigint NOT NULL CHECK(cash BETWEEN 0 AND amount),reason varchar(500) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), used_at timestamptz, CHECK(actor<>approver));
CREATE TABLE pos_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor varchar(100) NOT NULL,action varchar(80) NOT NULL,detail varchar(500) NOT NULL,at_time timestamptz NOT NULL DEFAULT now());

--changeset sahar:012
CREATE TABLE owner_campaign (
 id uuid PRIMARY KEY, promo_day date NOT NULL UNIQUE, site integer NOT NULL,
 item integer NOT NULL, sku varchar(100) NOT NULL, base_price bigint NOT NULL,
 promo_price bigint NOT NULL, created_by varchar(100) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(site>=0 AND item>=0 AND promo_price>0 AND promo_price<base_price)
);
CREATE INDEX pos_campaign_lookup ON pos_sale ((payload->>'campaign'));

--changeset sahar:013
ALTER TABLE owner_campaign ADD COLUMN budget bigint NOT NULL DEFAULT 0 CHECK (budget>=0),
 ADD COLUMN reserved bigint NOT NULL DEFAULT 0 CHECK(reserved>=0 AND reserved<=budget),
 ADD COLUMN stopped_at timestamptz;
CREATE TABLE campaign_hold (
 sale_id uuid PRIMARY KEY, campaign_id uuid NOT NULL REFERENCES owner_campaign(id),
 actor varchar(100) NOT NULL, discount bigint NOT NULL CHECK(discount>0),
 created_at timestamptz NOT NULL DEFAULT now()
);

--changeset sahar:014
ALTER TABLE campaign_hold ADD COLUMN released_at timestamptz,
 ADD COLUMN released_by varchar(100), ADD COLUMN release_reason varchar(500);
CREATE INDEX campaign_hold_open ON campaign_hold(campaign_id,created_at) WHERE released_at IS NULL;
CREATE VIEW campaign_balance AS
 SELECT c.id,c.budget,c.reserved,c.stopped_at,
        count(s.sale_id) AS checks,
        coalesce(sum(s.amount),0) AS baskets,
        coalesce(sum(r.total),0) AS returned,
        coalesce(sum(s.amount),0)-coalesce(sum(r.total),0) AS net,
        coalesce(sum(h.discount) FILTER (WHERE s.sale_id IS NOT NULL),0) AS discounts,
        count(h.sale_id) FILTER (WHERE s.sale_id IS NULL) AS pending_count,
        coalesce(sum(h.discount) FILTER (WHERE s.sale_id IS NULL),0) AS pending_amount
 FROM owner_campaign c
 LEFT JOIN campaign_hold h ON h.campaign_id=c.id AND h.released_at IS NULL
 LEFT JOIN pos_sale s ON s.sale_id=h.sale_id AND s.site_id=c.site AND s.actor=h.actor AND s.payload->>'campaign'=c.id::text
 LEFT JOIN LATERAL (SELECT sum(f.amount) AS total FROM pos_refund f WHERE f.sale_id=s.sale_id) r ON true
 GROUP BY c.id;

--changeset sahar:015
CREATE TABLE site_sales_day (
 business_day date PRIMARY KEY,
 revision bigint NOT NULL DEFAULT 0,
 entries jsonb NOT NULL DEFAULT '[]'::jsonb,
 checked_at timestamptz NOT NULL DEFAULT now(),
 checked_by varchar(100) NOT NULL
);

--changeset sahar:016
CREATE TABLE site_operations (
 singleton boolean PRIMARY KEY CHECK(singleton),
 revision bigint NOT NULL DEFAULT 0,
 checked_at timestamptz,
 payload jsonb NOT NULL DEFAULT '{}'::jsonb
);
INSERT INTO site_operations(singleton) VALUES(true);

--changeset sahar:mini-app-budget-01
CREATE TABLE web_campaign_hold (
 order_key uuid PRIMARY KEY,
 campaign_id uuid NOT NULL REFERENCES owner_campaign(id),
 quantity integer NOT NULL CHECK (quantity>0),
 discount bigint NOT NULL CHECK (discount>0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX web_campaign_day ON web_campaign_hold(campaign_id);

--changeset sahar:mini-app-release-01
ALTER TABLE web_campaign_hold ADD COLUMN released_at timestamptz,
 ADD COLUMN release_reason varchar(16) CHECK(release_reason IN ('CANCELLED','REJECTED'));
CREATE INDEX web_campaign_pending ON web_campaign_hold(order_key) WHERE released_at IS NULL;

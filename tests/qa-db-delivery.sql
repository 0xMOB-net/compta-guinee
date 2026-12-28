-- Isolated regression; never run against customer data. All writes rolled back.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id) VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333'),('44444444-4444-4444-8444-444444444444');
INSERT INTO cg_listings(id,owner_id,title,category,kind,condition,price,city,seller_name,public_phone,delivery_option) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Produit test','Alimentation','vente','neuf',10000,'Conakry','Vendeur test','224000000000','courier'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','33333333-3333-4333-8333-333333333333','Livraison test','Services','service','non_applicable',5000,'Conakry','Livreur test','224000000000','courier_service'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','Retrait test','Alimentation','vente','neuf',10000,'Conakry','Vendeur test','224000000000','pickup');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","app_metadata":{"cg_login":"username"}}',true);
DO $$ BEGIN
 BEGIN
  INSERT INTO cg_orders(listing_id,quantity,delivery_mode,delivery_address,buyer_phone)
  VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc',1,'delivery','Adresse fictive','224000000000');
  RAISE EXCEPTION 'Retrait contourné' USING ERRCODE='XX000';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO cg_orders(id,listing_id,quantity,delivery_mode,buyer_phone)
 VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'pickup','224000000000');
 BEGIN
  INSERT INTO cg_delivery_requests(order_id,courier_listing_id) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  RAISE EXCEPTION 'Commande non acceptée' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","app_metadata":{"cg_login":"username"}}',true);
UPDATE cg_orders SET status='accepted' WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","app_metadata":{"cg_login":"username"}}',true);
INSERT INTO cg_delivery_requests(id,order_id,courier_listing_id) VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
DO $$ BEGIN
 IF (SELECT count(*) FROM cg_delivery_events)<>1 THEN RAISE EXCEPTION 'Événement initial absent'; END IF;
 BEGIN
  UPDATE cg_delivery_requests SET provider_code='nimbago';
  RAISE EXCEPTION 'Usurpation du prestataire' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO cg_delivery_events(delivery_id,status,event_kind) VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','delivered','transition');
  RAISE EXCEPTION 'Fausse preuve autorisée' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE cg_delivery_requests SET status='accepted';
  RAISE EXCEPTION 'Usurpation du livreur' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","app_metadata":{"cg_login":"username"}}',true);
DO $$ BEGIN
 BEGIN
  UPDATE cg_orders SET status='cancelled';
  RAISE EXCEPTION 'Annulation incohérente' USING ERRCODE='XX000';
 EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE cg_orders SET status='ready';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","app_metadata":{"cg_login":"username"}}',true);
DO $$ BEGIN
 BEGIN
  UPDATE cg_orders SET status='completed';
  RAISE EXCEPTION 'Réception prématurée' USING ERRCODE='XX000';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"44444444-4444-4444-8444-444444444444","app_metadata":{"cg_login":"username"}}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cg_delivery_events) OR EXISTS(SELECT 1 FROM cg_delivery_requests) OR EXISTS(SELECT 1 FROM cg_orders) THEN RAISE EXCEPTION 'Accès tiers'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","app_metadata":{"cg_login":"username"}}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cg_orders) THEN RAISE EXCEPTION 'Commande privée exposée au livreur'; END IF;
 UPDATE cg_delivery_requests SET status='accepted';
 UPDATE cg_delivery_requests SET status='accepted'; -- No duplicate event for retry.
 UPDATE cg_delivery_requests SET status='in_transit';
 UPDATE cg_delivery_requests SET status='delivered';
 IF (SELECT count(*) FROM cg_delivery_events)<>4 THEN RAISE EXCEPTION 'Journal incomplet ou doublon'; END IF;
 BEGIN
  DELETE FROM cg_delivery_events;
  RAISE EXCEPTION 'Historique supprimable' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","app_metadata":{"cg_login":"username"}}',true);
UPDATE cg_orders SET status='completed';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM cg_orders WHERE status='completed') OR (SELECT count(*) FROM cg_delivery_events)<>4 THEN RAISE EXCEPTION 'Livraison non confirmable'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cg_orders) OR EXISTS(SELECT 1 FROM cg_delivery_events) THEN RAISE EXCEPTION 'Session non applicative autorisée'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN
  PERFORM 1 FROM cg_delivery_events;
  RAISE EXCEPTION 'Historique anonyme exposé' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PASS V17 : retrait, acteurs, RLS, annulation et réception, provider, journal serveur';

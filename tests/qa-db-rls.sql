-- SQL regression in an ephemeral database (auth JWT is emulated; no remote Supabase).
\set ON_ERROR_STOP on
\timing on
BEGIN;
INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333'),('44444444-4444-4444-8444-444444444444');
INSERT INTO public.cg_market_admins(user_id) VALUES ('44444444-4444-4444-8444-444444444444');
INSERT INTO cg_listings(id,owner_id,title,category,kind,condition,price,city,district,seller_name,public_phone,created_at,status)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Riz test','Alimentation','vente','neuf',10000,'Conakry','Madina','Vendeur test','224620000000',now()-interval '2 days','published'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','Brouillon test','Alimentation','vente','neuf',10000,'Conakry','Madina','Vendeur test','224620000000',now()-interval '2 days','draft');
INSERT INTO cg_backups(owner_id,payload) VALUES ('11111111-1111-4111-8111-111111111111','{"synthetic":true}');
-- Buyer B starts a conversation and order; A's backup, draft and admin privileges stay hidden.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","email":"qa-b@example.invalid","app_metadata":{"cg_login":"username"}}',true);
DO $$ DECLARE cid uuid; oid uuid; n int; BEGIN
 IF (SELECT count(*) FROM cg_backups)<>0 OR EXISTS(SELECT 1 FROM cg_listings WHERE id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') THEN RAISE EXCEPTION 'Données privées exposées'; END IF;
 UPDATE cg_listings SET price=1 WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'Modification tierce'; END IF;
 UPDATE cg_listings SET hidden=true WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'Modération tierce'; END IF;
 IF EXISTS(SELECT 1 FROM cg_market_admins) THEN RAISE EXCEPTION 'Droits administrateur exposés'; END IF;
 INSERT INTO cg_conversations(listing_id) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') RETURNING id INTO cid;
 INSERT INTO cg_messages(id,conversation_id,body) VALUES ('99999999-9999-4999-8999-999999999999',cid,'Message fictif');
 BEGIN
  INSERT INTO cg_messages(id,conversation_id,body) VALUES ('99999999-9999-4999-8999-999999999999',cid,'Message répété');
  RAISE EXCEPTION 'Doublon autorisé';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO cg_orders(listing_id,quantity,delivery_mode,buyer_phone) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',2,'pickup','224620000000') RETURNING id INTO oid;
 IF NOT EXISTS(SELECT 1 FROM cg_orders WHERE id=oid AND unit_price=10000 AND seller_id='11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Prix ou vendeur non contrôlé'; END IF;
 BEGIN
  UPDATE cg_orders SET status='completed' WHERE id=oid;
  RAISE EXCEPTION 'Transition invalide autorisée' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES ('cg-market-photos','11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg');
  RAISE EXCEPTION 'Écriture photo tierce autorisée';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS acheteur : catalogue public, permissions, conversation, idempotence, commande, stockage';
END $$;
-- Third account C must neither discover private data nor insert into another conversation.
SELECT set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","app_metadata":{"cg_login":"username"}}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cg_conversations) OR EXISTS(SELECT 1 FROM cg_messages) OR EXISTS(SELECT 1 FROM cg_orders) OR EXISTS(SELECT 1 FROM cg_backups) THEN RAISE EXCEPTION 'Accès tiers aux données privées'; END IF;
 IF EXISTS(SELECT 1 FROM cg_market_admins) THEN RAISE EXCEPTION 'Droits administrateur tiers'; END IF;
 RAISE NOTICE 'PASS troisième compte : aucune conversation, aucun message, aucune commande, aucune sauvegarde';
END $$;
-- Seller A sees the buyer's message and may acknowledge the order.
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","app_metadata":{"cg_login":"username"}}',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM cg_messages)<>1 OR (SELECT count(*) FROM cg_orders)<>1 OR (SELECT count(*) FROM cg_backups)<>1 THEN RAISE EXCEPTION 'Accès légitime absent'; END IF;
 UPDATE cg_orders SET status='accepted';
 UPDATE cg_orders SET status='ready';
 RAISE NOTICE 'PASS vendeur : accès légitime et traitement de commande';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","app_metadata":{"cg_login":"username"}}',true);
UPDATE cg_orders SET status='completed';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM cg_orders WHERE status='completed') THEN RAISE EXCEPTION 'Confirmation acheteur échouée'; END IF;
 END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims','{}',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM cg_listings)<>1 THEN RAISE EXCEPTION 'Catalogue anonyme incorrect'; END IF;
 BEGIN PERFORM 1 FROM cg_messages; RAISE EXCEPTION 'Messages accessibles anonymement'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM cg_credentials; RAISE EXCEPTION 'Données de récupération accessibles'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS visiteur : catalogue seulement';
END $$;
RESET ROLE;
-- Database fixture: 10,000 synthetic objects, with historical creation times to avoid operational rate limits.
INSERT INTO cg_listings(owner_id,title,category,kind,condition,price,city,district,seller_name,public_phone,created_at)
SELECT '11111111-1111-4111-8111-111111111111','Produit test '||i,'Alimentation','vente','neuf',i*1000,'Conakry',CASE WHEN i%2=0 THEN 'Madina' ELSE 'Ratoma' END,'Vendeur test','224620000000',now()-interval '2 days'
FROM generate_series(1,10000) i;
ANALYZE cg_listings;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF (SELECT count(*) FROM cg_listings WHERE title ILIKE '%Produit test%')<>10000 THEN RAISE EXCEPTION 'Jeu synthétique incomplet'; END IF;
 IF (SELECT count(*) FROM cg_listings WHERE title ILIKE '%Produit test%' AND district ILIKE '%Madina%')<>5000 THEN RAISE EXCEPTION 'Recherche quartier incorrecte'; END IF;
 RAISE NOTICE 'PASS recherche réelle PostgreSQL : 10 000 annonces synthétiques, 5 000 correspondances';
END $$;
EXPLAIN (ANALYZE, BUFFERS) SELECT id,title,price FROM cg_listings WHERE status='published' AND NOT hidden AND (title ILIKE '%Produit%' OR district ILIKE '%Madina%') ORDER BY price ASC,created_at DESC,id DESC LIMIT 25;
RESET ROLE;
ROLLBACK;

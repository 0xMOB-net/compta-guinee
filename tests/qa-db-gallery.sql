-- Gallery regression: uses the ephemeral test database only.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","app_metadata":{"cg_login":"username"}}',true);
DO $$
DECLARE lid uuid;
 a text:='11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg';
 b text:='11111111-1111-4111-8111-111111111111/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg';
 c text:='11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg';
 bad text:='22222222-2222-4222-8222-222222222222/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg';
 eight text[];
BEGIN
 INSERT INTO cg_listings(title,category,kind,condition,price,city,seller_name,public_phone,image_path)
 VALUES ('Article test','Alimentation','vente','neuf',10000,'Conakry','Vendeur test','224620000000',a) RETURNING id INTO lid;
 IF NOT EXISTS(SELECT 1 FROM cg_listings WHERE id=lid AND image_paths=ARRAY[a]) THEN RAISE EXCEPTION 'Compatibilité V9 échouée'; END IF;
 UPDATE cg_listings SET image_path=b,image_paths=ARRAY[b,a] WHERE id=lid;
 IF NOT EXISTS(SELECT 1 FROM cg_listings WHERE id=lid AND image_paths=ARRAY[b,a]) THEN RAISE EXCEPTION 'Ordre non conservé'; END IF;
 -- A legacy edit replaces the old cover but retains other photos.
 UPDATE cg_listings SET image_path=c WHERE id=lid;
 IF NOT EXISTS(SELECT 1 FROM cg_listings WHERE id=lid AND image_paths=ARRAY[c,a]) THEN RAISE EXCEPTION 'Ancienne édition détruit la galerie'; END IF;
 SELECT array_agg('11111111-1111-4111-8111-111111111111/'||gen_random_uuid()::text||'.jpg') INTO eight FROM generate_series(1,8);
 UPDATE cg_listings SET image_path=eight[1],image_paths=eight WHERE id=lid;
 IF NOT EXISTS(SELECT 1 FROM cg_listings WHERE id=lid AND cardinality(image_paths)=8) THEN RAISE EXCEPTION 'Huit photos refusées'; END IF;
 BEGIN UPDATE cg_listings SET image_paths=eight||a WHERE id=lid;
 RAISE EXCEPTION 'Neuvième photo autorisée'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE cg_listings SET image_paths=ARRAY[a,bad],image_path=a WHERE id=lid;
 RAISE EXCEPTION 'Photo tierce autorisée'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE cg_listings SET image_paths=ARRAY[a,a],image_path=a WHERE id=lid;
 RAISE EXCEPTION 'Doublon autorisé'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE cg_listings SET image_paths=ARRAY[a,NULL],image_path=a WHERE id=lid;
 RAISE EXCEPTION 'Photo nulle autorisée'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE cg_listings SET image_paths=ARRAY[a,b],image_path=c WHERE id=lid;
 RAISE EXCEPTION 'Couverture incohérente autorisée'; EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE cg_listings SET image_paths=ARRAY[a,b],image_path=a WHERE id=lid;
 RAISE NOTICE 'PASS galerie : V9, ordre, 8 photos, limites, propriétaire, doublons, couverture';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","app_metadata":{"cg_login":"username"}}',true);
DO $$ DECLARE n int; BEGIN
 UPDATE cg_listings SET image_paths='{}',image_path=NULL; GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>0 THEN RAISE EXCEPTION 'Modification tierce autorisée'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM cg_listings WHERE cardinality(image_paths)=2) THEN RAISE EXCEPTION 'Galerie publique absente'; END IF;
 BEGIN UPDATE cg_listings SET image_paths='{}'; RAISE EXCEPTION 'Modification anonyme autorisée'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS galerie : lecture publique, écritures tierce et anonyme interdites';
END $$;
RESET ROLE;
ROLLBACK;

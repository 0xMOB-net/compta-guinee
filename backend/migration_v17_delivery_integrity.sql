-- V17: enforce order/delivery consistency, preserve a trusted delivery timeline,
-- and prepare a provider boundary. No external provider is enabled.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.cg_orders,public.cg_delivery_requests IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.cg_delivery_requests d JOIN public.cg_orders o ON o.id=d.order_id
   WHERE (o.status IN ('cancelled','declined') AND d.status IN ('requested','accepted','in_transit','delivered'))
     OR (o.status='completed' AND d.status IN ('requested','accepted','in_transit'))) THEN
   RAISE EXCEPTION 'Livraisons historiques incohérentes : examiner avant migration.';
 END IF;
END $$;
ALTER TABLE public.cg_delivery_requests ADD COLUMN provider_code text NOT NULL DEFAULT 'independent'
 CHECK (provider_code='independent');
-- Future NimbaGo activation requires a separate authorized migration + server adapter.
-- Normal accounts may never set the provider or history directly.
REVOKE ALL ON public.cg_delivery_requests FROM PUBLIC,anon;
GRANT SELECT(provider_code) ON public.cg_delivery_requests TO authenticated;

-- Restrict orders to real application accounts (not arbitrary authenticated sessions).
ALTER POLICY cg_order_read ON public.cg_orders TO authenticated
 USING ((SELECT auth.jwt()->'app_metadata'->>'cg_login')='username'
 AND (SELECT auth.uid()) IN (buyer_id,seller_id));
ALTER POLICY cg_order_update ON public.cg_orders TO authenticated
 USING ((SELECT auth.jwt()->'app_metadata'->>'cg_login')='username'
 AND (SELECT auth.uid()) IN (buyer_id,seller_id))
 WITH CHECK ((SELECT auth.jwt()->'app_metadata'->>'cg_login')='username'
 AND (SELECT auth.uid()) IN (buyer_id,seller_id));

CREATE OR REPLACE FUNCTION public.cg_order_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE listing public.cg_listings%ROWTYPE; actor uuid := (SELECT auth.uid());
BEGIN
 IF actor IS NULL OR (auth.jwt()->'app_metadata'->>'cg_login') IS DISTINCT FROM 'username' THEN
   RAISE EXCEPTION 'Compte requis.' USING ERRCODE='42501';
 END IF;
 IF TG_OP='INSERT' THEN
   PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,1702));
   SELECT * INTO listing FROM public.cg_listings WHERE id=NEW.listing_id AND status='published' AND NOT hidden AND kind='vente' AND category<>'Immobilier' AND price>0;
   IF NOT FOUND OR actor IS NULL OR listing.owner_id=actor THEN RAISE EXCEPTION 'Article indisponible pour cette commande.'; END IF;
   IF listing.delivery_option='pickup' AND NEW.delivery_mode<>'pickup' THEN
     RAISE EXCEPTION 'Ce vendeur propose uniquement le retrait.' USING ERRCODE='23514';
   END IF;
   NEW.buyer_id:=actor; NEW.seller_id:=listing.owner_id; NEW.title:=listing.title; NEW.unit_price:=listing.price; NEW.status:='pending';
   IF (SELECT count(*) FROM public.cg_orders WHERE buyer_id=actor AND created_at>=now()-interval '1 day')>=20 THEN RAISE EXCEPTION 'Limite de 20 commandes par jour.'; END IF;
 ELSE
   IF OLD.status=NEW.status THEN RETURN NEW; END IF;
   IF actor=OLD.seller_id AND ((OLD.status='pending' AND NEW.status IN ('accepted','declined')) OR (OLD.status='accepted' AND NEW.status IN ('ready','cancelled')) OR (OLD.status='ready' AND NEW.status='cancelled')) THEN NULL;
   ELSIF actor=OLD.buyer_id AND ((OLD.status='pending' AND NEW.status='cancelled') OR (OLD.status='ready' AND NEW.status='completed')) THEN NULL;
   ELSE RAISE EXCEPTION 'Transition de commande non autorisée.'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(OLD.id::text,1701));
   IF NEW.status='cancelled' AND EXISTS (
      SELECT 1 FROM public.cg_delivery_requests WHERE order_id=OLD.id
       AND status IN ('requested','accepted','in_transit','delivered')
   ) THEN
     RAISE EXCEPTION 'Annulez ou réglez la livraison avant d’annuler la commande.' USING ERRCODE='23514';
   END IF;
   IF NEW.status='completed' AND EXISTS (
      SELECT 1 FROM public.cg_delivery_requests WHERE order_id=OLD.id
       AND status IN ('requested','accepted','in_transit')
   ) THEN
     RAISE EXCEPTION 'Attendez que le livreur déclare la remise.' USING ERRCODE='23514';
   END IF;
   NEW.updated_at:=now();
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_order_guard() FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.cg_delivery_request_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE actor uuid := (select auth.uid()); ord public.cg_orders%ROWTYPE; cli public.cg_listings%ROWTYPE;
BEGIN
 IF actor IS NULL OR (auth.jwt()->'app_metadata'->>'cg_login') IS DISTINCT FROM 'username' THEN
   RAISE EXCEPTION 'Compte requis.' USING ERRCODE='42501';
 END IF;
 -- Serialize order/delivery changes without locking the other table's rows.
 -- Order updates take the same lock before reading this table.
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.order_id::text,1701));
 IF TG_OP='INSERT' THEN
   SELECT * INTO ord FROM public.cg_orders WHERE id=NEW.order_id AND actor IN (buyer_id,seller_id) AND status IN ('accepted','ready');
   IF NOT FOUND THEN RAISE EXCEPTION 'Commande non acceptée ou indisponible.' USING ERRCODE='42501'; END IF;
   SELECT * INTO cli FROM public.cg_listings WHERE id=NEW.courier_listing_id AND status='published' AND NOT hidden AND delivery_option='courier_service';
   IF NOT FOUND OR cli.owner_id IN (ord.buyer_id,ord.seller_id) THEN RAISE EXCEPTION 'Livreur indisponible.' USING ERRCODE='42501'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,16));
   IF (SELECT count(*) FROM public.cg_delivery_requests WHERE requester_id=actor AND created_at>=now()-interval '1 day')>=20 THEN
     RAISE EXCEPTION 'Limite de 20 demandes de livraison par jour.';
   END IF;
   NEW.requester_id:=actor; NEW.buyer_id:=ord.buyer_id; NEW.seller_id:=ord.seller_id;
   NEW.courier_id:=cli.owner_id; NEW.courier_name:=cli.seller_name; NEW.order_title:=ord.title; NEW.city:=cli.city;
   NEW.status:='requested'; NEW.provider_code:='independent';
 ELSE
   IF OLD.status=NEW.status THEN RETURN NEW; END IF;
   IF actor=OLD.courier_id AND (
     (OLD.status='requested' AND NEW.status IN ('accepted','declined')) OR
     (OLD.status='accepted' AND NEW.status IN ('in_transit','cancelled')) OR
     (OLD.status='in_transit' AND NEW.status IN ('delivered','cancelled'))) THEN NULL;
   ELSIF actor IN (OLD.buyer_id,OLD.seller_id) AND OLD.status IN ('requested','accepted') AND NEW.status='cancelled' THEN NULL;
   ELSE RAISE EXCEPTION 'Transition de livraison non autorisée.' USING ERRCODE='42501'; END IF;
   NEW.updated_at:=now();
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_delivery_request_guard() FROM PUBLIC,anon,authenticated;

-- A timestamped server journal. Existing requests get a snapshot, not invented history.
CREATE TABLE public.cg_delivery_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 delivery_id uuid NOT NULL REFERENCES public.cg_delivery_requests(id) ON DELETE CASCADE,
 status text NOT NULL CHECK(status IN ('requested','accepted','in_transit','delivered','declined','cancelled')),
 event_kind text NOT NULL CHECK(event_kind IN ('snapshot','transition')),
 actor_role text CHECK(actor_role IN ('buyer','seller','courier')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_delivery_events_request_latest ON public.cg_delivery_events(delivery_id,id DESC);
ALTER TABLE public.cg_delivery_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cg_delivery_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.cg_delivery_events TO authenticated;
GRANT ALL ON public.cg_delivery_events TO service_role;
REVOKE ALL ON SEQUENCE public.cg_delivery_events_id_seq FROM PUBLIC,anon,authenticated;
CREATE POLICY cg_delivery_events_parties ON public.cg_delivery_events FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.cg_delivery_requests d WHERE d.id=delivery_id));
INSERT INTO public.cg_delivery_events(delivery_id,status,event_kind,created_at)
 SELECT id,status,'snapshot',updated_at FROM public.cg_delivery_requests;
CREATE SCHEMA IF NOT EXISTS madina_internal;
REVOKE ALL ON SCHEMA madina_internal FROM PUBLIC,anon,authenticated;
-- Trigger-only definer, in non-exposed schema. No callable client function.
CREATE FUNCTION madina_internal.cg_capture_delivery_event() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := (SELECT auth.uid()); role_name text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.status=OLD.status THEN RETURN NEW; END IF;
 IF actor IS NULL THEN RAISE EXCEPTION 'Acteur de livraison absent.' USING ERRCODE='42501'; END IF;
 role_name := CASE WHEN actor=NEW.courier_id THEN 'courier' WHEN actor=NEW.buyer_id THEN 'buyer' WHEN actor=NEW.seller_id THEN 'seller' ELSE NULL END;
 IF role_name IS NULL OR (auth.jwt()->'app_metadata'->>'cg_login') IS DISTINCT FROM 'username' THEN
   RAISE EXCEPTION 'Acteur de livraison non autorisé.' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.cg_delivery_events(delivery_id,status,event_kind,actor_role)
 VALUES (NEW.id,NEW.status,'transition',role_name);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION madina_internal.cg_capture_delivery_event() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER cg_capture_delivery_event AFTER INSERT OR UPDATE OF status ON public.cg_delivery_requests
 FOR EACH ROW EXECUTE FUNCTION madina_internal.cg_capture_delivery_event();
COMMIT;

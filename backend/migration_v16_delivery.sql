-- V16: optional delivery and courier coordination. No addresses or private
-- phone numbers are exposed to couriers automatically. No online payment.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.cg_listings ADD COLUMN delivery_option text NOT NULL DEFAULT 'unspecified'
 CHECK (delivery_option IN ('unspecified','pickup','delivery','courier','courier_service')
   AND (delivery_option <> 'courier_service' OR (kind='service' AND category='Services'))
   AND (delivery_option NOT IN ('delivery','courier') OR kind='vente'));
GRANT SELECT(delivery_option) ON public.cg_listings TO anon,authenticated;
GRANT INSERT(delivery_option),UPDATE(delivery_option) ON public.cg_listings TO authenticated;
CREATE INDEX cg_listings_courier_city_idx ON public.cg_listings(city,created_at DESC,id DESC)
 WHERE status='published' AND NOT hidden AND delivery_option='courier_service';
CREATE INDEX cg_listings_courier_recent_idx ON public.cg_listings(created_at DESC,id DESC)
 WHERE status='published' AND NOT hidden AND delivery_option='courier_service';

-- The seller or buyer can request a courier for an accepted order. The
-- courier is identified by its public, owner-controlled service listing.
CREATE TABLE public.cg_delivery_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES public.cg_orders(id) ON DELETE CASCADE,
 courier_listing_id uuid NOT NULL REFERENCES public.cg_listings(id) ON DELETE CASCADE,
 requester_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 courier_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 courier_name text NOT NULL CHECK(length(courier_name) BETWEEN 1 AND 120),
 order_title text NOT NULL CHECK(length(order_title) BETWEEN 1 AND 120),
 city text NOT NULL CHECK(length(city) BETWEEN 2 AND 80),
 status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','accepted','in_transit','delivered','declined','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (courier_id<>buyer_id AND courier_id<>seller_id),
 CHECK (requester_id IN (buyer_id,seller_id))
);
CREATE UNIQUE INDEX cg_delivery_one_active_order_idx ON public.cg_delivery_requests(order_id)
 WHERE status IN ('requested','accepted','in_transit','delivered');
CREATE INDEX cg_delivery_order_idx ON public.cg_delivery_requests(order_id);
CREATE INDEX cg_delivery_courier_listing_idx ON public.cg_delivery_requests(courier_listing_id);
CREATE INDEX cg_delivery_buyer_recent_idx ON public.cg_delivery_requests(buyer_id,created_at DESC,id DESC);
CREATE INDEX cg_delivery_seller_recent_idx ON public.cg_delivery_requests(seller_id,created_at DESC,id DESC);
CREATE INDEX cg_delivery_courier_recent_idx ON public.cg_delivery_requests(courier_id,created_at DESC,id DESC);
CREATE INDEX cg_delivery_requester_recent_idx ON public.cg_delivery_requests(requester_id,created_at DESC);
ALTER TABLE public.cg_delivery_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cg_delivery_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.cg_delivery_requests TO authenticated;
GRANT INSERT(id,order_id,courier_listing_id) ON public.cg_delivery_requests TO authenticated;
GRANT UPDATE(status) ON public.cg_delivery_requests TO authenticated;
GRANT ALL ON public.cg_delivery_requests TO service_role;
CREATE POLICY cg_delivery_parties_read ON public.cg_delivery_requests FOR SELECT TO authenticated
 USING ((select auth.jwt()->'app_metadata'->>'cg_login')='username' AND
  (select auth.uid()) IN (buyer_id,seller_id,courier_id));
CREATE POLICY cg_delivery_request_insert ON public.cg_delivery_requests FOR INSERT TO authenticated
 WITH CHECK ((select auth.jwt()->'app_metadata'->>'cg_login')='username' AND requester_id=(select auth.uid())
  AND requester_id IN (buyer_id,seller_id));
CREATE POLICY cg_delivery_parties_update ON public.cg_delivery_requests FOR UPDATE TO authenticated
 USING ((select auth.jwt()->'app_metadata'->>'cg_login')='username' AND (select auth.uid()) IN (buyer_id,seller_id,courier_id))
 WITH CHECK ((select auth.jwt()->'app_metadata'->>'cg_login')='username' AND (select auth.uid()) IN (buyer_id,seller_id,courier_id));

CREATE FUNCTION public.cg_delivery_request_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE actor uuid := (select auth.uid()); ord public.cg_orders%ROWTYPE; cli public.cg_listings%ROWTYPE;
BEGIN
 IF actor IS NULL OR (auth.jwt()->'app_metadata'->>'cg_login') IS DISTINCT FROM 'username' THEN
   RAISE EXCEPTION 'Compte requis.' USING ERRCODE='42501';
 END IF;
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
   NEW.status:='requested';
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
CREATE TRIGGER cg_delivery_request_guard BEFORE INSERT OR UPDATE ON public.cg_delivery_requests
 FOR EACH ROW EXECUTE FUNCTION public.cg_delivery_request_guard();
COMMIT;

-- Madina Marché V9: roles, moderation, verification and cash-on-delivery orders.
-- Additive migration; existing accounts, shops, listings and backups are preserved.
BEGIN;
CREATE TABLE public.cg_market_admins (user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.cg_market_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cg_market_admins FROM anon,authenticated;
GRANT SELECT ON public.cg_market_admins TO authenticated;
GRANT ALL ON public.cg_market_admins TO service_role;
CREATE POLICY cg_market_admin_self ON public.cg_market_admins FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
-- Admin membership is set by the project owner using the authenticated admin console, never by the client.
ALTER TABLE public.cg_reports ADD COLUMN moderation_status text NOT NULL DEFAULT 'pending' CHECK (moderation_status IN ('pending','resolved','dismissed'));
GRANT SELECT ON public.cg_reports TO authenticated;
GRANT UPDATE (moderation_status) ON public.cg_reports TO authenticated;
CREATE POLICY cg_reports_admin_read ON public.cg_reports FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid())));
CREATE POLICY cg_reports_admin_update ON public.cg_reports FOR UPDATE TO authenticated USING(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid()))) WITH CHECK(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid())));
-- Existing restrictive login-gate policy remains active. Owner policy prohibits hidden=true and unmasking hidden rows.
GRANT UPDATE (hidden) ON public.cg_listings TO authenticated;
GRANT INSERT (id) ON public.cg_listings TO authenticated;
CREATE POLICY cg_listings_admin_read ON public.cg_listings FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid())));
CREATE POLICY cg_listings_admin_update ON public.cg_listings FOR UPDATE TO authenticated USING(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid()))) WITH CHECK(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid())));
CREATE TABLE public.cg_seller_checks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 public_phone text NOT NULL CHECK (public_phone ~ '^224[0-9]{9}$'), status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked')),
 created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz
);
CREATE UNIQUE INDEX cg_seller_check_pending ON public.cg_seller_checks(owner_id) WHERE status='pending';
CREATE UNIQUE INDEX cg_seller_check_approved ON public.cg_seller_checks(owner_id,public_phone) WHERE status='approved';
ALTER TABLE public.cg_seller_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cg_seller_checks FROM anon,authenticated;
GRANT SELECT ON public.cg_seller_checks TO anon,authenticated;
GRANT INSERT(public_phone) ON public.cg_seller_checks TO authenticated;
GRANT UPDATE(status,reviewed_at) ON public.cg_seller_checks TO authenticated;
GRANT ALL ON public.cg_seller_checks TO service_role;
CREATE POLICY cg_check_public ON public.cg_seller_checks FOR SELECT TO anon,authenticated USING(status='approved');
CREATE POLICY cg_check_self ON public.cg_seller_checks FOR SELECT TO authenticated USING(owner_id=(SELECT auth.uid()));
CREATE POLICY cg_check_request ON public.cg_seller_checks FOR INSERT TO authenticated WITH CHECK(owner_id=(SELECT auth.uid()) AND status='pending' AND (SELECT auth.jwt()->'app_metadata'->>'cg_login')='username');
CREATE POLICY cg_check_admin_read ON public.cg_seller_checks FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid())));
CREATE POLICY cg_check_admin_update ON public.cg_seller_checks FOR UPDATE TO authenticated USING(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid()))) WITH CHECK(EXISTS(SELECT 1 FROM public.cg_market_admins WHERE user_id=(SELECT auth.uid())));
CREATE TABLE public.cg_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), listing_id uuid NOT NULL REFERENCES public.cg_listings(id) ON DELETE RESTRICT,
 buyer_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 title text NOT NULL, unit_price bigint NOT NULL CHECK(unit_price BETWEEN 1 AND 1000000000000), quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 delivery_mode text NOT NULL CHECK(delivery_mode IN ('pickup','delivery')), delivery_address text NOT NULL DEFAULT '' CHECK(length(delivery_address)<=250),
 buyer_phone text NOT NULL CHECK(buyer_phone ~ '^224[0-9]{9}$'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','ready','completed','cancelled','declined')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(buyer_id<>seller_id), CHECK(delivery_mode<>'delivery' OR length(btrim(delivery_address))>=3)
);
CREATE INDEX cg_orders_buyer ON public.cg_orders(buyer_id,created_at DESC);
CREATE INDEX cg_orders_seller ON public.cg_orders(seller_id,created_at DESC);
ALTER TABLE public.cg_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cg_orders FROM anon,authenticated;
GRANT SELECT ON public.cg_orders TO authenticated;
GRANT INSERT(id,listing_id,quantity,delivery_mode,delivery_address,buyer_phone) ON public.cg_orders TO authenticated;
GRANT UPDATE(status) ON public.cg_orders TO authenticated;
GRANT ALL ON public.cg_orders TO service_role;
CREATE POLICY cg_order_read ON public.cg_orders FOR SELECT TO authenticated USING((SELECT auth.uid()) IN (buyer_id,seller_id));
CREATE POLICY cg_order_create ON public.cg_orders FOR INSERT TO authenticated WITH CHECK(buyer_id=(SELECT auth.uid()) AND seller_id<>buyer_id AND status='pending' AND (SELECT auth.jwt()->'app_metadata'->>'cg_login')='username');
CREATE POLICY cg_order_update ON public.cg_orders FOR UPDATE TO authenticated USING((SELECT auth.uid()) IN (buyer_id,seller_id)) WITH CHECK((SELECT auth.uid()) IN (buyer_id,seller_id));
-- Server sets seller, snapshot price and title; the client cannot set these fields or change any other fields after creation.
CREATE FUNCTION public.cg_order_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE listing public.cg_listings%ROWTYPE; actor uuid := (SELECT auth.uid());
BEGIN
 IF TG_OP='INSERT' THEN
   SELECT * INTO listing FROM public.cg_listings WHERE id=NEW.listing_id AND status='published' AND NOT hidden AND kind='vente' AND category<>'Immobilier' AND price>0;
   IF NOT FOUND OR actor IS NULL OR listing.owner_id=actor THEN RAISE EXCEPTION 'Article indisponible pour cette commande.'; END IF;
   NEW.buyer_id:=actor; NEW.seller_id:=listing.owner_id; NEW.title:=listing.title; NEW.unit_price:=listing.price; NEW.status:='pending';
   IF (SELECT count(*) FROM public.cg_orders WHERE buyer_id=actor AND created_at>=now()-interval '1 day')>=20 THEN RAISE EXCEPTION 'Limite de 20 commandes par jour.'; END IF;
 ELSE
   IF OLD.status=NEW.status THEN RETURN NEW; END IF;
   IF actor=OLD.seller_id AND ((OLD.status='pending' AND NEW.status IN ('accepted','declined')) OR (OLD.status='accepted' AND NEW.status IN ('ready','cancelled')) OR (OLD.status='ready' AND NEW.status='cancelled')) THEN NULL;
   ELSIF actor=OLD.buyer_id AND ((OLD.status='pending' AND NEW.status='cancelled') OR (OLD.status='ready' AND NEW.status='completed')) THEN NULL;
   ELSE RAISE EXCEPTION 'Transition de commande non autorisée.'; END IF;
   NEW.updated_at:=now();
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_order_guard() FROM public,anon,authenticated;
CREATE TRIGGER cg_order_guard BEFORE INSERT OR UPDATE ON public.cg_orders FOR EACH ROW EXECUTE FUNCTION public.cg_order_guard();
CREATE TABLE public.cg_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES public.cg_orders(id) ON DELETE CASCADE,
 buyer_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5), comment text NOT NULL DEFAULT '' CHECK(length(comment)<=300),
 visible boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_reviews_seller ON public.cg_reviews(seller_id,created_at DESC) WHERE visible;
ALTER TABLE public.cg_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cg_reviews FROM anon,authenticated;
GRANT SELECT(id,seller_id,rating,comment,visible,created_at) ON public.cg_reviews TO anon,authenticated;
GRANT INSERT(order_id,rating,comment) ON public.cg_reviews TO authenticated;
GRANT ALL ON public.cg_reviews TO service_role;
CREATE POLICY cg_reviews_public ON public.cg_reviews FOR SELECT TO anon,authenticated USING(visible);
CREATE POLICY cg_reviews_create ON public.cg_reviews FOR INSERT TO authenticated WITH CHECK(buyer_id=(SELECT auth.uid()) AND visible AND EXISTS(SELECT 1 FROM public.cg_orders o WHERE o.id=order_id AND o.buyer_id=(SELECT auth.uid()) AND o.seller_id=cg_reviews.seller_id AND o.status='completed'));
CREATE FUNCTION public.cg_review_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE o public.cg_orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.cg_orders WHERE id=NEW.order_id AND buyer_id=(SELECT auth.uid()) AND status='completed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Seul l’acheteur peut évaluer une commande terminée.'; END IF;
 NEW.buyer_id:=o.buyer_id; NEW.seller_id:=o.seller_id; NEW.visible:=true; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_review_guard() FROM public,anon,authenticated;
CREATE TRIGGER cg_review_guard BEFORE INSERT ON public.cg_reviews FOR EACH ROW EXECUTE FUNCTION public.cg_review_guard();
COMMIT;

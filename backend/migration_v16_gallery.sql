-- V10. Additive migration. Retains the V9 cover field and takes a private pre-change snapshot.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.cg_listings IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.cg_listings WHERE image_path IS NOT NULL AND (image_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$' OR split_part(image_path,'/',1)<>owner_id::text)) THEN
  RAISE EXCEPTION 'Des couvertures non conformes existent; migration interrompue.';
 END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS madina_release_backup;
REVOKE ALL ON SCHEMA madina_release_backup FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS madina_release_backup.gallery_v10_before (id uuid PRIMARY KEY, image_path text, updated_at timestamptz NOT NULL);
ALTER TABLE madina_release_backup.gallery_v10_before ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE madina_release_backup.gallery_v10_before FROM PUBLIC,anon,authenticated;
INSERT INTO madina_release_backup.gallery_v10_before(id,image_path,updated_at)
SELECT id,image_path,updated_at FROM public.cg_listings ON CONFLICT(id) DO NOTHING;
ALTER TABLE public.cg_listings ADD COLUMN IF NOT EXISTS image_paths text[] NOT NULL DEFAULT '{}';
UPDATE public.cg_listings SET image_paths=ARRAY[image_path] WHERE image_path IS NOT NULL AND cardinality(image_paths)=0;
CREATE OR REPLACE FUNCTION public.cg_listing_gallery_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p text;
BEGIN
  -- V9 callers write only image_path. Retain the remaining gallery when replacing the cover.
  IF TG_OP='INSERT' AND cardinality(NEW.image_paths)=0 AND NEW.image_path IS NOT NULL THEN
    NEW.image_paths := ARRAY[NEW.image_path];
  ELSIF TG_OP='UPDATE' AND NEW.image_paths IS NOT DISTINCT FROM OLD.image_paths AND NEW.image_path IS DISTINCT FROM OLD.image_path THEN
    NEW.image_paths := array_remove(array_remove(NEW.image_paths,OLD.image_path),NEW.image_path);
    IF NEW.image_path IS NOT NULL THEN
      NEW.image_paths := ARRAY[NEW.image_path] || NEW.image_paths;
      NEW.image_paths := NEW.image_paths[1:8];
    ELSE
      NEW.image_path := NEW.image_paths[1];
    END IF;
  END IF;
  IF NEW.image_paths IS NULL OR cardinality(NEW.image_paths)>8 OR (cardinality(NEW.image_paths)>0 AND (array_ndims(NEW.image_paths)<>1 OR array_lower(NEW.image_paths,1)<>1)) THEN
    RAISE EXCEPTION 'Maximum de 8 photos.' USING ERRCODE='23514';
  END IF;
  FOREACH p IN ARRAY NEW.image_paths LOOP
    IF p IS NULL OR p !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$' OR split_part(p,'/',1)<>NEW.owner_id::text THEN
      RAISE EXCEPTION 'Photo non autorisée.' USING ERRCODE='23514';
    END IF;
  END LOOP;
  IF cardinality(NEW.image_paths)<>(SELECT count(DISTINCT value) FROM unnest(NEW.image_paths) AS value) OR NEW.image_path IS DISTINCT FROM NEW.image_paths[1] THEN
    RAISE EXCEPTION 'Photos distinctes et couverture cohérente requises.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_listing_gallery_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER cg_listing_gallery_guard BEFORE INSERT OR UPDATE ON public.cg_listings
FOR EACH ROW EXECUTE FUNCTION public.cg_listing_gallery_guard();
GRANT SELECT(image_paths) ON public.cg_listings TO anon,authenticated;
GRANT INSERT(image_paths),UPDATE(image_paths) ON public.cg_listings TO authenticated;
-- Fast shop pagination and price sorting under the public predicate.
CREATE INDEX IF NOT EXISTS cg_listings_shop_public_v10 ON public.cg_listings(shop_id,created_at DESC,id DESC) WHERE status='published' AND NOT hidden;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.cg_listings WHERE image_path IS DISTINCT FROM image_paths[1]) THEN
  RAISE EXCEPTION 'Galerie incohérente: migration annulée';
 END IF;
END $$;
COMMIT;

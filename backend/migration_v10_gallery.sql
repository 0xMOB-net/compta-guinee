-- V10 RC2. Additive migration; test before deployment. Retains the V9 cover field.
BEGIN;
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
    IF p IS NULL OR p !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' OR split_part(p,'/',1)<>NEW.owner_id::text THEN
      RAISE EXCEPTION 'Photo non autorisée.' USING ERRCODE='23514';
    END IF;
  END LOOP;
  IF cardinality(NEW.image_paths)<>(SELECT count(DISTINCT value) FROM unnest(NEW.image_paths) AS value) OR NEW.image_path IS DISTINCT FROM NEW.image_paths[1] THEN
    RAISE EXCEPTION 'Photos distinctes et couverture cohérente requises.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_listing_gallery_guard() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS cg_listing_gallery_guard ON public.cg_listings;
CREATE TRIGGER cg_listing_gallery_guard BEFORE INSERT OR UPDATE ON public.cg_listings
FOR EACH ROW EXECUTE FUNCTION public.cg_listing_gallery_guard();
GRANT INSERT(image_paths),UPDATE(image_paths) ON public.cg_listings TO authenticated;
COMMIT;

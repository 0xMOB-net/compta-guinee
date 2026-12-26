-- Madina Marché V15 : migrations de performance appliquées en production le 26/12/2026.
-- Les politiques RLS restrictives de backend/hardening-v4.1.sql sont déjà actives.
-- Les tests réels ont confirmé l'isolation des annonces, messages, photos et sauvegardes.
-- N'exécuter que sur le schéma à jour ; aucune donnée métier n'est modifiée.
-- 20261226011503 v15_market_performance_indexes
begin;
create index if not exists cg_chat_blocks_blocker_idx on public.cg_chat_blocks(blocker_id);
create index if not exists cg_chat_reads_reader_idx on public.cg_chat_reads(reader_id);
create index if not exists cg_chat_reports_reporter_idx on public.cg_chat_reports(reporter_id);
create index if not exists cg_conversations_last_sender_idx on public.cg_conversations(last_sender);
create index if not exists cg_listings_shop_owner_idx on public.cg_listings(shop_id,owner_id);
create index if not exists cg_orders_listing_idx on public.cg_orders(listing_id);
create index if not exists cg_reviews_buyer_idx on public.cg_reviews(buyer_id);
create index if not exists cg_listings_public_cursor_idx on public.cg_listings(created_at desc,id desc) where status='published' and not hidden;
create index if not exists cg_listings_public_city_cursor_idx on public.cg_listings(city,created_at desc,id desc) where status='published' and not hidden;
create index if not exists cg_listings_public_category_cursor_idx on public.cg_listings(category,created_at desc,id desc) where status='published' and not hidden;
create index if not exists cg_listings_public_price_idx on public.cg_listings(price,created_at desc,id desc) where status='published' and not hidden;
create index if not exists cg_listings_public_price_desc_idx on public.cg_listings(price desc,created_at desc,id desc) where status='published' and not hidden;
create index if not exists cg_shops_visible_cursor_idx on public.cg_shops(created_at desc,id desc) where visible;
create index if not exists cg_shops_visible_city_idx on public.cg_shops(city,created_at desc,id desc) where visible;
create index if not exists cg_conversations_buyer_created_idx on public.cg_conversations(buyer_id,created_at desc);
commit;

-- 20261226011529 v15_market_search_optimization
begin;
create extension if not exists pg_trgm with schema extensions;
create index if not exists cg_listings_title_trgm_idx on public.cg_listings using gin (title extensions.gin_trgm_ops) where status='published' and not hidden;
create index if not exists cg_listings_description_trgm_idx on public.cg_listings using gin (description extensions.gin_trgm_ops) where status='published' and not hidden;
create index if not exists cg_listings_district_trgm_idx on public.cg_listings using gin (district extensions.gin_trgm_ops) where status='published' and not hidden;
create index if not exists cg_listings_city_trgm_idx on public.cg_listings using gin (city extensions.gin_trgm_ops) where status='published' and not hidden;
create index if not exists cg_listings_category_trgm_idx on public.cg_listings using gin (category extensions.gin_trgm_ops) where status='published' and not hidden;
create index if not exists cg_listings_seller_name_trgm_idx on public.cg_listings using gin (seller_name extensions.gin_trgm_ops) where status='published' and not hidden;
create index if not exists cg_shops_name_trgm_idx on public.cg_shops using gin (name extensions.gin_trgm_ops) where visible;
create index if not exists cg_shops_category_trgm_idx on public.cg_shops using gin (category extensions.gin_trgm_ops) where visible;
create index if not exists cg_shops_description_trgm_idx on public.cg_shops using gin (description extensions.gin_trgm_ops) where visible;
create index if not exists cg_shops_district_trgm_idx on public.cg_shops using gin (district extensions.gin_trgm_ops) where visible;
create index if not exists cg_shops_city_trgm_idx on public.cg_shops using gin (city extensions.gin_trgm_ops) where visible;
commit;

-- 20261226011640 v15_listing_limit_concurrency
begin;
create or replace function public.cg_listing_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text,9));
   if (select count(*) from public.cg_listings where owner_id=new.owner_id and created_at>=now()-interval '1 day') >= 20 then
     raise exception 'Limite de 20 annonces par jour.';
   end if;
 end if;
 new.updated_at=now();
 return new;
end $$;
revoke all on function public.cg_listing_guard() from public,anon,authenticated;
commit;

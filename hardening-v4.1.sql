-- Only accounts provisioned by cg-register can create or modify app data.
-- app_metadata is set by the server, not by the user.
create policy cg_app_shop_insert on public.cg_shops as restrictive for insert to authenticated
with check ((select auth.jwt()->'app_metadata'->>'cg_login')='username');
create policy cg_app_shop_update on public.cg_shops as restrictive for update to authenticated
using ((select auth.jwt()->'app_metadata'->>'cg_login')='username')
with check ((select auth.jwt()->'app_metadata'->>'cg_login')='username');
create policy cg_app_listing_insert on public.cg_listings as restrictive for insert to authenticated
with check ((select auth.jwt()->'app_metadata'->>'cg_login')='username');
create policy cg_app_listing_update on public.cg_listings as restrictive for update to authenticated
using ((select auth.jwt()->'app_metadata'->>'cg_login')='username')
with check ((select auth.jwt()->'app_metadata'->>'cg_login')='username');
create policy cg_app_report_insert on public.cg_reports as restrictive for insert to authenticated
with check ((select auth.jwt()->'app_metadata'->>'cg_login')='username');
create policy cg_app_backup_all on public.cg_backups as restrictive for all to authenticated
using ((select auth.jwt()->'app_metadata'->>'cg_login')='username')
with check ((select auth.jwt()->'app_metadata'->>'cg_login')='username');
-- Restrict only this app's photo bucket, preserving any future buckets' access rules.
create policy cg_app_photo_insert on storage.objects as restrictive for insert to authenticated
with check (bucket_id<>'cg-market-photos' or (select auth.jwt()->'app_metadata'->>'cg_login')='username');

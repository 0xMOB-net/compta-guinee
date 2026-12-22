-- Compta Guinée / Madina Marché, V4. Dedicated Supabase project.
create table public.cg_shops (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 name text not null check(length(btrim(name)) between 2 and 100), category text not null check(length(category)<=80),
 city text not null check(length(city) between 2 and 80), district text not null default '' check(length(district)<=100),
 description text not null default '' check(length(description)<=500),
 public_phone text not null check(public_phone ~ '^224[0-9]{9}$'),
 theme text not null default 'forest' check(theme in ('forest','ocean','terra','plum')),
 visible boolean not null default true, created_at timestamptz not null default now(), unique(owner_id), unique(id,owner_id)
);
create table public.cg_listings (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 shop_id uuid, foreign key(shop_id,owner_id) references public.cg_shops(id,owner_id) on delete cascade,
 title text not null check(length(btrim(title)) between 3 and 120),
 description text not null default '' check(length(description)<=1800),
 category text not null check(category in ('Alimentation','Mode','Électronique','Maison','Véhicules','Immobilier','Agriculture','Services','Autres')),
 kind text not null check(kind in ('vente','location','service')), condition text not null check(condition in ('neuf','occasion','non_applicable')),
 price bigint not null check(price>=0 and price<=1000000000000),
 price_unit text not null default '' check(length(price_unit)<=40),
 city text not null check(length(city) between 2 and 80), district text not null default '' check(length(district)<=100),
 seller_name text not null check(length(btrim(seller_name)) between 2 and 100),
 public_phone text not null check(public_phone ~ '^224[0-9]{9}$'),
 image_path text check(image_path is null or (image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and split_part(image_path,'/',1)=owner_id::text)),
 status text not null default 'published' check(status in ('published','draft','sold','archived')),
 hidden boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index cg_listings_public_idx on public.cg_listings(created_at desc) where status='published' and not hidden;
create index cg_listings_owner_idx on public.cg_listings(owner_id,created_at desc);
create index cg_listings_shop_idx on public.cg_listings(shop_id);
create table public.cg_reports (
 id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.cg_listings(id) on delete cascade,
 reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 reason text not null check(reason in ('fraude','interdit','trompeur','autre')),
 note text not null default '' check(length(note)<=300), created_at timestamptz not null default now(),
 unique(listing_id,reporter_id)
);
create index cg_reports_reporter_idx on public.cg_reports(reporter_id);
create table public.cg_backups (
 owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=2000000),
 version bigint not null default 1 check(version>=1), updated_at timestamptz not null default now()
);
-- Registration and recovery secrets: server only, never exposed to client roles.
create table public.cg_credentials (
 username text primary key check(username ~ '^[a-z0-9_]{5,24}$'),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 recovery_hash text not null check(recovery_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now()
);
create table public.cg_limits (
 bucket text primary key, hits int not null default 1, expires_at timestamptz not null
);
alter table public.cg_shops enable row level security;
alter table public.cg_listings enable row level security;
alter table public.cg_reports enable row level security;
alter table public.cg_backups enable row level security;
alter table public.cg_credentials enable row level security;
alter table public.cg_limits enable row level security;
revoke all on public.cg_shops,public.cg_listings,public.cg_reports,public.cg_backups,public.cg_credentials,public.cg_limits from anon, authenticated;
grant select on public.cg_shops,public.cg_listings to anon,authenticated;
grant insert (name,category,city,district,description,public_phone,theme,visible) on public.cg_shops to authenticated;
grant update (name,category,city,district,description,public_phone,theme,visible) on public.cg_shops to authenticated;
grant insert (shop_id,title,description,category,kind,condition,price,price_unit,city,district,seller_name,public_phone,image_path,status) on public.cg_listings to authenticated;
grant update (shop_id,title,description,category,kind,condition,price,price_unit,city,district,seller_name,public_phone,image_path,status) on public.cg_listings to authenticated;
grant insert (listing_id,reason,note) on public.cg_reports to authenticated;
grant select,insert,update,delete on public.cg_backups to authenticated;
grant all on public.cg_shops,public.cg_listings,public.cg_reports,public.cg_backups,public.cg_credentials,public.cg_limits to service_role;
create policy cg_shops_public on public.cg_shops for select to anon,authenticated using(visible);
create policy cg_shops_own_read on public.cg_shops for select to authenticated using(owner_id=(select auth.uid()));
create policy cg_shops_own_insert on public.cg_shops for insert to authenticated with check(owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy cg_shops_own_update on public.cg_shops for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy cg_listings_public on public.cg_listings for select to anon,authenticated using(status='published' and not hidden);
create policy cg_listings_own_read on public.cg_listings for select to authenticated using(owner_id=(select auth.uid()));
create policy cg_listings_own_insert on public.cg_listings for insert to authenticated with check(owner_id=(select auth.uid()) and not hidden and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy cg_listings_own_update on public.cg_listings for update to authenticated using(owner_id=(select auth.uid()) and not hidden) with check(owner_id=(select auth.uid()) and not hidden);
create policy cg_reports_insert on public.cg_reports for insert to authenticated with check(reporter_id=(select auth.uid()) and exists(select 1 from public.cg_listings l where l.id=listing_id and l.status='published' and not l.hidden and l.owner_id<>(select auth.uid())));
create policy cg_backup_own_select on public.cg_backups for select to authenticated using(owner_id=(select auth.uid()));
create policy cg_backup_own_insert on public.cg_backups for insert to authenticated with check(owner_id=(select auth.uid()));
create policy cg_backup_own_update on public.cg_backups for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy cg_backup_own_delete on public.cg_backups for delete to authenticated using(owner_id=(select auth.uid()));
-- Rate limits use an atomic upsert. Only trusted edge service role may call it.
create function public.cg_take_limit(p_bucket text,p_limit int,p_seconds int) returns boolean language plpgsql security invoker set search_path='' as $$
declare n int;
begin
 insert into public.cg_limits(bucket,hits,expires_at) values(p_bucket,1,now()+make_interval(secs=>p_seconds))
 on conflict(bucket) do update set hits=case when cg_limits.expires_at<=now() then 1 else cg_limits.hits+1 end,
 expires_at=case when cg_limits.expires_at<=now() then now()+make_interval(secs=>p_seconds) else cg_limits.expires_at end
 returning hits into n;
 return n<=p_limit;
end $$;
revoke all on function public.cg_take_limit(text,int,int) from public,anon,authenticated;
grant execute on function public.cg_take_limit(text,int,int) to service_role;
create function public.cg_listing_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if (select count(*) from public.cg_listings where owner_id=new.owner_id and created_at>=now()-interval '1 day') >= 20 then raise exception 'Limite de 20 annonces par jour.'; end if;
 end if;
 new.updated_at=now();
 return new;
end $$;
revoke all on function public.cg_listing_guard() from public,anon,authenticated;
create trigger cg_listing_guard before insert or update on public.cg_listings for each row execute function public.cg_listing_guard();
-- Public JPEG listing photos only. Files are publicly retrievable by URL; no private documents.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('cg-market-photos','cg-market-photos',true,600000,array['image/jpeg']);
create policy cg_photo_insert on storage.objects for insert to authenticated
with check(bucket_id='cg-market-photos' and (storage.foldername(name))[1]=(select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy cg_photo_owner_select on storage.objects for select to authenticated
using(bucket_id='cg-market-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy cg_photo_owner_delete on storage.objects for delete to authenticated
using(bucket_id='cg-market-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);

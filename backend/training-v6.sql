-- Madina Marché V6: training catalog and registrations.
-- Additive, free-tier compatible migration. No existing table is changed.
begin;
create schema if not exists cg_internal;
revoke all on schema cg_internal from public, anon, authenticated;

create table public.cg_trainings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 5 and 120),
  description text not null check (char_length(btrim(description)) between 10 and 2500),
  domain text not null check (domain in ('Commerce','Numérique','Agriculture','Langues','Métiers','Études','Autres')),
  format text not null check (format in ('presentiel','online','hybrid')),
  city text not null check (char_length(city) between 2 and 80),
  venue text not null default '' check (char_length(venue)<=160),
  starts_on date not null,
  starts_at time without time zone,
  duration text not null check (char_length(btrim(duration)) between 2 and 80),
  fee bigint not null check (fee between 0 and 1000000000000),
  capacity integer not null check (capacity between 1 and 500),
  organizer text not null check (char_length(btrim(organizer)) between 2 and 100),
  image_path text,
  status text not null default 'open' check (status in ('open','closed','archived')),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (image_path is null or image_path ~ ('^'||owner_id::text||'/[0-9a-f-]{36}\.jpg$'))
);
create index cg_trainings_owner_idx on public.cg_trainings(owner_id,created_at desc);
create index cg_trainings_public_idx on public.cg_trainings(starts_on,id) where status='open' and not hidden;
create index cg_trainings_public_filters_idx on public.cg_trainings(domain,city,format,starts_on) where status='open' and not hidden;

create table public.cg_training_enrollments (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.cg_trainings(id) on delete cascade,
  applicant_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  applicant_name text not null check (char_length(btrim(applicant_name)) between 2 and 100),
  phone text not null check (phone ~ '^224[0-9]{9}$'),
  note text not null default '' check (char_length(note)<=500),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  course_title text not null default '',
  course_date date not null default current_date,
  organizer text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(training_id,applicant_id)
);
create index cg_training_enrollments_applicant_idx on public.cg_training_enrollments(applicant_id,created_at desc);
create index cg_training_enrollments_status_idx on public.cg_training_enrollments(training_id,status);

create table public.cg_training_reports (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.cg_trainings(id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  created_at timestamptz not null default now(),
  unique(training_id,reporter_id)
);
create index cg_training_reports_reporter_idx on public.cg_training_reports(reporter_id);

alter table public.cg_trainings enable row level security;
alter table public.cg_training_enrollments enable row level security;
alter table public.cg_training_reports enable row level security;

-- Remove default Data API grants, then explicitly allow only intended columns/actions.
revoke all on public.cg_trainings,public.cg_training_enrollments,public.cg_training_reports from public,anon,authenticated;
grant select(id,title,description,domain,format,city,venue,starts_on,starts_at,duration,fee,capacity,organizer,image_path,status,hidden,created_at,updated_at) on public.cg_trainings to anon;
grant select on public.cg_trainings to authenticated;
grant insert(title,description,domain,format,city,venue,starts_on,starts_at,duration,fee,capacity,organizer,image_path)
  on public.cg_trainings to authenticated;
grant update(title,description,domain,format,city,venue,starts_on,starts_at,duration,fee,capacity,organizer,image_path,status)
  on public.cg_trainings to authenticated;
grant select on public.cg_training_enrollments to authenticated;
grant insert(training_id,applicant_name,phone,note) on public.cg_training_enrollments to authenticated;
grant update(status) on public.cg_training_enrollments to authenticated;
grant insert(training_id,reason) on public.cg_training_reports to authenticated;

create policy cg_training_public_read on public.cg_trainings for select to anon,authenticated
  using (not hidden and status in ('open','closed'));
create policy cg_training_owner_read on public.cg_trainings for select to authenticated
  using (owner_id=(select auth.uid()) and (select auth.jwt()->'app_metadata'->>'cg_login')='username');
create policy cg_training_owner_insert on public.cg_trainings for insert to authenticated
  with check (owner_id=(select auth.uid()) and (select auth.jwt()->'app_metadata'->>'cg_login')='username' and not hidden and status='open');
create policy cg_training_owner_update on public.cg_trainings for update to authenticated
  using (owner_id=(select auth.uid()) and (select auth.jwt()->'app_metadata'->>'cg_login')='username' and not hidden)
  with check (owner_id=(select auth.uid()) and (select auth.jwt()->'app_metadata'->>'cg_login')='username' and not hidden);

create policy cg_enrollment_read_parties on public.cg_training_enrollments for select to authenticated
  using ((select auth.jwt()->'app_metadata'->>'cg_login')='username' and
    (applicant_id=(select auth.uid()) or exists(select 1 from public.cg_trainings t where t.id=training_id and t.owner_id=(select auth.uid()))));
create policy cg_enrollment_insert_self on public.cg_training_enrollments for insert to authenticated
  with check (applicant_id=(select auth.uid()) and (select auth.jwt()->'app_metadata'->>'cg_login')='username' and status='pending');
create policy cg_enrollment_update_parties on public.cg_training_enrollments for update to authenticated
  using ((select auth.jwt()->'app_metadata'->>'cg_login')='username' and
    (applicant_id=(select auth.uid()) or exists(select 1 from public.cg_trainings t where t.id=training_id and t.owner_id=(select auth.uid()))))
  with check ((select auth.jwt()->'app_metadata'->>'cg_login')='username' and
    (applicant_id=(select auth.uid()) or exists(select 1 from public.cg_trainings t where t.id=training_id and t.owner_id=(select auth.uid()))));
create policy cg_training_report_self on public.cg_training_reports for insert to authenticated
  with check (reporter_id=(select auth.uid()) and (select auth.jwt()->'app_metadata'->>'cg_login')='username'
    and exists(select 1 from public.cg_trainings t where t.id=training_id and not t.hidden and t.status in ('open','closed')));

-- Privileged capacity check runs only as a database trigger in an unexposed schema.
-- The parent row lock serializes confirmations and capacity edits.
create function cg_internal.enrollment_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.cg_trainings%rowtype; actor uuid := auth.uid();
begin
  if actor is null or (auth.jwt()->'app_metadata'->>'cg_login') is distinct from 'username' then
    raise exception 'Compte Madina Marché requis.' using errcode='42501';
  end if;
  select * into t from public.cg_trainings where id=new.training_id for update;
  if not found then raise exception 'Formation indisponible.'; end if;
  if tg_op='INSERT' then
    if new.applicant_id<>actor or t.owner_id=actor or new.status<>'pending' or t.hidden or t.status<>'open' or t.starts_on<current_date then
      raise exception 'Inscription indisponible.' using errcode='42501';
    end if;
    if (select count(*) from public.cg_training_enrollments where training_id=t.id and status='accepted')>=t.capacity then
      raise exception 'Cette formation est complète.';
    end if;
    new.course_title:=t.title; new.course_date:=t.starts_on; new.organizer:=t.organizer;
  else
    if new.training_id<>old.training_id or new.applicant_id<>old.applicant_id or new.id<>old.id then
      raise exception 'Inscription non modifiable.' using errcode='42501';
    end if;
    if actor=old.applicant_id then
      if not (old.status in ('pending','accepted') and new.status='cancelled') then raise exception 'Transition non autorisée.' using errcode='42501'; end if;
    elsif actor=t.owner_id then
      if not (old.status='pending' and new.status in ('accepted','declined')) then raise exception 'Transition non autorisée.' using errcode='42501'; end if;
      if new.status='accepted' then
        if t.hidden or t.status='archived' or t.starts_on<current_date then raise exception 'Formation indisponible.'; end if;
        if (select count(*) from public.cg_training_enrollments where training_id=t.id and status='accepted')>=t.capacity then
          raise exception 'Toutes les places sont confirmées.';
        end if;
      end if;
    else raise exception 'Accès interdit.' using errcode='42501';
    end if;
  end if;
  new.updated_at:=now();
  return new;
end $$;
revoke all on function cg_internal.enrollment_guard() from public,anon,authenticated;
create trigger cg_enrollment_guard before insert or update on public.cg_training_enrollments
for each row execute function cg_internal.enrollment_guard();

create function cg_internal.training_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or auth.uid()<>new.owner_id or (auth.jwt()->'app_metadata'->>'cg_login') is distinct from 'username' then
    raise exception 'Compte Madina Marché requis.' using errcode='42501';
  end if;
  if tg_op='INSERT' or new.status='open' then
    if new.starts_on<current_date then raise exception 'La date doit être aujourd’hui ou ultérieure.'; end if;
  end if;
  if tg_op='UPDATE' then
    if new.capacity<>(old.capacity) and new.capacity<(select count(*) from public.cg_training_enrollments where training_id=old.id and status='accepted') then
      raise exception 'Capacité inférieure aux places confirmées.';
    end if;
    if (new.starts_on,new.starts_at,new.format,new.city,new.venue,new.fee) is distinct from (old.starts_on,old.starts_at,old.format,old.city,old.venue,old.fee) and exists(select 1 from public.cg_training_enrollments where training_id=old.id and status in ('pending','accepted')) then
      raise exception 'Date, lieu, format et prix verrouillés après une demande active.';
    end if;
  end if;
  new.updated_at:=now();
  return new;
end $$;
revoke all on function cg_internal.training_guard() from public,anon,authenticated;
create trigger cg_training_guard before insert or update of title,description,domain,format,city,venue,starts_on,starts_at,duration,fee,capacity,organizer,image_path,status
on public.cg_trainings for each row execute function cg_internal.training_guard();
commit;

-- Additive private conversation module. No anon access, no public RPC.
begin;
create schema if not exists cg_internal;
revoke all on schema cg_internal from public,anon,authenticated;
create table public.cg_conversations(
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references public.cg_listings(id) on delete cascade,
 buyer_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 seller_id uuid not null references auth.users(id) on delete cascade,
 listing_title text not null,
 seller_name text not null,
 buyer_name text not null,
 created_at timestamptz not null default now(),
 last_at timestamptz not null default now(),
 last_sender uuid references auth.users(id) on delete cascade,
 last_preview text not null default '',
 unique(listing_id,buyer_id),check(buyer_id<>seller_id)
);
create index cg_chat_buyer_idx on public.cg_conversations(buyer_id,last_at desc,id);
create index cg_chat_seller_idx on public.cg_conversations(seller_id,last_at desc,id);
create table public.cg_messages(
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.cg_conversations(id) on delete cascade,
 sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 body text not null check(length(btrim(body)) between 1 and 1000),
 created_at timestamptz not null default now()
);
create index cg_msg_conv_idx on public.cg_messages(conversation_id,created_at desc,id desc);
create index cg_msg_sender_idx on public.cg_messages(sender_id,created_at desc);
create table public.cg_chat_reads(
 conversation_id uuid not null references public.cg_conversations(id) on delete cascade,
 reader_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 read_at timestamptz not null,
 primary key(conversation_id,reader_id)
);
create table public.cg_chat_blocks(
 conversation_id uuid not null references public.cg_conversations(id) on delete cascade,
 blocker_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(conversation_id,blocker_id)
);
create table public.cg_chat_reports(
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.cg_conversations(id) on delete cascade,
 reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 reason text not null check(length(btrim(reason)) between 5 and 500),
 created_at timestamptz not null default now(),
 unique(conversation_id,reporter_id)
);
alter table public.cg_conversations enable row level security;
alter table public.cg_messages enable row level security;
alter table public.cg_chat_reads enable row level security;
alter table public.cg_chat_blocks enable row level security;
alter table public.cg_chat_reports enable row level security;
revoke all on public.cg_conversations,public.cg_messages,public.cg_chat_reads,public.cg_chat_blocks,public.cg_chat_reports from public,anon,authenticated;
grant select on public.cg_conversations,public.cg_messages,public.cg_chat_reads,public.cg_chat_blocks to authenticated;
grant insert(listing_id) on public.cg_conversations to authenticated;
grant insert(id,conversation_id,body) on public.cg_messages to authenticated;
grant insert(conversation_id,read_at),update(read_at) on public.cg_chat_reads to authenticated;
grant insert(conversation_id),delete on public.cg_chat_blocks to authenticated;
grant insert(conversation_id,reason) on public.cg_chat_reports to authenticated;
create policy cg_chat_parties on public.cg_conversations for select to authenticated using
 ((select auth.jwt()->'app_metadata'->>'cg_login')='username' and ((select auth.uid())=buyer_id or (select auth.uid())=seller_id));
create policy cg_chat_start on public.cg_conversations for insert to authenticated with check
 ((select auth.jwt()->'app_metadata'->>'cg_login')='username' and buyer_id=(select auth.uid()));
create policy cg_msg_parties on public.cg_messages for select to authenticated using
 (exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_msg_send on public.cg_messages for insert to authenticated with check
 (sender_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_read_self on public.cg_chat_reads for select to authenticated using
 (reader_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_read_insert on public.cg_chat_reads for insert to authenticated with check
 (reader_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_read_update on public.cg_chat_reads for update to authenticated using
 (reader_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id))
 with check(reader_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_block_read on public.cg_chat_blocks for select to authenticated using
 (exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_block_insert on public.cg_chat_blocks for insert to authenticated with check
 (blocker_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_block_delete on public.cg_chat_blocks for delete to authenticated using
 (blocker_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id));
create policy cg_chat_report on public.cg_chat_reports for insert to authenticated with check
 (reporter_id=(select auth.uid()) and exists(select 1 from public.cg_conversations c where c.id=conversation_id));

create function cg_internal.chat_start() returns trigger language plpgsql security definer set search_path='' as $$
declare l public.cg_listings%rowtype;
begin
 if auth.uid() is null or new.buyer_id<>auth.uid() or (auth.jwt()->'app_metadata'->>'cg_login') is distinct from 'username' then raise exception 'Compte requis.' using errcode='42501';end if;
 select * into l from public.cg_listings where id=new.listing_id and status='published' and not hidden;
 if not found or l.owner_id=auth.uid() then raise exception 'Annonce indisponible ou vous appartient.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,7));
 if (select count(*) from public.cg_conversations where buyer_id=auth.uid() and created_at>=now()-interval '1 day')>=30 then raise exception 'Limite de 30 nouvelles conversations par jour.';end if;
 new.seller_id:=l.owner_id;new.listing_title:=l.title;new.seller_name:=l.seller_name;
 new.buyer_name:=coalesce(nullif(split_part(auth.jwt()->>'email','@',1),''),'Acheteur');
 return new;
end $$;
create function cg_internal.chat_send() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.cg_conversations%rowtype;
begin
 if auth.uid() is null or new.sender_id<>auth.uid() or (auth.jwt()->'app_metadata'->>'cg_login') is distinct from 'username' then raise exception 'Compte requis.' using errcode='42501';end if;
 select * into c from public.cg_conversations where id=new.conversation_id for update;
 if not found or auth.uid() not in(c.buyer_id,c.seller_id) then raise exception 'Conversation indisponible.' using errcode='42501';end if;
 if exists(select 1 from public.cg_chat_blocks where conversation_id=c.id) then raise exception 'Conversation bloquée.';end if;
 if exists(select 1 from public.cg_listings where id=c.listing_id and hidden) then raise exception 'Annonce masquée.';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8));
 if (select count(*) from public.cg_messages where sender_id=auth.uid() and created_at>=now()-interval '1 minute')>=15 or
    (select count(*) from public.cg_messages where sender_id=auth.uid() and created_at>=now()-interval '1 day')>=300 then raise exception 'Limite de messages atteinte. Réessayez plus tard.';end if;
 new.body:=btrim(new.body);new.created_at:=clock_timestamp();
 update public.cg_conversations set last_at=new.created_at,last_sender=new.sender_id,last_preview=left(new.body,120) where id=c.id;
 return new;
end $$;
-- read_at is bounded to server time; prevents fabricated future read markers.
create function cg_internal.chat_seen() returns trigger language plpgsql set search_path='' as $$
begin
 new.read_at:=least(new.read_at,clock_timestamp());
 if tg_op='UPDATE' then new.read_at:=greatest(old.read_at,new.read_at);end if;
 return new;
end $$;
-- Serialize blocking with sending, check RLS separately on the insert.
create function cg_internal.chat_block_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.cg_conversations%rowtype;
begin
 select * into c from public.cg_conversations where id=new.conversation_id for update;
 if not found or new.blocker_id<>auth.uid() or auth.uid() not in(c.buyer_id,c.seller_id) or (auth.jwt()->'app_metadata'->>'cg_login') is distinct from 'username' then raise exception 'Accès interdit.' using errcode='42501';end if;
 return new;
end $$;
revoke all on function cg_internal.chat_start(),cg_internal.chat_send(),cg_internal.chat_seen(),cg_internal.chat_block_guard() from public,anon,authenticated;
create trigger cg_chat_start before insert on public.cg_conversations for each row execute function cg_internal.chat_start();
create trigger cg_chat_send before insert on public.cg_messages for each row execute function cg_internal.chat_send();
create trigger cg_chat_seen before insert or update on public.cg_chat_reads for each row execute function cg_internal.chat_seen();
create trigger cg_chat_block before insert on public.cg_chat_blocks for each row execute function cg_internal.chat_block_guard();
commit;

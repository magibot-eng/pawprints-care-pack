-- Additive, offline until reviewed and staged after campaign-schema.sql.
-- V1 accounts, opens, collections and boards remain intact.
alter table public.campaigns add column pack_api_version smallint not null default 1
  check (pack_api_version in (1,2));

create or replace function private.freeze_campaign() returns trigger
language plpgsql set search_path = '' as $$
declare total integer; declare unique_cases integer;
begin
  if tg_op <> 'INSERT' and old.published then raise exception 'Published campaigns are immutable'; end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.published then
    select count(*), count(distinct source_case_id) into total,unique_cases
    from public.campaign_cards where campaign_id=new.id;
    if new.pack_api_version=1 and total<>5 then raise exception 'Publish requires exactly five pinned cards'; end if;
    if new.pack_api_version=2 and (total<5 or total>200 or unique_cases<>total) then
      raise exception 'Publish V2 with 5 to 200 distinct source cases';
    end if;
    if exists (select 1 from public.campaign_cards where campaign_id=new.id
       and 'https://' || split_part(source_url,'/',3)<>new.source_origin) then
      raise exception 'Published card sources must match the campaign approved origin';
    end if;
  end if;
  return new;
end $$;

create function private.reject_v1_open_v2() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.campaigns where id=new.campaign_id and pack_api_version=2) then
    raise exception 'This edition uses sealed packs';
  end if;
  return new;
end $$;
create trigger reject_v1_open_v2 before insert on public.pack_openings
  for each row execute function private.reject_v1_open_v2();

create table public.pack_orders_v2 (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.profiles(id),
  campaign_id uuid not null references public.campaigns(id),
  request_id uuid not null,
  quantity smallint not null check (quantity between 1 and 12),
  demo_total_cents integer generated always as (quantity::integer * 500) stored,
  created_at timestamptz not null default now(),
  unique(owner_id,request_id),
  unique(id,owner_id,campaign_id)
);
alter table public.pack_orders_v2 enable row level security;
revoke all on public.pack_orders_v2 from public, anon, authenticated;
grant select on public.pack_orders_v2 to authenticated;
create policy own_orders_v2 on public.pack_orders_v2 for select to authenticated using(owner_id=(select auth.uid()));
create index pack_orders_v2_owner_edition on public.pack_orders_v2(owner_id,campaign_id);

create table public.sealed_packs_v2 (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  owner_id text not null,
  campaign_id uuid not null,
  order_position smallint not null check(order_position between 1 and 12),
  revealed_count smallint not null default 0 check(revealed_count between 0 and 5),
  unique(order_id,order_position),
  unique(id,owner_id,campaign_id),
  foreign key(order_id,owner_id,campaign_id) references public.pack_orders_v2(id,owner_id,campaign_id)
);
alter table public.sealed_packs_v2 enable row level security;
revoke all on public.sealed_packs_v2 from public, anon, authenticated;
grant select on public.sealed_packs_v2 to authenticated;
create policy own_packs_v2 on public.sealed_packs_v2 for select to authenticated using(owner_id=(select auth.uid()));
create index sealed_packs_v2_owner_edition on public.sealed_packs_v2(owner_id,campaign_id);

-- No outcome (or future positions) is visible before its reveal RPC.
create table private.pack_draws_v2 (
  pack_id uuid not null,
  owner_id text not null,
  campaign_id uuid not null,
  card_id uuid not null,
  position smallint not null check(position between 1 and 5),
  revealed_at timestamptz,
  granted_points integer not null default 0 check(granted_points between 0 and 100),
  primary key(pack_id,position),
  unique(pack_id,owner_id,campaign_id,card_id),
  foreign key(pack_id,owner_id,campaign_id) references public.sealed_packs_v2(id,owner_id,campaign_id),
  foreign key(campaign_id,card_id) references public.campaign_cards(campaign_id,card_id)
);
revoke all on private.pack_draws_v2 from public, anon, authenticated;

create table public.collection_cards_v2 (
  owner_id text not null references public.profiles(id),
  campaign_id uuid not null,
  card_id uuid not null,
  first_pack_id uuid not null,
  first_acquired_at timestamptz not null,
  points integer not null check(points between 0 and 100),
  primary key(owner_id,campaign_id,card_id),
  foreign key(first_pack_id,owner_id,campaign_id,card_id)
    references private.pack_draws_v2(pack_id,owner_id,campaign_id,card_id)
);
alter table public.collection_cards_v2 enable row level security;
revoke all on public.collection_cards_v2 from public, anon, authenticated;
grant select on public.collection_cards_v2 to authenticated;
create policy own_collection_v2 on public.collection_cards_v2 for select to authenticated using(owner_id=(select auth.uid()));

create or replace function private.refresh_standings(p_owner text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles%rowtype; declare entry uuid;
begin
  select * into strict p from public.profiles where id=p_owner for update;
  select public_entry_id into entry from private.leaderboard_ids where owner_id=p_owner;
  if not p.leaderboard_opt_in then
    delete from public.campaign_standings where public_entry_id=entry;
    return;
  end if;
  if entry is null then
    insert into private.leaderboard_ids(owner_id) values(p_owner) returning public_entry_id into entry;
  end if;
  insert into public.campaign_standings(campaign_id,public_entry_id,pseudonym,score)
    select t.campaign_id,entry,p.display_name,sum(t.points)::integer
    from (
      select campaign_id,points from public.point_events where owner_id=p_owner
      union all
      select campaign_id,points from public.collection_cards_v2 where owner_id=p_owner and points>0
    ) t group by t.campaign_id
    on conflict (campaign_id,public_entry_id)
      do update set pseudonym=excluded.pseudonym,score=excluded.score;
end $$;
revoke execute on function private.refresh_standings(text) from public, anon, authenticated;

create function public.place_demo_pack_order_v2(p_campaign_id uuid,p_quantity integer,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid text:=auth.uid(); declare edition public.campaigns%rowtype; declare placed public.pack_orders_v2%rowtype;
declare pack uuid; declare packs jsonb; declare now_at timestamptz;
begin
  if uid is null then raise exception using errcode='42501', message='Sign in to place an order'; end if;
  if p_campaign_id is null or p_request_id is null or p_quantity is null or p_quantity not between 1 and 12 then
    raise exception using errcode='22023', message='Campaign, request ID, and a quantity from 1 to 12 are required';
  end if;
  perform 1 from public.profiles where id=uid for update;
  if not found then raise exception 'Create a profile first'; end if;
  select * into placed from public.pack_orders_v2 where owner_id=uid and request_id=p_request_id;
  if found then
    if placed.quantity<>p_quantity or placed.campaign_id<>p_campaign_id then
      raise exception using errcode='22023', message='This request ID already belongs to a different order';
    end if;
  else
    select * into edition from public.campaigns where id=p_campaign_id and published and pack_api_version=2 for share;
    now_at:=clock_timestamp();
    if not found or now_at<edition.starts_at or now_at>=edition.ends_at then raise exception 'Pack orders are closed'; end if;
    if coalesce((select sum(quantity) from public.pack_orders_v2 where owner_id=uid and campaign_id=p_campaign_id),0)+p_quantity>60 then
      raise exception 'This account reached the edition limit of 60 demo packs';
    end if;
    insert into public.pack_orders_v2(owner_id,campaign_id,request_id,quantity)
      values(uid,p_campaign_id,p_request_id,p_quantity) returning * into placed;
    for i in 1..p_quantity loop
      insert into public.sealed_packs_v2(order_id,owner_id,campaign_id,order_position)
        values(placed.id,uid,p_campaign_id,i) returning id into pack;
      insert into private.pack_draws_v2(pack_id,owner_id,campaign_id,card_id,position)
        select pack,uid,p_campaign_id,d.card_id,row_number() over(order by d.shuffle,d.card_id)::smallint
        from (select card_id,random() as shuffle from public.campaign_cards where campaign_id=p_campaign_id
              order by shuffle,card_id limit 5) d;
    end loop;
  end if;
  select jsonb_agg(id order by order_position) into packs from public.sealed_packs_v2 where order_id=placed.id;
  return jsonb_build_object('order_id',placed.id,'campaign_id',placed.campaign_id,
    'quantity',placed.quantity,'demo_total_cents',placed.demo_total_cents,'sealed_pack_ids',packs);
end $$;
revoke execute on function public.place_demo_pack_order_v2(uuid,integer,uuid) from public, anon, authenticated;
grant execute on function public.place_demo_pack_order_v2(uuid,integer,uuid) to authenticated;

create function public.reveal_pack_card_v2(p_pack_id uuid,p_position integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid text:=auth.uid(); declare pack public.sealed_packs_v2%rowtype; declare d private.pack_draws_v2%rowtype;
declare c public.campaign_cards%rowtype; declare edition public.campaigns%rowtype; declare now_at timestamptz;
declare score integer:=0; declare awarded integer:=0; declare was_new boolean:=false;
begin
  if uid is null then raise exception using errcode='42501', message='Sign in to reveal a card'; end if;
  if p_pack_id is null or p_position is null or p_position not between 1 and 5 then
    raise exception using errcode='22023', message='A pack ID and a position from 1 to 5 are required';
  end if;
  perform 1 from public.profiles where id=uid for update;
  if not found then raise exception 'Create a profile first'; end if;
  select * into pack from public.sealed_packs_v2 where id=p_pack_id and owner_id=uid for update;
  if not found then raise exception using errcode='42501',message='Pack not available'; end if;
  if p_position>pack.revealed_count+1 then raise exception 'Reveal the next card first'; end if;
  select * into strict d from private.pack_draws_v2 where pack_id=p_pack_id and position=p_position;
  select * into strict c from public.campaign_cards where campaign_id=d.campaign_id and card_id=d.card_id;
  if p_position=pack.revealed_count+1 then
    select * into strict edition from public.campaigns where id=d.campaign_id;
    now_at:=clock_timestamp();
    if edition.published and now_at>=edition.starts_at and now_at<edition.ends_at then score:=edition.first_card_points; end if;
    insert into public.collection_cards_v2(owner_id,campaign_id,card_id,first_pack_id,first_acquired_at,points)
      values(uid,d.campaign_id,d.card_id,p_pack_id,now_at,score) on conflict do nothing returning points into awarded;
    was_new:=found;
    awarded:=coalesce(awarded,0);
    update private.pack_draws_v2 set revealed_at=now_at,granted_points=awarded
      where pack_id=p_pack_id and position=p_position;
    update public.sealed_packs_v2 set revealed_count=p_position where id=p_pack_id;
    pack.revealed_count:=p_position;
    if awarded>0 then perform private.refresh_standings(uid); end if;
  end if;
  return jsonb_build_object('pack_id',p_pack_id,'position',p_position,'revealed_count',pack.revealed_count,
    'new_collection_card',was_new,'points_awarded_this_call',awarded,
    'card_earned_points',case when d.revealed_at is null then awarded else d.granted_points end,
    'card',jsonb_build_object('id',c.card_id,'source_case_id',c.source_case_id,'pet_name',c.pet_name,
      'approved_story',c.approved_story,'source_url',c.source_url,'finish',c.finish,'position',p_position));
end $$;
revoke execute on function public.reveal_pack_card_v2(uuid,integer) from public, anon, authenticated;
grant execute on function public.reveal_pack_card_v2(uuid,integer) to authenticated;

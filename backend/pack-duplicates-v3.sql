-- Append-only V3: five independent draws WITH replacement, retaining the
-- deployed V2 RPC names and preserving preexisting sealed and revealed slots.
-- Apply after pack-editions-v2.sql. No payment processing or allocation occurs.

alter table public.collection_cards_v2 add column first_pack_position smallint;

-- V2 guarantees exactly one matched historical position for each collection row.
update public.collection_cards_v2 c
set first_pack_position=d.position
from private.pack_draws_v2 d
where d.pack_id=c.first_pack_id and d.owner_id=c.owner_id
  and d.campaign_id=c.campaign_id and d.card_id=c.card_id;

alter table public.collection_cards_v2
  alter column first_pack_position set not null,
  add constraint collection_v3_position_range check(first_pack_position between 1 and 5);

-- Retarget historical ownership provenance before removing the old identity
-- that prohibited repeated cards. The slot remains the deck's primary key.
alter table private.pack_draws_v2
  add constraint pack_draw_v3_provenance unique(pack_id,owner_id,campaign_id,card_id,position);
alter table public.collection_cards_v2 add constraint collection_v3_provenance_fk
  foreign key(first_pack_id,owner_id,campaign_id,card_id,first_pack_position)
  references private.pack_draws_v2(pack_id,owner_id,campaign_id,card_id,position);

do $$
declare old_fk text;
begin
  select conname into strict old_fk
  from pg_catalog.pg_constraint
  where conrelid='public.collection_cards_v2'::regclass
    and confrelid='private.pack_draws_v2'::regclass and contype='f'
    and pg_catalog.array_length(conkey,1)=4;
  execute pg_catalog.format('alter table public.collection_cards_v2 drop constraint %I',old_fk);
end $$;
alter table private.pack_draws_v2 drop constraint pack_draws_v2_pack_id_owner_id_campaign_id_card_id_key;

create or replace function public.place_demo_pack_order_v2(p_campaign_id uuid,p_quantity integer,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid text:=auth.uid(); declare edition public.campaigns%rowtype; declare placed public.pack_orders_v2%rowtype;
declare draw_ids uuid[]; declare card_count integer;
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
    select array_agg(card_id order by card_id),count(*)::integer into draw_ids,card_count
      from public.campaign_cards where campaign_id=p_campaign_id;
    if card_count<>9 then raise exception 'The published edition must contain nine cards'; end if;
    insert into public.pack_orders_v2(owner_id,campaign_id,request_id,quantity)
      values(uid,p_campaign_id,p_request_id,p_quantity) returning * into placed;
    for i in 1..p_quantity loop
      insert into public.sealed_packs_v2(order_id,owner_id,campaign_id,order_position)
        values(placed.id,uid,p_campaign_id,i) returning id into pack;
      insert into private.pack_draws_v2(pack_id,owner_id,campaign_id,card_id,position)
        select pack,uid,p_campaign_id,draw_ids[1+floor(random()*card_count)::integer],position::smallint
        from pg_catalog.generate_series(1,5) as slots(position);
    end loop;
  end if;
  select jsonb_agg(id order by order_position) into packs from public.sealed_packs_v2 where order_id=placed.id;
  return jsonb_build_object('order_id',placed.id,'campaign_id',placed.campaign_id,
    'quantity',placed.quantity,'demo_total_cents',placed.demo_total_cents,'sealed_pack_ids',packs);
end $$;
create or replace function public.reveal_pack_card_v2(p_pack_id uuid,p_position integer) returns jsonb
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
    insert into public.collection_cards_v2(owner_id,campaign_id,card_id,first_pack_id,first_pack_position,first_acquired_at,points)
      values(uid,d.campaign_id,d.card_id,p_pack_id,p_position,now_at,score) on conflict do nothing returning points into awarded;
    was_new:=found;
    awarded:=coalesce(awarded,0);
    update private.pack_draws_v2 set revealed_at=now_at,granted_points=awarded
      where pack_id=p_pack_id and position=p_position;
    update public.sealed_packs_v2 set revealed_count=p_position where id=p_pack_id;
    pack.revealed_count:=p_position;
    if awarded>0 then perform private.refresh_standings(uid); end if;
  end if;
  return jsonb_build_object('pack_id',p_pack_id,'position',p_position,'revealed_count',pack.revealed_count,
    'demo_share_cents',100, -- illustrative one fifth of a C$5 pack; no funds move
    'new_collection_card',was_new,'points_awarded_this_call',awarded,
    'card_earned_points',case when d.revealed_at is null then awarded else d.granted_points end,
    'card',jsonb_build_object('id',c.card_id,'source_case_id',c.source_case_id,'pet_name',c.pet_name,
      'approved_story',c.approved_story,'source_url',c.source_url,'finish',c.finish,'position',p_position));
end $$;

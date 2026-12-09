-- Append-only V4: align V2+ order issuance with the existing published
-- roster invariant (five to 200 distinct source cases). No DDL, rewrites or
-- reveal/score changes. Existing sealed packs always retain their frozen slots.
-- Function identity/signature and V3 grants remain unchanged.

create or replace function public.place_demo_pack_order_v2(p_campaign_id uuid,p_quantity integer,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid text:=auth.uid(); declare edition public.campaigns%rowtype; declare placed public.pack_orders_v2%rowtype;
declare draw_ids uuid[]; declare card_count integer; declare case_count integer;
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
    select array_agg(card_id order by card_id),count(*)::integer,count(distinct source_case_id)::integer
      into draw_ids,card_count,case_count
      from public.campaign_cards where campaign_id=p_campaign_id;
    if card_count<5 or card_count>200 or case_count<>card_count then
      raise exception 'Order requires 5 to 200 validated distinct source cases';
    end if;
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

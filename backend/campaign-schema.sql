-- Staged migration for Amplify Gen 3, deliberately not in active migrations/.
-- PostgreSQL / Amplify Gen 3. auth.uid() returns text.
-- Trusted server runs writes after session validation, never an anonymous browser.

create table public.profiles (
  id text primary key default auth.uid(),
  display_name text not null check (length(display_name) between 1 and 32),
  leaderboard_opt_in boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
grant insert (id, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy profiles_read_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()) and leaderboard_opt_in = false);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source_origin text not null default 'https://medical.spca.bc.ca'
    check (source_origin ~ '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z][a-z0-9-]*[a-z0-9]$'),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  published boolean not null default false,
  rule_version integer not null default 1,
  first_card_points integer not null default 10 check (first_card_points between 0 and 100),
  check (ends_at >= starts_at + interval '7 days'),
  check (ends_at <= starts_at + interval '14 days'),
  exclude using gist (tstzrange(starts_at, ends_at, '[)') with &&) where (published)
);
alter table public.campaigns enable row level security;
grant select on public.campaigns to anon, authenticated;
create policy campaigns_read_published on public.campaigns for select to anon, authenticated
  using (published);

-- Immutable published manifestations: server publishes a new campaign rather than editing.
create table public.campaign_cards (
  campaign_id uuid not null references public.campaigns(id),
  card_id uuid not null default gen_random_uuid(),
  source_case_id text not null,
  source_url text not null check (source_url ~ '^https://[^/]+/[^[:space:]#]+$'
    and length(source_url) <= 2048 and strpos(source_url, chr(92)) = 0),
  source_checked_at timestamptz not null,
  pet_name text not null,
  approved_story text check (length(approved_story) between 1 and 900),
  finish text not null default 'standard' check (finish in ('standard','foil','gold')),
  primary key (campaign_id, card_id),
  unique (campaign_id, source_case_id, finish)
);
alter table public.campaign_cards enable row level security;
grant select on public.campaign_cards to anon, authenticated;
create policy campaign_cards_read_published on public.campaign_cards for select to anon, authenticated
  using (exists (select 1 from public.campaigns c where c.id = campaign_id and c.published));

create table public.pack_openings (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.profiles(id),
  campaign_id uuid not null references public.campaigns(id),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique (owner_id, campaign_id),
  unique (owner_id, campaign_id, idempotency_key),
  unique (id, owner_id, campaign_id)
);
create index pack_openings_owner on public.pack_openings(owner_id);
alter table public.pack_openings enable row level security;
grant select on public.pack_openings to authenticated;
create policy openings_read_own on public.pack_openings for select to authenticated
  using (owner_id = (select auth.uid()));

-- One immutable opening's actual outcomes; server inserts before granting a collection.
create table public.opening_cards (
  opening_id uuid not null,
  owner_id text not null,
  campaign_id uuid not null,
  card_id uuid not null,
  position integer not null check (position between 1 and 5),
  primary key (opening_id, position),
  unique (opening_id, owner_id, campaign_id, card_id),
  foreign key (opening_id, owner_id, campaign_id)
    references public.pack_openings(id, owner_id, campaign_id),
  foreign key (campaign_id, card_id) references public.campaign_cards(campaign_id, card_id)
);
create index opening_cards_owner on public.opening_cards(owner_id);
alter table public.opening_cards enable row level security;
grant select on public.opening_cards to authenticated;
create policy opening_cards_read_own on public.opening_cards for select to authenticated
  using (owner_id = (select auth.uid()));

create table public.collection_cards (
  owner_id text not null references public.profiles(id),
  campaign_id uuid not null,
  card_id uuid not null,
  first_opening_id uuid not null,
  first_acquired_at timestamptz not null default now(),
  primary key (owner_id, campaign_id, card_id),
  foreign key (first_opening_id, owner_id, campaign_id, card_id)
    references public.opening_cards(opening_id, owner_id, campaign_id, card_id)
);
alter table public.collection_cards enable row level security;
grant select on public.collection_cards to authenticated;
create policy collection_read_own on public.collection_cards for select to authenticated
  using (owner_id = (select auth.uid()));

create table public.point_events (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  campaign_id uuid not null,
  card_id uuid not null,
  opening_id uuid not null,
  event_type text not null default 'unique_card' check (event_type = 'unique_card'),
  rule_version integer not null,
  points integer not null,
  created_at timestamptz not null default now(),
  unique (owner_id, campaign_id, card_id, event_type),
  foreign key (opening_id, owner_id, campaign_id, card_id)
    references public.opening_cards(opening_id, owner_id, campaign_id, card_id)
);
create index point_events_owner on public.point_events(owner_id);
alter table public.point_events enable row level security;
grant select on public.point_events to authenticated;
create policy points_read_own on public.point_events for select to authenticated
  using (owner_id = (select auth.uid()));

-- Minimal expressly public projection, not a view exposing private auth identifiers.
-- Trusted transaction maintains/removes it when consent or points change.
create table public.campaign_standings (
  campaign_id uuid not null references public.campaigns(id),
  public_entry_id uuid not null default gen_random_uuid(),
  pseudonym text not null check (length(pseudonym) between 1 and 32),
  score integer not null check (score >= 0),
  primary key (campaign_id, public_entry_id)
);
alter table public.campaign_standings enable row level security;
grant select on public.campaign_standings to anon, authenticated;
create policy standings_published on public.campaign_standings for select to anon, authenticated
  using (exists (select 1 from public.campaigns c where c.id = campaign_id and c.published));

create schema private;
-- Regular security-invoker triggers, never a browser-callable points function.
create function private.enforce_opening_window() returns trigger
language plpgsql set search_path = '' as $$
declare campaign_row public.campaigns%rowtype;
begin
  select * into strict campaign_row from public.campaigns where id = new.campaign_id for share;
  if not campaign_row.published or statement_timestamp() < campaign_row.starts_at or statement_timestamp() >= campaign_row.ends_at then
    raise exception 'Campaign is not open';
  end if;
  new.created_at := statement_timestamp();
  return new;
end $$;
create trigger opening_window before insert on public.pack_openings
  for each row execute function private.enforce_opening_window();

create function private.determine_points() returns trigger
language plpgsql set search_path = '' as $$
declare campaign_row public.campaigns%rowtype;
begin
  select * into strict campaign_row from public.campaigns where id = new.campaign_id for share;
  -- The same transaction issues the opening and awards points while it is open.
  if not campaign_row.published or statement_timestamp() < campaign_row.starts_at or statement_timestamp() >= campaign_row.ends_at then
    raise exception 'Campaign is not open';
  end if;
  new.points := campaign_row.first_card_points;
  new.rule_version := campaign_row.rule_version;
  new.created_at := statement_timestamp();
  return new;
end $$;
create trigger points_fixed_rules before insert on public.point_events
  for each row execute function private.determine_points();

-- Eligibility and card membership cannot change once a campaign is published.
create function private.freeze_campaign() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    if old.published then raise exception 'Published campaigns are immutable'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.published and (select count(*) from public.campaign_cards where campaign_id = new.id) <> 5 then
    raise exception 'Publish requires exactly five pinned cards';
  end if;
  if new.published and exists (select 1 from public.campaign_cards where campaign_id = new.id
      and 'https://' || split_part(source_url,'/',3) <> new.source_origin) then
    raise exception 'Published card sources must match the campaign approved origin';
  end if;
  return new;
end $$;
create trigger freeze_campaign before insert or update or delete on public.campaigns
  for each row execute function private.freeze_campaign();

create function private.freeze_cards() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    perform 1 from public.campaigns where id = old.campaign_id for update;
    if exists (select 1 from public.campaigns where id = old.campaign_id and published) then
      raise exception 'Published cards are immutable';
    end if;
  end if;
  if tg_op <> 'DELETE' then
    perform 1 from public.campaigns where id = new.campaign_id for update;
    if not exists (select 1 from public.campaigns where id = new.campaign_id
                   and source_origin = 'https://' || split_part(new.source_url,'/',3)) then
      raise exception 'Card source must match the campaign approved origin';
    end if;
    if exists (select 1 from public.campaigns where id = new.campaign_id and published) then
      raise exception 'Published cards are immutable';
    end if;
    return new;
  end if;
  return old;
end $$;
create trigger freeze_cards before insert or update or delete on public.campaign_cards
  for each row execute function private.freeze_cards();

create table private.leaderboard_ids (
  owner_id text primary key references public.profiles(id),
  public_entry_id uuid not null unique default gen_random_uuid()
);
revoke all on schema private from public, anon, authenticated;

-- Only called by our narrowly scoped definer functions/trigger. The public
-- projection exposes a pseudonym and score, not its underlying account ID.
create function private.refresh_standings(p_owner text) returns void
language plpgsql set search_path = '' as $$
declare p public.profiles%rowtype;
declare entry uuid;
begin
  select * into strict p from public.profiles where id = p_owner for update;
  select public_entry_id into entry from private.leaderboard_ids where owner_id = p_owner;
  if not p.leaderboard_opt_in then
    delete from public.campaign_standings where public_entry_id = entry;
    return;
  end if;
  if entry is null then
    insert into private.leaderboard_ids(owner_id) values(p_owner)
      returning public_entry_id into entry;
  end if;
  insert into public.campaign_standings(campaign_id, public_entry_id, pseudonym, score)
    select campaign_id, entry, p.display_name, sum(points)::integer
    from public.point_events where owner_id = p_owner group by campaign_id
  on conflict (campaign_id, public_entry_id)
  do update set pseudonym = excluded.pseudonym, score = excluded.score;
end $$;
revoke execute on function private.refresh_standings(text) from public;

create function private.refresh_pseudonym() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_standings(new.id);
  return new;
end $$;
revoke execute on function private.refresh_pseudonym() from public;
create trigger refresh_pseudonym after update of display_name on public.profiles
  for each row when (old.display_name is distinct from new.display_name)
  execute function private.refresh_pseudonym();

create function public.set_leaderboard_consent(p_opt_in boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner text := auth.uid();
begin
  if owner is null or p_opt_in is null then
    raise exception using errcode = '42501', message = 'Authentication and a consent decision are required';
  end if;
  update public.profiles set leaderboard_opt_in = p_opt_in where id = owner;
  if not found then raise exception 'Create a profile first'; end if;
  perform private.refresh_standings(owner);
  return p_opt_in;
end $$;
revoke execute on function public.set_leaderboard_consent(boolean) from public, anon, authenticated;
grant execute on function public.set_leaderboard_consent(boolean) to authenticated;

-- Public RPC boundary (PostgREST). The database derives identity, checks the
-- window, chooses outcomes solely from the campaign's five immutable cards,
-- grants records and points in one transaction, and returns only this opening.
create function public.open_campaign_pack(p_campaign_id uuid, p_idempotency_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner text := auth.uid();
declare opened uuid;
declare payload jsonb;
declare awarded integer;
declare first_issue boolean := false;
declare campaign_row public.campaigns%rowtype;
begin
  if owner is null then
    raise exception using errcode = '42501', message = 'Sign in to save a pack';
  end if;
  if p_campaign_id is null or p_idempotency_key is null then raise exception 'Campaign and request IDs are required'; end if;
  -- Lock this owner to serialize concurrent opens, points and consent.
  perform 1 from public.profiles where id = owner for update;
  if not found then raise exception 'Create a profile first'; end if;

  select id into opened from public.pack_openings
    where owner_id = owner and campaign_id = p_campaign_id and idempotency_key = p_idempotency_key;
  if opened is null then
    select * into campaign_row from public.campaigns where id = p_campaign_id and published for share;
    if not found or statement_timestamp() < campaign_row.starts_at or statement_timestamp() >= campaign_row.ends_at then
      raise exception 'Campaign is not open';
    end if;
    -- One earned pack per user/campaign, even when the client changes its UUID.
    select id into opened from public.pack_openings where owner_id = owner and campaign_id = p_campaign_id;
    if opened is null then
      insert into public.pack_openings(owner_id,campaign_id,idempotency_key)
        values(owner,p_campaign_id,p_idempotency_key) returning id into opened;
      first_issue := true;
      insert into public.opening_cards(opening_id,owner_id,campaign_id,card_id,position)
        select opened,owner,p_campaign_id,card_id,row_number() over(order by finish,source_case_id,card_id)::integer
        from public.campaign_cards where campaign_id = p_campaign_id;
      insert into public.collection_cards(owner_id,campaign_id,card_id,first_opening_id)
        select owner,p_campaign_id,card_id,opened from public.opening_cards where opening_id = opened
        on conflict do nothing;
      insert into public.point_events(owner_id,campaign_id,card_id,opening_id,rule_version,points)
        select owner,p_campaign_id,card_id,opened,0,0 from public.opening_cards where opening_id = opened
        on conflict do nothing;
      perform private.refresh_standings(owner);
    end if;
  end if;
  select coalesce(sum(points),0)::integer into awarded from public.point_events where opening_id = opened;
  select jsonb_agg(jsonb_build_object('id', c.card_id,'source_case_id',c.source_case_id,
      'pet_name',c.pet_name,'approved_story',c.approved_story,'source_url',c.source_url,'finish',c.finish,'position',o.position)
      order by o.position) into payload
  from public.opening_cards o join public.campaign_cards c
    on c.campaign_id = o.campaign_id and c.card_id = o.card_id
  where o.opening_id = opened;
  return jsonb_build_object('opening_id',opened,'campaign_id',p_campaign_id,'cards',payload,'new_points',awarded,
    'points_awarded_this_call',case when first_issue then awarded else 0 end);
end $$;
revoke execute on function public.open_campaign_pack(uuid,uuid) from public, anon, authenticated;
grant execute on function public.open_campaign_pack(uuid,uuid) to authenticated;

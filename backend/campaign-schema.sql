-- DESIGN SKETCH ONLY. NOT EXECUTED OR INCLUDED IN ACTIVE AMPLIFY MIGRATIONS.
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
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  published boolean not null default false,
  rule_version integer not null default 1,
  first_card_points integer not null default 10 check (first_card_points between 0 and 100),
  check (ends_at >= starts_at + interval '7 days'),
  check (ends_at <= starts_at + interval '14 days')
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
  source_url text not null check (source_url ~ '^https://medical[.]spca[.]bc[.]ca/animal/[0-9]+/$'),
  source_checked_at timestamptz not null,
  pet_name text not null,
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
  tie_break_at timestamptz not null,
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
declare c public.campaigns%rowtype;
begin
  select * into strict c from public.campaigns where id = new.campaign_id for share;
  if not c.published or statement_timestamp() < c.starts_at or statement_timestamp() >= c.ends_at then
    raise exception 'Campaign is not open';
  end if;
  new.created_at := statement_timestamp();
  return new;
end $$;
create trigger opening_window before insert on public.pack_openings
  for each row execute function private.enforce_opening_window();

create function private.determine_points() returns trigger
language plpgsql set search_path = '' as $$
declare c public.campaigns%rowtype;
begin
  select * into strict c from public.campaigns where id = new.campaign_id for share;
  -- The same transaction issues the opening and awards points while it is open.
  if not c.published or statement_timestamp() < c.starts_at or statement_timestamp() >= c.ends_at then
    raise exception 'Campaign is not open';
  end if;
  new.points := c.first_card_points;
  new.rule_version := c.rule_version;
  new.created_at := statement_timestamp();
  return new;
end $$;
create trigger points_fixed_rules before insert on public.point_events
  for each row execute function private.determine_points();

-- Application TODO: enforce frozen campaign/cards after publication, consent projection
-- updates, full five-card opening transaction, rate limits and account deletion semantics.
-- Validate as user A, user B and anon through the Data API, not only an admin SQL shell.

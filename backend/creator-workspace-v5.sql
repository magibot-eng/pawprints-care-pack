-- V5: one explicitly provisioned creator account. Existing editions/draws stay immutable.
create table private.creator_workspace (
 owner_id text primary key,
 source_origin text not null unique check (source_origin ~ '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z][a-z0-9]*[a-z0-9]$'),
 charity_name text not null check (length(charity_name) between 1 and 120),
 revision integer not null default 0,
 draft jsonb,
 last_edition uuid references public.campaigns(id)
);
create table private.creator_editions (
 edition uuid primary key references public.campaigns(id),
 owner_id text not null references private.creator_workspace(owner_id)
);
create table private.story_updates (
 source_url text primary key,
 owner_id text not null references private.creator_workspace(owner_id),
 note text not null,
 posted_at timestamptz not null
);
create table private.story_follows (
 owner_id text not null,
 source_url text not null,
 campaign_id uuid not null,
 card_id uuid not null,
 primary key(owner_id,source_url),
 foreign key(campaign_id,card_id) references public.campaign_cards(campaign_id,card_id)
);
create table private.story_engagement (
 campaign_id uuid not null,
 card_id uuid not null,
 kind text not null check(kind in ('view','source')),
 total bigint not null default 1,
 primary key(campaign_id,card_id,kind),
 foreign key(campaign_id,card_id) references public.campaign_cards(campaign_id,card_id)
);
revoke all on private.creator_workspace,private.creator_editions,private.story_updates,private.story_follows,private.story_engagement from public,anon,authenticated;
create function private.creator_text(t text, lim int) returns boolean language sql immutable set search_path='' as $$
 select coalesce(length(btrim(t)) between 1 and lim and t !~ '[<>[:cntrl:]]' and t !~* '(https?://|www[.]|donate[[:space:]]+now|tax[[:space:]]+receipt|guaranteed[[:space:]]+(funding|donation)|[$€£¥][[:space:]]*[0-9])'
 and translate(t, U&'\200B\200E\200F\202A\202B\202C\202D\202E\2066\2067\2068\2069\FEFF','')=t,false)
$$;
create function public.creator_workspace_get() returns jsonb language plpgsql security definer set search_path='' as $$
declare w private.creator_workspace%rowtype; metrics jsonb;
begin
 select * into w from private.creator_workspace where owner_id=auth.uid();
 if not found then return null; end if;
 select jsonb_build_object(
 'packs',coalesce((select sum(o.quantity) from public.pack_orders_v2 o where o.campaign_id=w.last_edition),0),
 'stories',coalesce((select sum(total) from private.story_engagement where campaign_id=w.last_edition and kind='view'),0),
 'sources',coalesce((select sum(total) from private.story_engagement where campaign_id=w.last_edition and kind='source'),0)) into metrics;
 return jsonb_build_object('source_origin',w.source_origin,'charity_name',w.charity_name,'revision',w.revision,'draft',w.draft,
  'edition',w.last_edition,'metrics',metrics,
  'published_cards',coalesce((select jsonb_agg(jsonb_build_object('title',c.pet_name,'url',c.source_url,'update',u.note) order by c.pet_name)
   from public.campaign_cards c left join private.story_updates u on u.source_url=c.source_url and u.owner_id=w.owner_id where c.campaign_id=w.last_edition),'[]'::jsonb));
end $$;
create function public.creator_workspace_save(p_revision integer,p_draft jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare w private.creator_workspace%rowtype;
begin
 select * into w from private.creator_workspace where owner_id=auth.uid() for update;
 if not found then raise exception using errcode='42501', message='Creator access required'; end if;
 if p_revision is distinct from w.revision then raise exception using errcode='40001', message='Draft changed in another tab. Reload your workspace.'; end if;
 if p_draft is null or jsonb_typeof(p_draft)<>'object' or length(p_draft::text)>48000
  or jsonb_typeof(p_draft->'cards') is distinct from 'array' then raise exception 'Invalid campaign draft'; end if;
 if jsonb_array_length(p_draft->'cards')>12 then raise exception 'Use up to 12 stories'; end if;
 if exists(select 1 from jsonb_array_elements(p_draft->'cards') r
   where jsonb_typeof(r)<>'object' or exists(
     select 1 from unnest(array['title','story','url','evidence','finish']) as k
     where jsonb_typeof(r->k) is distinct from 'string'
   ) or jsonb_typeof(r->'approved') is distinct from 'boolean'
   or (r ? 'retired' and jsonb_typeof(r->'retired')<>'boolean'))
 then raise exception 'Invalid campaign story fields'; end if;
 update private.creator_workspace set draft=p_draft,revision=revision+1 where owner_id=w.owner_id;
 return public.creator_workspace_get();
end $$;
create function public.creator_workspace_publish(p_revision integer) returns uuid language plpgsql security definer set search_path='' as $$
declare w private.creator_workspace%rowtype; row jsonb; c uuid; url text; tail text; cid text;
declare start_at timestamptz; end_at timestamptz; seen text[]:=array[]::text[];
begin
 select * into w from private.creator_workspace where owner_id=auth.uid() for update;
 if not found then raise exception using errcode='42501', message='Creator access required'; end if;
 if w.draft is null or p_revision is distinct from w.revision then raise exception using errcode='40001', message='Save the current draft before publishing.'; end if;
 if not private.creator_text(w.draft->>'title',120) then raise exception 'Enter a campaign title'; end if;
 if coalesce(w.draft->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:00[.]000Z$'
 or coalesce(w.draft->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:00[.]000Z$' then raise exception 'Choose a UTC start and end'; end if;
 start_at:=(w.draft->>'start')::timestamptz; end_at:=(w.draft->>'end')::timestamptz;
 if start_at<date_trunc('minute',now())-interval '5 minutes' or end_at-start_at not between interval '7 days' and interval '14 days'
 then raise exception 'Choose an upcoming seven- to fourteen-day window'; end if;
 if exists(select 1 from public.campaigns where published and tstzrange(starts_at,ends_at,'[)') && tstzrange(start_at,end_at,'[)'))
 then raise exception 'That window overlaps a published edition'; end if;
 insert into public.campaigns(title,source_origin,starts_at,ends_at,pack_api_version,first_card_points)
 values(btrim(w.draft->>'title'),w.source_origin,start_at,end_at,2,20) returning id into c;
 for row in select value from jsonb_array_elements(w.draft->'cards') loop
  if row->'approved' is distinct from 'true'::jsonb or row->'retired'='true'::jsonb then continue; end if;
  url:=row->>'url';
  tail:=substr(url,length(w.source_origin)+1);
  if url is null or length(url)>1024 or left(url,length(w.source_origin))<>w.source_origin
  or tail !~ '^(/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)+/?$'
  or tail ~* '[.](svg|png|jpe?g|gif|webp|avif|bmp|ico)/?$' then raise exception 'Use specific story links on the approved source site'; end if;
  if rtrim(tail,'/')=any(seen) then raise exception 'Each approved story must be distinct'; end if;
  seen:=array_append(seen,rtrim(tail,'/'));
  if not private.creator_text(row->>'title',120) or not private.creator_text(row->>'story',900)
  or coalesce(row->>'finish','') not in ('standard','gold','foil') then raise exception 'Check card titles, story text and finishes'; end if;
  cid:=case when w.source_origin='https://medical.spca.bc.ca' and tail ~ '^/animal/[1-9][0-9]{0,11}/$'
       then split_part(tail,'/',3) else left(encode(sha256(convert_to(url,'UTF8')),'hex'),14) end;
  insert into public.campaign_cards(campaign_id,source_case_id,source_url,source_checked_at,pet_name,approved_story,finish)
  values(c,cid,url,now(),btrim(row->>'title'),btrim(row->>'story'),row->>'finish');
 end loop;
 if cardinality(seen)<5 then raise exception 'Approve at least five different stories'; end if;
 update public.campaigns set published=true where id=c;
 insert into private.creator_editions values(c,w.owner_id);
 update private.creator_workspace set last_edition=c,revision=revision+1 where owner_id=w.owner_id;
 return c;
end $$;
create function public.creator_story_update(p_url text,p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from private.creator_editions e join public.campaign_cards c on e.edition=c.campaign_id
   where e.owner_id=auth.uid() and c.source_url=p_url) then raise exception using errcode='42501',message='This story is not yours to update'; end if;
 if not private.creator_text(p_note,900) then raise exception 'Enter a short, plain-text update'; end if;
 insert into private.story_updates values(p_url,auth.uid(),btrim(p_note),now())
  on conflict(source_url) do update set note=excluded.note,posted_at=excluded.posted_at
  where private.story_updates.owner_id=excluded.owner_id;
end $$;
create function public.paw_story_card(p_campaign uuid,p_card uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',c.pet_name,'url',c.source_url,'story',c.approved_story,'finish',c.finish,
  'update',u.note,'posted_at',u.posted_at,'following',exists(select 1 from private.story_follows f where f.owner_id=auth.uid() and f.source_url=c.source_url))
 from public.campaign_cards c join public.campaigns e on c.campaign_id=e.id
 left join private.story_updates u on u.source_url=c.source_url
 where c.campaign_id=p_campaign and c.card_id=p_card and e.published and e.starts_at<=now()
$$;
create function public.paw_story_follow(p_campaign uuid,p_card uuid,p_follow boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare link text; uid text:=auth.uid();
begin
 if uid is null or p_follow is null then raise exception using errcode='42501',message='Sign in to follow a story'; end if;
 select public.paw_story_card(p_campaign,p_card)->>'url' into link;
 if link is null then raise exception 'Story unavailable'; end if;
 if p_follow then
  insert into private.story_follows values(uid,link,p_campaign,p_card) on conflict do nothing;
 else delete from private.story_follows where owner_id=uid and source_url=link; end if;
 return p_follow;
end $$;
create function public.paw_story_following() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(public.paw_story_card(f.campaign_id,f.card_id) order by u.posted_at desc nulls last,c.pet_name),'[]'::jsonb)
 from private.story_follows f join public.campaign_cards c on (f.campaign_id,f.card_id)=(c.campaign_id,c.card_id)
 left join private.story_updates u on u.source_url=f.source_url where f.owner_id=auth.uid()
$$;
-- Internal, approximate aggregate counters: authenticated collector interactions only.
create function public.paw_story_engage(p_campaign uuid,p_card uuid,p_kind text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(p_kind,'') not in ('view','source') then return; end if;
 if not exists(select 1 from private.creator_editions where edition=p_campaign) or public.paw_story_card(p_campaign,p_card) is null then return; end if;
 insert into private.story_engagement(campaign_id,card_id,kind) values(p_campaign,p_card,p_kind)
 on conflict(campaign_id,card_id,kind) do update set total=private.story_engagement.total+1;
end $$;
revoke execute on function public.creator_workspace_get(),public.creator_workspace_save(integer,jsonb),public.creator_workspace_publish(integer),
 public.creator_story_update(text,text),public.paw_story_card(uuid,uuid),public.paw_story_follow(uuid,uuid,boolean),
 public.paw_story_following(),public.paw_story_engage(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.creator_workspace_get(),public.creator_workspace_save(integer,jsonb),public.creator_workspace_publish(integer),
 public.creator_story_update(text,text),public.paw_story_follow(uuid,uuid,boolean),public.paw_story_following(),
 public.paw_story_engage(uuid,uuid,text) to authenticated;
grant execute on function public.paw_story_card(uuid,uuid) to anon,authenticated;

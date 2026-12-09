-- Keep the newest print of each owned story in the editor, even after it leaves the current pack.
create or replace function public.creator_workspace_get() returns jsonb language plpgsql security definer set search_path='' as $$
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
  'published_cards',coalesce((
   select jsonb_agg(jsonb_build_object('title',s.pet_name,'url',s.source_url,'update',u.note,'earlier',s.campaign_id<>w.last_edition)
     order by (s.campaign_id<>w.last_edition),s.pet_name,s.source_url)
   from (
     select distinct on (c.source_url) c.pet_name,c.source_url,c.campaign_id
     from private.creator_editions ce
     join public.campaigns e on e.id=ce.edition and e.published
     join public.campaign_cards c on c.campaign_id=e.id
     where ce.owner_id=w.owner_id
     order by c.source_url,(e.id=w.last_edition) desc,e.starts_at desc,e.id
   ) s
   left join private.story_updates u on u.source_url=s.source_url and u.owner_id=w.owner_id
  ),'[]'::jsonb));
end $$;

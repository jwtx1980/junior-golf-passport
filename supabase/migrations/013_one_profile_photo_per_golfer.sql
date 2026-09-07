-- A golfer has one current profile image. Replacements update that row instead
-- of accumulating duplicate records and orphaning the previous storage object.

with ranked_profile_photos as (
  select
    id,
    row_number() over (
      partition by golfer_id
      order by created_at desc nulls last, id desc
    ) as duplicate_rank
  from public.photos
  where linked_type = 'golfer'
)
delete from public.photos
where id in (
  select id
  from ranked_profile_photos
  where duplicate_rank > 1
);

create unique index if not exists photos_one_profile_per_golfer_idx
  on public.photos (golfer_id)
  where linked_type = 'golfer';

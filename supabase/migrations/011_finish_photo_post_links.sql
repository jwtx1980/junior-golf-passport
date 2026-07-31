-- Finish legacy photo normalization after canonical posts have been created.

alter table public.photos
  drop constraint if exists photos_linked_type_check;
alter table public.photos
  add constraint photos_linked_type_check
  check (linked_type is null or linked_type in ('round', 'memory', 'achievement', 'tournament', 'golfer'));

-- Existing profile photos predate the explicit golfer link type.
update public.photos
set linked_type = 'golfer',
    visibility = 'public',
    is_approved = true
where lower(coalesce(caption, '')) = 'profile photo'
  and linked_type is null;

-- A legacy round photo follows its round into the canonical post.
update public.photos p
set post_id = r.post_id
from public.rounds r
where p.post_id is null
  and p.linked_type = 'round'
  and p.linked_id = r.id
  and r.post_id is not null;

with ranked as (
  select id, row_number() over (
    partition by post_id order by created_at, id
  ) as position
  from public.photos
  where post_id is not null
)
update public.photos p
set display_order = ranked.position - 1,
    is_cover = ranked.position = 1
from ranked
where p.id = ranked.id;

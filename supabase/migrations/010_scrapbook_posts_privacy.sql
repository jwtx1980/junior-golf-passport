-- Canonical scrapbook posts, link-only passports, share tokens, and movable stamps.
-- This migration is additive so the legacy dashboard can remain available during verification.

alter table public.golfers
  add column if not exists passport_mode text not null default 'private';

alter table public.golfers
  drop constraint if exists golfers_passport_mode_check;
alter table public.golfers
  add constraint golfers_passport_mode_check
  check (passport_mode in ('public', 'link_only', 'private'));

update public.golfers
set passport_mode = case visibility
  when 'public' then 'public'
  when 'unlisted' then 'link_only'
  else 'private'
end
where passport_mode = 'private';

-- Kara stays link-only until an owner explicitly changes this setting.
update public.golfers
set passport_mode = 'link_only', visibility = 'unlisted'
where slug = 'kara';

alter table public.memories
  add column if not exists publication_status text not null default 'draft',
  add column if not exists published_at timestamptz,
  add column if not exists legacy_source_type text,
  add column if not exists legacy_source_id uuid;

alter table public.memories
  drop constraint if exists memories_publication_status_check;
alter table public.memories
  add constraint memories_publication_status_check
  check (publication_status in ('draft', 'shared'));

alter table public.memories
  drop constraint if exists memories_legacy_source_type_check;
alter table public.memories
  add constraint memories_legacy_source_type_check
  check (legacy_source_type is null or legacy_source_type in ('round', 'tournament', 'achievement'));

create unique index if not exists memories_legacy_source_unique_idx
  on public.memories (legacy_source_type, legacy_source_id)
  where legacy_source_type is not null and legacy_source_id is not null;

update public.memories
set publication_status = 'shared',
    published_at = coalesce(published_at, updated_at, created_at)
where is_approved = true
  and visibility in ('public', 'unlisted');

-- Existing public-facing post metadata remains compatible while publication_status
-- becomes the authoritative publish switch.
create index if not exists memories_golfer_publication_idx
  on public.memories (golfer_id, publication_status, played_on desc, created_at desc);

alter table public.rounds
  add column if not exists post_id uuid references public.memories(id) on delete set null;
alter table public.tournaments
  add column if not exists post_id uuid references public.memories(id) on delete set null;
alter table public.achievements
  add column if not exists post_id uuid references public.memories(id) on delete set null;

-- Link legacy records to the closest canonical post without deleting history.
update public.rounds r
set post_id = (
  select candidate.id
  from public.memories candidate
  where candidate.golfer_id = r.golfer_id
    and candidate.course_id is not distinct from r.course_id
    and (
      candidate.played_on is not distinct from r.played_on
      or candidate.round_id = r.id
      or candidate.played_on is null
      or r.played_on is null
    )
  order by
    (candidate.round_id = r.id) desc,
    (candidate.played_on is not distinct from r.played_on) desc,
    candidate.created_at
  limit 1
)
where r.post_id is null
  and exists (
    select 1
    from public.memories candidate
    where candidate.golfer_id = r.golfer_id
      and candidate.course_id is not distinct from r.course_id
  );

update public.achievements a
set post_id = (
  select m.id
  from public.memories m
  where m.golfer_id = a.golfer_id
    and (m.round_id = a.round_id or m.course_id is not distinct from a.course_id)
    and (m.played_on is not distinct from a.achieved_on or a.achieved_on is null)
  order by (m.round_id = a.round_id) desc, m.created_at
  limit 1
)
where a.post_id is null
  and exists (
    select 1 from public.memories m
    where m.golfer_id = a.golfer_id
      and (m.round_id = a.round_id or m.course_id is not distinct from a.course_id)
  );

update public.tournaments t
set post_id = (
  select m.id
  from public.memories m
  where m.golfer_id = t.golfer_id
    and m.course_id is not distinct from t.course_id
    and (m.played_on is not distinct from t.played_on or t.played_on is null)
  order by (m.played_on is not distinct from t.played_on) desc, m.created_at
  limit 1
)
where t.post_id is null
  and exists (
    select 1 from public.memories m
    where m.golfer_id = t.golfer_id
      and m.course_id is not distinct from t.course_id
  );

-- Every retained legacy record gets exactly one canonical post. Internal source
-- identifiers support idempotent migration without entering the public response.
update public.memories
set legacy_source_type = 'round', legacy_source_id = round_id
where round_id is not null and legacy_source_id is null;

insert into public.memories (
  golfer_id, course_id, round_id, title, entry_type, played_on, story, raw_note,
  tags, publication_status, published_at, visibility, is_approved, created_by,
  legacy_source_type, legacy_source_id
)
select
  r.golfer_id,
  r.course_id,
  r.id,
  coalesce(c.name || ' round', 'Golf round'),
  'round',
  r.played_on,
  coalesce(r.story, r.notes),
  r.notes,
  array[]::text[],
  case when r.is_approved and r.visibility in ('public', 'unlisted') then 'shared' else 'draft' end,
  case when r.is_approved and r.visibility in ('public', 'unlisted') then coalesce(r.updated_at, r.created_at) end,
  case when r.is_approved and r.visibility in ('public', 'unlisted') then 'public' else 'private' end,
  r.is_approved and r.visibility in ('public', 'unlisted'),
  r.created_by,
  'round',
  r.id
from public.rounds r
left join public.courses c on c.id = r.course_id
where r.post_id is null
  and (
    r.played_on is not null
    or r.score is not null
    or r.holes is not null
    or coalesce(r.notes, '') not ilike 'Imported starter course%'
  )
on conflict do nothing;

update public.rounds r
set post_id = m.id
from public.memories m
where r.post_id is null
  and m.legacy_source_type = 'round'
  and m.legacy_source_id = r.id;

insert into public.memories (
  golfer_id, course_id, title, entry_type, played_on, story, tags,
  publication_status, published_at, visibility, is_approved, created_by,
  legacy_source_type, legacy_source_id
)
select
  t.golfer_id,
  t.course_id,
  t.event_name,
  'tournament',
  t.played_on,
  t.story,
  array['tournament']::text[],
  case when t.is_approved and t.visibility in ('public', 'unlisted') then 'shared' else 'draft' end,
  case when t.is_approved and t.visibility in ('public', 'unlisted') then coalesce(t.updated_at, t.created_at) end,
  case when t.is_approved and t.visibility in ('public', 'unlisted') then 'public' else 'private' end,
  t.is_approved and t.visibility in ('public', 'unlisted'),
  t.created_by,
  'tournament',
  t.id
from public.tournaments t
where t.post_id is null
on conflict do nothing;

update public.tournaments t
set post_id = m.id
from public.memories m
where t.post_id is null
  and m.legacy_source_type = 'tournament'
  and m.legacy_source_id = t.id;

insert into public.memories (
  golfer_id, course_id, round_id, title, entry_type, played_on, story, tags,
  publication_status, published_at, visibility, is_approved, created_by,
  legacy_source_type, legacy_source_id
)
select
  a.golfer_id,
  a.course_id,
  a.round_id,
  a.title,
  'achievement',
  a.achieved_on,
  a.story,
  array['achievement']::text[],
  case when a.is_approved and a.visibility in ('public', 'unlisted') then 'shared' else 'draft' end,
  case when a.is_approved and a.visibility in ('public', 'unlisted') then coalesce(a.updated_at, a.created_at) end,
  case when a.is_approved and a.visibility in ('public', 'unlisted') then 'public' else 'private' end,
  a.is_approved and a.visibility in ('public', 'unlisted'),
  a.created_by,
  'achievement',
  a.id
from public.achievements a
where a.post_id is null
on conflict do nothing;

update public.achievements a
set post_id = m.id
from public.memories m
where a.post_id is null
  and m.legacy_source_type = 'achievement'
  and m.legacy_source_id = a.id;

alter table public.photos
  add column if not exists post_id uuid references public.memories(id) on delete cascade,
  add column if not exists is_cover boolean not null default false,
  add column if not exists display_order integer not null default 0,
  add column if not exists width integer,
  add column if not exists height integer;

update public.photos
set post_id = linked_id
where post_id is null
  and linked_type = 'memory'
  and exists (select 1 from public.memories m where m.id = photos.linked_id);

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

create table if not exists public.memory_stamps (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.memories(id) on delete cascade,
  stamp_type text not null check (stamp_type in ('passport', 'achievement', 'custom')),
  label text not null,
  achievement_id uuid references public.achievements(id) on delete set null,
  x_percent numeric(6, 3) not null default 78 check (x_percent between 0 and 100),
  y_percent numeric(6, 3) not null default 18 check (y_percent between 0 and 100),
  scale numeric(5, 3) not null default 1 check (scale between 0.5 and 2),
  rotation numeric(6, 2) not null default -8 check (rotation between -180 and 180),
  layer_order integer not null default 0 check (layer_order between 0 and 100),
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists memory_stamps_touch_updated_at on public.memory_stamps;
create trigger memory_stamps_touch_updated_at
before update on public.memory_stamps
for each row execute function public.touch_updated_at();

create index if not exists memory_stamps_post_layer_idx
  on public.memory_stamps (post_id, layer_order, created_at);

create table if not exists public.passport_share_tokens (
  id uuid primary key default gen_random_uuid(),
  golfer_id uuid not null references public.golfers(id) on delete cascade,
  token_hash text not null unique,
  label text,
  created_by uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists passport_share_tokens_golfer_active_idx
  on public.passport_share_tokens (golfer_id, revoked_at, expires_at);

alter table public.memory_stamps enable row level security;
alter table public.passport_share_tokens enable row level security;

drop policy if exists "Members can manage assigned memory stamps" on public.memory_stamps;
create policy "Members can manage assigned memory stamps"
on public.memory_stamps for all
to authenticated
using (
  exists (
    select 1 from public.memories m
    where m.id = post_id and public.user_can_edit_golfer(m.golfer_id)
  )
)
with check (
  exists (
    select 1 from public.memories m
    where m.id = post_id and public.user_can_edit_golfer(m.golfer_id)
  )
);

drop policy if exists "Public can read shared memory stamps" on public.memory_stamps;
create policy "Public can read shared memory stamps"
on public.memory_stamps for select
to anon, authenticated
using (
  is_visible = true and exists (
    select 1
    from public.memories m
    join public.golfers g on g.id = m.golfer_id
    where m.id = post_id
      and m.publication_status = 'shared'
      and g.passport_mode = 'public'
  )
);

drop policy if exists "Members can manage passport share tokens" on public.passport_share_tokens;
create policy "Members can manage passport share tokens"
on public.passport_share_tokens for all
to authenticated
using (public.user_can_edit_golfer(golfer_id))
with check (public.user_can_edit_golfer(golfer_id));

grant select, insert, update, delete on public.memory_stamps to authenticated, service_role;
grant select, insert, update, delete on public.passport_share_tokens to authenticated, service_role;

-- Public reads are served only by the allowlisted Edge Function response model.
-- Removing direct anon table reads prevents PostgREST callers from selecting
-- private columns or bypassing tokenized link-only access.
revoke select on public.golfers from anon;
revoke select on public.courses from anon;
revoke select on public.rounds from anon;
revoke select on public.memories from anon;
revoke select on public.achievements from anon;
revoke select on public.tournaments from anon;
revoke select on public.photos from anon;
revoke select on public.goals from anon;
revoke select on public.memory_stamps from anon;

-- Seed one conservative passport stamp per existing shared post.
insert into public.memory_stamps (post_id, stamp_type, label, x_percent, y_percent, rotation)
select
  m.id,
  'passport',
  coalesce(c.state, 'Golf memory'),
  79,
  18,
  -8
from public.memories m
left join public.courses c on c.id = m.course_id
where m.publication_status = 'shared'
  and not exists (
    select 1 from public.memory_stamps s
    where s.post_id = m.id and s.stamp_type = 'passport'
  );

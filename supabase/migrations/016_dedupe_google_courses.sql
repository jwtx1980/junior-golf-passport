-- Google Place IDs identify one course across every golfer's passport. Normalize
-- legacy whitespace, merge duplicates without dropping their linked history, and
-- prevent concurrent saves from creating the same Google course more than once.
-- Place IDs are opaque identifiers, so their letter case is intentionally kept.

begin;

lock table
  public.courses,
  public.rounds,
  public.memories,
  public.achievements,
  public.tournaments
in share row exclusive mode;

update public.courses
set source_place_id = nullif(btrim(source_place_id), '')
where source_place_id is distinct from nullif(btrim(source_place_id), '');

create temporary table course_duplicate_merge_map (
  duplicate_id uuid primary key,
  canonical_id uuid not null
) on commit drop;

insert into course_duplicate_merge_map (duplicate_id, canonical_id)
with ranked_courses as (
  select
    id,
    first_value(id) over (
      partition by source_place_id
      order by
        (
          verification_source = 'google_places' and
          verification_status = 'verified'
        ) desc,
        (verification_status = 'verified') desc,
        (verification_source = 'google_places') desc,
        (
          (city is not null)::integer +
          (state is not null)::integer +
          (latitude is not null)::integer +
          (longitude is not null)::integer
        ) desc,
        created_at asc,
        id asc
    ) as canonical_id
  from public.courses
  where source_place_id is not null
)
select id, canonical_id
from ranked_courses
where id <> canonical_id;

-- Some starter data predates Place IDs. Merge one of those imported rows only
-- when its normalized name, city, and state identify exactly one remaining
-- verified Google course. Blank locations and ambiguous same-name matches are
-- intentionally left alone for human review.
insert into course_duplicate_merge_map (duplicate_id, canonical_id)
with canonical_google_courses as (
  select
    google_course.id,
    lower(regexp_replace(btrim(google_course.name), '[[:space:]]+', ' ', 'g')) as normalized_name,
    lower(regexp_replace(btrim(google_course.city), '[[:space:]]+', ' ', 'g')) as normalized_city,
    lower(regexp_replace(btrim(google_course.state), '[[:space:]]+', ' ', 'g')) as normalized_state
  from public.courses google_course
  where google_course.source_place_id is not null
    and google_course.verification_source = 'google_places'
    and google_course.verification_status = 'verified'
    and nullif(btrim(google_course.name), '') is not null
    and nullif(btrim(google_course.city), '') is not null
    and nullif(btrim(google_course.state), '') is not null
    and not exists (
      select 1
      from course_duplicate_merge_map existing_merge
      where existing_merge.duplicate_id = google_course.id
    )
), legacy_matches as (
  select
    legacy_course.id as duplicate_id,
    (array_agg(google_course.id order by google_course.id))[1] as canonical_id,
    count(*) as match_count
  from public.courses legacy_course
  join canonical_google_courses google_course
    on google_course.normalized_name =
      lower(regexp_replace(btrim(legacy_course.name), '[[:space:]]+', ' ', 'g'))
    and google_course.normalized_city =
      lower(regexp_replace(btrim(legacy_course.city), '[[:space:]]+', ' ', 'g'))
    and google_course.normalized_state =
      lower(regexp_replace(btrim(legacy_course.state), '[[:space:]]+', ' ', 'g'))
  where legacy_course.source_place_id is null
    and legacy_course.verification_source = 'imported'
    and nullif(btrim(legacy_course.name), '') is not null
    and nullif(btrim(legacy_course.city), '') is not null
    and nullif(btrim(legacy_course.state), '') is not null
  group by legacy_course.id
)
select duplicate_id, canonical_id
from legacy_matches
where match_count = 1;

-- These are every course foreign key in the schema. Repoint them before the
-- duplicate course rows are removed so no round, memory, achievement, or
-- tournament loses its course association.
update public.rounds child
set course_id = merge_map.canonical_id
from course_duplicate_merge_map merge_map
where child.course_id = merge_map.duplicate_id;

update public.memories child
set course_id = merge_map.canonical_id
from course_duplicate_merge_map merge_map
where child.course_id = merge_map.duplicate_id;

update public.achievements child
set course_id = merge_map.canonical_id
from course_duplicate_merge_map merge_map
where child.course_id = merge_map.duplicate_id;

update public.tournaments child
set course_id = merge_map.canonical_id
from course_duplicate_merge_map merge_map
where child.course_id = merge_map.duplicate_id;

delete from public.courses duplicate
using course_duplicate_merge_map merge_map
where duplicate.id = merge_map.duplicate_id;

alter table public.courses
  drop constraint if exists courses_source_place_id_normalized_check;
alter table public.courses
  add constraint courses_source_place_id_normalized_check
  check (
    source_place_id is null or
    (source_place_id <> '' and source_place_id = btrim(source_place_id))
  );

create unique index if not exists courses_source_place_id_unique_idx
  on public.courses (source_place_id)
  where source_place_id is not null;

commit;

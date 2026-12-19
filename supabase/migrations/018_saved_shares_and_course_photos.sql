-- Store a reference to the revocable grant, never a copy of the secret or content.
create table public.saved_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  passport_id uuid references public.passport_share_tokens(id) on delete cascade,
  range_id uuid references public.range_links(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(passport_id, range_id) = 1),
  unique(user_id, passport_id),
  unique(user_id, range_id)
);

-- Limit billable lookups across workers. No Google media or photo names are stored.
create table public.course_photo_usage (
  id date primary key default (now() at time zone 'utc')::date,
  requests integer not null default 1
);
alter table public.saved_shares enable row level security;
alter table public.course_photo_usage enable row level security;
revoke all on public.saved_shares, public.course_photo_usage from public, anon, authenticated;
grant select,insert,update,delete on public.saved_shares, public.course_photo_usage to service_role;
create function public.reserve_course_photo(daily_limit integer)
returns boolean language sql set search_path = '' as $$
  with reserved as (
    insert into public.course_photo_usage (requests)
    select 1 where daily_limit > 0
    on conflict (id) do update set requests = public.course_photo_usage.requests + 1
    where public.course_photo_usage.requests < daily_limit
    returning 1
  )
  select exists(select 1 from reserved)
$$;
revoke execute on function public.reserve_course_photo(integer) from public, anon, authenticated;
grant execute on function public.reserve_course_photo(integer) to service_role;

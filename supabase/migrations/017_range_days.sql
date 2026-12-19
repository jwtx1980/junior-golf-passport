-- A passport share never grants range-day access, even for a public passport.
create table public.range_days (
  id uuid primary key default gen_random_uuid(),
  golfer_id uuid not null references public.golfers(id) on delete cascade,
  source_id text not null,
  played_on date not null,
  headline text not null,
  report jsonb not null,
  media text[] not null,
  created_at timestamptz not null default now(),
  unique (golfer_id, source_id)
);

create table public.range_links (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.range_days(id) on delete cascade,
  token_hash text not null unique,
  label text not null check (length(label) between 1 and 60),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  revoked_at timestamptz
);
create index range_links_day_idx on public.range_links(day_id);

alter table public.range_days enable row level security;
alter table public.range_links enable row level security;
revoke all on public.range_days, public.range_links
  from public, anon, authenticated;
grant select, insert, update, delete on public.range_days, public.range_links
  to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('range-days', 'range-days', false, 52428800, array['image/jpeg', 'image/png', 'video/mp4']);

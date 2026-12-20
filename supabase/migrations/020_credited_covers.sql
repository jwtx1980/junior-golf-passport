-- Independent, cleared imagery only. Google Places media must never be copied here.
create table public.course_covers (
  course_id uuid primary key references public.courses(id) on delete cascade,
  storage_path text not null unique,
  credit text not null,
  source_url text not null check (source_url like 'https://%'),
  license_url text check (license_url is null or license_url like 'https://%')
);
alter table public.course_covers enable row level security;
revoke all on public.course_covers from public, anon, authenticated;
grant select, insert, update, delete on public.course_covers to service_role;

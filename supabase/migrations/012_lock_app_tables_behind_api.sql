-- Keep application data mutations behind passport-api. Authenticated browsers
-- retain Supabase Auth and Storage access, but cannot bypass API validation,
-- publication rules, or the temporary-password gate through PostgREST.

revoke select, insert, update, delete on table
  public.profiles,
  public.golfers,
  public.golfer_members,
  public.courses,
  public.rounds,
  public.memories,
  public.achievements,
  public.tournaments,
  public.photos,
  public.ai_requests,
  public.goals,
  public.memory_stamps,
  public.passport_share_tokens
from authenticated;

-- Storage policies call this security-definer helper. Keep that path available
-- to ready owners/editors/admins while denying temporary-password accounts.
create or replace function public.user_can_edit_golfer(target_golfer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.must_change_password = false
  )
  or exists (
    select 1
    from public.golfer_members gm
    join public.profiles p on p.id = gm.user_id
    where gm.golfer_id = target_golfer_id
      and gm.user_id = auth.uid()
      and gm.member_role in ('owner', 'editor')
      and p.must_change_password = false
  );
$$;

revoke execute on function public.user_can_edit_golfer(uuid) from public, anon;
grant execute on function public.user_can_edit_golfer(uuid) to authenticated, service_role;

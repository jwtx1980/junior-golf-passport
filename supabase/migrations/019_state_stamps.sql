-- Compute the first visit from the full authorized history. Editing or backdating
-- a round moves its award automatically, without adding duplicate stamp records.
create function public.passport_state_stamps(target_golfer uuid, include_private boolean)
returns table(code text, course_name text, played_on date, post_id uuid)
language sql stable security invoker set search_path = '' as $$
  with states(abbr, name) as (values
    ('AL','alabama'), ('AK','alaska'), ('AZ','arizona'), ('AR','arkansas'),
    ('CA','california'), ('CO','colorado'), ('CT','connecticut'), ('DE','delaware'),
    ('FL','florida'), ('GA','georgia'), ('HI','hawaii'), ('ID','idaho'),
    ('IL','illinois'), ('IN','indiana'), ('IA','iowa'), ('KS','kansas'),
    ('KY','kentucky'), ('LA','louisiana'), ('ME','maine'), ('MD','maryland'),
    ('MA','massachusetts'), ('MI','michigan'), ('MN','minnesota'), ('MS','mississippi'),
    ('MO','missouri'), ('MT','montana'), ('NE','nebraska'), ('NV','nevada'),
    ('NH','new hampshire'), ('NJ','new jersey'), ('NM','new mexico'), ('NY','new york'),
    ('NC','north carolina'), ('ND','north dakota'), ('OH','ohio'), ('OK','oklahoma'),
    ('OR','oregon'), ('PA','pennsylvania'), ('RI','rhode island'), ('SC','south carolina'),
    ('SD','south dakota'), ('TN','tennessee'), ('TX','texas'), ('UT','utah'),
    ('VT','vermont'), ('VA','virginia'), ('WA','washington'), ('WV','west virginia'),
    ('WI','wisconsin'), ('WY','wyoming')
  ), visits as (
    select m.id as post_id, m.course_id, m.played_on, m.created_at, m.id as visit_id
    from public.memories m
    where m.golfer_id = target_golfer and m.course_id is not null
      and (include_private or m.publication_status = 'shared')
      and m.entry_type in ('course_played','round','tournament','memory')
      and not ('Practice lesson' = any(coalesce(m.tags, '{}'::text[])))
    union all
    select r.post_id, r.course_id, r.played_on, r.created_at, r.id
    from public.rounds r
    left join public.memories m on m.id = r.post_id and m.golfer_id = r.golfer_id
    where r.golfer_id = target_golfer and r.course_id is not null
      and (r.post_id is null or m.id is not null)
      and (include_private or (r.is_approved and r.visibility in ('public','unlisted')
        and (r.post_id is null or m.publication_status = 'shared')))
  )
  select distinct on (s.abbr) s.abbr, c.name, v.played_on, v.post_id
  from visits v join public.courses c on c.id = v.course_id
  join states s on upper(btrim(c.state)) = s.abbr or lower(btrim(c.state)) = s.name
  where lower(replace(btrim(c.country),'.','')) in ('us','usa','united states','united states of america')
  order by s.abbr, v.played_on asc nulls last, (v.post_id is null), v.created_at, v.visit_id
$$;

revoke execute on function public.passport_state_stamps(uuid,boolean) from public, anon, authenticated;
grant execute on function public.passport_state_stamps(uuid,boolean) to service_role;

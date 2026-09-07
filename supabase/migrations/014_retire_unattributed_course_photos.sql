-- Course photos previously copied from Google Places did not retain the source
-- metadata needed for compliant attribution. Stop publishing those cached
-- objects and let the UI use family-owned memory photos or its local fallback.

update public.courses
set photo_url = null
where verification_source = 'google_places'
  and photo_url like '%/storage/v1/object/public/course-photos/%';

update storage.buckets
set public = false
where id = 'course-photos';

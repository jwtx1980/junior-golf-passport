-- Browser uploads are re-encoded before storage, but the bucket must also
-- enforce limits so a modified client cannot upload arbitrary or huge files.

update storage.buckets
set
  file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'passport-photos';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'luka-media',
  'luka-media',
  true,
  104857600,
  array[
    'audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg','audio/flac',
    'image/jpeg','image/png','image/webp','image/gif',
    'video/mp4','video/webm','video/quicktime','application/octet-stream'
  ]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

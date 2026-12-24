-- The media room takes pictures, videos and sounds only (and pieces of a big video, and the health check's note).
update storage.buckets
set allowed_mime_types = array['image/jpeg','image/jpg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif','video/*','audio/*','application/octet-stream','text/plain']
where id = 'luka-media';

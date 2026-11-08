-- Public read is intentional for artist media delivery.
-- Upload, listing and deletion remain server-side through the Worker service key.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('luka-media', 'luka-media', true, 104857600)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit;

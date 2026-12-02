ALTER TABLE lighter_image_scans DROP CONSTRAINT IF EXISTS lighter_image_scans_mime_check;
ALTER TABLE lighter_image_scans ADD CONSTRAINT lighter_image_scans_mime_check
  CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp'));

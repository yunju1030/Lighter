CREATE TABLE IF NOT EXISTS lighter_figma_connections (
  user_id text PRIMARY KEY REFERENCES lighter_users(id),
  figma_user_id text NOT NULL, access_token text NOT NULL, refresh_token text NOT NULL,
  expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS lighter_figma_oauth (
  state_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES lighter_users(id),
  project_id uuid NOT NULL REFERENCES lighter_projects(id), verifier text NOT NULL,
  expires timestamptz NOT NULL, pending text, claimed boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS lighter_figma_oauth_users ON lighter_figma_oauth(user_id);
ALTER TABLE lighter_image_scans ADD COLUMN IF NOT EXISTS figma_source jsonb;
CREATE TABLE IF NOT EXISTS lighter_figma_comment_attempts (
  user_id text NOT NULL REFERENCES lighter_users(id), id uuid NOT NULL,
  scan_id uuid NOT NULL REFERENCES lighter_image_scans(id), remote_id text,
  PRIMARY KEY(user_id,id)
);

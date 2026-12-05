CREATE TABLE IF NOT EXISTS lighter_figma_connections (
  user_id text PRIMARY KEY REFERENCES lighter_users(id),
  figma_user_id text NOT NULL,
  access_token text NOT NULL,
  refresh_token text NOT NULL,
  expires timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS lighter_workspace_figma_oauth (
  state_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES lighter_users(id),
  return_path text NOT NULL,
  verifier text NOT NULL,
  expires timestamptz NOT NULL,
  pending text,
  claimed boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS lighter_workspace_figma_oauth_user ON lighter_workspace_figma_oauth(user_id);

CREATE TABLE IF NOT EXISTS lighter_workspace_figma_comments (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES lighter_users(id),
  remote_id text
);

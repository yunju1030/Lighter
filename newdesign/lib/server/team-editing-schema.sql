ALTER TABLE lighter_team_projects
  ADD COLUMN IF NOT EXISTS repository_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS work_version bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lock_revision bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS editor_member_id uuid REFERENCES lighter_team_members(id),
  ADD COLUMN IF NOT EXISTS editor_token uuid,
  ADD COLUMN IF NOT EXISTS editor_claim_id uuid,
  ADD COLUMN IF NOT EXISTS editor_expires_at timestamptz;

CREATE TABLE IF NOT EXISTS lighter_team_version_blobs (
  team_id uuid NOT NULL REFERENCES lighter_team_projects(id),
  bytes_ref text NOT NULL,
  contents bytea NOT NULL,
  PRIMARY KEY (team_id, bytes_ref)
);

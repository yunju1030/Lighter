CREATE TABLE IF NOT EXISTS lighter_personal_transfers (
  user_id text NOT NULL REFERENCES lighter_users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  transfer uuid NOT NULL,
  expires_at timestamptz,
  PRIMARY KEY (user_id, project_id, transfer)
);
CREATE INDEX IF NOT EXISTS lighter_personal_transfer_expiry ON lighter_personal_transfers(expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS lighter_personal_parts (
  user_id text NOT NULL,
  project_id uuid NOT NULL,
  transfer uuid NOT NULL,
  part smallint NOT NULL CHECK (part >= 0 AND part < 96),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 2097152),
  PRIMARY KEY (user_id, project_id, transfer, part),
  FOREIGN KEY (user_id, project_id, transfer) REFERENCES lighter_personal_transfers ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS lighter_personal_projects (
  user_id text NOT NULL REFERENCES lighter_users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  transfer uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  parts smallint NOT NULL CHECK (parts BETWEEN 1 AND 96),
  name text NOT NULL,
  opened_at bigint NOT NULL,
  parent_id uuid,
  view jsonb NOT NULL,
  PRIMARY KEY (user_id, project_id),
  FOREIGN KEY (user_id, project_id, transfer) REFERENCES lighter_personal_transfers
);
CREATE INDEX IF NOT EXISTS lighter_personal_recent ON lighter_personal_projects(user_id, opened_at DESC);
ALTER TABLE lighter_personal_projects ADD COLUMN IF NOT EXISTS details jsonb;

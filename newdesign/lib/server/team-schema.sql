CREATE TABLE IF NOT EXISTS lighter_team_sessions (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS lighter_team_projects (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  archive bytea NOT NULL CHECK (octet_length(archive) BETWEEN 1 AND 20971520),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lighter_team_members (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES lighter_team_projects (id),
  session_id uuid NOT NULL REFERENCES lighter_team_sessions (id),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  UNIQUE (team_id, session_id)
);
CREATE INDEX IF NOT EXISTS lighter_team_members_session_idx ON lighter_team_members (session_id);

ALTER TABLE lighter_team_projects ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES lighter_team_projects(id);
CREATE INDEX IF NOT EXISTS lighter_team_projects_parent_idx ON lighter_team_projects(parent_id);

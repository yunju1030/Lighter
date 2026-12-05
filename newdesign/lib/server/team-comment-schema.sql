ALTER TABLE lighter_team_projects ADD COLUMN IF NOT EXISTS comment_revision bigint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS lighter_comment_threads (
  team_id uuid NOT NULL REFERENCES lighter_team_projects(id),
  id uuid NOT NULL,
  frame_id text NOT NULL,
  x double precision NOT NULL CHECK (x BETWEEN 0 AND 1000000),
  y double precision NOT NULL CHECK (y BETWEEN 0 AND 1000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  PRIMARY KEY (team_id, id)
);

CREATE TABLE IF NOT EXISTS lighter_comment_messages (
  team_id uuid NOT NULL,
  id uuid NOT NULL,
  thread_id uuid NOT NULL,
  member_id uuid NOT NULL REFERENCES lighter_team_members(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, id),
  FOREIGN KEY (team_id, thread_id) REFERENCES lighter_comment_threads(team_id, id)
);

CREATE INDEX IF NOT EXISTS lighter_comment_messages_thread_idx ON lighter_comment_messages(team_id, thread_id, created_at);

CREATE TABLE IF NOT EXISTS lighter_team_cursors (
  team_id uuid NOT NULL REFERENCES lighter_team_projects(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  member_id uuid NOT NULL REFERENCES lighter_team_members(id) ON DELETE CASCADE,
  sequence bigint NOT NULL,
  point jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, id)
);
CREATE INDEX IF NOT EXISTS lighter_team_cursors_expiry_idx ON lighter_team_cursors(updated_at);

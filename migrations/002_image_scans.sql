CREATE TABLE IF NOT EXISTS lighter_image_scans (
  id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES lighter_projects(id),
  author_id text NOT NULL REFERENCES lighter_users(id),
  content_hash text NOT NULL, model text NOT NULL, rules_hash text NOT NULL,
  name text NOT NULL, mime text NOT NULL CHECK (mime IN ('image/png','image/jpeg')),
  status text NOT NULL CHECK (status IN ('running','complete','failed')),
  findings jsonb, error text, retry_allowed boolean NOT NULL DEFAULT false,
  object_key text UNIQUE, created timestamptz NOT NULL DEFAULT now(), updated timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id,content_hash,model,rules_hash)
);
CREATE INDEX IF NOT EXISTS lighter_image_project ON lighter_image_scans(project_id, created DESC);

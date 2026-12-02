CREATE TABLE IF NOT EXISTS lighter_users (
  id text PRIMARY KEY, name text, email text
);
CREATE TABLE IF NOT EXISTS lighter_projects (
  id uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES lighter_users(id),
  name text NOT NULL, description text NOT NULL, type text NOT NULL CHECK(type IN ('개인','팀')),
  created timestamptz NOT NULL DEFAULT now(), import_key uuid, UNIQUE(owner_id,import_key)
);
CREATE TABLE IF NOT EXISTS lighter_members (
  project_id uuid REFERENCES lighter_projects(id), user_id text REFERENCES lighter_users(id),
  role text NOT NULL CHECK(role IN ('owner','editor','viewer')), PRIMARY KEY(project_id,user_id)
);
CREATE TABLE IF NOT EXISTS lighter_files (
  id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES lighter_projects(id), import_key uuid,
  uploader_id text NOT NULL REFERENCES lighter_users(id), name text NOT NULL, entry text NOT NULL,
  revision integer NOT NULL DEFAULT 0, created timestamptz NOT NULL DEFAULT now(), UNIQUE(project_id,import_key)
);
CREATE TABLE IF NOT EXISTS lighter_versions (
  file_id uuid REFERENCES lighter_files(id), revision integer, object_key text NOT NULL UNIQUE,
  author_id text NOT NULL REFERENCES lighter_users(id), created timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(file_id,revision)
);
CREATE TABLE IF NOT EXISTS lighter_inspections (
  file_id uuid PRIMARY KEY REFERENCES lighter_files(id), results jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS lighter_changes (
  file_id uuid, revision integer, applied jsonb NOT NULL, PRIMARY KEY(file_id,revision),
  FOREIGN KEY(file_id,revision) REFERENCES lighter_versions(file_id,revision)
);
CREATE TABLE IF NOT EXISTS lighter_invites (
  token_hash text PRIMARY KEY, project_id uuid NOT NULL REFERENCES lighter_projects(id),
  role text NOT NULL CHECK(role IN ('editor','viewer')), expires timestamptz NOT NULL,
  accepted_by text REFERENCES lighter_users(id)
);
CREATE TABLE IF NOT EXISTS lighter_messages (
  id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES lighter_projects(id),
  author_id text NOT NULL REFERENCES lighter_users(id), file_id uuid REFERENCES lighter_files(id),
  page text, finding text, body text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lighter_member_users ON lighter_members(user_id);
CREATE INDEX IF NOT EXISTS lighter_messages_project ON lighter_messages(project_id,created DESC);

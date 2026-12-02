CREATE TABLE IF NOT EXISTS lighter_design_versions (
 project_id uuid NOT NULL REFERENCES lighter_projects(id),
 target uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('html','figma')),
 revision integer NOT NULL,
 edits jsonb NOT NULL,
 author_id text NOT NULL REFERENCES lighter_users(id),
 created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(project_id,target,kind,revision)
);

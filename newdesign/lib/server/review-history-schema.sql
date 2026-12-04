CREATE TABLE IF NOT EXISTS lighter_review_history (
  operation_id text PRIMARY KEY,
  project_id text NOT NULL,
  review_item_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('apply', 'undo')),
  files jsonb NOT NULL CHECK (jsonb_typeof(files) = 'array'),
  summary text NOT NULL,
  actor text,
  occurred_at timestamptz NOT NULL
);

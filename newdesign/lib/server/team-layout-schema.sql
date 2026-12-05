CREATE TABLE IF NOT EXISTS lighter_team_layouts (
  team_id uuid PRIMARY KEY REFERENCES lighter_team_projects(id) ON DELETE CASCADE,
  revision bigint NOT NULL,
  positions jsonb NOT NULL
);

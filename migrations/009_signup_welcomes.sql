CREATE TABLE IF NOT EXISTS lighter_signup_welcomes (
  user_id text PRIMARY KEY REFERENCES lighter_users(id) ON DELETE CASCADE
);

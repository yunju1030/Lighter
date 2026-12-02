CREATE TABLE IF NOT EXISTS lighter_password_accounts (
  user_id text PRIMARY KEY REFERENCES lighter_users(id),
  email text NOT NULL UNIQUE,
  salt text NOT NULL,
  password_hash text NOT NULL
);

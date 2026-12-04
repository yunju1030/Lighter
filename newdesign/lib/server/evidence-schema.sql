CREATE TABLE IF NOT EXISTS source_documents (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  published_on TEXT,
  effective_from TEXT,
  version_label TEXT,
  library_file_id TEXT,
  ingestion_status TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS pattern_rules (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  display_class TEXT NOT NULL,
  "limit" TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS rule_checks (
  id TEXT PRIMARY KEY,
  rule_id TEXT NOT NULL REFERENCES pattern_rules(id),
  check_type TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES source_documents(id),
  locator TEXT NOT NULL,
  logic TEXT NOT NULL,
  required_evidence TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS case_records (
  id TEXT PRIMARY KEY,
  case_number TEXT,
  entity TEXT,
  facts TEXT NOT NULL,
  historical_basis TEXT,
  verification_note TEXT NOT NULL,
  case_type TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS case_rules (
  case_id TEXT NOT NULL REFERENCES case_records(id),
  rule_id TEXT NOT NULL REFERENCES pattern_rules(id),
  role TEXT NOT NULL,
  PRIMARY KEY (case_id, rule_id)
) STRICT;

CREATE TABLE IF NOT EXISTS case_sources (
  case_id TEXT NOT NULL REFERENCES case_records(id),
  source_id TEXT NOT NULL REFERENCES source_documents(id),
  locator TEXT NOT NULL,
  PRIMARY KEY (case_id, source_id)
) STRICT;

CREATE TABLE IF NOT EXISTS rag_chunks (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_documents(id),
  locator TEXT NOT NULL,
  rule_id TEXT REFERENCES pattern_rules(id),
  case_id TEXT REFERENCES case_records(id),
  chunk_type TEXT NOT NULL,
  text_type TEXT NOT NULL,
  search_text TEXT NOT NULL,
  keywords TEXT NOT NULL,
  embedding_status TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS rag_embeddings (
  chunk_id TEXT NOT NULL REFERENCES rag_chunks(id),
  model_id TEXT NOT NULL,
  dimensions INTEGER NOT NULL CHECK (dimensions > 0),
  embedding BLOB NOT NULL,
  PRIMARY KEY (chunk_id, model_id)
) STRICT;

CREATE INDEX IF NOT EXISTS rule_checks_rule ON rule_checks(rule_id);
CREATE INDEX IF NOT EXISTS rule_checks_source ON rule_checks(source_id);
CREATE INDEX IF NOT EXISTS case_rules_rule ON case_rules(rule_id);
CREATE INDEX IF NOT EXISTS case_sources_source ON case_sources(source_id);
CREATE INDEX IF NOT EXISTS rag_chunks_rule ON rag_chunks(rule_id);
CREATE INDEX IF NOT EXISTS rag_chunks_case ON rag_chunks(case_id);
CREATE INDEX IF NOT EXISTS rag_chunks_source ON rag_chunks(source_id);

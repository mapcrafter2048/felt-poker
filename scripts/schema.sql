CREATE TABLE IF NOT EXISTS poker_rooms (
  code text PRIMARY KEY,
  version integer NOT NULL DEFAULT 1,
  state jsonb NOT NULL
);

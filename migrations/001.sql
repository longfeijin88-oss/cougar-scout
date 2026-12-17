CREATE TABLE IF NOT EXISTS scouts (
  id text PRIMARY KEY,
  role text NOT NULL CHECK (role IN ('lead','scout','strategist')),
  salt text NOT NULL,
  digest text NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  owner text REFERENCES scouts(id) NOT NULL,
  expires timestamptz NOT NULL DEFAULT now() + interval '7 days'
);
CREATE TABLE IF NOT EXISTS reports (
  id text PRIMARY KEY,
  event text NOT NULL,
  robot text NOT NULL,
  match_key text NOT NULL,
  owner text NOT NULL REFERENCES scouts(id),
  body jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('approved','pending','superseded'))
);
CREATE INDEX IF NOT EXISTS event_reports ON reports(event,robot,match_key);
CREATE UNIQUE INDEX IF NOT EXISTS one_approved ON reports(event,robot,match_key) WHERE status='approved';
CREATE TABLE IF NOT EXISTS revisions (
  id text REFERENCES reports(id),
  rev integer NOT NULL,
  body jsonb NOT NULL,
  received timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(id,rev)
);
CREATE TABLE IF NOT EXISTS decisions (
  id text REFERENCES reports(id),
  reviewer text REFERENCES scouts(id),
  decided timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS planning (
  event text NOT NULL,
  kind text NOT NULL,
  item text NOT NULL,
  body jsonb NOT NULL,
  updated_by text REFERENCES scouts(id),
  PRIMARY KEY(event,kind,item)
);

-- A trashed report keeps its original ID and revisions. Its normal status
-- stays superseded until restored so it cannot occupy the approved slot.
CREATE TABLE IF NOT EXISTS report_trash (
  id text PRIMARY KEY REFERENCES reports(id),
  actor text NOT NULL REFERENCES scouts(id),
  removed_at timestamptz NOT NULL DEFAULT now(),
  previous_status text NOT NULL
);

-- Only retain enough to block stale offline edits and QR replays.
CREATE TABLE IF NOT EXISTS purged_reports (
  event text NOT NULL,
  id text NOT NULL,
  PRIMARY KEY(event,id)
);

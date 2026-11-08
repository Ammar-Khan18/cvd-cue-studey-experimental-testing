-- Central store for study results. One row per task attempt, keyed by row_id.
-- The whole result object is kept in `data` (JSONB) so adding columns later
-- (consent, Ishihara, interview, pilot...) needs no migration. A few fields are
-- promoted to real columns for easy querying.

create table if not exists responses (
  row_id             text primary key,
  session_id         text,
  participant        text,
  version            text,
  round              integer,
  task               text,
  data               jsonb not null,
  server_received_at timestamptz not null default now()
);

create index if not exists responses_session_idx     on responses (session_id);
create index if not exists responses_participant_idx on responses (participant);
create index if not exists responses_version_idx     on responses (version);

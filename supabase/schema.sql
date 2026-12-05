-- supabase/schema.sql  [codebase: waterfront-racer]
-- Run once in the Supabase SQL editor. The site talks to these tables from its own server
-- routes with the service key, so row-level security stays on with no public policies.
create table if not exists leaderboard (
  id bigint generated always as identity primary key,
  initials text not null check (initials ~ '^[A-Z]{3}$'),
  time_ms integer not null check (time_ms > 0),
  layout text not null check (layout in ('original', 'grandprix', 'revised')),
  laps smallint not null,
  car text not null,
  year smallint not null,
  created_at timestamptz not null default now()
);
create index if not exists leaderboard_board on leaderboard (layout, laps, time_ms);
alter table leaderboard enable row level security;

create table if not exists visits (
  id bigint generated always as identity primary key,
  vid text not null,
  first boolean not null default false,
  day date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists visits_day on visits (day);
alter table visits enable row level security;

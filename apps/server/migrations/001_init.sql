-- COUNT schema v1. Apply with: psql "$DATABASE_URL" -f migrations/001_init.sql
create table if not exists profiles (
  id            text primary key check (char_length(id) between 8 and 64),
  secret_hash   text not null,
  name          text not null check (char_length(name) between 1 and 20),
  character     text not null default 'scout',
  games         integer not null default 0,
  wins          integer not null default 0,
  rounds        integer not null default 0,
  count_calls   integer not null default 0,
  count_success integer not null default 0,
  best_round    integer,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists matches (
  id          bigserial primary key,
  room_code   text not null,
  mode        text not null check (mode in ('rounds3', 'rounds5', 'classic100')),
  rounds      integer not null,
  finished_at timestamptz not null default now()
);

create table if not exists match_players (
  match_id  bigint not null references matches(id) on delete cascade,
  player_id text references profiles(id) on delete set null,
  name      text not null,
  bot       boolean not null default false,
  score     integer not null,
  winner    boolean not null default false
);

create index if not exists match_players_player_idx on match_players(player_id);
create index if not exists matches_finished_idx on matches(finished_at desc);

-- Stored only when a player explicitly reports in-game content. This gives the
-- operator reviewable evidence without logging ordinary game chat.
create table if not exists chat_reports (
  id            bigserial primary key,
  reporter_id   text not null references profiles(id) on delete cascade,
  reported_id   text not null references profiles(id) on delete cascade,
  room_code     text not null,
  message_text  text,
  message_emoji text,
  message_at    timestamptz not null,
  created_at    timestamptz not null default now()
);
create index if not exists chat_reports_created_idx on chat_reports(created_at desc);

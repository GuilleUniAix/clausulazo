-- ============================================================================
-- CLAUSULAZO — Fase 1: Esquema PostgreSQL + Row Level Security (Supabase)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES (vinculado a Supabase Auth)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  avatar_url text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, username, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. DATOS REALES DE LA LIGA (Caché de API-Football — Solo escritura vía Cron/Admin)
-- ----------------------------------------------------------------------------
create table if not exists public.teams (
  id serial primary key,
  api_football_id integer unique not null,
  name text not null,
  short_code text not null unique,
  logo_url text,
  tier smallint not null default 3,
  updated_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  api_football_id integer unique not null,
  team_id integer references public.teams(id) on delete set null,
  name text not null,
  short_name text not null,
  position text not null check (position in ('GK', 'DEF', 'MID', 'FWD')),
  -- Campos de override manual para la futura App Auxiliar de Admin BD (el Cron no los pisa)
  manual_position text check (manual_position in ('GK', 'DEF', 'MID', 'FWD')),
  market_value bigint not null default 1000000,
  manual_market_value bigint,
  previous_market_value bigint not null default 1000000,
  total_points numeric(6,1) not null default 0,
  last_points numeric(6,1) not null default 0,
  status text not null default 'available' check (status in ('available', 'doubt', 'injured')),
  photo_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.coaches (
  id uuid primary key default gen_random_uuid(),
  api_football_id integer unique not null,
  team_id integer references public.teams(id) on delete set null,
  name text not null,
  market_value bigint not null default 4500000,
  manual_market_value bigint,
  photo_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.player_price_history (
  id bigserial primary key,
  player_id uuid not null references public.players(id) on delete cascade,
  round_number integer not null,
  market_value bigint not null,
  recorded_at timestamptz not null default now(),
  unique (player_id, round_number)
);

-- ----------------------------------------------------------------------------
-- 3. MULTI-LIGA Y CONFIGURACIÓN
-- ----------------------------------------------------------------------------
create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  creator_id uuid not null references public.profiles(id) on delete restrict,
  created_at_round integer not null default 1,
  current_round integer not null default 1,
  season text not null default '2026-27',
  created_at timestamptz not null default now()
);

create table if not exists public.league_settings (
  league_id uuid primary key references public.leagues(id) on delete cascade,
  -- Comisiones y cláusulas
  clause_commission_rate numeric(4,3) not null default 0.020,
  seller_compensation_rate numeric(4,3) not null default 0.005,
  clause_raise_cost_ratio numeric(4,2) not null default 0.50,
  clause_lock_days integer not null default 7,
  -- Economía y plantilla
  initial_budget_total bigint not null default 50000000,
  min_squad_size integer not null default 12,
  max_same_club_in_lineup integer not null default 3,
  prize_per_point bigint not null default 100000,
  prize_h2h_win bigint not null default 1000000,
  -- Multiplicadores de capitán
  captain_mult_gk numeric(4,2) not null default 2.00,
  captain_mult_def numeric(4,2) not null default 1.75,
  captain_mult_mid numeric(4,2) not null default 1.50,
  captain_mult_fwd numeric(4,2) not null default 1.20,
  -- Módulos ON / OFF
  active_bench_enabled boolean not null default true,
  coaches_enabled boolean not null default true,
  captains_enabled boolean not null default true,
  victory_bonus_enabled boolean not null default true,
  allow_negative_multipliers boolean not null default false,
  allow_decimals boolean not null default true,
  playoffs_enabled boolean not null default true,
  playoff_clauses_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.league_members (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_name text not null,
  is_admin boolean not null default false,
  playoff_locks_remaining integer not null default 0,
  formation text not null default '4-3-3',
  captain_player_id uuid references public.players(id) on delete set null,
  active_bench_player_id uuid references public.players(id) on delete set null,
  joined_at timestamptz not null default now(),
  unique (league_id, user_id)
);

-- PRESUPUESTO PRIVADO (RLS: solo el propio usuario ve su saldo)
create table if not exists public.league_member_finances (
  member_id uuid primary key references public.league_members(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  budget bigint not null default 50000000,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. PLANTILLAS Y CLÁUSULAS PRIVADAS (JUGADORES Y ENTRENADORES)
-- ----------------------------------------------------------------------------
create table if not exists public.rosters (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  is_lined_up boolean not null default false,
  clause_locked_until timestamptz,
  is_playoff_protected boolean not null default false,
  acquired_at timestamptz not null default now(),
  unique (league_id, player_id)
);

-- CLÁUSULA PRIVADA DE JUGADOR (RLS estricta: solo el propietario)
create table if not exists public.roster_secrets (
  roster_id uuid primary key references public.rosters(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  secret_clause bigint not null
);

create table if not exists public.coach_rosters (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  coach_id uuid not null references public.coaches(id) on delete cascade,
  clause_locked_until timestamptz,
  acquired_at timestamptz not null default now(),
  unique (league_id, user_id), -- Límite estricto: 1 entrenador por mánager
  unique (league_id, coach_id)
);

-- CLÁUSULA PRIVADA DE ENTRENADOR (RLS estricta: solo el propietario)
create table if not exists public.coach_roster_secrets (
  coach_roster_id uuid primary key references public.coach_rosters(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  secret_clause bigint not null
);

-- ----------------------------------------------------------------------------
-- 5. MERCADO DIARIO, PUJAS OCULTAS Y OFERTAS / CLAUSULAZOS
-- ----------------------------------------------------------------------------
create table if not exists public.market_listings (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  listed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  base_price bigint not null
);

create table if not exists public.market_bids (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.market_listings(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount bigint not null,
  created_at timestamptz not null default now(),
  unique (listing_id, user_id)
);

create table if not exists public.coach_market_listings (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  coach_id uuid not null references public.coaches(id) on delete cascade,
  listed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  base_price bigint not null
);

create table if not exists public.coach_market_bids (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.coach_market_listings(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount bigint not null,
  created_at timestamptz not null default now(),
  unique (listing_id, user_id)
);

create table if not exists public.clause_attempts_offers (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  target_type text not null default 'player' check (target_type in ('player', 'coach')),
  from_user_id uuid not null references public.profiles(id) on delete cascade,
  to_user_id uuid not null references public.profiles(id) on delete cascade,
  player_id uuid references public.players(id) on delete cascade,
  coach_id uuid references public.coaches(id) on delete cascade,
  offer_amount bigint not null,
  commission_paid bigint not null,
  seller_compensation bigint not null default 0,
  status text not null check (status in ('pending', 'accepted', 'rejected', 'executed_clause', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- ----------------------------------------------------------------------------
-- 6. JORNADAS, H2H, SNAPSHOTS, DRAFT, WATCHLIST E HISTORIAL
-- ----------------------------------------------------------------------------
create table if not exists public.matchdays (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  round_number integer not null,
  start_time timestamptz not null,
  status text not null default 'upcoming' check (status in ('upcoming', 'live', 'finished')),
  is_playoff boolean not null default false,
  unique (league_id, round_number)
);

create table if not exists public.player_match_stats (
  id bigserial primary key,
  round_number integer not null,
  player_id uuid not null references public.players(id) on delete cascade,
  minutes_played integer not null default 0,
  rating numeric(3,1) not null default 0,
  goals integer not null default 0,
  assists integer not null default 0,
  clean_sheet boolean not null default false,
  yellow_card boolean not null default false,
  red_card boolean not null default false,
  own_goal boolean not null default false,
  team_won_real_match boolean not null default false,
  base_points numeric(6,1) not null default 0,
  unique (round_number, player_id)
);

create table if not exists public.h2h_fixtures (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  matchday_id uuid not null references public.matchdays(id) on delete cascade,
  round_number integer not null,
  home_user_id uuid not null references public.profiles(id) on delete cascade,
  away_user_id uuid not null references public.profiles(id) on delete cascade,
  home_score numeric(6,1),
  away_score numeric(6,1),
  stage text not null default 'regular' check (stage in ('regular', 'quarterfinal', 'semifinal', 'final')),
  leg smallint check (leg in (1, 2)),
  tie_id text
);

create table if not exists public.lineup_snapshots (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  matchday_id uuid not null references public.matchdays(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  player_ids jsonb not null default '[]'::jsonb,
  captain_player_id uuid,
  active_bench_player_id uuid,
  coach_team_short text,
  had_negative_budget boolean not null default false,
  unique (matchday_id, user_id)
);

create table if not exists public.draft_state (
  league_id uuid primary key references public.leagues(id) on delete cascade,
  stage text not null default 'inactive',
  seeding jsonb not null default '[]'::jsonb,
  byes jsonb not null default '[]'::jsonb,
  current_leg smallint not null default 1,
  current_round integer not null default 1,
  current_pick_index integer not null default 0,
  turn_expires_at timestamptz,
  champion_user_id uuid references public.profiles(id) on delete set null
);

create table if not exists public.draft_picks (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  pick_number integer not null,
  round_number integer not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  is_auto_pick boolean not null default false,
  created_at timestamptz not null default now(),
  unique (league_id, pick_number)
);

create table if not exists public.watchlists (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('player', 'coach')),
  player_id uuid references public.players(id) on delete cascade,
  coach_id uuid references public.coaches(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.ownership_history (
  id bigserial primary key,
  league_id uuid not null references public.leagues(id) on delete cascade,
  target_type text not null default 'player' check (target_type in ('player', 'coach')),
  player_id uuid references public.players(id) on delete cascade,
  coach_id uuid references public.coaches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  acquired_at_round integer not null,
  released_at_round integer,
  price bigint not null,
  method text not null check (method in ('initial', 'market', 'clausulazo', 'offer', 'draft'))
);

create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  event_type text not null,
  title text not null,
  description text not null,
  amount bigint,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — ACTIVADA EN TODAS LAS TABLAS
-- ============================================================================

create or replace function public.is_league_member(p_league_id uuid)
returns boolean
language sql
security definer stable
as $$
  select exists (
    select 1 from public.league_members
    where league_id = p_league_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_league_admin(p_league_id uuid)
returns boolean
language sql
security definer stable
as $$
  select exists (
    select 1 from public.league_members
    where league_id = p_league_id and user_id = auth.uid() and is_admin = true
  );
$$;

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.coaches enable row level security;
alter table public.player_price_history enable row level security;
alter table public.leagues enable row level security;
alter table public.league_settings enable row level security;
alter table public.league_members enable row level security;
alter table public.league_member_finances enable row level security;
alter table public.rosters enable row level security;
alter table public.roster_secrets enable row level security;
alter table public.coach_rosters enable row level security;
alter table public.coach_roster_secrets enable row level security;
alter table public.market_listings enable row level security;
alter table public.market_bids enable row level security;
alter table public.coach_market_listings enable row level security;
alter table public.coach_market_bids enable row level security;
alter table public.clause_attempts_offers enable row level security;
alter table public.matchdays enable row level security;
alter table public.player_match_stats enable row level security;
alter table public.h2h_fixtures enable row level security;
alter table public.lineup_snapshots enable row level security;
alter table public.draft_state enable row level security;
alter table public.draft_picks enable row level security;
alter table public.watchlists enable row level security;
alter table public.ownership_history enable row level security;
alter table public.activity_events enable row level security;

-- Datos públicos de catálogo de La Liga (lectura para cualquier autenticado)
create policy "teams_read" on public.teams for select to authenticated using (true);
create policy "players_read" on public.players for select to authenticated using (true);
create policy "coaches_read" on public.coaches for select to authenticated using (true);
create policy "price_history_read" on public.player_price_history for select to authenticated using (true);
create policy "match_stats_read" on public.player_match_stats for select to authenticated using (true);

-- Profiles
create policy "profiles_read" on public.profiles for select to authenticated using (true);
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = id);

-- Leagues y Settings (solo creador/admin edita settings)
create policy "leagues_read_member" on public.leagues for select to authenticated using (public.is_league_member(id));
create policy "leagues_insert_auth" on public.leagues for insert to authenticated with check (creator_id = auth.uid());
create policy "settings_read_member" on public.league_settings for select to authenticated using (public.is_league_member(league_id));
create policy "settings_update_admin" on public.league_settings for update to authenticated using (public.is_league_admin(league_id));

-- Miembros públicos vs Finanzas PRIVADAS
create policy "members_read_league" on public.league_members for select to authenticated using (public.is_league_member(league_id));
create policy "members_update_own" on public.league_members for update to authenticated using (user_id = auth.uid());
create policy "finances_read_own_only" on public.league_member_finances for select to authenticated using (user_id = auth.uid());

-- Plantillas públicas vs Cláusulas PRIVADAS
create policy "rosters_read_league" on public.rosters for select to authenticated using (public.is_league_member(league_id));
create policy "roster_secrets_owner_only" on public.roster_secrets for select to authenticated using (user_id = auth.uid());
create policy "coach_rosters_read_league" on public.coach_rosters for select to authenticated using (public.is_league_member(league_id));
create policy "coach_secrets_owner_only" on public.coach_roster_secrets for select to authenticated using (user_id = auth.uid());

-- Mercado libre y Pujas OCULTAS (solo ves tus propias pujas)
create policy "listings_read_league" on public.market_listings for select to authenticated using (public.is_league_member(league_id));
create policy "bids_own_only" on public.market_bids for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "coach_listings_read_league" on public.coach_market_listings for select to authenticated using (public.is_league_member(league_id));
create policy "coach_bids_own_only" on public.coach_market_bids for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Ofertas y Clausulazos (tanteos fallidos/pendientes/rechazados SOLO visibles entre comprador y vendedor)
create policy "clause_offers_privacy" on public.clause_attempts_offers for select to authenticated
  using (
    (status in ('executed_clause', 'accepted') and public.is_league_member(league_id))
    or from_user_id = auth.uid()
    or to_user_id = auth.uid()
  );

-- Jornadas, H2H, Snapshots, Draft, Historial y Actividad
create policy "matchdays_read_league" on public.matchdays for select to authenticated using (public.is_league_member(league_id));
create policy "fixtures_read_league" on public.h2h_fixtures for select to authenticated using (public.is_league_member(league_id));
create policy "snapshots_read_league" on public.lineup_snapshots for select to authenticated using (public.is_league_member(league_id));
create policy "draft_state_read_league" on public.draft_state for select to authenticated using (public.is_league_member(league_id));
create policy "draft_picks_read_league" on public.draft_picks for select to authenticated using (public.is_league_member(league_id));
create policy "ownership_read_league" on public.ownership_history for select to authenticated using (public.is_league_member(league_id));
create policy "activity_read_league" on public.activity_events for select to authenticated using (public.is_league_member(league_id));

-- Watchlist (privada por usuario)
create policy "watchlists_own_only" on public.watchlists for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Permisos de esquema y tablas para service_role y authenticated
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

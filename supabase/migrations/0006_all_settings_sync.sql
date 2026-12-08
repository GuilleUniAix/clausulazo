-- ============================================================================
-- CLAUSULAZO — Migración unificada (segura e idempotente)
-- Garantiza todas las columnas nuevas de configuración, tarjetas y ventas
-- ============================================================================

alter table public.league_settings
  add column if not exists market_daily_players_count integer not null default 10,
  add column if not exists market_daily_coaches_count integer not null default 3,
  add column if not exists market_refreshes_per_day integer not null default 1;

alter table public.player_match_stats
  add column if not exists double_yellow_card boolean not null default false;

alter table public.rosters
  add column if not exists is_listed_for_sale boolean not null default false,
  add column if not exists asking_price bigint,
  add column if not exists listed_for_sale_at timestamptz,
  add column if not exists computer_offer_amount bigint;

-- ============================================================================
-- CLAUSULAZO — Migración 0003: Tamaño de mercado configurable y Doble Amarilla
-- Ejecutar en Supabase SQL Editor
-- ============================================================================

alter table public.league_settings
  add column if not exists market_daily_players_count integer not null default 10;

alter table public.player_match_stats
  add column if not exists double_yellow_card boolean not null default false;

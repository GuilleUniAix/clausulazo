-- ============================================================================
-- CLAUSULAZO — Migración 0004: Mercados por día configurables (1, 2, 3 o 4)
-- Ejecutar en Supabase SQL Editor
-- ============================================================================

alter table public.league_settings
  add column if not exists market_refreshes_per_day integer not null default 1;

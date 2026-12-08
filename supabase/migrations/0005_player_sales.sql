-- ============================================================================
-- CLAUSULAZO — Migración 0005: Sistema de Jugadores en Venta + Oferta Máquina (±5%)
-- Ejecutar en Supabase SQL Editor
-- ============================================================================

alter table public.rosters
  add column if not exists is_listed_for_sale boolean not null default false,
  add column if not exists asking_price bigint,
  add column if not exists listed_for_sale_at timestamptz,
  add column if not exists computer_offer_amount bigint;

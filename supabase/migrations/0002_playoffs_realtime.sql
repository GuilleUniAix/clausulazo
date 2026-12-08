-- ============================================================================
-- CLAUSULAZO — Fase 4: Playoffs, Franquicias y Draft en Tiempo Real
-- Ejecutar en Supabase SQL Editor
-- ============================================================================

alter table public.draft_state
  add column if not exists franchise_selections jsonb not null default '{}'::jsonb,
  add column if not exists franchise_confirmed jsonb not null default '{}'::jsonb;

-- Activar Supabase Realtime para la Sala de Draft en vivo
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'draft_state'
  ) then
    alter publication supabase_realtime add table public.draft_state;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'draft_picks'
  ) then
    alter publication supabase_realtime add table public.draft_picks;
  end if;
end $$;

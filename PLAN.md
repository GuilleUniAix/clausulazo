# PLAN.md — Hoja de Ruta de Clausulazo

## Estado Actual
- **Fase activa:** Todas las fases (0 a 5) **COMPLETADAS** — Lista para pruebas finales y despliegue en Vercel.
- **Siguiente hito opcional:** Despliegue en Vercel (subir repo + variables de `.env.example`) y app auxiliar de **Admin BD** (editar `manual_position` y `manual_market_value` en Supabase).

---

## Fases del Proyecto

### Fase 0: Versión Test / Sandbox en Local (PC) — `[COMPLETADA]`
- [x] Inicializar proyecto Next.js (App Router) + TypeScript + Tailwind CSS + `lucide-react`.
- [x] Definir tipos de dominio, fórmulas exactas (puntuación Sofascore/Mister, valor de mercado `±15%`, cláusulas a ciegas con comisión 5%, ratio 1:2 de subida, H2H y primas) y mock data (8 usuarios + 112 jugadores de La Liga).
- [x] Implementar motor de estado Sandbox (`src/store/league-store.tsx`) con persistencia local y acciones de simulación:
  - Simular actualización diaria de mercado (06:00 AM).
  - Simular inicio de jornada (congelar alineaciones; 0 pts si saldo < 0).
  - Simular fin de jornada (notas, goles/asistencias/tarjetas, puntos, H2H, primas y actualización de valores).
  - Saltar a Fase de Playoffs (J35 → Selección de Franquicias → Draft lineal/serpiente → Eliminatorias J36–J38).
- [x] Construir App Shell deportivo limpio (Sidebar de escritorio, Barra "Modo Dios" para cambiar de usuario al instante, Panel Sandbox).
- [x] Construir todas las vistas navegables:
  - Inicio / Resumen (`/`)
  - Mi Equipo (`/equipo`) — Pizarra táctica 2D con formaciones válidas, banquillo y gestión de cláusulas propias
  - Mercado (`/mercado`) — Jugadores libres del día con pujas ocultas y plantillas rivales para clausulazo a ciegas
  - Jornada 1v1 (`/jornada`) — Enfrentamientos Head-to-Head con desglose de puntos
  - Clasificación (`/clasificacion`) — Tabla ordenada por pts liga, pts fantasy totales y H2H
  - Actividad / Ofertas (`/actividad`) — Aceptar/rechazar ofertas 24h y feed de traspasos/clausulazos
  - Playoffs / Draft (`/playoffs`) — Selección de jugadores franquicia, sala de Draft interactiva con auto-pick y cuadro visual J36–J38 con candados
- [x] Ajustes de Fase 0 tras revisión: privacidad de saldos y tanteos fallidos, pizarra 2D con foto + escudo + puntos por color (`>=5` verde, `0–4` amarillo, `<0` rojo), vista pública de clubes (`/club/[userId]`), ficha detallada de jugador (`/jugador/[playerId]`) con stats, gráfico de precio e historial de propietarios, y **Watchlist** personal.
- [x] Migración de `scripts/sync-media.mjs` a **API-Football v3** (`v3.football.api-sports.io`): descargadas las **20 plantillas oficiales de La Liga 2026/27** (incluyendo Levante, Elche, Deportivo de La Coruña, Málaga CF y Racing de Santander), 20/20 escudos oficiales y 112/112 retratos de estudio uniformes en `public/images/`, conectados a `mock-data.ts` (`v4`).
- [x] Nuevas mecánicas y arquitectura Multi-Liga integradas en Fase 0: selector para cambiar entre ligas, creación de ligas (`/ligas/nueva` con reparto equilibrado 50M€ + detección de jornada), configuración completa (`/configuracion` con 7 módulos ON/OFF y parámetros editables), Capitanes, Suplente Activo 80%, Entrenadores (+20% sinergia, clausulables), Bonus Victoria +20%, Comisión 2% / Compensación 0,5% y Playoffs dinámicos a Ida y Vuelta con *Byes*.
- [x] Pulido completo de Fase 0: pujas ocultas y ofertas formales 24h en entrenadores, ficha dedicada `/entrenador/[coachId]`, Watchlist separada (jugadores arriba / entrenadores debajo), pestaña dedicada `/ligas` (*Unirse / Crear Liga*), `/configuracion` exclusiva para el creador, renombrado a *Jornada*, estadísticas de jugadores en jornadas anteriores (J1–J3), buscador global de todos los jugadores en Mercado y reglas dinámicas en Inicio.
- [x] Verificar compilación TypeScript/Next.js (`npm run build` exitoso).

### Fase 1: Base de Datos Real e Integración API-Football — `[COMPLETADA]`
- [x] Instalar `@supabase/supabase-js` y `@supabase/ssr`.
- [x] Crear esquema SQL completo en `supabase/migrations/0001_initial_schema.sql` con RLS estricta (incluyendo `league_member_finances`, `roster_secrets`, `coach_roster_secrets`, pujas ocultas, ofertas privadas y columnas `manual_position`/`manual_market_value` para la futura app auxiliar de Admin BD).
- [x] Crear clientes Supabase (`src/lib/supabase/client.ts`, `server.ts`, `admin.ts`), `src/middleware.ts` y pantalla `/login`.
- [x] Crear `scripts/sync-supabase-laliga.mjs` (`npm run sync-supabase`) para importar los 20 clubes, 666 jugadores reales de La Liga 26/27 y 20 entrenadores con fotos oficiales.
- [x] Conectar claves reales de Supabase en `.env.local`, aplicar migración SQL (`0001_initial_schema.sql` + `GRANT`) y ejecutar `npm run sync-supabase` (**20 equipos, 666 jugadores reales y 20 entrenadores cargados en PostgreSQL**).
- [x] Conectar lectura en vivo del catálogo real (`/api/catalog` -> 666 jugadores + 20 entrenadores), estado de sesión Supabase Auth en `AppShell` y creación/unión real de ligas en PostgreSQL (`src/app/actions/leagues.ts` y `/ligas`).

- [x] Limpieza de placeholders grises de API-Football (`scripts/fix-missing-portraits.mjs`): 6 fotos reales extra de entrenadores desde Wikipedia (Terzić, Matarazzo, Aguirre, Luís Castro, Anselmi, Hidalgo), placeholders eliminados para usar avatares limpios del club y 211 canteranos revalorizados a `750 mil €` en Supabase.
- [x] Separación del laboratorio Sandbox (Modo Dios) en `F:\Descargas\CLAUSULAZO-SANDBOX` para mantener `F:\Descargas\CLAUSULAZO` limpia para producción.

### Fase 2: Mercado, Alineaciones y Motor de Cláusulas Privadas — `[COMPLETADA]`
- [x] Server Actions reales en `src/app/actions/squad.ts`: formación, titular/suplente (validando formación y `max_same_club_in_lineup`), Capitán, Suplente Activo 80%, subida de cláusula (jugadores y entrenadores con ratio configurable), venta al mercado y liberación de entrenador.
- [x] Server Actions reales en `src/app/actions/market.ts`: pujas ocultas en `market_bids` y `coach_market_bids`, **motor de Clausulazos privados a ciegas 100% en backend** (valida bloqueos, blindaje de 1ª eliminatoria de Playoffs, compara `secret_clause` solo en servidor, cobra comisión configurable, abona compensación al vendedor y crea Oferta Formal 24h privada o traspaso atómico + evento público), aceptar/rechazar ofertas 24h y Watchlist persistente.
- [x] Cargador seguro en `src/app/actions/league-loader.ts` (`loadRealLeagueStateAction` + `updateRealLeagueSettingsAction` con verificación `is_admin`): nunca envía al cliente `secret_clause` ni `budget` de rivales.
- [x] `src/store/league-store.tsx` conectado a Supabase (`mode: "supabase" | "demo"`), modales de clausulazo asíncronos contra el servidor, retirada de *Modo Dios* y *Simulador* de producción (`AppShell` limpio) y flujo de registro/onboarding (`/login` → `/ligas` → `/`).
- [x] Semilla inicial de mercado diario (10 jugadores libres + 3 entrenadores libres) al crear una liga real en `src/app/actions/leagues.ts`.

### Fase 3: Motor 1v1 y Automatización (Cron Jobs) — `[COMPLETADA]`
- [x] Redirección directa a `/login` sin mostrar liga demo (`src/middleware.ts` + layout limpio en `AppShell` + redirección a `/ligas` si el usuario tiene 0 ligas).
- [x] Motor de servidor en `src/lib/server/cron-engine.ts`: generador Round-Robin 1v1 en `h2h_fixtures`, resolución diaria de pujas ocultas + caducidad de ofertas 24h + renovación de mercado, congelación pre-jornada (`lineup_snapshots` + saldo negativo = 0 pts), e ingesta de notas reales desde API-Football v3 + multiplicadores stackeables + liquidación 1v1 + primas + variación de valores `±15%` (respetando `manual_market_value`).
- [x] 3 rutas API protegidas con `CRON_SECRET`: `/api/cron/daily-market`, `/api/cron/pre-matchday` y `/api/cron/post-matchday` + programación en `vercel.json`.
- [x] Panel exclusivo de Admin en `/configuracion` (`src/app/actions/matchday.ts`) para generar cruces 1v1 o ejecutar cualquiera de los 3 procesos manualmente en su liga.

### Fase 4: Playoffs y Sala de Draft en Tiempo Real — `[COMPLETADA]`
- [x] Migración SQL `supabase/migrations/0002_playoffs_realtime.sql` (`franchise_selections`, `franchise_confirmed` y publicación en `supabase_realtime` para `draft_state` y `draft_picks`).
- [x] Server Actions completas en `src/app/actions/playoffs.ts`: inicio de Playoffs con Seeding automático y reparto de Candados de Inmunidad, selección/confirmación de Jugadores Franquicia, apertura de Sala de Draft con turnos de 60s (Rondas 1–2 lineal, Ronda 3+ serpiente), auto-pick automático al expirar el temporizador, generación automática del cuadro a Ida y Vuelta con *Byes* y blindaje de plantillas durante la 1ª eliminatoria.
- [x] Suscripción en vivo a **Supabase Realtime** y temporizador de 60s en `src/app/playoffs/page.tsx` conectado a `src/store/league-store.tsx`.

### Fase 5: Adaptación Móvil (PWA) y Despliegue — `[COMPLETADA]`
- [x] `AppShell` 100% responsive para móvil: drawer lateral deslizable, barra inferior fija (`Inicio`, `Equipo`, `Mercado`, `Jornada`, `Clasif.`) con `safe-area-inset-bottom` y cabecera compacta.
- [x] PWA instalable en iOS y Android: `public/manifest.webmanifest`, `public/icon.svg`, `public/sw.js` (caché estática de escudos/imágenes), `PwaRegistrar` y `metadata`/`viewport` en `src/app/layout.tsx`.
- [x] Opción **Eliminar Liga** exclusiva para el creador en `Configuración liga` (`deleteRealLeagueAction` con confirmación segura por nombre exacto).
- [x] Plantilla `.env.example` lista para desplegar en Vercel con Vercel Cron (`vercel.json`).

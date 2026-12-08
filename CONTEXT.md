# CONTEXT.md — Clausulazo (Liga Fantasy Custom)

## 1. Qué es el proyecto
**Clausulazo** es una aplicación web de fútbol fantasy basada en La Liga, inspirada en *Mister Fantasy*, con mecánicas propias:
- **Enfrentamientos 1v1 (Head-to-Head)** con calendario Round-Robin, primas por punto (`100.000€`) y victoria (`1.000.000€`), y penalización por saldo negativo (`0` pts si `budget < 0`).
- **Cláusulas de rescisión privadas a ciegas** con comisión no reembolsable del `5%` ("impuesto al tanteo"): si `puja >= cláusula`, traspaso inmediato con bloqueo de 7 días; si `puja < cláusula`, la puja se convierte en oferta formal válida 24h. Subir cláusula cuesta `0.5€` por cada `1€` de subida (ratio 1:2).
- **Playoffs con Reinicio, Jugadores Franquicia y Draft (J36–J38)**: 1º–2º blindan 2 jugadores, 3º–4º blindan 1 jugador, el resto va al pool del Draft (rondas 1–2 orden lineal, ronda 3+ orden serpiente), seguido de Cuartos (J36), Semifinales (J37) y Final (J38) con candados de inmunidad.

## 2. Stack Tecnológico
- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS.
- **Iconos:** `lucide-react` (trazo fino, prohibidos emojis como iconos de UI).
- **Tipografía:** `Plus Jakarta Sans` / `Inter` + `tabular-nums` obligatorio en todas las cifras.
- **Fase 5 (Actual - Producción completa + PWA lista para Vercel):** Base de datos real en Supabase PostgreSQL (`20` equipos, `666` jugadores reales de La Liga 26/27 y `20` entrenadores), acceso directo a `/login` sin liga demo (`src/middleware.ts`), Server Actions reales (`src/app/actions/`) para ligas (incluyendo creación, unión y eliminación en cascada), plantillas, mercado oculto, motor de **clausulazos privados a ciegas en servidor**, motor 1v1 Round-Robin + 3 Cron Jobs reales (`vercel.json`), **Playoffs / Sala de Draft en Tiempo Real** (Supabase Realtime + 60s auto-pick), e interfaz **Mobile-First + PWA instalable** (`manifest.webmanifest`, `sw.js`, barra inferior móvil y drawer).
- **Sandbox separado (`F:\Descargas\CLAUSULAZO-SANDBOX`):** Copia congelada del prototipo con *Modo Dios* y *Simulador de Tiempo* para probar mecánicas nuevas en local (puerto `3001`) sin afectar a la app de producción.
- **Próximo opcional:** Despliegue en Vercel y app auxiliar de Admin BD (`manual_position` / `manual_market_value`).

## 3. Estructura de Carpetas
```
/
├── CONTEXT.md               # Arquitectura, stack y reglas del proyecto
├── PLAN.md                  # Hoja de ruta y estado por fases
├── src/
│   ├── app/                 # Next.js App Router (páginas por vista)
│   │   ├── layout.tsx       # Layout raíz con fuente, AppShell y Provider
│   │   ├── page.tsx         # Inicio / Resumen de la liga
│   │   ├── equipo/          # Mi Equipo (pizarra táctica 2D + cláusulas)
│   │   ├── mercado/         # Mercado libre diario y pujas ocultas
│   │   ├── jornada/         # Jornada 1v1 (Head-to-Head y marcador)
│   │   ├── clasificacion/   # Clasificación general y tabla de desempates
│   │   ├── actividad/       # Actividad, clausulazos y ofertas formales
│   │   └── playoffs/        # Playoffs: Franquicias, Sala de Draft y Cuadro
│   ├── components/
│   │   ├── layout/          # Sidebar, TopBar (Modo Dios), SandboxPanel
│   │   ├── squad/           # Pizarra táctica 2D, modal de subida de cláusula
│   │   ├── modals/          # Modal de clausulazo a ciegas / ficha de jugador
│   │   └── ui/              # Badges de posición, tarjetas limpias, formato €
│   ├── lib/
│   │   ├── types.ts         # Tipos de dominio (alineados con esquema Supabase)
│   │   ├── rules.ts         # Fórmulas exactas (puntuación, valor, cláusulas, H2H)
│   │   ├── mock-data.ts     # 8 usuarios ficticios y ~96 jugadores de La Liga
│   │   └── format.ts        # Formateo de euros, fechas, posiciones
│   └── store/
│       └── league-store.tsx # Estado reactivo del Sandbox + acciones de simulación
```

## 4. Reglas de Diseño y Código (Anti-Slop)
- **Estética deportiva real** (estilo FotMob / Sofascore / The Athletic): fondo gris piedra `#F4F5F7`, tarjetas blanco puro `#FFFFFF` con borde fino `1px solid #E2E8F0`.
- **Paleta:** Verde césped profundo `#14532D` (primario/táctico), rojo carmesí `#DC2626` (clausulazos, saldo negativo, rojas), ámbar `#D97706` (ofertas pendientes, premios, POR).
- **Prohibiciones:** Cero fondos oscuros neón, cero sombras de color, cero glassmorphism, cero emojis en UI, cero tarjetas infladas.
- **Datos alineados:** Siempre `tabular-nums` en puntos, millones, cláusulas y tablas.
- **Badges de posición:** `POR` (ámbar), `DEF` (azul), `MED` (verde), `DEL` (rojo).
- **Seguridad y privacidad:** La UI nunca muestra `secret_clause` ni el presupuesto (`budget`) de rivales. Tampoco se publican en el feed general los tanteos fallidos, ofertas rechazadas ni subidas de cláusula (solo traspasos confirmados).
- **Multi-Liga y Configuración Total:** Selector de liga en el sidebar para cambiar entre múltiples ligas activas, asistente `/ligas/nueva` (detección automática de jornada, reparto inicial equilibrado ≤ 50M€ + caja) y `/configuracion` (7 módulos ON/OFF y todos los parámetros económicos/de cláusulas editables por el admin).
- **Nuevas mecánicas de puntuación y Playoffs:** Sin tope de puntos; Capitanes por posición (`POR 2x`, `DEF 1.75x`, `MED 1.5x`, `DEL 1.2x`); Entrenadores (+20% sinergia club, máx. 1 por usuario, pujas ocultas y clausulables igual que jugadores); Bonus +20% victoria real (todos stackeables); Suplente Activo (80%); Decimales vs Enteros; Comisión tanteo 2% + compensación vendedor 0,5%; Playoffs dinámicos a **Ida y Vuelta** con *Byes* automáticos: tras el Draft, las plantillas quedan **blindadas durante la 1ª eliminatoria** (sí se puede fichar agentes libres en mercado, pero no clausular), y al acabar la 1ª eliminatoria vuelve el sistema normal de clausulazos.
- **Separación Sandbox vs. Producción:** La versión prototipo con *Modo Dios* y *Simulador de Tiempo* se mantiene congelada en una carpeta aparte (`F:\Descargas\CLAUSULAZO-SANDBOX`) para probar futuras ideas. Esta carpeta (`F:\Descargas\CLAUSULAZO`) es la aplicación real de producción conectada a Supabase.
- **Herramienta auxiliar futura (Admin BD):** Planificada para Fase 1+ una app/panel auxiliar interno para editar valores de la base de datos en Supabase (corregir posiciones de jugadores que vengan mal de API-Football o ajustar valores de mercado manualmente sin tocar el Cron).

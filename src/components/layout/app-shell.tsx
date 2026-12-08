"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronsUpDown,
  Clock,
  Database,
  Flag,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Settings,
  Shield,
  ShoppingBag,
  Swords,
  Trophy,
  User,
  Users,
  X,
} from "lucide-react";
import { useLeague } from "@/store/league-store";
import { formatDayOnly, formatEuros } from "@/lib/format";
import {
  AuthSessionSummary,
  getAuthSessionSummary,
  signOutAction,
} from "@/app/actions/leagues";

const NAV_ITEMS = [
  { href: "/", label: "Inicio", icon: LayoutDashboard, adminOnly: false },
  { href: "/equipo", label: "Mi Equipo", icon: Users, adminOnly: false },
  { href: "/mercado", label: "Mercado", icon: ShoppingBag, adminOnly: false },
  { href: "/jornada", label: "Jornada", icon: Swords, adminOnly: false },
  { href: "/clasificacion", label: "Clasificación", icon: Trophy, adminOnly: false },
  { href: "/laliga", label: "La Liga", icon: CalendarDays, adminOnly: false },
  { href: "/actividad", label: "Actividad y Ofertas", icon: Activity, adminOnly: false },
  { href: "/playoffs", label: "Playoffs y Draft", icon: Flag, adminOnly: false },
  { href: "/configuracion", label: "Configuración liga", icon: Settings, adminOnly: true },
  { href: "/ligas", label: "Unirse / Crear Liga", icon: Plus, adminOnly: false },
];

const MOBILE_TABS = [
  { href: "/", label: "Inicio", icon: LayoutDashboard },
  { href: "/equipo", label: "Equipo", icon: Users },
  { href: "/mercado", label: "Mercado", icon: ShoppingBag },
  { href: "/jornada", label: "Jornada", icon: Swords },
  { href: "/clasificacion", label: "Clasif.", icon: Trophy },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    leagues,
    activeLeagueId,
    switchLeague,
    state,
    mode,
    supabaseAuthenticated,
    refreshFromSupabase,
    activeUser,
  } = useLeague();

  const [leagueMenuOpen, setLeagueMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionSummary | null>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    getAuthSessionSummary()
      .then(setAuthSession)
      .catch(() => {});
  }, [pathname]);

  // Si está autenticado en Supabase pero aún no tiene ninguna liga real, llevar directo a /ligas (sin mostrar liga demo)
  useEffect(() => {
    if (
      authSession?.authenticated &&
      authSession.leagues.length === 0 &&
      pathname !== "/ligas" &&
      pathname !== "/login"
    ) {
      router.replace("/ligas");
    }
  }, [authSession, pathname, router]);

  // Pantalla de inicio de sesión limpia (sin sidebar ni liga demo de fondo)
  if (pathname === "/login") {
    return (
      <div className="min-h-screen bg-[#F4F5F7] text-slate-900 flex flex-col justify-center px-4">
        {children}
      </div>
    );
  }

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const hasActiveLeague =
    mode === "supabase" || (authSession !== null && !authSession.authenticated);

  const visibleNavItems = hasActiveLeague
    ? NAV_ITEMS.filter((item) => !item.adminOnly || activeUser.isAdmin)
    : NAV_ITEMS.filter((item) => item.href === "/ligas");

  const pendingOffersForMe = hasActiveLeague
    ? state.clauseOffers.filter(
        (o) => o.toUserId === activeUser.id && o.status === "pending"
      ).length
    : 0;

  const currentMd = state.matchdays.find((m) => m.roundNumber === state.currentRound);
  const isNegative = activeUser.budget < 0;

  return (
    <div className="flex min-h-screen bg-[#F4F5F7] text-slate-900">
      {/* Drawer móvil */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#14532D] text-white">
                  <Shield className="h-4 w-4" strokeWidth={2} />
                </div>
                <p className="text-sm font-bold tracking-tight text-slate-900">CLAUSULAZO</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Cerrar menú"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {hasActiveLeague && (
              <div className="border-b border-slate-200 px-3 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Liga Activa
                </p>
                <p className="truncate text-xs font-bold text-slate-900">{state.name}</p>
                <p className="text-[10px] text-slate-500 tabular-nums">
                  {state.profiles.length} mánagers · {state.inviteCode}
                </p>
              </div>
            )}
            <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium ${
                      active
                        ? "bg-[#14532D] text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                      {item.label}
                    </span>
                    {item.href === "/actividad" && pendingOffersForMe > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          active ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {pendingOffersForMe}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Sidebar fijo de escritorio */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        {/* Marca */}
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#14532D] text-white">
            <Shield className="h-4 w-4" strokeWidth={2} />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-900 leading-none">
              CLAUSULAZO
            </p>
            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Liga Fantasy 1v1
            </p>
          </div>
        </div>

        {/* Selector de Liga (solo si el usuario tiene al menos 1 liga activa) */}
        {hasActiveLeague && (
          <div className="relative border-b border-slate-200 px-3 py-3">
            <button
              type="button"
              onClick={() => setLeagueMenuOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-slate-300 hover:bg-slate-100"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Liga Activa ({leagues.length})
                </p>
                <p className="truncate text-xs font-bold text-slate-900">{state.name}</p>
                <p className="text-[10px] text-slate-500 tabular-nums">
                  {state.profiles.length} mánagers · {state.inviteCode}
                </p>
              </div>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
            </button>

            {leagueMenuOpen && (
              <div className="absolute left-3 right-3 top-[calc(100%-4px)] z-40 rounded-md border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Cambiar de Liga
                </div>
                <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto">
                  {leagues.map((lg) => {
                    const isCurrent = lg.id === activeLeagueId;
                    return (
                      <button
                        key={lg.id}
                        type="button"
                        onClick={() => {
                          switchLeague(lg.id);
                          setLeagueMenuOpen(false);
                          showToast(`Cambiado a "${lg.name}".`);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs transition-colors ${
                          isCurrent ? "bg-emerald-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{lg.name}</p>
                          <p className="text-[10px] text-slate-500 tabular-nums">
                            {lg.profiles.length} mánagers · J{lg.currentRound} ·{" "}
                            {lg.settings.playoffsEnabled ? "Con Playoffs" : "Liga 38J"}
                          </p>
                        </div>
                        {isCurrent && <Check className="h-3.5 w-3.5 shrink-0 text-[#14532D]" />}
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-slate-200 p-2">
                  <Link
                    href="/ligas"
                    onClick={() => setLeagueMenuOpen(false)}
                    className="flex w-full items-center justify-center gap-1.5 rounded bg-[#14532D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Unirse / Crear liga
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Navegación principal */}
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-[#14532D] text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" strokeWidth={1.75} />
                  {item.label}
                </span>
                {item.href === "/actividad" && pendingOffersForMe > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {pendingOffersForMe}
                  </span>
                )}
                {item.href === "/playoffs" && state.playoffs.stage !== "inactive" && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      active ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    Activo
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Estado de la jornada actual en el pie del sidebar */}
        {hasActiveLeague && (
          <div className="border-t border-slate-200 p-3.5 text-xs">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  Jornada {state.currentRound}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    currentMd?.status === "live"
                      ? "bg-red-100 text-red-700"
                      : currentMd?.status === "finished"
                      ? "bg-slate-200 text-slate-700"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {currentMd?.status === "live"
                    ? "En juego"
                    : currentMd?.status === "finished"
                    ? "Finalizada"
                    : "Próxima"}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="capitalize">{formatDayOnly(state.simulatedDate)}</span>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Contenido principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
          <div className="flex h-14 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
            {/* Botón hamburguesa móvil + Identidad del club / mánager activo */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              {hasActiveLeague ? (
                <>
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
                    style={{ backgroundColor: activeUser.accentColor }}
                  >
                    {activeUser.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {activeUser.teamName}
                      </p>
                      {activeUser.isAdmin && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                          Admin
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-slate-500">
                      Mánager: {activeUser.username}
                    </p>
                  </div>
                </>
              ) : (
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">
                    Bienvenido, {authSession?.username ?? "Mánager"}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    Sin liga activa — únete con código o crea una liga
                  </p>
                </div>
              )}
            </div>

            {/* Estado Supabase + Saldo privado + Cuenta */}
            <div className="flex items-center gap-2.5">
              {mode === "supabase" ? (
                <span
                  title="Liga real sincronizada con PostgreSQL en Supabase"
                  className="hidden lg:inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-900 tabular-nums"
                >
                  <Database className="h-3 w-3 text-[#14532D]" />
                  Supabase · En vivo
                </span>
              ) : null}

              {hasActiveLeague && (
                <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5">
                  <span className="text-[11px] font-medium text-slate-500">Tu saldo</span>
                  <span
                    className={`text-sm font-bold tabular-nums ${
                      isNegative ? "text-[#DC2626]" : "text-slate-900"
                    }`}
                  >
                    {formatEuros(activeUser.budget)}
                  </span>
                  {isNegative && (
                    <span
                      title="Saldo negativo: tu alineación puntuará 0 si empieza la jornada así"
                      className="inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
                    >
                      <AlertTriangle className="h-3 w-3" strokeWidth={2} />0 pts
                    </span>
                  )}
                </div>
              )}

              {authSession?.authenticated ? (
                <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                  <User className="h-3.5 w-3.5 text-[#14532D]" />
                  <span className="font-semibold text-slate-800">{authSession.username}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOutAction();
                      setAuthSession(null);
                      await refreshFromSupabase();
                      showToast("Sesión cerrada.");
                      router.push("/login");
                    }}
                    title="Cerrar sesión"
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B4332]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Entrar / Registro
                </Link>
              )}
            </div>
          </div>

          {mode === "demo" && pathname !== "/login" && pathname !== "/ligas" && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-1.5 text-xs">
              <span className="text-slate-600">
                {supabaseAuthenticated
                  ? "Sesión iniciada. Aún no perteneces a ninguna liga real: crea una o únete con un código de invitación."
                  : "Estás viendo una liga de demostración. Regístrate o inicia sesión para crear tu liga real en Supabase."}
              </span>
              <Link
                href={supabaseAuthenticated ? "/ligas" : "/login"}
                className="font-semibold text-[#14532D] hover:underline"
              >
                {supabaseAuthenticated ? "Ir a Unirse / Crear Liga →" : "Crear cuenta / Iniciar sesión →"}
              </Link>
            </div>
          )}
        </header>

        {toast && (
          <div className="border-b border-emerald-200 bg-emerald-50 px-6 py-2 text-xs font-medium text-emerald-900">
            {toast}
          </div>
        )}

        <main className="mx-auto w-full max-w-[1320px] flex-1 p-4 pb-24 sm:p-6 lg:pb-6">
          {children}
        </main>

        {/* Barra inferior fija en móvil (PWA) */}
        {hasActiveLeague && (
          <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
            <div className="grid grid-cols-5">
              {MOBILE_TABS.map((tab) => {
                const Icon = tab.icon;
                const active =
                  tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold transition-colors ${
                      active ? "text-[#14532D]" : "text-slate-500"
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={active ? 2.25 : 1.75} />
                    <span>{tab.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}

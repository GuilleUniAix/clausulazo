"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Lock, Mail, Shield, User } from "lucide-react";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useLeague } from "@/store/league-store";
import { getAuthSessionSummary } from "@/app/actions/leagues";

export default function LoginPage() {
  const router = useRouter();
  const { refreshFromSupabase } = useLeague();
  const configured = isSupabaseConfigured();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configured) {
      setFeedback({
        ok: false,
        text: "Añade NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local para activar el login real.",
      });
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      const supabase = createSupabaseBrowserClient();
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { username: username.trim() || email.split("@")[0] },
          },
        });
        if (error) throw error;
        if (data.session) {
          await refreshFromSupabase();
          router.push("/ligas");
          router.refresh();
          return;
        }
        setFeedback({
          ok: true,
          text: "Cuenta creada. Revisa tu correo para confirmar tu dirección y luego inicia sesión aquí.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await refreshFromSupabase();
        const summary = await getAuthSessionSummary();
        router.push(summary.leagues.length === 0 ? "/ligas" : "/");
        router.refresh();
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "Error de autenticación.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#14532D] text-white">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              {mode === "login" ? "Iniciar sesión en Clausulazo" : "Crear cuenta en Clausulazo"}
            </h1>
            <p className="text-xs text-slate-500">Autenticación segura con Supabase Auth</p>
          </div>
        </div>

        {!configured && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Supabase aún no está conectado en <code>.env.local</code>. Configura tus variables y
              reinicia el servidor para usar cuentas reales.
            </span>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-md border p-3 text-xs ${
              feedback.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            {feedback.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {mode === "register" && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Nombre de mánager</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. Carlos M."
                  className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#14532D] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Correo electrónico</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#14532D] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Contraseña</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#14532D] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[#14532D] py-2.5 text-xs font-semibold text-white hover:bg-[#1B4332] disabled:opacity-60"
          >
            {loading
              ? "Procesando..."
              : mode === "login"
              ? "Entrar"
              : "Registrarme"}
          </button>
        </form>

        <div className="border-t border-slate-100 pt-3 text-center text-xs text-slate-600">
          {mode === "login" ? (
            <>
              ¿No tienes cuenta?{" "}
              <button
                type="button"
                onClick={() => setMode("register")}
                className="font-semibold text-[#14532D] hover:underline"
              >
                Regístrate
              </button>
            </>
          ) : (
            <>
              ¿Ya tienes cuenta?{" "}
              <button
                type="button"
                onClick={() => setMode("login")}
                className="font-semibold text-[#14532D] hover:underline"
              >
                Inicia sesión
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

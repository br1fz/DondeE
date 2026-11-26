import React, { useEffect, useRef, useState } from "react";
import type { AuthUser, UserRole } from "../types";
import {
  googleAuthApi,
  linkGoogleApi,
  linkPhoneApi,
  loginUserApi,
  registerUserApi,
} from "../api";

interface Props {
  isOpen: boolean;
  initialMode?: "login" | "register" | "link";
  authUser?: AuthUser | null;
  contextHint?: string | null;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: { client_id: string; callback: (resp: { credential?: string }) => void }) => void;
          renderButton: (parent: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export default function AuthModal({
  isOpen,
  initialMode = "login",
  authUser = null,
  contextHint = null,
  onClose,
  onAuthenticated,
}: Props) {
  const [mode, setMode] = useState<"login" | "register" | "link">(initialMode);
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");
  const [password, setPassword] = useState("");
  const [rol, setRol] = useState<UserRole>("CLIENTE");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || "";

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (!isOpen || !googleClientId || !googleBtnRef.current) return;
    let cancelled = false;

    const mountGoogleBtn = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) return;
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (resp) => {
          if (!resp.credential) return;
          setLoading(true);
          setErrorMsg(null);
          try {
            const result =
              mode === "link" && authUser
                ? await linkGoogleApi(resp.credential)
                : await googleAuthApi({ idToken: resp.credential, rol, telefono: telefono || undefined });
            onAuthenticated(result.user);
            onClose();
          } catch (err: unknown) {
            setErrorMsg(err instanceof Error ? err.message : "No se pudo autenticar con Google.");
          } finally {
            setLoading(false);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "filled_black",
        size: "large",
        width: 340,
        text: mode === "link" ? "continue_with" : "signin_with",
      });
    };

    if (!window.google?.accounts?.id) {
      const existing = document.getElementById("google-gsi-sdk");
      if (!existing) {
        const script = document.createElement("script");
        script.id = "google-gsi-sdk";
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.onload = mountGoogleBtn;
        document.head.appendChild(script);
      }
    } else {
      mountGoogleBtn();
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, googleClientId, rol, telefono, authUser, onAuthenticated, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      if (mode === "link") {
        if (!authUser) {
          setErrorMsg("Inicia sesión primero para vincular un teléfono o cuenta Google.");
          setLoading(false);
          return;
        }
        const res = await linkPhoneApi(telefono);
        onAuthenticated(res.user);
        setSuccessMsg("Teléfono vinculado correctamente a tu cuenta.");
        setLoading(false);
        return;
      }

      const res =
        mode === "login"
          ? await loginUserApi(email, password)
          : await registerUserApi({
              nombre,
              email,
              password,
              rol,
              ...(telefono.trim() ? { telefono: telefono.trim() } : {}),
            });

      setPassword("");
      onAuthenticated(res.user);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "No se pudo completar la operación.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="w-full max-w-[420px] rounded-3xl p-6 border border-purple-500/35 relative overflow-y-auto max-h-[92vh]"
        style={{
          background: "linear-gradient(155deg, #130c2e 0%, #080614 100%)",
          boxShadow: "0 0 60px rgba(168, 85, 247, 0.3)",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ventana de acceso"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-white/70 hover:text-white flex items-center justify-center border border-white/10 cursor-pointer"
        >
          ✕
        </button>

        <div className="mb-4 pr-8">
          <span className="font-mono text-[10px] uppercase tracking-widest text-purple-300 font-bold">
            Sesión Protegida · Cookie HttpOnly
          </span>
          <h2 id="auth-modal-title" className="font-display font-bold text-xl text-white mt-1">
            {mode === "login"
              ? "Ingresa a DondeE"
              : mode === "register"
              ? "Crear Nueva Cuenta"
              : "Vincular Google / Teléfono"}
          </h2>
          <p className="font-mono text-xs text-white/65 mt-1 leading-relaxed">
            {contextHint ||
              (mode === "login"
                ? "¿Usas otro dispositivo o ya tienes cuenta? Ingresa para recuperar tus entradas."
                : mode === "register"
                ? "Regístrate como asistente o Administrador de Local."
                : "Asocia tu teléfono o cuenta de Google a tu sesión actual.")}
          </p>
        </div>

        {/* Unified Tabs: Iniciar Sesión / Crear Cuenta / Vincular */}
        <div className="flex gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10 mb-4">
          {[
            { id: "login" as const, label: "Iniciar Sesión" },
            { id: "register" as const, label: "Crear Cuenta" },
            { id: "link" as const, label: "Vincular" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 py-2 rounded-lg text-[11px] font-display font-bold transition-all cursor-pointer ${
                mode === tab.id
                  ? "bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow"
                  : "text-white/60 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Google OAuth 2.0 real container */}
        <div className="mb-4">
          {googleClientId ? (
            <div ref={googleBtnRef} className="flex justify-center min-h-[42px]" />
          ) : (
            <button
              type="button"
              onClick={() =>
                setErrorMsg(
                  "Para activar el botón oficial de Google OAuth 2.0 en este entorno, configura VITE_GOOGLE_CLIENT_ID y GOOGLE_CLIENT_ID."
                )
              }
              className="w-full py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 flex items-center justify-center gap-2 font-display font-semibold text-xs text-white/90 cursor-pointer"
            >
              <span>G</span>
              <span>{mode === "link" ? "Vincular cuenta de Google (OAuth 2.0)" : "Continuar con Google (OAuth 2.0)"}</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "register" && (
            <div>
              <label htmlFor="auth-nombre" className="block font-mono text-[11px] text-white/80 mb-1">
                Nombre completo o razón social
              </label>
              <input
                id="auth-nombre"
                type="text"
                required
                minLength={2}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej: Valentina Morales"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-purple-400 outline-none text-sm text-white placeholder:text-white/30"
              />
            </div>
          )}

          {mode !== "link" && (
            <div>
              <label htmlFor="auth-email" className="block font-mono text-[11px] text-white/80 mb-1">
                Correo electrónico
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@correo.cl"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-purple-400 outline-none text-sm text-white placeholder:text-white/30"
              />
            </div>
          )}

          {(mode === "register" || mode === "link") && (
            <div>
              <label htmlFor="auth-phone" className="block font-mono text-[11px] text-white/80 mb-1">
                Teléfono móvil {mode === "register" ? "(opcional)" : "(a vincular)"}
              </label>
              <input
                id="auth-phone"
                type="tel"
                required={mode === "link"}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="+56 9 8765 4321"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-purple-400 outline-none text-sm text-white placeholder:text-white/30"
              />
            </div>
          )}

          {mode !== "link" && (
            <div>
              <label htmlFor="auth-password" className="block font-mono text-[11px] text-white/80 mb-1">
                Contraseña
              </label>
              {mode === "register" && (
                <p className="font-mono text-[10px] text-cyan-300/90 mb-1">
                  Regla obligatoria: mínimo 8 caracteres e incluir al menos un número.
                </p>
              )}
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-purple-400 outline-none text-sm text-white placeholder:text-white/30"
              />
            </div>
          )}

          {mode === "register" && (
            <div>
              <span className="block font-mono text-[11px] text-white/80 mb-1.5">Tipo de perfil</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRol("CLIENTE")}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    rol === "CLIENTE"
                      ? "bg-purple-500/20 border-purple-400 text-white"
                      : "bg-white/5 border-white/10 text-white/65 hover:bg-white/10"
                  }`}
                >
                  <div className="font-display font-bold text-xs">🎟️ Asistente</div>
                  <div className="font-mono text-[10px] text-white/60 mt-0.5">Entradas QR y reseñas</div>
                </button>
                <button
                  type="button"
                  onClick={() => setRol("HOST")}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    rol === "HOST"
                      ? "bg-pink-500/20 border-pink-400 text-white"
                      : "bg-white/5 border-white/10 text-white/65 hover:bg-white/10"
                  }`}
                >
                  <div className="font-display font-bold text-xs">🏛️ Admin. de Local</div>
                  <div className="font-mono text-[10px] text-white/60 mt-0.5">Locales, docs y eventos</div>
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="rounded-xl p-2.5 bg-red-500/15 border border-red-500/40 font-mono text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl p-2.5 bg-emerald-500/15 border border-emerald-500/40 font-mono text-xs text-emerald-200">
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl font-display font-bold text-sm text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:brightness-110 disabled:opacity-50 transition-all shadow-lg shadow-purple-500/30 cursor-pointer"
          >
            {loading
              ? "Procesando..."
              : mode === "login"
              ? "Ingresar a DondeE"
              : mode === "register"
              ? "Registrar Cuenta"
              : "Guardar Teléfono"}
          </button>
        </form>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from "react";
import type {
  AuthUser,
  BackendNotificationItem,
  PaymentMethod,
  ReservationTicket,
} from "../types";
import {
  createPaymentMethodApi,
  deletePaymentMethodApi,
  fetchNotificationsApi,
  fetchPaymentMethodsApi,
  markNotificationReadApi,
  resendReservationQrApi,
} from "../api";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser | null;
  tickets: ReservationTicket[];
  onOpenAuth: (mode: "login" | "register" | "link") => void;
  onLogout: () => void;
  onOpenHostPanel: () => void;
  onOpenAdminPanel: () => void;
  onOpenValidatorPanel: () => void;
  onNotify: (title: string, message: string, type: "success" | "info" | "warning" | "error") => void;
}

export default function ClientDrawer({
  isOpen,
  onClose,
  authUser,
  tickets,
  onOpenAuth,
  onLogout,
  onOpenHostPanel,
  onOpenAdminPanel,
  onOpenValidatorPanel,
  onNotify,
}: Props) {
  const [tab, setTab] = useState<"tickets" | "cards" | "alerts">("tickets");
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [cards, setCards] = useState<PaymentMethod[]>([]);
  const [notifications, setNotifications] = useState<BackendNotificationItem[]>([]);

  // Card sandbox form (never asks PAN/CVV!)
  const [cardType, setCardType] = useState<"FISICA" | "VIRTUAL">("FISICA");
  const [cardBrand, setCardBrand] = useState("Visa");
  const [cardLast4, setCardLast4] = useState("");
  const [cardAlias, setCardAlias] = useState("");
  const [cardLoading, setCardLoading] = useState(false);

  const loadAccountExtras = async () => {
    if (!authUser) return;
    try {
      const [cList, nList] = await Promise.all([fetchPaymentMethodsApi(), fetchNotificationsApi()]);
      setCards(cList);
      setNotifications(nList);
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    if (isOpen && authUser) {
      loadAccountExtras();
    }
  }, [isOpen, authUser]);

  if (!isOpen) return null;

  const unreadAlerts = notifications.filter((n) => !n.leida).length;

  const handleResendQr = async (t: ReservationTicket) => {
    if (!t.id_reserva) {
      onNotify("Entrada local", "Esta entrada de demostración ya tiene su QR visible.", "info");
      return;
    }
    setResendingId(t.id_reserva);
    try {
      const res = await resendReservationQrApi(t.id_reserva);
      const suffix = res.mailStatus.simulated
        ? "(Simulado localmente hasta configurar dominio Resend)"
        : "en menos de 1 minuto";
      onNotify(
        "QR Reenviado por Correo",
        `Tu entrada ${t.ticketId} fue reenviada a ${authUser?.email ?? "tu correo"} ${suffix}.`,
        "success"
      );
    } catch (err: unknown) {
      onNotify("Error al reenviar QR", err instanceof Error ? err.message : "Error inesperado", "error");
    } finally {
      setResendingId(null);
    }
  };

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(cardLast4)) {
      onNotify("Dato inválido", "Ingresa exactamente los 4 últimos dígitos (ej: 4242).", "warning");
      return;
    }
    setCardLoading(true);
    try {
      const created = await createPaymentMethodApi({
        tipo: cardType,
        marca: cardBrand,
        ultimos_4: cardLast4,
        alias: cardAlias.trim() || `${cardBrand} ${cardLast4}`,
      });
      setCards((prev) => [created, ...prev]);
      setCardLast4("");
      setCardAlias("");
      onNotify("Tarjeta Tokenizada Guardada", `${created.marca} •••• ${created.ultimos_4} (${created.tipo}).`, "success");
    } catch (err: unknown) {
      onNotify("No se pudo guardar tarjeta", err instanceof Error ? err.message : "Error", "error");
    } finally {
      setCardLoading(false);
    }
  };

  const handleRemoveCard = async (id: number) => {
    try {
      await deletePaymentMethodApi(id);
      setCards((prev) => prev.filter((c) => c.id_medio_pago !== id));
      onNotify("Tarjeta eliminada", "El medio de pago tokenizado fue removido.", "info");
    } catch (err: unknown) {
      onNotify("Error", err instanceof Error ? err.message : "No se pudo eliminar", "error");
    }
  };

  const handleMarkRead = async (nId: number) => {
    await markNotificationReadApi(nId).catch(() => undefined);
    setNotifications((prev) => prev.map((n) => (n.id_notificacion === nId ? { ...n, leida: true } : n)));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md transition-all">
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-[450px] h-[88%] sm:h-[690px] rounded-t-[32px] sm:rounded-[32px] flex flex-col overflow-hidden border border-purple-500/30"
        style={{
          background: "linear-gradient(165deg, #0f0a24 0%, #080614 100%)",
          boxShadow: "0 0 60px rgba(168,85,247,0.25), inset 0 1px 0 rgba(255,255,255,0.1)",
        }}
      >
        {/* Top Header */}
        <div className="p-5 pb-4 border-b border-white/10 flex items-center justify-between">
          {authUser ? (
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-bold shadow-lg flex-shrink-0"
                style={{ background: "linear-gradient(135deg, #9333ea, #ec4899)" }}
              >
                {authUser.nombre.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-bold text-white text-base leading-tight truncate">
                    {authUser.nombre}
                  </h3>
                  <span className="font-mono text-[9px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 uppercase flex-shrink-0">
                    {authUser.rol === "HOST" ? "Admin. Local" : authUser.rol}
                  </span>
                </div>
                <p className="font-mono text-xs text-white/55 truncate">
                  {authUser.email} {authUser.telefono ? `· ${authUser.telefono}` : ""}
                </p>
              </div>
            </div>
          ) : (
            <div>
              <h3 className="font-display font-bold text-white text-base">Billetera y Cuenta</h3>
              <p className="font-mono text-xs text-white/55">Modo visitante · Explora el mapa sin límites</p>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de cuenta"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-white/60 flex items-center justify-center border border-white/10 transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Role & Security Action Strip */}
        {authUser && (
          <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/10 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(authUser.rol === "HOST" || authUser.rol === "ADMIN") && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenHostPanel();
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-pink-600/25 hover:bg-pink-600/40 border border-pink-400/40 font-display font-bold text-[11px] text-pink-200 cursor-pointer"
                >
                  🏛️ Admin. Local
                </button>
              )}
              {(authUser.rol === "VALIDADOR" || authUser.rol === "HOST" || authUser.rol === "ADMIN") && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenValidatorPanel();
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/40 font-display font-bold text-[11px] text-emerald-200 cursor-pointer"
                >
                  📱 Puerta QR
                </button>
              )}
              {authUser.rol === "ADMIN" && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdminPanel();
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/40 font-display font-bold text-[11px] text-cyan-200 cursor-pointer"
                >
                  🛡️ Admin. Global
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth("link");
                }}
                className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 font-mono text-[10px] text-purple-200 cursor-pointer"
              >
                🔗 Vincular
              </button>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-red-500/20 border border-white/10 font-mono text-[10px] text-white/75 hover:text-red-200 cursor-pointer"
            >
              Salir
            </button>
          </div>
        )}

        {/* Drawer Sub-Tabs */}
        {authUser && (
          <div className="flex px-4 pt-2 border-b border-white/10 gap-2">
            {[
              { id: "tickets" as const, label: `🎟️ Entradas (${tickets.length})` },
              { id: "cards" as const, label: `💳 Tarjetas (${cards.length}/5)` },
              { id: "alerts" as const, label: `🔔 Alertas${unreadAlerts > 0 ? ` (${unreadAlerts})` : ""}` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex-1 py-2 text-[11px] font-display font-bold border-b-2 transition-all cursor-pointer ${
                  tab === item.id
                    ? "border-purple-500 text-purple-200"
                    : "border-transparent text-white/50 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {!authUser ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-4">
              <div className="w-16 h-16 rounded-full bg-purple-500/15 flex items-center justify-center text-3xl mb-4 border border-purple-500/30">
                🔐
              </div>
              <h4 className="font-display font-bold text-white text-base mb-1.5">
                Inicia sesión para ver tus entradas y medios de pago
              </h4>
              <p className="font-mono text-xs text-white/60 max-w-[290px] mb-5 leading-relaxed">
                Sesión protegida en cookie HttpOnly contra PostgreSQL. Accede con correo, teléfono o Google OAuth 2.0.
              </p>
              <div className="flex flex-col w-full max-w-[260px] gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth("login");
                  }}
                  className="w-full py-2.5 rounded-xl font-display font-bold text-sm text-white bg-gradient-to-r from-purple-600 to-pink-600 shadow-lg shadow-purple-500/30 cursor-pointer"
                >
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth("register");
                  }}
                  className="w-full py-2.5 rounded-xl font-display font-bold text-sm text-purple-200 bg-white/5 hover:bg-white/10 border border-purple-400/30 cursor-pointer"
                >
                  Crear Cuenta Nueva
                </button>
              </div>
            </div>
          ) : tab === "tickets" ? (
            tickets.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <div className="w-14 h-14 rounded-full bg-purple-500/10 flex items-center justify-center text-2xl mb-3 border border-purple-500/20">
                  🎟️
                </div>
                <h4 className="font-display font-bold text-white text-sm mb-1">Sin entradas registradas</h4>
                <p className="font-mono text-xs text-white/45 max-w-[250px]">
                  Reserva en los locales de Valparaíso, Viña del Mar o Santiago para recibir tus QR únicos aquí y por email.
                </p>
              </div>
            ) : (
              tickets.map((t, idx) => {
                const isExternalAssist = t.tipoRegistro === "ASISTIDO_SIN_VERIFICACION";
                const allAttended =
                  !isExternalAssist &&
                  Boolean(t.entradasQr?.length) &&
                  t.entradasQr!.every((q) => q.estado_qr === "ASISTIDA");
                return (
                  <div
                    key={t.id_reserva ?? idx}
                    className="rounded-2xl p-4 border transition-all space-y-2.5"
                    style={{
                      background: "rgba(255, 255, 255, 0.03)",
                      borderColor: isExternalAssist
                        ? "rgba(245, 158, 11, 0.35)"
                        : "rgba(168, 85, 247, 0.28)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[9px] uppercase tracking-wider text-purple-300 font-semibold">
                          {t.city} · {t.venueName}
                        </span>
                        <h4 className="font-display font-bold text-white text-sm leading-tight mt-0.5">
                          {t.eventTitle}
                        </h4>
                        <p className="font-mono text-[11px] text-white/50 mt-0.5">{t.eventDate}</p>
                      </div>
                      <span
                        className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                          isExternalAssist
                            ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                            : allAttended
                            ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                            : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                        }`}
                      >
                        {isExternalAssist
                          ? "ASISTIDO SIN VERIFICACIÓN"
                          : allAttended
                          ? "ASISTIDA ✓"
                          : "VIGENTE"}
                      </span>
                    </div>

                    {isExternalAssist ? (
                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-dashed border-amber-500/35 font-mono text-[10px] text-amber-100/85">
                        Derivado a boletería externa ({t.provider}). No genera QR de puerta ni habilita reseñas verificadas.
                      </div>
                    ) : (
                      <>
                        {t.qrCodeUrl && (
                          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/10">
                            <img
                              src={t.qrCodeUrl}
                              alt={`QR ${t.ticketId}`}
                              className="w-16 h-16 rounded-lg bg-white p-1 flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-mono text-[10px] text-white/50">
                                {t.entradasQr && t.entradasQr.length > 1
                                  ? `${t.entradasQr.length} códigos QR únicos`
                                  : "Código QR de Acceso"}
                              </p>
                              <p className="font-mono text-xs font-bold text-purple-300 truncate">
                                {t.ticketId}
                              </p>
                              <p className="font-mono text-[11px] text-white mt-0.5">
                                {t.quantity} {t.quantity === 1 ? "cupo" : "cupos"} · $
                                {Math.round(t.totalPaid).toLocaleString("es-CL")} CLP
                              </p>
                            </div>
                          </div>
                        )}
                        {t.entradasQr && t.entradasQr.length > 1 && (
                          <div className="flex flex-wrap gap-1">
                            {t.entradasQr.map((q) => (
                              <span
                                key={q.id_entrada_qr}
                                className="font-mono text-[9px] px-2 py-0.5 rounded bg-black/40 border border-white/10 text-white/75"
                              >
                                {q.codigo_qr} ({q.estado_qr})
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1">
                          <span className="font-mono text-[10px] text-emerald-300/80">
                            Enviado vía Resend (&lt; 60s)
                          </span>
                          {t.id_reserva && (
                            <button
                              type="button"
                              disabled={resendingId === t.id_reserva}
                              onClick={() => handleResendQr(t)}
                              className="px-2.5 py-1 rounded-lg bg-purple-600/30 hover:bg-purple-600/50 border border-purple-400/40 font-mono text-[10px] text-purple-100 cursor-pointer disabled:opacity-50"
                            >
                              {resendingId === t.id_reserva ? "Reenviando..." : "📩 Reenviar QR"}
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )
          ) : tab === "cards" ? (
            <div className="space-y-4">
              <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 font-mono text-[10px] text-cyan-200 leading-relaxed">
                Sandbox Tokenizado (tipo Webpay Oneclick · máx. 5 tarjetas). Por seguridad PCI nunca solicitamos ni almacenamos PAN completo ni CVV.
              </div>

              <form onSubmit={handleAddCard} className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <h4 className="font-display font-bold text-xs text-white">Asociar Tarjeta Sandbox</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={cardType}
                    onChange={(e) => setCardType(e.target.value as "FISICA" | "VIRTUAL")}
                    className="px-2.5 py-2 rounded-xl bg-[#0e0921] border border-white/15 text-xs text-white"
                  >
                    <option value="FISICA">Tarjeta Física</option>
                    <option value="VIRTUAL">Tarjeta Virtual</option>
                  </select>
                  <select
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value)}
                    className="px-2.5 py-2 rounded-xl bg-[#0e0921] border border-white/15 text-xs text-white"
                  >
                    <option value="Visa">Visa</option>
                    <option value="Mastercard">Mastercard</option>
                    <option value="Mach Virtual">Mach Virtual</option>
                    <option value="CuentaRUT">CuentaRUT</option>
                  </select>
                  <input
                    required
                    maxLength={4}
                    pattern="\d{4}"
                    value={cardLast4}
                    onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="Últimos 4 dígitos (4242)"
                    className="px-2.5 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                  />
                  <input
                    value={cardAlias}
                    onChange={(e) => setCardAlias(e.target.value)}
                    placeholder="Alias (ej: Débito Personal)"
                    className="px-2.5 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={cardLoading || cards.length >= 5}
                  className="w-full py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 font-display font-bold text-xs text-white cursor-pointer disabled:opacity-40"
                >
                  {cards.length >= 5 ? "Límite de 5 tarjetas alcanzado" : cardLoading ? "Tokenizando..." : "+ Guardar Tarjeta Tokenizada"}
                </button>
              </form>

              <div className="space-y-2">
                {cards.length === 0 ? (
                  <p className="font-mono text-xs text-white/45 text-center py-4">Sin tarjetas guardadas aún.</p>
                ) : (
                  cards.map((c) => (
                    <div
                      key={c.id_medio_pago}
                      className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-display font-bold text-xs text-white">
                          {c.marca} •••• {c.ultimos_4}{" "}
                          <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 ml-1">
                            {c.tipo}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-white/50">{c.alias}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCard(c.id_medio_pago)}
                        className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/30 border border-red-500/30 font-mono text-[10px] text-red-200 cursor-pointer"
                      >
                        Eliminar
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.length === 0 ? (
                <p className="font-mono text-xs text-white/45 text-center py-8">No tienes alertas recientes.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id_notificacion}
                    className={`p-3.5 rounded-2xl border space-y-1.5 ${
                      n.leida
                        ? "bg-white/[0.02] border-white/10 opacity-75"
                        : "bg-purple-500/10 border-purple-400/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-xs text-white">{n.titulo}</span>
                      {!n.leida && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.id_notificacion)}
                          className="font-mono text-[9px] px-2 py-0.5 rounded bg-white/10 text-cyan-200 cursor-pointer"
                        >
                          Marcar leída
                        </button>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-white/70 leading-relaxed">{n.mensaje}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from "react";
import type { AuthUser, BackendNotificationItem } from "../types";
import {
  fetchAdminAlmostSoldOutApi,
  fetchAdminEventsApi,
  fetchAdminInactiveUsersApi,
  fetchAdminVenuesApi,
  fetchNotificationsApi,
  getBackendHealth,
  markNotificationReadApi,
  validateAdminEventApi,
  validateAdminVenueApi,
  type BackendHealth,
  type DbEventItem,
  type DbVenueItem,
} from "../api";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser;
  onDataChanged: () => void;
  onNotify: (title: string, message: string, type: "success" | "info" | "warning" | "error") => void;
}

export default function AdminDashboardModal({ isOpen, onClose, authUser, onDataChanged, onNotify }: Props) {
  const [tab, setTab] = useState<"locales" | "eventos" | "analitica">("locales");
  const [filterStatus, setFilterStatus] = useState<"PENDIENTE" | "TODOS">("PENDIENTE");
  const [venues, setVenues] = useState<Array<DbVenueItem & { host_nombre?: string; host_email?: string }>>([]);
  const [events, setEvents] = useState<DbEventItem[]>([]);
  const [alerts, setAlerts] = useState<BackendNotificationItem[]>([]);
  const [fomoEvents, setFomoEvents] = useState<Array<{ id_evento: number; titulo: string; nombre_local: string; aforo_disponible: number; aforo_total: number }>>([]);
  const [inactiveUsers, setInactiveUsers] = useState<Array<{ id_usuario: number; nombre: string; rol: string }>>([]);
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [loading, setLoading] = useState(false);

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const [vList, eList, notifList, fomo, inactive, h] = await Promise.all([
        fetchAdminVenuesApi(),
        fetchAdminEventsApi(),
        fetchNotificationsApi(),
        fetchAdminAlmostSoldOutApi(),
        fetchAdminInactiveUsersApi(),
        getBackendHealth(),
      ]);
      setVenues(vList);
      setEvents(eList);
      setAlerts(notifList);
      setFomoEvents(fomo);
      setInactiveUsers(inactive);
      setHealth(h);
    } catch (err: unknown) {
      onNotify("Error Admin", err instanceof Error ? err.message : "Error cargando auditoría", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadAdminData();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const displayedVenues =
    filterStatus === "PENDIENTE" ? venues.filter((v) => v.estado_validacion === "PENDIENTE") : venues;
  const creatingEvents = events.filter((e) => e.estado_evento === "CREANDO");
  const displayedEvents = filterStatus === "PENDIENTE" ? creatingEvents : events;

  const handleValidateVenue = async (venueId: number, name: string, estado: "APROBADO" | "RECHAZADO") => {
    let motivo: string | undefined;
    if (estado === "RECHAZADO") {
      const input = window.prompt(`Motivo de rechazo para "${name}":`, "Documentación incompleta");
      if (input === null) return;
      motivo = input.trim();
    }
    try {
      await validateAdminVenueApi(venueId, estado, motivo);
      onNotify(
        estado === "APROBADO" ? "Local Aprobado" : "Local Rechazado",
        `"${name}" → ${estado}. Notificación dual enviada al Administrador de Local.`,
        estado === "APROBADO" ? "success" : "warning"
      );
      await loadAdminData();
      onDataChanged();
    } catch (err: unknown) {
      onNotify("Error al validar local", err instanceof Error ? err.message : "Error inesperado", "error");
    }
  };

  const handleValidateEvent = async (eventId: number, titulo: string, estado: "APROBADO" | "RECHAZADO") => {
    let motivo: string | undefined;
    if (estado === "RECHAZADO") {
      const input = window.prompt(`Motivo de rechazo para evento "${titulo}":`, "Parámetros o aforo fuera de rango");
      if (input === null) return;
      motivo = input.trim();
    }
    try {
      await validateAdminEventApi(eventId, estado, motivo);
      onNotify(
        estado === "APROBADO" ? "Evento Aprobado" : "Evento Rechazado",
        `"${titulo}" → ${estado} (verificado aforo <= capacidad del local).`,
        estado === "APROBADO" ? "success" : "warning"
      );
      await loadAdminData();
      onDataChanged();
    } catch (err: unknown) {
      onNotify("No se pudo validar evento", err instanceof Error ? err.message : "Error", "error");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-4xl h-[90vh] rounded-3xl border border-cyan-500/35 flex flex-col overflow-hidden"
        style={{
          background: "linear-gradient(160deg, #091326 0%, #070614 100%)",
          boxShadow: "0 0 60px rgba(6, 182, 212, 0.25)",
        }}
      >
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-cyan-300 font-bold">
              Administrador Global DondeE · {authUser.nombre}
            </span>
            <h2 className="font-display font-bold text-xl text-white">Moderación de Locales, Eventos y Salud Híbrida</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de Administrador"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-white/70 flex items-center justify-center border border-white/10 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="flex px-5 pt-3 gap-2 border-b border-white/10 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab("locales")}
            className={`px-4 py-2.5 text-xs font-display font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              tab === "locales" ? "border-cyan-400 text-cyan-300" : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            🏛️ Locales ({venues.filter((v) => v.estado_validacion === "PENDIENTE").length} pend.)
          </button>
          <button
            type="button"
            onClick={() => setTab("eventos")}
            className={`px-4 py-2.5 text-xs font-display font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              tab === "eventos" ? "border-pink-400 text-pink-300" : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            🎉 Eventos CREANDO ({creatingEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("analitica")}
            className={`px-4 py-2.5 text-xs font-display font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              tab === "analitica" ? "border-purple-400 text-purple-300" : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            🔔 Alertas &amp; Salud BD
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab !== "analitica" && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFilterStatus("PENDIENTE")}
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border cursor-pointer ${
                  filterStatus === "PENDIENTE" ? "bg-amber-500/20 border-amber-400 text-amber-200 font-bold" : "bg-white/5 border-white/10 text-white/60"
                }`}
              >
                Solo Pendientes
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus("TODOS")}
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border cursor-pointer ${
                  filterStatus === "TODOS" ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-bold" : "bg-white/5 border-white/10 text-white/60"
                }`}
              >
                Ver Todos
              </button>
            </div>
          )}

          {loading ? (
            <p className="font-mono text-xs text-white/50">Consultando PostgreSQL y MongoDB Atlas...</p>
          ) : tab === "locales" ? (
            displayedVenues.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 text-center font-mono text-xs text-white/60">
                No hay locales en esta vista.
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedVenues.map((v) => (
                  <div key={v.id_recinto} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-sm text-white">{v.nombre_local}</span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/10 text-white/70">{v.ciudad}</span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-200">
                          {v.modalidad_entradas || "HIBRIDO"}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-white/55">{v.direccion} · Aforo Máx: {v.aforo_total}</p>
                      <p className="font-mono text-[11px] text-cyan-300">
                        Patente: <strong>{v.patente_municipal}</strong> · Admin Local: {v.host_nombre} ({v.host_email})
                      </p>
                      {v.documentos && v.documentos.length > 0 && (
                        <div className="font-mono text-[10px] text-emerald-300">
                          Docs SHA-256: {v.documentos.map((d) => `${d.tipo_doc} (${d.sha256_hash.slice(0, 10)}...)`).join(", ")}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {v.estado_validacion !== "APROBADO" && (
                        <button type="button" onClick={() => handleValidateVenue(v.id_recinto, v.nombre_local, "APROBADO")} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold text-xs cursor-pointer">
                          Aprobar
                        </button>
                      )}
                      {v.estado_validacion !== "RECHAZADO" && (
                        <button type="button" onClick={() => handleValidateVenue(v.id_recinto, v.nombre_local, "RECHAZADO")} className="px-3 py-1.5 rounded-xl bg-red-600/80 hover:bg-red-500 text-white font-display font-bold text-xs cursor-pointer">
                          Rechazar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : tab === "eventos" ? (
            displayedEvents.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 text-center font-mono text-xs text-white/60">
                No hay eventos en estado {filterStatus}.
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedEvents.map((ev) => (
                  <div key={ev.id_evento} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-white">{ev.titulo}</span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-200">{ev.estado_evento}</span>
                      </div>
                      <p className="font-mono text-[11px] text-white/55 mt-0.5">
                        {ev.nombre_local} ({ev.ciudad}) · {ev.fecha_hora}
                      </p>
                      <p className="font-mono text-[11px] text-cyan-300 mt-0.5">
                        Aforo solicitado: <strong>{ev.aforo_total}</strong> / Máx. local: <strong>{ev.aforo_maximo_local ?? "—"}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {ev.estado_evento !== "APROBADO" && (
                        <button type="button" onClick={() => handleValidateEvent(ev.id_evento, ev.titulo, "APROBADO")} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold text-xs cursor-pointer">
                          Aprobar Aforo
                        </button>
                      )}
                      {ev.estado_evento !== "RECHAZADO" && (
                        <button type="button" onClick={() => handleValidateEvent(ev.id_evento, ev.titulo, "RECHAZADO")} className="px-3 py-1.5 rounded-xl bg-red-600/80 hover:bg-red-500 text-white font-display font-bold text-xs cursor-pointer">
                          Rechazar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {health && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                    <div className="font-mono text-[10px] uppercase text-emerald-300 font-bold">Base NoSQL (MongoDB)</div>
                    <div className="font-display font-bold text-sm text-white mt-1">{health.engine}</div>
                    <div className="font-mono text-[11px] text-white/60 mt-1">
                      Recintos: {health.venues_count} · Eventos: {health.events_count}
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/30">
                    <div className="font-mono text-[10px] uppercase text-cyan-300 font-bold">Base Relacional (SQL Parametrizado)</div>
                    <div className="font-display font-bold text-sm text-white mt-1">{health.relational_database?.mode}</div>
                    <div className="font-mono text-[11px] text-white/60 mt-1">
                      Motor: {health.relational_database?.pgVersion}
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-2xl p-4 bg-white/[0.03] border border-white/10 space-y-2">
                <h3 className="font-display font-bold text-sm text-cyan-300">🔔 Alertas del Sistema (incluye Evento Cancelado)</h3>
                {alerts.length === 0 ? (
                  <p className="font-mono text-xs text-white/50">Sin alertas pendientes.</p>
                ) : (
                  alerts.map((a) => (
                    <div key={a.id_notificacion} className={`p-3 rounded-xl border ${a.leida ? "bg-white/[0.02] border-white/10 opacity-70" : "bg-red-500/10 border-red-400/40"}`}>
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-display font-bold text-xs text-white">{a.titulo}</span>
                        {!a.leida && (
                          <button
                            type="button"
                            onClick={async () => {
                              await markNotificationReadApi(a.id_notificacion);
                              loadAdminData();
                            }}
                            className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/10 text-cyan-200 cursor-pointer"
                          >
                            Leída
                          </button>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-white/75 mt-1">{a.mensaje}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-2xl p-4 bg-white/[0.03] border border-white/10">
                <h3 className="font-display font-bold text-sm text-amber-300 mb-2">🔥 Eventos en Stock Crítico (Aforo ≤ 20%)</h3>
                <div className="space-y-2">
                  {fomoEvents.slice(0, 6).map((ev) => (
                    <div key={ev.id_evento} className="flex items-center justify-between text-xs font-mono border-b border-white/5 pb-1.5">
                      <span className="text-white/85 truncate pr-2">{ev.titulo} ({ev.nombre_local})</span>
                      <span className="text-red-300 font-bold whitespace-nowrap">{ev.aforo_disponible}/{ev.aforo_total} cupos</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl p-4 bg-white/[0.03] border border-white/10">
                <h3 className="font-display font-bold text-sm text-purple-300 mb-2">👥 Usuarios Registrados Sin Compras ({inactiveUsers.length})</h3>
                <div className="flex flex-wrap gap-2">
                  {inactiveUsers.map((u) => (
                    <span key={u.id_usuario} className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 font-mono text-[11px] text-white/75">
                      {u.nombre} ({u.rol})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

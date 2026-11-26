import React, { useEffect, useState } from "react";
import type { AuthUser, TicketingMode, VenueDocumentMeta } from "../types";
import {
  computeSha256Hex,
  createHostEventApi,
  createHostValidatorApi,
  createHostVenueApi,
  fetchHostEventsApi,
  fetchHostVenuesApi,
  updateHostEventStatusApi,
  updateHostEventStockApi,
  type DbEventItem,
  type DbVenueItem,
} from "../api";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser;
  onDataChanged: () => void;
  onOpenValidatorScanner: () => void;
  onNotify: (title: string, message: string, type: "success" | "info" | "warning" | "error") => void;
}

const CITY_COORDS: Record<"Valparaíso" | "Viña del Mar" | "Santiago", { lat: number; lng: number }> = {
  "Valparaíso": { lat: -33.0442, lng: -71.6247 },
  "Viña del Mar": { lat: -33.0185, lng: -71.5552 },
  "Santiago": { lat: -33.4378, lng: -70.6504 },
};

export default function HostDashboardModal({
  isOpen,
  onClose,
  authUser,
  onDataChanged,
  onOpenValidatorScanner,
  onNotify,
}: Props) {
  const [tab, setTab] = useState<"venues" | "events" | "stock" | "validators">("venues");
  const [hostVenues, setHostVenues] = useState<DbVenueItem[]>([]);
  const [hostEvents, setHostEvents] = useState<DbEventItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Nuevo Recinto + Docs Ultraligeros (HU-06)
  const [venueName, setVenueName] = useState("");
  const [venueAddress, setVenueAddress] = useState("");
  const [venueSector, setVenueSector] = useState("Cerro Alegre");
  const [venueCity, setVenueCity] = useState<"Valparaíso" | "Viña del Mar" | "Santiago">("Valparaíso");
  const [venueType, setVenueType] = useState<"club" | "pub" | "bar">("pub");
  const [venuePatent, setVenuePatent] = useState("");
  const [venueMode, setVenueMode] = useState<TicketingMode>("HIBRIDO");
  const [venueExtUrl, setVenueExtUrl] = useState("https://www.passline.com");
  const [venueCap, setVenueCap] = useState(180);
  const [venuePrice, setVenuePrice] = useState(5000);
  const [docType, setDocType] = useState<VenueDocumentMeta["tipo_doc"]>("PATENTE_ALCOHOLES");
  const [venueDocs, setVenueDocs] = useState<VenueDocumentMeta[]>([]);

  // Nuevo Evento (CREANDO - HU-07)
  const [selectedVenueId, setSelectedVenueId] = useState<number>(0);
  const [evTitle, setEvTitle] = useState("");
  const [evDesc, setEvDesc] = useState("");
  const [evDate, setEvDate] = useState("Sáb 28 Nov · 23:00");
  const [evGenre, setEvGenre] = useState("Electrónica · House");
  const [evPrice, setEvPrice] = useState(10000);
  const [evCap, setEvCap] = useState(120);

  // Validador de Puerta (HU-07)
  const [valName, setValName] = useState("");
  const [valEmail, setValEmail] = useState("");
  const [valPass, setValPass] = useState("");

  const loadHostData = async () => {
    setLoading(true);
    try {
      const [vData, eData] = await Promise.all([fetchHostVenuesApi(), fetchHostEventsApi()]);
      setHostVenues(vData);
      setHostEvents(eData);
      const firstApproved = vData.find((v) => v.estado_validacion === "APROBADO");
      if (firstApproved && !selectedVenueId) {
        setSelectedVenueId(firstApproved.id_recinto);
      }
    } catch (err: unknown) {
      onNotify("Error", err instanceof Error ? err.message : "No se pudieron cargar tus datos", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadHostData();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const approvedVenues = hostVenues.filter((v) => v.estado_validacion === "APROBADO");

  const handleAttachDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sha256 = await computeSha256Hex(file);
      const meta: VenueDocumentMeta = {
        tipo_doc: docType,
        nombre_archivo: file.name,
        mime_type: file.type || "application/pdf",
        tamano_bytes: file.size,
        sha256_hash: sha256,
        ficha_resumen: {
          folio: venuePatent.trim() || "POR_VERIFICAR",
          seguridad_vigente: true,
        },
      };
      setVenueDocs((prev) => [...prev.filter((d) => d.tipo_doc !== docType), meta]);
      onNotify("Huella SHA-256 calculada", `${file.name} (${sha256.slice(0, 12)}...) listo sin subir binarios.`, "success");
    } catch {
      onNotify("Error", "No se pudo leer el documento localmente.", "error");
    } finally {
      e.target.value = "";
    }
  };

  const handleCreateVenue = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const coords = CITY_COORDS[venueCity];
      await createHostVenueApi({
        nombre_local: venueName,
        direccion: venueAddress,
        sector: venueSector,
        ciudad: venueCity,
        tipo: venueType,
        lat: coords.lat,
        lng: coords.lng,
        patente_municipal: venuePatent,
        modalidad_entradas: venueMode,
        url_boleteria_externa: venueMode === "NATIVO_DONDEE" ? null : venueExtUrl,
        aforo_total: venueCap,
        precio_entrada: venuePrice,
        documentos: venueDocs,
      });
      onNotify(
        "Local enviado a revisión",
        `"${venueName}" (${venueMode}) quedó en estado PENDIENTE para auditoría del Administrador Global.`,
        "info"
      );
      setVenueName("");
      setVenueAddress("");
      setVenuePatent("");
      setVenueDocs([]);
      await loadHostData();
      onDataChanged();
    } catch (err: unknown) {
      onNotify("Error al registrar", err instanceof Error ? err.message : "Error inesperado", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVenueId) {
      onNotify("Atención", "Necesitas un local APROBADO para crear un evento.", "warning");
      return;
    }
    setSubmitting(true);
    try {
      await createHostEventApi({
        titulo: evTitle,
        descripcion: evDesc,
        fecha_hora: evDate,
        precio_entrada: evPrice,
        categoria_musical: evGenre,
        aforo_total: evCap,
        id_recinto: selectedVenueId,
      });
      onNotify(
        "Evento en revisión (CREANDO)",
        `"${evTitle}" fue enviado al Administrador Global para validar parámetros y aforo.`,
        "info"
      );
      setEvTitle("");
      setEvDesc("");
      await loadHostData();
      onDataChanged();
      setTab("stock");
    } catch (err: unknown) {
      onNotify("No se pudo crear", err instanceof Error ? err.message : "Error inesperado", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustStock = async (ev: DbEventItem, delta: number) => {
    const cap = Number(ev.aforo_total ?? 100);
    const nextAvail = Math.max(0, Math.min(cap, Number(ev.aforo_disponible) + delta));
    try {
      await updateHostEventStockApi(ev.id_evento, nextAvail);
      onNotify("Stock Actualizado", `${ev.titulo}: ${nextAvail}/${cap} cupos disponibles.`, "success");
      await loadHostData();
      onDataChanged();
    } catch (err: unknown) {
      onNotify("Error de Stock", err instanceof Error ? err.message : "No se pudo actualizar", "error");
    }
  };

  const handleLifecycleAction = async (
    ev: DbEventItem,
    action: "CONFIRM_ZERO_STOCK" | "REALIZADO" | "CANCELADO"
  ) => {
    let motivo: string | undefined;
    if (action === "CANCELADO") {
      const promptMsg = window.prompt(
        `Motivo de cancelación para "${ev.titulo}" (se enviará correo de reembolso externo a los asistentes y alerta al Administrador):`,
        "Motivo de fuerza mayor"
      );
      if (promptMsg === null) return;
      motivo = promptMsg.trim() || "Cancelación informada por el local";
    }

    try {
      const res = await updateHostEventStatusApi(ev.id_evento, action, motivo);
      const label =
        action === "CONFIRM_ZERO_STOCK"
          ? "Burbuja ocultada del mapa por agotamiento (0 cupos)"
          : action === "REALIZADO"
          ? "Evento marcado REALIZADO (reseñas verificadas habilitadas)"
          : `Evento CANCELADO (${res.notified_attendees} asistente(s) notificado(s) y alerta enviada al Admin)`;
      onNotify("Estado Actualizado", label, action === "CANCELADO" ? "warning" : "success");
      await loadHostData();
      onDataChanged();
    } catch (err: unknown) {
      onNotify("Error", err instanceof Error ? err.message : "No se pudo cambiar estado", "error");
    }
  };

  const handleCreateValidator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVenueId) {
      onNotify("Atención", "Selecciona un local aprobado.", "warning");
      return;
    }
    setSubmitting(true);
    try {
      const created = await createHostValidatorApi({
        nombre: valName,
        email: valEmail,
        password: valPass,
        id_recinto: selectedVenueId,
      });
      onNotify("Validador Creado", `Cuenta de puerta creada para ${created.email} (rol VALIDADOR).`, "success");
      setValName("");
      setValEmail("");
      setValPass("");
    } catch (err: unknown) {
      onNotify("Error", err instanceof Error ? err.message : "No se pudo crear validador", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-3xl h-[90vh] rounded-3xl border border-pink-500/35 flex flex-col overflow-hidden"
        style={{
          background: "linear-gradient(160deg, #130b29 0%, #070614 100%)",
          boxShadow: "0 0 60px rgba(236, 72, 153, 0.25)",
        }}
      >
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-pink-300 font-bold">
              Administrador de Local · {authUser.nombre}
            </span>
            <h2 className="font-display font-bold text-xl text-white">Locales, Documentación, Eventos y Puerta</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-white/70 flex items-center justify-center border border-white/10 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="flex px-5 pt-3 gap-2 border-b border-white/10 overflow-x-auto">
          {[
            { id: "venues" as const, label: `🏛️ Locales (${hostVenues.length})` },
            { id: "events" as const, label: "🎉 Crear Evento" },
            { id: "stock" as const, label: `📊 Ciclo y Cupos (${hostEvents.length})` },
            { id: "validators" as const, label: "📱 Validadores Puerta" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2.5 text-xs font-display font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
                tab === item.id ? "border-pink-500 text-pink-300" : "border-transparent text-white/50 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === "venues" && (
            <>
              <form onSubmit={handleCreateVenue} className="rounded-2xl p-4 bg-white/[0.03] border border-white/10 space-y-3">
                <h3 className="font-display font-bold text-sm text-white">Registrar Nuevo Local Comercial</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    value={venueName}
                    onChange={(e) => setVenueName(e.target.value)}
                    placeholder="Nombre del local"
                    className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                  />
                  <input
                    required
                    value={venuePatent}
                    onChange={(e) => setVenuePatent(e.target.value)}
                    placeholder="Patente municipal (ej: PAT-VALP-2026)"
                    className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white uppercase"
                  />
                  <input
                    required
                    value={venueAddress}
                    onChange={(e) => setVenueAddress(e.target.value)}
                    placeholder="Dirección exacta"
                    className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                  />
                  <input
                    value={venueSector}
                    onChange={(e) => setVenueSector(e.target.value)}
                    placeholder="Sector / Barrio"
                    className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                  />
                  <select
                    value={venueCity}
                    onChange={(e) => setVenueCity(e.target.value as "Valparaíso" | "Viña del Mar" | "Santiago")}
                    className="px-3 py-2 rounded-xl bg-[#0e0921] border border-white/15 text-xs text-white"
                  >
                    <option value="Valparaíso">Valparaíso</option>
                    <option value="Viña del Mar">Viña del Mar</option>
                    <option value="Santiago">Santiago</option>
                  </select>
                  <select
                    value={venueType}
                    onChange={(e) => setVenueType(e.target.value as "club" | "pub" | "bar")}
                    className="px-3 py-2 rounded-xl bg-[#0e0921] border border-white/15 text-xs text-white"
                  >
                    <option value="club">Club / Discoteca</option>
                    <option value="pub">Pub / Cervecería</option>
                    <option value="bar">Bar / Lounge</option>
                  </select>

                  <select
                    value={venueMode}
                    onChange={(e) => setVenueMode(e.target.value as TicketingMode)}
                    className="px-3 py-2 rounded-xl bg-[#0e0921] border border-purple-500/40 text-xs text-purple-200"
                  >
                    <option value="NATIVO_DONDEE">Boletería Nativa DondeE</option>
                    <option value="HIBRIDO">Sistema Híbrido (DondeE + Propia)</option>
                    <option value="EXTERNO">Plataforma Externa (Asistido sin verificación)</option>
                  </select>
                  {venueMode !== "NATIVO_DONDEE" && (
                    <input
                      required
                      type="url"
                      value={venueExtUrl}
                      onChange={(e) => setVenueExtUrl(e.target.value)}
                      placeholder="URL boletería externa (https://...)"
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                    />
                  )}

                  <div className="flex items-center gap-2">
                    <label className="font-mono text-[10px] text-white/60 w-24">Aforo Local:</label>
                    <input
                      type="number"
                      min={20}
                      max={5000}
                      value={venueCap}
                      onChange={(e) => setVenueCap(Number(e.target.value))}
                      className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="font-mono text-[10px] text-white/60 w-24">Base CLP:</label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={venuePrice}
                      onChange={(e) => setVenuePrice(Number(e.target.value))}
                      className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                    />
                  </div>
                </div>

                {/* Documentación Ultraligera Vercel: Metadatos + SHA-256 + Ficha (< 1 KB) */}
                <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 space-y-2">
                  <p className="font-mono text-[10px] text-cyan-200 font-bold">
                    Documentación Legal Ultraligera (Metadatos + Huella SHA-256 &lt; 1 KB, sin archivos pesados):
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value as VenueDocumentMeta["tipo_doc"])}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0e0921] border border-white/15 text-[11px] text-white"
                    >
                      <option value="PATENTE_ALCOHOLES">Patente Alcoholes</option>
                      <option value="EVENTOS_MASIVOS">Permiso Eventos Masivos</option>
                      <option value="PLAN_SEGURIDAD">Medidas de Seguridad</option>
                    </select>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={handleAttachDoc}
                      className="text-[11px] font-mono text-white/75"
                    />
                  </div>
                  {venueDocs.length > 0 && (
                    <div className="space-y-1">
                      {venueDocs.map((d) => (
                        <div key={d.sha256_hash} className="font-mono text-[10px] text-emerald-300">
                          ✓ {d.tipo_doc}: {d.nombre_archivo} · SHA-256: {d.sha256_hash.slice(0, 16)}...
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl font-display font-bold text-xs text-white bg-gradient-to-r from-pink-600 to-purple-600 cursor-pointer"
                >
                  {submitting ? "Enviando..." : "Solicitar Alta de Local"}
                </button>
              </form>

              <div className="space-y-2.5">
                <h3 className="font-display font-bold text-sm text-white">Tus Locales Registrados</h3>
                {loading ? (
                  <p className="font-mono text-xs text-white/50">Cargando locales...</p>
                ) : hostVenues.length === 0 ? (
                  <p className="font-mono text-xs text-white/50">Aún no registras locales.</p>
                ) : (
                  hostVenues.map((v) => (
                    <div key={v.id_recinto} className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-display font-bold text-sm text-white">
                          {v.nombre_local} · <span className="text-purple-300 text-xs">{v.modalidad_entradas || "HIBRIDO"}</span>
                        </div>
                        <div className="font-mono text-[11px] text-white/55">
                          {v.direccion} ({v.ciudad}) · Patente: <span className="text-cyan-300">{v.patente_municipal}</span> · Aforo máx: {v.aforo_total}
                        </div>
                      </div>
                      <span
                        className={`font-mono text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                          v.estado_validacion === "APROBADO"
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                            : v.estado_validacion === "RECHAZADO"
                            ? "bg-red-500/20 text-red-300 border-red-500/40"
                            : "bg-amber-500/20 text-amber-300 border-amber-500/40"
                        }`}
                      >
                        {v.estado_validacion}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {tab === "events" && (
            <form onSubmit={handleCreateEvent} className="rounded-2xl p-4 bg-white/[0.03] border border-white/10 space-y-3">
              <h3 className="font-display font-bold text-sm text-white">Crear Evento (Estado Inicial: CREANDO)</h3>
              {approvedVenues.length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 font-mono text-xs text-amber-200">
                  Necesitas al menos un local APROBADO por el Administrador Global para crear eventos.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block font-mono text-[10px] text-white/70 mb-1">Local Aprobado</label>
                      <select
                        value={selectedVenueId}
                        onChange={(e) => setSelectedVenueId(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-[#0e0921] border border-white/15 text-xs text-white"
                      >
                        {approvedVenues.map((v) => (
                          <option key={v.id_recinto} value={v.id_recinto}>
                            {v.nombre_local} ({v.ciudad} · Máx {v.aforo_total} cupos)
                          </option>
                        ))}
                      </select>
                    </div>
                    <input required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Título del evento" className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                    <input required value={evGenre} onChange={(e) => setEvGenre(e.target.value)} placeholder="Género musical" className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                    <input required value={evDate} onChange={(e) => setEvDate(e.target.value)} placeholder="Fecha y horario" className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                    <div className="grid grid-cols-2 gap-2">
                      <input type="number" min={0} step={500} value={evPrice} onChange={(e) => setEvPrice(Number(e.target.value))} placeholder="Precio CLP" className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                      <input type="number" min={1} value={evCap} onChange={(e) => setEvCap(Number(e.target.value))} placeholder="Aforo" className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                    </div>
                    <textarea required rows={2} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Descripción del evento" className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                  </div>
                  <button type="submit" disabled={submitting} className="px-4 py-2.5 rounded-xl font-display font-bold text-xs text-white bg-gradient-to-r from-purple-600 to-pink-600 cursor-pointer">
                    {submitting ? "Enviando..." : "Enviar a Aprobación Admin (CREANDO)"}
                  </button>
                </>
              )}
            </form>
          )}

          {tab === "stock" && (
            <div className="space-y-3">
              <h3 className="font-display font-bold text-sm text-white">Ciclo de Vida (CREANDO → APROBADO → REALIZADO / CANCELADO)</h3>
              {hostEvents.length === 0 ? (
                <p className="font-mono text-xs text-white/50">No tienes eventos creados todavía.</p>
              ) : (
                hostEvents.map((ev) => {
                  const total = Number(ev.aforo_total ?? 100);
                  const avail = Number(ev.aforo_disponible);
                  const estado = ev.estado_evento || "APROBADO";
                  return (
                    <div key={ev.id_evento} className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-sm text-white">{ev.titulo}</span>
                            <span className="font-mono text-[9px] px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/40 text-purple-200">
                              {estado}
                            </span>
                            {ev.stock_cero_confirmado && (
                              <span className="font-mono text-[9px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-200">
                                OCULTO EN MAPA (0 CUPOS)
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-white/55 mt-0.5">
                            {ev.nombre_local} · {ev.fecha_hora} · ${Math.round(ev.precio_entrada).toLocaleString("es-CL")} CLP
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-emerald-300">
                          {avail} / {total} cupos
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {estado === "APROBADO" && (
                          <>
                            <button type="button" onClick={() => handleAdjustStock(ev, -5)} className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono text-white cursor-pointer">
                              -5 cupos
                            </button>
                            <button type="button" onClick={() => handleAdjustStock(ev, +5)} className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono text-white cursor-pointer">
                              +5 cupos
                            </button>
                            {avail === 0 && !ev.stock_cero_confirmado && (
                              <button
                                type="button"
                                onClick={() => handleLifecycleAction(ev, "CONFIRM_ZERO_STOCK")}
                                className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-[11px] font-mono text-amber-200 cursor-pointer"
                              >
                                Confirmar Cierre (0 cupos)
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleLifecycleAction(ev, "REALIZADO")}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600/30 border border-emerald-400/50 text-[11px] font-display font-bold text-emerald-200 cursor-pointer"
                            >
                              ✓ Marcar REALIZADO
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLifecycleAction(ev, "CANCELADO")}
                              className="px-2.5 py-1 rounded-lg bg-red-600/30 border border-red-400/50 text-[11px] font-display font-bold text-red-200 cursor-pointer"
                            >
                              Cancelar Evento
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "validators" && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-display font-bold text-sm text-emerald-200">Validación de QR en Puerta</h4>
                  <p className="font-mono text-[11px] text-white/65">Escanea boletos en la entrada o crea cuentas para tu personal (`VALIDADOR`).</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenValidatorScanner();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-display font-bold text-xs cursor-pointer"
                >
                  📱 Abrir Escáner QR
                </button>
              </div>

              <form onSubmit={handleCreateValidator} className="rounded-2xl p-4 bg-white/[0.03] border border-white/10 space-y-3">
                <h3 className="font-display font-bold text-sm text-white">Crear Cuenta de Personal Validador</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={selectedVenueId}
                    onChange={(e) => setSelectedVenueId(Number(e.target.value))}
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#0e0921] border border-white/15 text-xs text-white"
                  >
                    {hostVenues.map((v) => (
                      <option key={v.id_recinto} value={v.id_recinto}>
                        Asignar a: {v.nombre_local}
                      </option>
                    ))}
                  </select>
                  <input required value={valName} onChange={(e) => setValName(e.target.value)} placeholder="Nombre completo del validador" className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                  <input required type="email" value={valEmail} onChange={(e) => setValEmail(e.target.value)} placeholder="Correo acceso puerta" className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                  <input required type="password" minLength={8} value={valPass} onChange={(e) => setValPass(e.target.value)} placeholder="Contraseña (mín. 8 + 1 número)" className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white" />
                </div>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl font-display font-bold text-xs text-white bg-gradient-to-r from-emerald-600 to-teal-600 cursor-pointer">
                  Crear Validador de Local
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

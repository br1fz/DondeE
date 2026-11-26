import React, { useState } from "react";
import type { UserCoordinates } from "../utils/geo";
import { SANTIAGO_CENTER, VALPARAISO_CENTER, VINA_DEL_MAR_CENTER } from "../utils/geo";

interface Props {
  isOpen: boolean;
  onLocationGranted: (coords: UserCoordinates) => void;
  onLocationDismiss: () => void;
}

export default function GeolocationModal({
  isOpen,
  onLocationGranted,
  onLocationDismiss,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleRequestNativeGeo = () => {
    if (!navigator.geolocation) {
      setErrorMsg("Tu navegador no soporta GPS. Elige una ciudad de referencia abajo.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLoading(false);
        onLocationGranted({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          label: "Ubicación GPS en Vivo",
        });
      },
      (error) => {
        setLoading(false);
        if (error.code === error.PERMISSION_DENIED) {
          setErrorMsg("Permiso denegado. Selecciona Valparaíso, Viña del Mar o Santiago abajo.");
        } else {
          setErrorMsg("No se pudo obtener la señal GPS. Elige una ciudad.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSelectCity = (city: "Valparaíso" | "Viña del Mar" | "Santiago") => {
    if (city === "Valparaíso") {
      onLocationGranted({
        latitude: VALPARAISO_CENTER.lat,
        longitude: VALPARAISO_CENTER.lng,
        label: "Valparaíso (Centro)",
      });
    } else if (city === "Viña del Mar") {
      onLocationGranted({
        latitude: VINA_DEL_MAR_CENTER.lat,
        longitude: VINA_DEL_MAR_CENTER.lng,
        label: "Viña del Mar (1 Poniente)",
      });
    } else {
      onLocationGranted({
        latitude: SANTIAGO_CENTER.lat,
        longitude: SANTIAGO_CENTER.lng,
        label: "Santiago (Bellavista / Centro)",
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in select-none">
      <div
        className="w-full max-w-[355px] rounded-[28px] p-6 border border-purple-500/30 overflow-hidden relative text-center"
        style={{
          background: "linear-gradient(150deg, #130c2e 0%, #080516 100%)",
          boxShadow: "0 0 50px rgba(168, 85, 247, 0.25), inset 0 1px 0 rgba(255,255,255,0.1)",
        }}
      >
        <div className="flex justify-center mb-4">
          <div className="relative">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center shadow-[0_0_25px_rgba(168,85,247,0.6)]">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="3" fill="#ffffff" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
                <circle cx="12" cy="12" r="7" stroke="#ffffff" strokeWidth="1.5" opacity="0.6" />
              </svg>
            </div>
          </div>
        </div>

        <h3 className="font-display font-extrabold text-white text-lg leading-tight mb-1.5">
          ¿Dónde quieres explorar?
        </h3>
        <p className="font-mono text-xs text-white/60 leading-relaxed mb-4">
          Activa tu GPS o elige tu ciudad inicial: <strong className="text-white/90">Valparaíso</strong>, <strong className="text-white/90">Viña del Mar</strong> o <strong className="text-white/90">Santiago</strong>.
        </p>

        {errorMsg && (
          <div className="mb-3 p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 font-mono text-[11px] text-red-200">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={handleRequestNativeGeo}
          className="w-full py-3 rounded-2xl font-display font-bold text-sm text-white bg-gradient-to-r from-purple-600 to-pink-600 shadow-lg shadow-purple-500/30 mb-3 cursor-pointer disabled:opacity-60"
        >
          {loading ? "Obteniendo señal GPS..." : "📍 Usar mi ubicación GPS actual"}
        </button>

        <div className="grid grid-cols-3 gap-2 mb-3">
          {(["Valparaíso", "Viña del Mar", "Santiago"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => handleSelectCity(c)}
              className="py-2 px-2 rounded-xl bg-white/5 hover:bg-purple-500/20 border border-white/10 hover:border-purple-400/50 font-display text-[11px] font-bold text-white/85 cursor-pointer transition-all"
            >
              {c === "Viña del Mar" ? "Viña" : c}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onLocationDismiss}
          className="font-mono text-[11px] text-white/45 hover:text-white/80 cursor-pointer"
        >
          Explorar mapa libremente →
        </button>
      </div>
    </div>
  );
}

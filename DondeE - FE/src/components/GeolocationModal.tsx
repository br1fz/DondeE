import React, { useState } from "react";
import type { UserCoordinates } from "../utils/geo";
import { VALPARAISO_CENTER, VINA_DEL_MAR_CENTER } from "../utils/geo";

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
      setErrorMsg("Tu navegador no soporta geolocalización GPS. Puedes elegir una ciudad de prueba.");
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
          setErrorMsg("Permiso denegado. Puedes seleccionar una ciudad abajo.");
        } else {
          setErrorMsg("No se pudo obtener la señal GPS. Puedes elegir una ciudad.");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  const handleSelectSimulated = (city: "Valparaíso" | "Viña del Mar") => {
    if (city === "Valparaíso") {
      onLocationGranted({
        latitude: VALPARAISO_CENTER.lat,
        longitude: VALPARAISO_CENTER.lng,
        label: "GPS Valparaíso (Plaza Aníbal Pinto)",
      });
    } else {
      onLocationGranted({
        latitude: VINA_DEL_MAR_CENTER.lat,
        longitude: VINA_DEL_MAR_CENTER.lng,
        label: "GPS Viña del Mar (1 Poniente)",
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in select-none">
      <div
        className="w-full max-w-[340px] rounded-[28px] p-6 border border-purple-500/30 overflow-hidden relative text-center"
        style={{
          background: "linear-gradient(150deg, #130c2e 0%, #080516 100%)",
          boxShadow: "0 0 50px rgba(168, 85, 247, 0.25), inset 0 1px 0 rgba(255,255,255,0.1)",
        }}
      >
        {/* Ícono de ubicación */}
        <div className="flex justify-center mb-4">
          <div className="relative">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center shadow-[0_0_25px_rgba(168,85,247,0.6)]">
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <circle cx="12" cy="12" r="3" fill="#ffffff" />
                <path
                  d="M12 2v3M12 19v3M2 12h3M19 12h3"
                  stroke="#ffffff"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="12" r="7" stroke="#ffffff" strokeWidth="1.5" opacity="0.6" />
              </svg>
            </div>
            <div className="absolute -inset-1 rounded-2xl bg-purple-500/20 animate-ping pointer-events-none" />
          </div>
        </div>

        {/* Mensaje conciso y directo */}
        <h2 className="font-display font-extrabold text-white text-xl leading-snug">
          ¿Activar tu ubicación?
        </h2>
        <p className="font-sans text-xs text-white/70 mt-1.5 mb-5 leading-relaxed">
          Para mostrarte los bares, eventos y locales más cercanos a ti.
        </p>

        {/* Mensaje de error si ocurre */}
        {errorMsg && (
          <div className="mb-4 p-2.5 rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-300 font-mono text-[11px] text-center">
            {errorMsg}
          </div>
        )}

        {/* Acción principal */}
        <div className="space-y-3">
          <button
            onClick={handleRequestNativeGeo}
            disabled={loading}
            className="w-full py-3 rounded-xl font-display font-bold text-sm text-white flex items-center justify-center gap-2 transition-all shadow-lg hover:brightness-110 active:scale-[0.98] cursor-pointer"
            style={{
              background: "linear-gradient(135deg, #9333ea 0%, #db2777 100%)",
              boxShadow: "0 0 20px rgba(168,85,247,0.4)",
            }}
          >
            {loading ? (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                <span>Obteniendo ubicación...</span>
              </>
            ) : (
              <>
                <span>📍 Usar mi ubicación actual</span>
              </>
            )}
          </button>

          {/* Selector rápido de ciudad (ideal para pruebas y demo) */}
          <div className="pt-3 border-t border-white/10">
            <p className="text-[10px] text-white/40 uppercase tracking-wider mb-2 font-mono">
              O elige tu ciudad:
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleSelectSimulated("Valparaíso")}
                className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-purple-200 transition-colors cursor-pointer"
              >
                📍 Valparaíso
              </button>
              <button
                onClick={() => handleSelectSimulated("Viña del Mar")}
                className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-pink-200 transition-colors cursor-pointer"
              >
                🌊 Viña del Mar
              </button>
            </div>
          </div>

          {/* Omitir */}
          <button
            onClick={onLocationDismiss}
            className="w-full py-1 text-center font-sans text-xs text-white/40 hover:text-white/70 transition-colors cursor-pointer"
          >
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}

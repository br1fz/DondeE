import React, { useState } from "react";
import type { AuthUser } from "../types";
import { scanValidatorQrApi } from "../api";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser;
  onNotify: (title: string, message: string, type: "success" | "info" | "warning" | "error") => void;
}

interface ScanLogItem {
  codigo_qr: string;
  evento_titulo: string;
  titular_nombre: string;
  cupos_validados: number;
  time: string;
}

export default function ValidatorScannerModal({ isOpen, onClose, authUser, onNotify }: Props) {
  const [qrInput, setQrInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastSuccess, setLastSuccess] = useState<ScanLogItem | null>(null);
  const [history, setHistory] = useState<ScanLogItem[]>([]);

  if (!isOpen) return null;

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = qrInput.trim();
    if (!clean || scanning) return;
    setScanning(true);
    setLastError(null);
    setLastSuccess(null);

    try {
      const res = await scanValidatorQrApi(clean);
      const item: ScanLogItem = {
        codigo_qr: res.codigo_qr,
        evento_titulo: res.evento_titulo,
        titular_nombre: res.titular_nombre,
        cupos_validados: res.cupos_validados,
        time: new Date().toLocaleTimeString("es-CL"),
      };
      setLastSuccess(item);
      setHistory((prev) => [item, ...prev.slice(0, 7)]);
      setQrInput("");
      onNotify("Ingreso Validado (ASISTIDA)", `${res.cupos_validados} cupo(s) confirmados para ${res.titular_nombre}.`, "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "No se pudo validar el código QR.";
      setLastError(msg);
      onNotify("QR Rechazado en Puerta", msg, "error");
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[440px] rounded-3xl p-6 border border-emerald-500/35 relative overflow-y-auto max-h-[88vh]"
        style={{
          background: "linear-gradient(155deg, #0b1f1c 0%, #070614 100%)",
          boxShadow: "0 0 60px rgba(16, 185, 129, 0.25)",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar escáner de puerta"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-white/70 flex items-center justify-center border border-white/10 cursor-pointer"
        >
          ✕
        </button>

        <div className="mb-4 pr-8">
          <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-300 font-bold">
            Control de Acceso en Puerta · {authUser.rol}
          </span>
          <h2 className="font-display font-bold text-xl text-white mt-1">Validación de Entradas QR</h2>
          <p className="font-mono text-xs text-white/60 mt-1">
            Escanea o ingresa el código QR del asistente para validar sus cupos (`VIGENTE` → `ASISTIDA`).
          </p>
        </div>

        <form onSubmit={handleScanSubmit} className="space-y-3 mb-4">
          <label htmlFor="qr-scan-input" className="block font-mono text-[11px] text-white/80">
            Código QR de Entrada
          </label>
          <input
            id="qr-scan-input"
            type="text"
            required
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="Ej: DE-QR-5012-1-8A91F2"
            className="w-full px-3.5 py-3 rounded-xl bg-black/45 border border-emerald-500/30 focus:border-emerald-400 outline-none font-mono text-sm text-white uppercase placeholder:text-white/30"
          />
          <button
            type="submit"
            disabled={scanning}
            className="w-full py-3 rounded-xl font-display font-bold text-sm text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {scanning ? "Verificando en PostgreSQL..." : "✓ Validar QR y Confirmar Ingreso"}
          </button>
        </form>

        {lastSuccess && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/50 mb-4 space-y-1">
            <div className="font-display font-bold text-sm text-emerald-300">✓ INGRESO AUTORIZADO</div>
            <div className="font-mono text-xs text-white">
              Titular: <strong>{lastSuccess.titular_nombre}</strong>
            </div>
            <div className="font-mono text-xs text-emerald-200">
              Cupos validados: <strong>{lastSuccess.cupos_validados}</strong> · {lastSuccess.evento_titulo}
            </div>
          </div>
        )}

        {lastError && (
          <div role="alert" className="p-3.5 rounded-2xl bg-red-500/15 border border-red-400/50 mb-4 font-mono text-xs text-red-200">
            ✕ {lastError}
          </div>
        )}

        {history.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-white/10">
            <p className="font-mono text-[10px] uppercase text-white/50">Últimos ingresos validados</p>
            {history.map((item, i) => (
              <div key={`${item.codigo_qr}-${i}`} className="p-2.5 rounded-xl bg-white/5 border border-white/10 flex justify-between text-[11px] font-mono">
                <span className="text-emerald-300">{item.codigo_qr}</span>
                <span className="text-white/75">{item.cupos_validados} cupos · {item.time}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

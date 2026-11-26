import React, { useState } from "react";
import type { AuthUser, Review, Venue } from "../types";
import { createReviewApi, updateReviewApi } from "../api";

interface Props {
  venue: Venue;
  authUser: AuthUser;
  editingReview?: Review | null;
  isOpen: boolean;
  onClose: () => void;
  onSaveReview: (review: Review, isEdit: boolean) => void;
  onNotify?: (title: string, message: string, type: "success" | "info" | "warning" | "error") => void;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export default function AddReviewModal({
  venue,
  authUser,
  editingReview = null,
  isOpen,
  onClose,
  onSaveReview,
  onNotify,
}: Props) {
  const [rating, setRating] = useState(editingReview?.rating ?? 5);
  const [comment, setComment] = useState(editingReview?.comment ?? "");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const words = countWords(comment);
  const overLimit = words > 150;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim() || submitting || overLimit) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (editingReview) {
        await updateReviewApi(Number(editingReview.id), rating, comment.trim());
        onSaveReview(
          {
            ...editingReview,
            rating,
            comment: comment.trim(),
            timeAgo: "editada",
          },
          true
        );
        onNotify?.("Reseña actualizada", `Tu reseña en ${venue.name} fue actualizada.`, "success");
      } else {
        const created = await createReviewApi(venue.id_recinto, rating, comment.trim());
        onSaveReview(
          {
            id: String(created.id_resena ?? `r-${Date.now()}`),
            userId: authUser.id_usuario,
            userName: authUser.nombre,
            userEmail: authUser.email,
            rating,
            comment: comment.trim(),
            timeAgo: "verificada",
            date: "Ahora",
          },
          false
        );
        onNotify?.("Reseña publicada", `Tu evaluación verificada para ${venue.name} quedó guardada.`, "success");
      }

      setSubmitted(true);
      setTimeout(() => {
        setSubmitted(false);
        onClose();
      }, 900);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "No se pudo guardar la reseña.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[390px] rounded-3xl p-6 border border-purple-500/30 overflow-hidden relative"
        style={{
          background: "linear-gradient(150deg, #130c2e 0%, #090616 100%)",
          boxShadow: "0 0 50px rgba(168, 85, 247, 0.3)",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar modal de reseña"
          className="absolute top-4 right-4 text-white/40 hover:text-white text-sm w-7 h-7 rounded-full bg-white/5 flex items-center justify-center cursor-pointer"
        >
          ✕
        </button>

        <div className="mb-4 pr-6">
          <span className="font-mono text-[9px] uppercase tracking-widest text-purple-400">
            {venue.city} · Reseña de Asistente Verificado
          </span>
          <h3 className="font-display font-extrabold text-white text-lg leading-tight mt-0.5">
            {editingReview ? `Editar reseña en ${venue.name}` : `Calificar ${venue.name}`}
          </h3>
          <p className="font-mono text-[10px] text-cyan-300/80 mt-1">
            Requiere entrada QR validada (ASISTIDA) tras finalizar el evento (HU-05).
          </p>
        </div>

        {submitted ? (
          <div className="py-8 text-center animate-slide-up">
            <div className="w-12 h-12 rounded-full bg-green-500/20 text-green-400 border border-green-500/40 flex items-center justify-center mx-auto mb-3 text-xl">
              ✓
            </div>
            <h4 className="font-display font-bold text-white text-base">
              {editingReview ? "¡Reseña Actualizada!" : "¡Reseña Publicada!"}
            </h4>
            <p className="font-mono text-xs text-white/50 mt-1">
              Sincronizada en PostgreSQL y MongoDB Atlas.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-white/50 mb-1.5">
                Calificación Social:
              </label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    type="button"
                    key={star}
                    onClick={() => setRating(star)}
                    className="text-2xl transition-transform hover:scale-125 cursor-pointer"
                    style={{
                      color: star <= rating ? "#fbbf24" : "rgba(255,255,255,0.15)",
                      textShadow: star <= rating ? "0 0 12px rgba(251,191,36,0.6)" : "none",
                    }}
                  >
                    ★
                  </button>
                ))}
                <span className="font-mono text-xs text-yellow-400 font-bold self-center ml-2">
                  {rating}.0
                </span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                  Tu experiencia verificada:
                </label>
                <span className={`font-mono text-[10px] font-bold ${overLimit ? "text-red-400" : "text-white/55"}`}>
                  {words} / 150 palabras
                </span>
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={4}
                placeholder="Ej: Excelente música y control rápido en puerta..."
                required
                className="w-full rounded-2xl p-3 bg-white/5 border border-white/10 text-white placeholder-white/25 text-xs font-sans focus:outline-none focus:border-purple-500 transition-colors resize-none"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="font-mono text-xs text-red-300 bg-red-500/15 p-2.5 rounded-xl border border-red-500/30">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || overLimit}
              className="w-full py-3 rounded-2xl font-display font-bold text-sm text-white transition-all shadow-lg cursor-pointer disabled:opacity-50"
              style={{
                background: "linear-gradient(135deg, #9333ea, #db2777)",
                boxShadow: "0 0 20px rgba(168,85,247,0.4)",
              }}
            >
              {submitting ? "Guardando..." : editingReview ? "Guardar Cambios" : "Publicar Reseña Verificada"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

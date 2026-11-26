import React from "react";
import type { AppNotification } from "../types";

interface Props {
  notifications: AppNotification[];
  onDismiss: (id: string) => void;
}

const STYLE_BY_TYPE: Record<AppNotification["type"], { border: string; bg: string; icon: string; badge: string }> = {
  success: {
    border: "border-emerald-500/50",
    bg: "bg-[#071f17]/95",
    icon: "✅",
    badge: "text-emerald-300",
  },
  info: {
    border: "border-purple-500/50",
    bg: "bg-[#110a29]/95",
    icon: "🔔",
    badge: "text-purple-300",
  },
  warning: {
    border: "border-amber-500/50",
    bg: "bg-[#221606]/95",
    icon: "⚠️",
    badge: "text-amber-300",
  },
  error: {
    border: "border-red-500/50",
    bg: "bg-[#26090e]/95",
    icon: "⛔",
    badge: "text-red-300",
  },
};

export default function ToastNotifications({ notifications, onDismiss }: Props) {
  if (notifications.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-[70] flex flex-col gap-2 w-[320px] max-w-[calc(100vw-24px)] pointer-events-none"
    >
      {notifications.map((n) => {
        const s = STYLE_BY_TYPE[n.type];
        return (
          <div
            key={n.id}
            role="status"
            className={`pointer-events-auto rounded-2xl p-3.5 border ${s.border} ${s.bg} backdrop-blur-xl shadow-2xl flex items-start gap-2.5 animate-slide-up`}
          >
            <span className="text-base leading-none mt-0.5">{s.icon}</span>
            <div className="flex-1 min-w-0">
              <p className={`font-display font-bold text-xs ${s.badge}`}>{n.title}</p>
              <p className="font-mono text-[11px] text-white/80 mt-0.5 leading-snug">{n.message}</p>
            </div>
            <button
              onClick={() => onDismiss(n.id)}
              aria-label="Cerrar notificación"
              className="text-white/40 hover:text-white text-xs px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
}

import { motion, AnimatePresence } from "framer-motion";
import { File, Check, X, ArrowUp, ArrowDown, Loader2 } from "lucide-react";
import { formatBytes, formatSpeed, formatETA } from "../utils/format";

const statusLabel = {
  "waiting-for-accept": "Waiting for recipient…",
  "pending-approval": "Incoming file",
  transferring: "Transferring",
  completed: "Completed",
  rejected: "Declined",
  cancelled: "Cancelled",
  failed: "Failed",
};

export default function TransferProgress({ transfers, onAccept, onReject, onCancel }) {
  if (transfers.length === 0) return null;

  return (
    <div className="w-full max-w-xl mx-auto space-y-3">
      <AnimatePresence initial={false}>
        {transfers.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="glass rounded-2xl p-4"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-neon/10 text-neon shrink-0">
                {t.direction === "send" ? <ArrowUp size={18} /> : <ArrowDown size={18} />}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-medium text-sm">{t.name}</p>
                  <span className="text-xs text-white/40 shrink-0">{formatBytes(t.size)}</span>
                </div>

                <div className="flex items-center gap-2 text-xs text-white/40 mt-0.5">
                  {t.status === "transferring" && <Loader2 size={12} className="animate-spin" />}
                  <span>{statusLabel[t.status] || t.status}</span>
                  {t.status === "transferring" && (
                    <>
                      <span>·</span>
                      <span>{formatSpeed(t.speed)}</span>
                      <span>·</span>
                      <span>ETA {formatETA(t.eta)}</span>
                    </>
                  )}
                </div>

                {(t.status === "transferring" || t.status === "completed") && (
                  <div className="mt-2 h-1.5 rounded-full bg-white/5 overflow-hidden">
                    <motion.div
                      className="h-full bg-gradient-to-r from-neon to-neon-purple rounded-full"
                      animate={{ width: `${Math.round((t.progress || 0) * 100)}%` }}
                      transition={{ ease: "easeOut", duration: 0.2 }}
                    />
                  </div>
                )}
              </div>

              {t.status === "pending-approval" && (
                <div className="flex gap-1.5 shrink-0">
                  <button
                    onClick={() => onAccept(t.id)}
                    className="p-2 rounded-full bg-neon/15 text-neon hover:bg-neon/25 transition-colors"
                    title="Accept"
                  >
                    <Check size={16} />
                  </button>
                  <button
                    onClick={() => onReject(t.id)}
                    className="p-2 rounded-full bg-white/5 text-white/60 hover:bg-white/10 transition-colors"
                    title="Decline"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {t.status === "transferring" && (
                <button
                  onClick={() => onCancel(t.id)}
                  className="p-2 rounded-full bg-white/5 text-white/40 hover:bg-red-500/20 hover:text-red-400 transition-colors shrink-0"
                  title="Cancel"
                >
                  <X size={14} />
                </button>
              )}

              {t.status === "completed" && (
                <div className="p-2 rounded-full bg-emerald-500/15 text-emerald-400 shrink-0">
                  <Check size={16} />
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

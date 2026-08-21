import { motion } from "framer-motion";
import { Laptop, Smartphone, Tablet } from "lucide-react";

const deviceIcon = (type) => {
  if (type === "mobile") return Smartphone;
  if (type === "tablet") return Tablet;
  return Laptop;
};

export default function RadarScanner({ peers, onSelectPeer, selectedPeerId, connecting }) {
  const ringCount = 3;

  // Spread peers evenly around the radar circle
  const positioned = peers.map((peer, i) => {
    const angle = (2 * Math.PI * i) / Math.max(peers.length, 1) - Math.PI / 2;
    const radius = 38; // percent of container
    const x = 50 + radius * Math.cos(angle);
    const y = 50 + radius * Math.sin(angle);
    return { ...peer, x, y };
  });

  return (
    <div className="relative w-full aspect-square max-w-sm mx-auto flex items-center justify-center">
      {/* Static concentric rings */}
      {[1, 2, 3].map((r) => (
        <div
          key={r}
          className="absolute rounded-full border border-neon/10"
          style={{ width: `${r * 33}%`, height: `${r * 33}%` }}
        />
      ))}

      {/* Animated sweeping pings */}
      {Array.from({ length: ringCount }).map((_, i) => (
        <motion.div
          key={i}
          className="absolute w-full h-full rounded-full border border-neon/40"
          animate={{ scale: [0.15, 1], opacity: [0.7, 0] }}
          transition={{
            duration: 2.5,
            repeat: Infinity,
            ease: "easeOut",
            delay: i * 0.8,
          }}
        />
      ))}

      {/* Center hub */}
      <div className="relative z-10 w-20 h-20 rounded-full bg-surface2 border border-neon/50 shadow-neon flex items-center justify-center">
        <div className="w-3 h-3 rounded-full bg-neon animate-pulse-slow" />
      </div>

      {/* Discovered peers */}
      {positioned.map((peer) => {
        const Icon = deviceIcon(peer.deviceType);
        const isSelected = selectedPeerId === peer.id;
        return (
          <motion.button
            key={peer.id}
            onClick={() => onSelectPeer(peer.id)}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            className={`absolute flex flex-col items-center gap-1 -translate-x-1/2 -translate-y-1/2 group`}
            style={{ left: `${peer.x}%`, top: `${peer.y}%` }}
          >
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center border transition-all ${
                isSelected
                  ? "bg-neon/20 border-neon shadow-neon"
                  : "bg-surface2 border-white/10 group-hover:border-neon/60"
              }`}
            >
              <Icon size={20} className={isSelected ? "text-neon" : "text-white/80"} />
            </div>
            <span className="text-[10px] text-white/60 max-w-[70px] truncate">{peer.name}</span>
          </motion.button>
        );
      })}

      {peers.length === 0 && (
        <p className="absolute -bottom-8 text-xs text-white/40 text-center w-full">
          {connecting ? "Connecting to signaling server…" : "Scanning for nearby devices…"}
        </p>
      )}
    </div>
  );
}

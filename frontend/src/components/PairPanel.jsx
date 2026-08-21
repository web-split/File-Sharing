import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import QRCode from "qrcode";
import { Copy, Check, ChevronDown, ChevronUp } from "lucide-react";

export default function PairPanel({ url, collapsedByDefault }) {
  const canvasRef = useRef(null);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(!collapsedByDefault);

  useEffect(() => {
    if (!expanded || !canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, url, {
      width: 200,
      margin: 2,
      color: { dark: "#0a0a0f", light: "#ffffff" },
    });
  }, [url, expanded]);

  const copyLink = () => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="glass rounded-3xl w-full max-w-sm mx-auto overflow-hidden">
      <button
        onClick={() => setExpanded((e) => !e)}
        className="w-full flex items-center justify-between px-5 py-3 text-sm text-white/70"
      >
        <span className="font-medium">Scan to pair another device</span>
        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="flex flex-col items-center gap-3 px-5 pb-5">
              <div className="p-3 rounded-2xl bg-white shadow-neon">
                <canvas ref={canvasRef} />
              </div>
              <p className="text-xs text-white/40 text-center">
                Open your phone's camera and point it at this code —
                <br />
                no typing, no app install.
              </p>
              <button
                onClick={copyLink}
                className="flex items-center gap-2 text-xs px-3 py-1.5 rounded-full glass hover:border-neon/40 w-full justify-center"
              >
                {copied ? <Check size={12} className="text-neon" /> : <Copy size={12} />}
                <span className="truncate max-w-[220px]">{url}</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

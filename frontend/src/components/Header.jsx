import { useState } from "react";
import { Zap, Copy, Check, Wifi, WifiOff, FolderCog } from "lucide-react";
import { supportsDirectoryAccess } from "../hooks/useFileTransfer";

export default function Header({
  room,
  connected,
  connectionType,
  autoAccept,
  onToggleAutoAccept,
  onChooseFolder,
  hasDownloadFolder,
}) {
  const [copied, setCopied] = useState(false);

  const copyRoom = () => {
    navigator.clipboard.writeText(room);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleToggle = async () => {
    const next = !autoAccept;
    if (next && supportsDirectoryAccess && !hasDownloadFolder()) {
      // Ask once, up front, which folder auto-accepted files should land in.
      await onChooseFolder();
    }
    onToggleAutoAccept(next);
  };

  return (
    <header className="w-full flex items-center justify-between px-4 sm:px-8 py-4">
      <div className="flex items-center gap-2">
        <div className="p-1.5 rounded-lg bg-neon/15">
          <Zap className="text-neon" size={18} />
        </div>
        <span className="font-semibold tracking-tight">Nova Transfer</span>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={copyRoom}
          className="hidden sm:flex items-center gap-2 text-xs px-3 py-1.5 rounded-full glass hover:border-neon/40"
        >
          <span className="text-white/40">Room</span>
          <span className="font-mono text-neon tracking-wider">{room}</span>
          {copied ? <Check size={12} /> : <Copy size={12} />}
        </button>

        <div
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full glass"
          title={connectionType ? `Path: ${connectionType}` : undefined}
        >
          {connected ? (
            <Wifi size={14} className="text-neon" />
          ) : (
            <WifiOff size={14} className="text-white/30" />
          )}
          <span className="text-white/50 hidden sm:inline">
            {connected ? "Online" : "Offline"}
          </span>
        </div>

        <button
          onClick={handleToggle}
          className={`flex items-center gap-2 text-xs px-3 py-1.5 rounded-full transition-colors ${
            autoAccept ? "bg-neon/15 text-neon border border-neon/40" : "glass text-white/50"
          }`}
        >
          <FolderCog size={14} />
          <span className="hidden sm:inline">Auto-Accept</span>
          <span
            className={`relative w-8 h-4 rounded-full transition-colors ${
              autoAccept ? "bg-neon" : "bg-white/15"
            }`}
          >
            <span
              className={`absolute top-0.5 w-3 h-3 rounded-full bg-black transition-transform ${
                autoAccept ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>
      </div>
    </header>
  );
}

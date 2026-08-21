import { useCallback, useEffect, useMemo, useState } from "react";
import Header from "./components/Header";
import RadarScanner from "./components/RadarScanner";
import PairPanel from "./components/PairPanel";
import DropZone from "./components/DropZone";
import TransferProgress from "./components/TransferProgress";
import { useSignaling } from "./hooks/useSignaling";
import { useWebRTC } from "./hooks/useWebRTC";
import { useFileTransfer } from "./hooks/useFileTransfer";

// Signaling server URL — override via VITE_SIGNALING_URL in a .env file
// for production (where frontend and backend are genuinely on
// different hosts/ports and there's no dev proxy in front). Locally,
// Vite proxies /ws straight through to the backend on the SAME port
// (5173) — see vite.config.js — so there's only ever one link and one
// cert to trust, even though two Node processes are running.
function defaultSignalingUrl() {
  if (import.meta.env.VITE_SIGNALING_URL) return import.meta.env.VITE_SIGNALING_URL;
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/ws`;
}

function getOrCreateRoom() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("room");
  if (fromUrl) return fromUrl.toUpperCase();
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  params.set("room", code);
  window.history.replaceState({}, "", `${window.location.pathname}?${params}`);
  return code;
}

export default function App() {
  const [room] = useState(getOrCreateRoom);
  const [selectedPeerId, setSelectedPeerId] = useState(null);
  const [autoAccept, setAutoAccept] = useState(false);

  const signaling = useSignaling(room, { signalingUrl: defaultSignalingUrl() });
  const webrtc = useWebRTC({ signaling });

  const fileTransfer = useFileTransfer({ getChannel: webrtc.getDataChannel });

  useEffect(() => {
    const unsub = webrtc.onMessage(fileTransfer.handleIncomingMessage);
    return unsub;
  }, [webrtc, fileTransfer.handleIncomingMessage]);

  const handleSelectPeer = useCallback(
    (peerId) => {
      setSelectedPeerId(peerId);
      if (webrtc.channelState === "closed" || webrtc.remotePeerId !== peerId) {
        webrtc.connectTo(peerId);
      }
    },
    [webrtc]
  );

  const handleFiles = useCallback(
    (fileList) => {
      if (webrtc.channelState !== "open") return;
      fileTransfer.sendFiles(fileList);
    },
    [webrtc.channelState, fileTransfer]
  );

  const handleToggleAutoAccept = useCallback(
    (value) => {
      setAutoAccept(value);
      fileTransfer.setAutoAccept(value);
    },
    [fileTransfer]
  );

  const selectedPeer = useMemo(
    () => signaling.peers.find((p) => p.id === selectedPeerId),
    [signaling.peers, selectedPeerId]
  );

  const dropDisabled = !selectedPeerId || webrtc.channelState !== "open";

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        room={room}
        connected={signaling.connected}
        connectionType={webrtc.connectionType}
        autoAccept={autoAccept}
        onToggleAutoAccept={handleToggleAutoAccept}
        onChooseFolder={fileTransfer.chooseDownloadFolder}
        hasDownloadFolder={fileTransfer.hasDownloadFolder}
      />

      <main className="flex-1 flex flex-col items-center gap-10 px-4 pb-24 pt-4 sm:pt-10 max-w-3xl mx-auto w-full">
        <div className="text-center space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Send files at <span className="text-neon text-glow">light speed</span>
          </h1>
          <p className="text-white/40 text-sm">
            Devices on this page share room code{" "}
            <span className="font-mono text-neon/80">{room}</span> — open the same link on
            another device to pair.
          </p>
        </div>

        <PairPanel url={window.location.href} collapsedByDefault={signaling.peers.length > 0} />

        <RadarScanner
          peers={signaling.peers}
          onSelectPeer={handleSelectPeer}
          selectedPeerId={selectedPeerId}
          connecting={!signaling.connected}
        />

        {signaling.peers.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2 -mt-4">
            {signaling.peers.map((p) => (
              <button
                key={p.id}
                onClick={() => handleSelectPeer(p.id)}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  selectedPeerId === p.id
                    ? "border-neon text-neon bg-neon/10"
                    : "border-white/10 text-white/50 hover:border-white/30"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}

        {selectedPeerId && (
          <div className="text-xs text-white/40 -mt-6">
            {webrtc.channelState === "open" && (
              <span className="text-neon">
                ● Connected to {selectedPeer?.name || "peer"}
                {webrtc.connectionType === "local" && " (local network)"}
                {webrtc.connectionType === "relay" && " (via relay)"}
              </span>
            )}
            {webrtc.channelState === "connecting" && (
              <span>Negotiating connection…</span>
            )}
          </div>
        )}

        <DropZone
          onFiles={handleFiles}
          disabled={dropDisabled}
          targetName={selectedPeer?.name}
        />

        <TransferProgress
          transfers={fileTransfer.transfers}
          onAccept={fileTransfer.acceptIncoming}
          onReject={fileTransfer.rejectIncoming}
          onCancel={fileTransfer.cancelTransfer}
        />
      </main>
    </div>
  );
}

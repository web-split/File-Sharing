import { useEffect, useRef, useState, useCallback } from "react";

function detectDeviceType() {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android/i.test(ua)) return "mobile";
  return "desktop";
}

function deviceLabel() {
  const type = detectDeviceType();
  const ua = navigator.userAgent;
  let os = "Device";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac/i.test(ua)) os = "Mac";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iOS/i.test(ua)) os = "iOS";
  else if (/Linux/i.test(ua)) os = "Linux";
  return `${os} ${type === "desktop" ? "Laptop" : type === "tablet" ? "Tablet" : "Phone"}`;
}

/**
 * Connects to the signaling server, joins a room, and keeps a live
 * peer list in sync. Also exposes a raw `sendSignal` for SDP/ICE relay,
 * consumed by useWebRTC.
 */
export function useSignaling(room, { signalingUrl }) {
  const wsRef = useRef(null);
  const [myId, setMyId] = useState(null);
  const [peers, setPeers] = useState([]);
  const [connected, setConnected] = useState(false);
  const listenersRef = useRef(new Set());

  useEffect(() => {
    if (!room) return;

    const ws = new WebSocket(signalingUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      ws.send(
        JSON.stringify({
          type: "join",
          room,
          name: deviceLabel(),
          deviceType: detectDeviceType(),
        })
      );
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "joined") {
        setMyId(msg.id);
      } else if (msg.type === "peer-list") {
        setPeers(msg.peers);
      } else {
        // Forward SDP / ICE messages to whoever subscribed (useWebRTC)
        listenersRef.current.forEach((fn) => fn(msg));
      }
    };

    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);

    return () => ws.close();
  }, [room, signalingUrl]);

  const sendSignal = useCallback((payload) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const onSignal = useCallback((fn) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  }, []);

  return { myId, peers, connected, sendSignal, onSignal };
}

import { useCallback, useEffect, useRef, useState } from "react";

// Google's public STUN server discovers each peer's public IP/port.
// When both devices are on the same LAN, ICE will still prefer the
// local (host) candidates it gathers automatically — no STUN needed
// for that path, so traffic never leaves the router.
//
// For peers on different networks where a direct/STUN path fails
// (symmetric NAT, strict firewalls), add a TURN server below. TURN
// relays the encrypted data channel through a relay server — it costs
// bandwidth, so treat it as a fallback, not the default path.
export const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  // --- TURN fallback (fill in your own credentials to enable) ---
  // {
  //   urls: "turn:your-turn-server.com:3478",
  //   username: "your-username",
  //   credential: "your-credential",
  // },
];

const CHANNEL_LABEL = "nova-transfer";

/**
 * Manages a single RTCPeerConnection + RTCDataChannel to one remote
 * peer, using `signaling` (from useSignaling) to exchange SDP/ICE.
 */
export function useWebRTC({ signaling }) {
  const pcRef = useRef(null);
  const dcRef = useRef(null);
  const remoteIdRef = useRef(null);
  const messageHandlers = useRef(new Set());
  const stateHandlers = useRef(new Set());

  const [channelState, setChannelState] = useState("closed"); // closed | connecting | open
  const [remotePeerId, setRemotePeerId] = useState(null);
  const [connectionType, setConnectionType] = useState(null); // 'local' | 'relay' | 'srflx' | null

  const emitState = useCallback((s) => {
    setChannelState(s);
    stateHandlers.current.forEach((fn) => fn(s));
  }, []);

  const setupDataChannel = useCallback(
    (dc) => {
      dc.binaryType = "arraybuffer";
      // Fires when bufferedAmount drops below this threshold — the
      // sender's backpressure loop awaits this to resume writing.
      dc.bufferedAmountLowThreshold = 1 * 1024 * 1024; // 1MB

      dc.onopen = () => emitState("open");
      dc.onclose = () => emitState("closed");
      dc.onerror = (e) => console.error("DataChannel error", e);
      dc.onmessage = (event) => {
        messageHandlers.current.forEach((fn) => fn(event.data));
      };
      dcRef.current = dc;
    },
    [emitState]
  );

  const detectConnectionType = useCallback(async (pc) => {
    try {
      const stats = await pc.getStats();
      stats.forEach((report) => {
        if (report.type === "candidate-pair" && report.state === "succeeded" && report.nominated) {
          const local = stats.get(report.localCandidateId);
          if (local) {
            if (local.candidateType === "relay") setConnectionType("relay");
            else if (local.candidateType === "srflx") setConnectionType("stun");
            else setConnectionType("local");
          }
        }
      });
    } catch {
      /* stats not critical */
    }
  }, []);

  const createPeerConnection = useCallback(
    (targetId) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;
      remoteIdRef.current = targetId;
      setRemotePeerId(targetId);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          signaling.sendSignal({
            type: "ice-candidate",
            target: targetId,
            candidate: event.candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          detectConnectionType(pc);
        }
        if (["failed", "disconnected", "closed"].includes(pc.connectionState)) {
          emitState("closed");
        }
      };

      pc.ondatachannel = (event) => {
        setupDataChannel(event.channel);
      };

      return pc;
    },
    [signaling, setupDataChannel, emitState, detectConnectionType]
  );

  // Caller (the device that clicks "Send") initiates the offer
  const connectTo = useCallback(
    async (targetId) => {
      emitState("connecting");
      const pc = createPeerConnection(targetId);
      const dc = pc.createDataChannel(CHANNEL_LABEL, { ordered: true });
      setupDataChannel(dc);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      signaling.sendSignal({ type: "offer", target: targetId, sdp: offer });
    },
    [createPeerConnection, setupDataChannel, signaling, emitState]
  );

  // Handle incoming offer/answer/ice-candidate relayed from the server
  useEffect(() => {
    const unsubscribe = signaling.onSignal(async (msg) => {
      if (msg.type === "offer") {
        emitState("connecting");
        const pc = createPeerConnection(msg.from);
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        signaling.sendSignal({ type: "answer", target: msg.from, sdp: answer });
      } else if (msg.type === "answer") {
        if (pcRef.current && msg.from === remoteIdRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        }
      } else if (msg.type === "ice-candidate") {
        if (pcRef.current && msg.from === remoteIdRef.current) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch (err) {
            console.warn("Failed to add ICE candidate", err);
          }
        }
      }
    });
    return unsubscribe;
  }, [signaling, createPeerConnection, emitState]);

  const closeConnection = useCallback(() => {
    dcRef.current?.close();
    pcRef.current?.close();
    dcRef.current = null;
    pcRef.current = null;
    remoteIdRef.current = null;
    setRemotePeerId(null);
    setConnectionType(null);
    emitState("closed");
  }, [emitState]);

  const onMessage = useCallback((fn) => {
    messageHandlers.current.add(fn);
    return () => messageHandlers.current.delete(fn);
  }, []);

  const onStateChange = useCallback((fn) => {
    stateHandlers.current.add(fn);
    return () => stateHandlers.current.delete(fn);
  }, []);

  return {
    connectTo,
    closeConnection,
    onMessage,
    onStateChange,
    channelState,
    remotePeerId,
    connectionType,
    getDataChannel: () => dcRef.current,
  };
}

/**
 * WebRTC Signaling Server
 * ------------------------
 * This server does NOT touch file data. Its only job is:
 *   1. Let devices join a shared "room" (a short code, e.g. "7F3K9Q")
 *   2. Tell everyone in the room who else is present (peer discovery)
 *   3. Relay SDP offers/answers and ICE candidates between two peers
 *      so they can negotiate a direct WebRTC connection.
 *
 * Once the RTCPeerConnection is established, this server is completely
 * out of the data path — files flow directly between browsers.
 */

import { WebSocketServer } from "ws";
import { createServer as createHttpServer } from "http";
import { createServer as createHttpsServer } from "https";
import { randomUUID } from "crypto";
import os from "os";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import selfsigned from "selfsigned";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8080;

// The frontend is served over HTTPS (required for WebRTC + File System
// Access API on any host other than localhost), so it opens this
// signaling socket as wss://. That means THIS server must speak TLS
// too, or the browser's wss:// handshake fails silently and the UI
// just shows "Offline" forever. We generate (and cache) a self-signed
// cert automatically so you don't need to install anything extra.
function getOrCreateCert() {
  const certDir = path.join(__dirname, ".cert");
  const keyPath = path.join(certDir, "key.pem");
  const certPath = path.join(certDir, "cert.pem");

  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  }

  fs.mkdirSync(certDir, { recursive: true });
  const attrs = [{ name: "commonName", value: "localhost" }];
  const pems = selfsigned.generate(attrs, {
    days: 3650,
    keySize: 2048,
    extensions: [
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" }, // DNS
          { type: 7, ip: "127.0.0.1" }, // IP
        ],
      },
    ],
  });
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  return { key: pems.private, cert: pems.cert };
}

// room code -> Map<clientId, { ws, name, deviceType }>
const rooms = new Map();

function getRoom(code) {
  if (!rooms.has(code)) rooms.set(code, new Map());
  return rooms.get(code);
}

function broadcastPeerList(roomCode) {
  const room = getRoom(roomCode);
  const peers = [...room.entries()].map(([id, p]) => ({
    id,
    name: p.name,
    deviceType: p.deviceType,
  }));

  for (const [id, peer] of room.entries()) {
    send(peer.ws, {
      type: "peer-list",
      peers: peers.filter((p) => p.id !== id),
    });
  }
}

function send(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function removeClient(roomCode, clientId) {
  const room = rooms.get(roomCode);
  if (!room) return;
  room.delete(clientId);
  if (room.size === 0) {
    rooms.delete(roomCode);
  } else {
    broadcastPeerList(roomCode);
  }
}

const requestHandler = (req, res) => {
  // Simple health check / LAN IP helper endpoint
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", uptime: process.uptime() }));
    return;
  }
  res.writeHead(404);
  res.end();
};

// USE_HTTPS=false falls back to plain ws:// (only useful if you're
// also serving the frontend over plain http:// on localhost).
const useHttps = process.env.USE_HTTPS !== "false";
const httpServer = useHttps
  ? createHttpsServer(getOrCreateCert(), requestHandler)
  : createHttpServer(requestHandler);

const wss = new WebSocketServer({ server: httpServer });

wss.on("connection", (ws) => {
  const clientId = randomUUID();
  let currentRoom = null;

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      // Client wants to join / create a room
      case "join": {
        currentRoom = msg.room;
        const room = getRoom(currentRoom);
        room.set(clientId, {
          ws,
          name: msg.name || "Unknown Device",
          deviceType: msg.deviceType || "desktop",
        });

        send(ws, { type: "joined", id: clientId, room: currentRoom });
        broadcastPeerList(currentRoom);
        break;
      }

      // Relay SDP offer to a specific peer
      case "offer": {
        const room = rooms.get(currentRoom);
        const target = room?.get(msg.target);
        if (target) {
          send(target.ws, {
            type: "offer",
            sdp: msg.sdp,
            from: clientId,
          });
        }
        break;
      }

      // Relay SDP answer to a specific peer
      case "answer": {
        const room = rooms.get(currentRoom);
        const target = room?.get(msg.target);
        if (target) {
          send(target.ws, {
            type: "answer",
            sdp: msg.sdp,
            from: clientId,
          });
        }
        break;
      }

      // Relay ICE candidates
      case "ice-candidate": {
        const room = rooms.get(currentRoom);
        const target = room?.get(msg.target);
        if (target) {
          send(target.ws, {
            type: "ice-candidate",
            candidate: msg.candidate,
            from: clientId,
          });
        }
        break;
      }

      default:
        break;
    }
  });

  ws.on("close", () => {
    if (currentRoom) removeClient(currentRoom, clientId);
  });
});

httpServer.listen(PORT, "0.0.0.0", () => {
  const nets = os.networkInterfaces();
  const lanIps = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) lanIps.push(net.address);
    }
  }
  const scheme = useHttps ? "https" : "http";
  console.log(`\n🚀 Signaling server running on port ${PORT} (${scheme})`);
  console.log(`   Local:   ${scheme}://localhost:${PORT}`);
  lanIps.forEach((ip) => console.log(`   Network: ${scheme}://${ip}:${PORT}`));
  if (useHttps) {
    console.log(
      "\n⚠️  Self-signed cert in use. On EVERY device (including this one), open\n" +
        lanIps.map((ip) => `   ${scheme}://${ip}:${PORT}/health`).join("\n") +
        "\n   once and click through the browser warning — otherwise the wss://\n" +
        "   connection from the frontend will fail silently and show 'Offline'.\n"
    );
  }
});

# Nova Transfer — P2P WebRTC File Sharing

Direct browser-to-browser file transfer. The Node server only handles
*signaling* (peer discovery + SDP/ICE exchange) — every byte of file
data flows straight over a `RTCDataChannel` between the two devices.
On the same Wi-Fi network, ICE negotiates a local host candidate, so
transfers never touch the internet.

## 1. Project setup (one time)

```bash
npm install
```

Run this once from the **repo root**. It's an npm workspace, so this
single command installs the backend and frontend dependencies too.

## 2. Run it (one command)

```bash
npm run dev
```

That starts both the signaling server and the frontend together in
one terminal (via `concurrently`). You'll see two colored log streams
— `signaling` and `frontend`. Look for a line like:

```
Network: https://192.168.1.42:5173
```

That's the **one link** you share with the other device — there's
only one port now; Vite proxies the WebSocket traffic to the backend
internally, so nobody ever needs to visit a separate `:8080` URL or
accept a second certificate warning.

## 3. Pairing — scan, don't type

Open that link on your first device. Below the title you'll see a
**"Scan to pair another device"** panel with a QR code. On the second
device, just open the camera app and point it at the code — it opens
the exact same room link, already paired. (The panel auto-collapses
once a peer is found, and you can still tap to expand/copy the link
manually if you'd rather share it another way.)

Both devices need to accept the one self-signed cert warning on first
load (tap "Advanced → Proceed anyway") — after that it's remembered
for the session.

## 4. If a device shows "Offline" or can't reach the page

**A. The cert warning wasn't accepted on that device.**
Both devices need to have clicked through the one HTTPS warning on the
`:5173` link itself (there's no separate `:8080` step anymore). If a
device is stuck on "Connecting to signaling server…", double check it
actually landed on the page (not on an interstitial warning screen)
and try a hard reload.

**B. Windows Firewall is blocking the other device.**
If a second device can't load `https://<ip>:5173` at all
(`ERR_EMPTY_RESPONSE` / "didn't send any data"), Windows is likely
dropping the inbound connection. Fix it by allowing Node through the
firewall on your **Private** network profile:

1. Windows Security → Firewall & network protection → Allow an app
   through firewall → Change settings → Allow another app → browse to
   your `node.exe` (usually `C:\Program Files\nodejs\node.exe`) → make
   sure **Private** is checked.
2. Or, from an elevated PowerShell:
   ```powershell
   New-NetFirewallRule -DisplayName "Nova Transfer" -Direction Inbound -LocalPort 5173 -Protocol TCP -Action Allow -Profile Private
   ```
   (Port 8080 no longer needs a firewall rule — Vite proxies to it internally, so only 5173 needs to be reachable from other devices.)
3. Confirm both devices are actually on the **same** Wi-Fi network
   (not one on 5GHz-guest / IoT VLAN with client isolation — some
   routers isolate guest devices from each other by design).

## 5. How the LAN-only path works

`RTCPeerConnection` gathers three kinds of ICE candidates:

- **host** — your actual local IP (e.g. `192.168.1.42`). Always tried
  first.
- **srflx** (server-reflexive) — your public IP, learned via the STUN
  server.
- **relay** — a TURN relay, used only if nothing else connects.

When both peers are on the same subnet, the host candidates connect
directly and WebRTC's ICE agent prefers that path automatically — no
code changes needed, and no internet bandwidth is used. STUN is only
in the mix to handle the cross-network case.

To support users on **different** networks (e.g. mobile data vs home
Wi-Fi) reliably, add a TURN server — symmetric NATs and some corporate
firewalls block direct/STUN connections outright, and TURN is the only
fallback that works everywhere. Add your credentials in
`frontend/src/hooks/useWebRTC.js`:

```js
export const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  {
    urls: "turn:your-turn-server.com:3478",
    username: "your-username",
    credential: "your-credential",
  },
];
```

Managed TURN options: Twilio Network Traversal Service, Cloudflare
Calls TURN, or self-hosted [coturn](https://github.com/coturn/coturn).

## 6. Deploying beyond your LAN

- **Signaling server**: deploy `backend/` anywhere that runs Node
  (Render, Railway, Fly.io, a small VPS). It's stateless and cheap —
  it never sees file bytes.
- **Frontend**: deploy `frontend/` (after `npm run build`) to any
  static host with HTTPS (Vercel, Netlify, Cloudflare Pages).
- Set `VITE_SIGNALING_URL=wss://your-signaling-domain` at build time
  (copy `.env.example` to `.env`).
- Add a TURN server (step 5) if you want reliable transfers between
  devices on arbitrary, unrelated networks — public STUN alone won't
  traverse every NAT type.

## Architecture at a glance

```
backend/server.js        WebSocket signaling: rooms, peer list, SDP/ICE relay
frontend/src/
  hooks/useSignaling.js   WebSocket client + peer discovery
  hooks/useWebRTC.js      RTCPeerConnection + RTCDataChannel lifecycle
  hooks/useFileTransfer.js Chunked send w/ backpressure, direct-to-disk receive
  components/RadarScanner.jsx  Neon radar UI for peer discovery
  components/DropZone.jsx      Drag-and-drop (desktop) / FAB (mobile)
  components/TransferProgress.jsx  Live progress, speed, ETA, accept/reject
  components/Header.jsx        Room code, connection status, auto-accept toggle
```

### Wire protocol (over the data channel)

| Message | Type | Payload |
|---|---|---|
| `file-meta` | JSON string | `{ id, name, size, mime }` — sent before a file starts |
| `accept` / `reject` | JSON string | receiver's response to `file-meta` |
| *(chunks)* | raw `ArrayBuffer` | 256KB slices of the current file |
| `file-end` | JSON string | marks the end of the current file |
| `cancel` | JSON string | either side aborts the in-flight transfer |

Files are sent one at a time per data channel, so chunks don't need a
per-chunk file-id header — simpler and faster on the hot path.

### Key performance choices

- **Chunk size**: 256KB — large enough for throughput, small enough to
  keep `bufferedAmount` responsive.
- **Backpressure**: before each `send()`, the sender checks
  `dc.bufferedAmount`; if it's above 1MB it awaits the channel's
  `bufferedamountlow` event before continuing, so a fast sender can
  never balloon memory or stall the connection.
- **Zero full-file loads**: sender reads via `File.slice().arrayBuffer()`
  per-chunk; receiver writes straight to a
  `FileSystemWritableFileStream` when available, so multi-GB files
  don't need to fit in RAM on either side.
- **Auto-Accept**: uses `showDirectoryPicker()` once (a real user
  gesture, requested when you flip the toggle) to get a persisted,
  writable folder handle. Every subsequent auto-accepted file is
  streamed straight into that folder with no further prompts. Browsers
  without File System Access support (iOS Safari, some Android
  browsers) fall back to buffering into a `Blob` and triggering a
  standard `<a download>` click — fine for smaller files, memory-bound
  for very large ones, which is an inherent limitation of those
  browsers rather than of this app.

import { useCallback, useRef, useState } from "react";
import { createSpeedTracker } from "../utils/format";

const CHUNK_SIZE = 256 * 1024; // 256KB - sweet spot for throughput vs latency
const BUFFERED_AMOUNT_LOW_THRESHOLD = 1 * 1024 * 1024; // 1MB

export const supportsFileSystemAccess =
  typeof window !== "undefined" && "showSaveFilePicker" in window;
export const supportsDirectoryAccess =
  typeof window !== "undefined" && "showDirectoryPicker" in window;

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

/**
 * Owns all transfer state (queue, progress, speed, ETA) and the wire
 * protocol running over a single RTCDataChannel:
 *
 *   string message  -> JSON control frame: file-meta / accept / reject / file-end / cancel
 *   ArrayBuffer msg  -> raw file chunk belonging to the *current* in-flight file
 *
 * Files are transferred one at a time per channel so chunks never need
 * to carry a file-id header, which keeps the hot path allocation-free.
 */
export function useFileTransfer({ getChannel }) {
  const [transfers, setTransfers] = useState({}); // id -> transfer record
  const sendQueueRef = useRef([]); // File objects waiting to be sent
  const sendingRef = useRef(false);
  const incomingRef = useRef(null); // active receive context
  const pendingAcceptRef = useRef(new Map()); // id -> resolve(accepted:boolean)
  const autoAcceptRef = useRef(false);
  const downloadDirHandleRef = useRef(null); // persisted dir handle for auto-accept

  const patchTransfer = useCallback((id, patch) => {
    setTransfers((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
  }, []);

  // ---------- Auto-accept configuration ----------

  const setAutoAccept = useCallback((enabled) => {
    autoAcceptRef.current = enabled;
  }, []);

  /** Call this from a real click handler (user gesture required). */
  const chooseDownloadFolder = useCallback(async () => {
    if (!supportsDirectoryAccess) return false;
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      downloadDirHandleRef.current = handle;
      return true;
    } catch {
      return false; // user cancelled
    }
  }, []);

  // ---------- Sending ----------

  const waitForBufferedAmountLow = (dc) =>
    new Promise((resolve) => {
      if (dc.bufferedAmount <= BUFFERED_AMOUNT_LOW_THRESHOLD) {
        resolve();
        return;
      }
      const handler = () => {
        dc.removeEventListener("bufferedamountlow", handler);
        resolve();
      };
      dc.addEventListener("bufferedamountlow", handler);
    });

  const sendOneFile = useCallback(
    async (file) => {
      const dc = getChannel();
      if (!dc || dc.readyState !== "open") return;

      const id = uid();
      patchTransfer(id, {
        id,
        name: file.name,
        size: file.size,
        direction: "send",
        status: "waiting-for-accept",
        progress: 0,
        speed: 0,
        sentBytes: 0,
      });

      dc.send(
        JSON.stringify({ type: "file-meta", id, name: file.name, size: file.size, mime: file.type })
      );

      const accepted = await new Promise((resolve) => {
        pendingAcceptRef.current.set(id, resolve);
      });

      if (!accepted) {
        patchTransfer(id, { status: "rejected" });
        return;
      }

      patchTransfer(id, { status: "transferring" });
      const speedTracker = createSpeedTracker();
      const startTime = performance.now();

      let offset = 0;
      while (offset < file.size) {
        if (dc.readyState !== "open") {
          patchTransfer(id, { status: "failed" });
          return;
        }
        const slice = file.slice(offset, offset + CHUNK_SIZE);
        const buffer = await slice.arrayBuffer();

        if (dc.bufferedAmount > BUFFERED_AMOUNT_LOW_THRESHOLD) {
          await waitForBufferedAmountLow(dc);
        }

        dc.send(buffer);
        offset += buffer.byteLength;

        const speed = speedTracker.push(offset);
        const remaining = file.size - offset;
        const eta = speed > 0 ? remaining / speed : Infinity;

        patchTransfer(id, {
          sentBytes: offset,
          progress: offset / file.size,
          speed,
          eta,
        });
      }

      dc.send(JSON.stringify({ type: "file-end", id }));
      patchTransfer(id, {
        status: "completed",
        progress: 1,
        durationMs: performance.now() - startTime,
      });
    },
    [getChannel, patchTransfer]
  );

  const processSendQueue = useCallback(async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    while (sendQueueRef.current.length > 0) {
      const file = sendQueueRef.current.shift();
      await sendOneFile(file);
    }
    sendingRef.current = false;
  }, [sendOneFile]);

  const sendFiles = useCallback(
    (fileList) => {
      const files = Array.from(fileList);
      sendQueueRef.current.push(...files);
      processSendQueue();
    },
    [processSendQueue]
  );

  // ---------- Receiving ----------

  const beginReceiving = useCallback(async (meta) => {
    const ctx = {
      id: meta.id,
      name: meta.name,
      size: meta.size,
      mime: meta.mime,
      receivedBytes: 0,
      writer: null, // FileSystemWritableFileStream
      chunks: null, // Blob fallback buffer
      speedTracker: createSpeedTracker(),
      startTime: performance.now(),
    };

    // Preferred path: write directly into a pre-authorized download
    // folder (auto-accept) using File System Access API - no per-file
    // prompt and no in-memory accumulation.
    if (autoAcceptRef.current && downloadDirHandleRef.current) {
      try {
        const fileHandle = await downloadDirHandleRef.current.getFileHandle(meta.name, {
          create: true,
        });
        ctx.writer = await fileHandle.createWritable();
      } catch (err) {
        console.warn("Directory write failed, falling back to Blob buffer", err);
      }
    }

    if (!ctx.writer) {
      ctx.chunks = [];
    }

    incomingRef.current = ctx;
    return ctx;
  }, []);

  /**
   * Call this from the Accept button's onClick — it needs to run inside
   * a genuine user gesture so showSaveFilePicker is allowed to prompt.
   */
  const acceptIncoming = useCallback(
    async (id) => {
      const t = transfers[id];
      const dc = getChannel();
      if (!dc) return;

      let writer = null;
      if (supportsFileSystemAccess) {
        try {
          const handle = await window.showSaveFilePicker({ suggestedName: t?.name });
          writer = await handle.createWritable();
        } catch {
          // user cancelled the save dialog -> fall back to Blob download
        }
      }

      const ctx = incomingRef.current;
      if (ctx && ctx.id === id) {
        ctx.writer = writer;
        if (!writer) ctx.chunks = [];
      }

      patchTransfer(id, { status: "transferring" });
      dc.send(JSON.stringify({ type: "accept", id }));
    },
    [getChannel, patchTransfer, transfers]
  );

  const rejectIncoming = useCallback(
    (id) => {
      const dc = getChannel();
      dc?.send(JSON.stringify({ type: "reject", id }));
      patchTransfer(id, { status: "rejected" });
      incomingRef.current = null;
    },
    [getChannel, patchTransfer]
  );

  const finalizeIncoming = useCallback(
    async (ctx) => {
      if (ctx.writer) {
        await ctx.writer.close();
      } else if (ctx.chunks) {
        const blob = new Blob(ctx.chunks, { type: ctx.mime || "application/octet-stream" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = ctx.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      patchTransfer(ctx.id, {
        status: "completed",
        progress: 1,
        durationMs: performance.now() - ctx.startTime,
      });
      incomingRef.current = null;
    },
    [patchTransfer]
  );

  /** Wire this into useWebRTC's onMessage. */
  const handleIncomingMessage = useCallback(
    async (data) => {
      if (typeof data === "string") {
        const msg = JSON.parse(data);

        if (msg.type === "file-meta") {
          patchTransfer(msg.id, {
            id: msg.id,
            name: msg.name,
            size: msg.size,
            direction: "receive",
            status: autoAcceptRef.current ? "transferring" : "pending-approval",
            progress: 0,
            speed: 0,
            receivedBytes: 0,
          });

          await beginReceiving(msg);

          if (autoAcceptRef.current) {
            getChannel()?.send(JSON.stringify({ type: "accept", id: msg.id }));
          }
        } else if (msg.type === "accept") {
          pendingAcceptRef.current.get(msg.id)?.(true);
          pendingAcceptRef.current.delete(msg.id);
        } else if (msg.type === "reject") {
          pendingAcceptRef.current.get(msg.id)?.(false);
          pendingAcceptRef.current.delete(msg.id);
        } else if (msg.type === "file-end") {
          const ctx = incomingRef.current;
          if (ctx && ctx.id === msg.id) {
            await finalizeIncoming(ctx);
          }
        } else if (msg.type === "cancel") {
          patchTransfer(msg.id, { status: "cancelled" });
          incomingRef.current = null;
        }
        return;
      }

      // Binary chunk for the currently active incoming file
      const ctx = incomingRef.current;
      if (!ctx) return;
      const buffer = data instanceof ArrayBuffer ? data : data.buffer;

      if (ctx.writer) {
        await ctx.writer.write(buffer);
      } else {
        ctx.chunks.push(buffer);
      }

      ctx.receivedBytes += buffer.byteLength;
      const speed = ctx.speedTracker.push(ctx.receivedBytes);
      const remaining = ctx.size - ctx.receivedBytes;
      const eta = speed > 0 ? remaining / speed : Infinity;

      patchTransfer(ctx.id, {
        receivedBytes: ctx.receivedBytes,
        progress: ctx.size ? ctx.receivedBytes / ctx.size : 0,
        speed,
        eta,
      });
    },
    [beginReceiving, finalizeIncoming, getChannel, patchTransfer]
  );

  const cancelTransfer = useCallback(
    (id) => {
      const dc = getChannel();
      dc?.send(JSON.stringify({ type: "cancel", id }));
      patchTransfer(id, { status: "cancelled" });
      if (incomingRef.current?.id === id) incomingRef.current = null;
    },
    [getChannel, patchTransfer]
  );

  return {
    transfers: Object.values(transfers).sort((a, b) => (a.name > b.name ? 1 : -1)),
    sendFiles,
    acceptIncoming,
    rejectIncoming,
    cancelTransfer,
    handleIncomingMessage,
    setAutoAccept,
    chooseDownloadFolder,
    hasDownloadFolder: () => !!downloadDirHandleRef.current,
  };
}

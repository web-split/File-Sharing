export function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
}

export function formatSpeed(bytesPerSecond) {
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatETA(seconds) {
  if (!isFinite(seconds) || seconds < 0) return "--";
  if (seconds < 1) return "<1s";
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

/** Rolling average speed calculator so the UI number doesn't jitter wildly */
export function createSpeedTracker(windowMs = 1500) {
  const samples = []; // { t, bytes }
  return {
    push(bytesSoFar) {
      const now = performance.now();
      samples.push({ t: now, bytes: bytesSoFar });
      while (samples.length > 2 && now - samples[0].t > windowMs) {
        samples.shift();
      }
      if (samples.length < 2) return 0;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt <= 0) return 0;
      return (last.bytes - first.bytes) / dt;
    },
  };
}

/**
 * Real device / browser / GPU / battery / network telemetry.
 * Strictly reports real API data or explicit "Unavailable" — never fakes stats.
 */

let batteryRef = null;
let gpuInfoCache = null;

export async function initBattery() {
  if (!('getBattery' in navigator)) return null;
  try {
    batteryRef = await navigator.getBattery();
    return batteryRef;
  } catch {
    return null;
  }
}

export function getBatteryInfo() {
  if (!batteryRef) return { supported: false, level: null, charging: null, label: 'Unavailable' };
  const pct = Math.round(batteryRef.level * 100);
  return {
    supported: true,
    level: pct,
    charging: !!batteryRef.charging,
    label: `${pct}%${batteryRef.charging ? ' ⚡' : ''}`
  };
}

export function getGpuInfo(glRenderer) {
  if (gpuInfoCache) return gpuInfoCache;
  if (!glRenderer) return 'WebGL unavailable';
  try {
    const gl = glRenderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (unmasked) {
        gpuInfoCache = String(unmasked).slice(0, 64);
        return gpuInfoCache;
      }
    }
    const base = gl.getParameter(gl.RENDERER);
    gpuInfoCache = base ? String(base).slice(0, 64) : 'Masked by browser';
  } catch {
    gpuInfoCache = 'Unavailable';
  }
  return gpuInfoCache;
}

export function getSystemSnapshot(glRenderer) {
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null;
  const deviceMem = typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null;
  const jsHeap = performance && performance.memory
    ? {
        usedMb: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1),
        limitMb: +(performance.memory.jsHeapSizeLimit / 1048576).toFixed(1)
      }
    : null;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const network = conn
    ? {
        online: navigator.onLine,
        type: conn.effectiveType || conn.type || 'unknown',
        downlink: typeof conn.downlink === 'number' ? `${conn.downlink} Mbps` : null,
        rtt: typeof conn.rtt === 'number' ? `${conn.rtt} ms` : null
      }
    : { online: navigator.onLine, type: navigator.onLine ? 'Online' : 'Offline', downlink: null, rtt: null };

  return {
    cores: cores !== null ? `${cores} threads` : 'Unavailable',
    deviceMemory: deviceMem !== null ? `~${deviceMem} GB` : 'Unavailable',
    jsHeap,
    gpu: getGpuInfo(glRenderer),
    battery: getBatteryInfo(),
    network,
    platform: navigator.userAgentData?.platform || navigator.platform || 'Unknown',
    screen: `${screen.width}×${screen.height} @ ${Math.min(devicePixelRatio || 1, 4).toFixed(2)}x`,
    online: navigator.onLine,
    isCapacitor: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())
  };
}

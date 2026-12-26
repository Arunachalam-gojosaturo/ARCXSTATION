/**
 * ARCXSTATION — Central configuration & verified external endpoints.
 * Owner: Arunachalam M. (@Arunachalam-gojosaturo)
 * Inspired by: https://github.com/Sudhakaran7/SK-Vision (credits: @Sudhakaran7)
 * No API keys or secrets are stored in frontend code.
 */
export const BRAND = Object.freeze({
  name: 'ARCXSTATION',
  tagline: 'IMMERSIVE PERSONAL COMPUTING ENVIRONMENT',
  owner: 'Arunachalam M.',
  version: '2.1.0',
  packageId: 'com.arcxstation.app',
  castPrefix: 'arcxstation-cast-'
});

export const MEDIA = Object.freeze({
  youtube: Object.freeze({
    videoId: '_e2zsZGYQ_g',
    url: 'https://www.youtube.com/watch?v=_e2zsZGYQ_g',
    title: 'SIENNA SPIRO - The End Of The World',
    subtitle: 'From "Avengers: Doomsday"',
    thumbnail: 'https://i.ytimg.com/vi/_e2zsZGYQ_g/hqdefault.jpg',
    thumbnailMax: 'https://i.ytimg.com/vi/_e2zsZGYQ_g/maxresdefault.jpg'
  }),
  spotify: Object.freeze({
    playlistId: '6ubwzk54oWADPq1er4kg4W',
    uri: 'spotify:playlist:6ubwzk54oWADPq1er4kg4W',
    url: 'https://open.spotify.com/playlist/6ubwzk54oWADPq1er4kg4W?si=-kRXtFEkScGewAuE2jp0Cw',
    embedUrl: 'https://open.spotify.com/embed/playlist/6ubwzk54oWADPq1er4kg4W?utm_source=generator&theme=0',
    title: 'Personal Playlist'
  })
});

export const GITHUB = Object.freeze({
  username: 'Arunachalam-gojosaturo',
  profileUrl: 'https://github.com/Arunachalam-gojosaturo',
  apiUser: 'https://api.github.com/users/Arunachalam-gojosaturo',
  apiRepos: 'https://api.github.com/users/Arunachalam-gojosaturo/repos?sort=updated&per_page=8'
});

export const MEDIAPIPE = Object.freeze({
  cdnBase: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14',
  modelUrl: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
});

export const WORKSPACES = Object.freeze([
  Object.freeze({ id: 'command', label: 'Command', icon: '◈', panels: ['vid', 'gh', 'sysmon', 'clock', 'wx'] }),
  Object.freeze({ id: 'dev', label: 'Dev', icon: '⌘', panels: ['web', 'term', 'editor', 'files', 'kb'] }),
  Object.freeze({ id: 'media', label: 'Media', icon: '♫', panels: ['vid', 'sp', 'ps', 'stocks'] }),
  Object.freeze({ id: 'ar', label: 'AR / Lab', icon: '✦', panels: ['info', 'gh', 'clock', 'wx'] })
]);

// Aggressive mobile-tuned profiles (vivo T1 Pro 5G / Snapdragon 778G target: 20–30+ FPS)
// MediaPipe internally downscales frames to ~224x224, so capturing 480p/360p preserves
// tracking quality while drastically reducing GPU texture upload & preprocessing latency.
export const PERF_PROFILES = Object.freeze({
  low: Object.freeze({
    id: 'low',
    label: 'Turbo (480×360)',
    camW: 480,
    camH: 360,
    camFps: 24,
    glRatio: 0.65,
    canvasRatio: 0.75,
    inferHz: 12,
    antialias: false,
    stars: 280
  }),
  balanced: Object.freeze({
    id: 'balanced',
    label: 'Balanced (640×480)',
    camW: 640,
    camH: 480,
    camFps: 30,
    glRatio: 0.85,
    canvasRatio: 0.85,
    inferHz: 18,
    antialias: false,
    stars: 460
  }),
  high: Object.freeze({
    id: 'high',
    label: 'High (960×540)',
    camW: 960,
    camH: 540,
    camFps: 30,
    glRatio: 1.15,
    canvasRatio: 1.0,
    inferHz: 24,
    antialias: false,
    stars: 720
  })
});

export const DEFAULT_SETTINGS = Object.freeze({
  perfProfile: 'auto',
  targetFps: 30,
  world: 'room',
  showSkel: true,
  swapLR: false,
  pointerHand: 'R',
  keepDraw: false,
  openPalmAction: 'ring', // 'ring' | 'pause'
  pinchEnter: 0.34,
  pinchExit: 0.50,
  dwellTime: 0.50,
  swipeVelocity: 900,
  minDetectConf: 0.50,
  minTrackConf: 0.50,
  cursorSmooth: 0.54,
  inferMaxHz: 18,
  reducedMotion: false,
  vrIpd: 64,
  vrFocal: 0.0,
  vrScale: 0.92,
  vrModeType: 'cinema', // 'cinema' | '180' | '360'
  moonlightHost: '',
  moonlightPort: '47989',
  weatherFallbackLabel: 'Location unavailable'
});

/**
 * ARCXSTATION — Central configuration & verified external endpoints.
 * Owner: Arunachalam M.
 * AI Identity: LUNA
 * No API keys or secrets are stored in frontend code.
 */
export const BRAND = Object.freeze({
  name: 'ARCXSTATION',
  tagline: 'IMMERSIVE PERSONAL COMPUTING ENVIRONMENT',
  owner: 'Arunachalam M.',
  aiName: 'LUNA',
  version: '2.0.0',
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
  Object.freeze({ id: 'command', label: 'Command', icon: '◈', panels: ['vid', 'luna', 'sysmon', 'clock', 'wx'] }),
  Object.freeze({ id: 'dev', label: 'Dev', icon: '⌘', panels: ['web', 'term', 'editor', 'files', 'kb'] }),
  Object.freeze({ id: 'media', label: 'Media', icon: '♫', panels: ['vid', 'sp', 'ps', 'stocks'] }),
  Object.freeze({ id: 'ar', label: 'AR / Lab', icon: '✦', panels: ['info', 'clock', 'wx'] })
]);

export const PERF_PROFILES = Object.freeze({
  low: Object.freeze({
    id: 'low',
    label: 'Eco (640×480)',
    camW: 640,
    camH: 480,
    camFps: 24,
    glRatio: 0.75,
    canvasRatio: 1.0,
    inferHz: 15,
    antialias: false,
    stars: 420
  }),
  balanced: Object.freeze({
    id: 'balanced',
    label: 'Balanced (960×540)',
    camW: 960,
    camH: 540,
    camFps: 30,
    glRatio: 1.0,
    canvasRatio: 1.0,
    inferHz: 22,
    antialias: false,
    stars: 680
  }),
  high: Object.freeze({
    id: 'high',
    label: 'High (1280×720)',
    camW: 1280,
    camH: 720,
    camFps: 30,
    glRatio: 1.5,
    canvasRatio: 1.25,
    inferHz: 30,
    antialias: true,
    stars: 1000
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
  cursorSmooth: 0.52,
  inferMaxHz: 24,
  reducedMotion: false,
  vrIpd: 64,
  vrFocal: 0.0,
  vrScale: 0.92,
  vrModeType: 'cinema', // 'cinema' | '180' | '360'
  lunaEndpoint: '',
  lunaAuthHeader: 'Authorization',
  lunaWakeWord: 'hey luna',
  lunaVoiceEnabled: true,
  moonlightHost: '',
  moonlightPort: '47989',
  weatherFallbackLabel: 'Location unavailable'
});

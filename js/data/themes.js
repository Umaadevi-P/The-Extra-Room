// Room identities and per-round colour grading.
// floor: [pattern, colourA, colourB]   wall: paper colours, wainscot, trim, pattern    light: lamp glow colour

export const THEMES = {
  lounge:    { floor: ['parquet', '#a06f47', '#7e5334'], wall: { paper: '#d9a79a', paper2: '#c78f86', wain: '#7a4742', trim: '#f0dcc2', pattern: 'damask' }, light: '#ffb35a' },
  kitchen:   { floor: ['checker', '#eadfc3', '#6f9a86'], wall: { paper: '#bfdccf', paper2: '#a9c9bb', wain: '#7fae9c', trim: '#f4efe0', pattern: 'tile' }, light: '#ffe2a8' },
  records:   { floor: ['carpet', '#2f5d6b', '#254b57'], wall: { paper: '#5f8c90', paper2: '#527d82', wain: '#2c4c52', trim: '#d1b97a', pattern: 'stripes' }, light: '#7fe3e8' },
  utility:   { floor: ['concrete', '#8f9396', '#767a7f'], wall: { paper: '#7d909a', paper2: '#6c7f89', wain: '#4f5e66', trim: '#e6b53e', pattern: 'pipes' }, light: '#ffa04a' },
  bedroom:   { floor: ['carpet', '#bb889b', '#a77588'], wall: { paper: '#e6c7b8', paper2: '#d8b3a6', wain: '#8a5560', trim: '#f4e8d4', pattern: 'stripes' }, light: '#ffbe78' },
  storage:   { floor: ['concrete', '#908878', '#7b7367'], wall: { paper: '#aaa08d', paper2: '#9a907d', wain: '#6e6455', trim: '#d4c9b2', pattern: 'panels' }, light: '#d4eeff' },
  stairs:    { floor: ['marble', '#dad5cb', '#bcb6aa'], wall: { paper: '#a9bdb4', paper2: '#97ada3', wain: '#6f857b', trim: '#f0e9d8', pattern: 'panels' }, light: '#c8fff0' },
  extra:     { floor: ['plank', '#a57a54', '#8c6746'], wall: { paper: '#93a98e', paper2: '#819a7d', wain: '#4d5f4b', trim: '#e6d8ab', pattern: 'damask' }, light: '#ffd08a' },
  infirmary: { floor: ['tile', '#e6f0ea', '#cfe0d8'], wall: { paper: '#d3e9e2', paper2: '#c2dcd3', wain: '#8db8a8', trim: '#ffffff', pattern: 'plain' }, light: '#b8ffe6' },
  cafeteria: { floor: ['checker', '#dccca4', '#b05d4e'], wall: { paper: '#e3bd8e', paper2: '#d3a97b', wain: '#8c4a3d', trim: '#f3e4c2', pattern: 'stripes' }, light: '#ffc67a' },
  gallery:   { floor: ['marble', '#e8e2d8', '#d0c8ba'], wall: { paper: '#43557a', paper2: '#394a6c', wain: '#232e45', trim: '#dbbb6e', pattern: 'plain' }, light: '#fff0c4' },
  study:     { floor: ['parquet', '#6e4c38', '#563a28'], wall: { paper: '#53735a', paper2: '#476650', wain: '#2d4030', trim: '#cda95e', pattern: 'damask' }, light: '#ffcf82' },
  chapel:    { floor: ['plank', '#8e6e50', '#785b3c'], wall: { paper: '#907fa3', paper2: '#80708f', wain: '#4f4262', trim: '#e8d8a8', pattern: 'panels' }, light: '#ffb869' },
  archive:   { floor: ['parquet', '#5d4938', '#4b3a2b'], wall: { paper: '#436357', paper2: '#38564b', wain: '#25382f', trim: '#bc9f5e', pattern: 'panels' }, light: '#a8f5c8' },
  office:    { floor: ['carpet', '#3d5d7c', '#334f6b'], wall: { paper: '#839fb8', paper2: '#738fa8', wain: '#2a3f55', trim: '#d6e0e8', pattern: 'panels' }, light: '#8fe5ff' },
  clocks:    { floor: ['parquet', '#7d583c', '#684832'], wall: { paper: '#ab8c5e', paper2: '#9a7d52', wain: '#5a3f27', trim: '#ecdcab', pattern: 'stripes' }, light: '#ffd37a' },
  // corridors, one per round
  hall1: { floor: ['checker', '#dcc7a8', '#bb8676'], wall: { paper: '#e6bda4', paper2: '#d6a58f', wain: '#8c5a50', trim: '#f8e8cc', pattern: 'stripes' }, light: '#ffbf6a' },
  hall2: { floor: ['tile', '#a3c7c8', '#82acb0'], wall: { paper: '#aad4d2', paper2: '#97c2c1', wain: '#3e6f78', trim: '#ead9a8', pattern: 'panels' }, light: '#9ff3ff' },
  hall3: { floor: ['carpet', '#4d6e4a', '#41603f'], wall: { paper: '#82a078', paper2: '#738f6a', wain: '#35502f', trim: '#d0b66c', pattern: 'damask' }, light: '#ffe39a' },
  hall4: { floor: ['parquet', '#3d3654', '#2f2944'], wall: { paper: '#b8707f', paper2: '#a65f70', wain: '#4a2a3a', trim: '#e9c5ab', pattern: 'stripes' }, light: '#ff8f8f' },
  hall5: { floor: ['marble', '#ecf1f2', '#cfdadd'], wall: { paper: '#e0e9ec', paper2: '#cfdce0', wain: '#9fb2b9', trim: '#ffffff', pattern: 'panels' }, light: '#cfffff' },
};
for (const [k, v] of Object.entries(THEMES)) v.key = k;

// Colour identity per round. `sky` is the view from windows; `grade` is a soft overlay; `glitch` the anomaly colour.
export const PALETTES = [
  { name: 'amber',  sky: ['#f6a35a', '#d9627a', '#3a2a5e'], fog: '#e8a07a', grade: 'rgba(255,170,90,0.07)',  glitch: '#37e3d6', ambient: 0.0,  void: ['#2a1f3d', '#4d2a4b'] },
  { name: 'cyan',   sky: ['#7fe0e6', '#3a8fa8', '#14304f'], fog: '#6cc4d0', grade: 'rgba(60,200,220,0.07)',  glitch: '#ff6aa8', ambient: 0.02, void: ['#10283a', '#1b4a58'] },
  { name: 'moss',   sky: ['#cfe3a0', '#7ea66e', '#2c4a3a'], fog: '#9cc08a', grade: 'rgba(130,190,110,0.08)', glitch: '#ffcf5a', ambient: 0.03, void: ['#16281f', '#2d4a37'] },
  { name: 'rose',   sky: ['#ff9a8a', '#c0405f', '#2a1230'], fog: '#d86a7e', grade: 'rgba(230,80,110,0.09)',  glitch: '#7df0ff', ambient: 0.05, void: ['#24102a', '#4a1c3a'] },
  { name: 'bleach', sky: ['#f4ffff', '#9fe6f0', '#d98cff'], fog: '#cfeff5', grade: 'rgba(200,240,255,0.10)', glitch: '#ff3fa4', ambient: 0.07, void: ['#1a2a3a', '#40306a'] },
];

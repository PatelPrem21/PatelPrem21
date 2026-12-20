// Isleforge themes. Each theme defines the sky, island rock, water for quiet
// days, a 4-step terrain ramp and the four activity-mix hues.
// `tidewater` uses a transparent background with outlined shapes and
// text on solid chips, so it reads on GitHub light AND dark.

export const MIX_KEYS = ['commits', 'pullRequests', 'issues', 'reviews'];
export const MIX_LABELS = { commits: 'Commits', pullRequests: 'Pull requests', issues: 'Issues', reviews: 'Reviews' };

export const THEMES = {
  dawn: {
    label: 'Dawn (light)',
    background: ['#fbf4ea', '#e4eef6'],
    transparent: false,
    cloud: '#ffffff',
    rock: ['#b9a58f', '#9c8770', '#7d6a56'], // top-edge, left face, right face of the island base
    water: '#9cc7d6',
    ramp: ['#a7cf8a', '#77b46a', '#4f9a5c', '#2f7a52'],
    mix: { commits: '#3f8f4f', pullRequests: '#c98416', issues: '#cf5a48', reviews: '#2f7fb8' },
    lantern: '#e8a317',
    aurora: ['#7fd1c7', '#b49be6'],
    text: '#2a241d',
    subtext: '#5d5246',
    chip: '#fffaf2',
    outline: 'none',
  },
  nightfall: {
    label: 'Nightfall (dark)',
    background: ['#0b1124', '#1d2550'],
    transparent: false,
    cloud: '#2b3566',
    rock: ['#3b3f63', '#2b2e4c', '#1f2139'],
    water: '#2c4f7c',
    ramp: ['#3f7d6b', '#3fa58a', '#5fd0a8', '#a6f5d6'],
    mix: { commits: '#5fd08a', pullRequests: '#ffb84d', issues: '#ff7a6b', reviews: '#6cc4ff' },
    lantern: '#ffd36b',
    aurora: ['#62f0c8', '#a77bff'],
    text: '#eef1ff',
    subtext: '#b3bbe0',
    chip: '#141a36',
    outline: 'none',
  },
  tidewater: {
    label: 'Tidewater (light + dark safe)',
    background: ['#00000000', '#00000000'],
    transparent: true,
    cloud: '#8fa3b8',
    rock: ['#8d7f71', '#6f6255', '#55493e'],
    water: '#6aa3bd',
    ramp: ['#8cc07a', '#5ea866', '#3f8c5a', '#2b6f4f'],
    mix: { commits: '#3e9b55', pullRequests: '#d08a16', issues: '#d45d4a', reviews: '#3383c4' },
    lantern: '#e09a12',
    aurora: ['#4fc2b3', '#9a7fe0'],
    text: '#1d2733',
    subtext: '#334155',
    chip: '#f3f6f9',
    outline: '#1d2733',
  },
};

export const DEFAULT_THEME = 'tidewater';

export function getTheme(name) {
  const key = String(name ?? DEFAULT_THEME);
  if (!Object.hasOwn(THEMES, key)) {
    throw new Error(`Unknown theme. Choose one of: ${Object.keys(THEMES).join(', ')}`);
  }
  return { name: key, ...THEMES[key] };
}

/** Linear blend of two #rrggbb colours. */
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1, 7), 16);
  const pb = parseInt(b.slice(1, 7), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** WCAG relative-luminance contrast ratio between two #rrggbb colours. */
export function contrast(a, b) {
  const lum = (hex) => {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

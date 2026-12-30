export const WORLD_SIZE = 3400;
export const ISLAND_MARGIN = 180;
export const TOTAL_PLAYERS = 24;
export const PLAYER_RADIUS = 17;

export const RARITIES = [
  { id: 'common',    name: 'Commun',     color: '#cbd5e1', mult: 1.00, weight: 40 },
  { id: 'uncommon',  name: 'Peu commun', color: '#4ade80', mult: 1.12, weight: 28 },
  { id: 'rare',      name: 'Rare',       color: '#38bdf8', mult: 1.24, weight: 18 },
  { id: 'epic',      name: 'Épique',     color: '#c084fc', mult: 1.38, weight: 10 },
  { id: 'legendary', name: 'Légendaire', color: '#fbbf24', mult: 1.54, weight: 4  },
];

export const WEAPONS = {
  axe: {
    id: 'axe', name: 'Hache Tactique', short: 'Hache', type: 'melee',
    damage: 28, harvestMult: 2.2, fireRate: 0.38, range: 64,
    magSize: 0, reloadTime: 0, bulletSpeed: 0, spread: 0, pellets: 1,
    color: '#94a3b8', sound: 'melee', auto: false, zoom: 1.0,
  },
  pistol: {
    id: 'pistol', name: 'Pistolet M9', short: 'Pistolet', type: 'gun',
    damage: 17, fireRate: 0.24, range: 680,
    magSize: 15, reloadTime: 1.1, bulletSpeed: 980, spread: 0.045, pellets: 1,
    color: '#94a3b8', sound: 'pistol', auto: false, zoom: 1.0,
    barrelLen: 26, recoil: 3,
  },
  smg: {
    id: 'smg', name: 'Vector PM', short: 'Vector', type: 'gun',
    damage: 13, fireRate: 0.085, range: 560,
    magSize: 32, reloadTime: 1.35, bulletSpeed: 940, spread: 0.085, pellets: 1,
    color: '#38bdf8', sound: 'smg', auto: true, zoom: 1.0,
    barrelLen: 28, recoil: 2.5,
  },
  shotgun: {
    id: 'shotgun', name: 'Pompe Spas', short: 'Pompe', type: 'gun',
    damage: 12, fireRate: 0.72, range: 360,
    magSize: 6, reloadTime: 1.6, bulletSpeed: 880, spread: 0.24, pellets: 7,
    color: '#ef4444', sound: 'shotgun', auto: false, zoom: 1.0,
    barrelLen: 34, recoil: 8,
  },
  ar: {
    id: 'ar', name: 'Fusil M4A1', short: 'M4A1', type: 'gun',
    damage: 21, fireRate: 0.125, range: 860,
    magSize: 30, reloadTime: 1.55, bulletSpeed: 1120, spread: 0.038, pellets: 1,
    color: '#f59e0b', sound: 'ar', auto: true, zoom: 1.12,
    barrelLen: 36, recoil: 4,
  },
  sniper: {
    id: 'sniper', name: 'Sniper Barrett', short: 'Sniper', type: 'gun',
    damage: 68, fireRate: 1.15, range: 1350,
    magSize: 5, reloadTime: 2.1, bulletSpeed: 1650, spread: 0.008, pellets: 1,
    color: '#a855f7', sound: 'sniper', auto: false, zoom: 1.48,
    barrelLen: 46, recoil: 11,
  },
  crossbow: {
    id: 'crossbow', name: 'Arbalète Ombre', short: 'Arbalète', type: 'gun',
    damage: 44, fireRate: 0.65, range: 900,
    magSize: 4, reloadTime: 1.4, bulletSpeed: 1220, spread: 0.015, pellets: 1,
    color: '#10b981', sound: 'crossbow', auto: false, zoom: 1.22,
    barrelLen: 30, recoil: 3, silent: true,
  },
  rocket: {
    id: 'rocket', name: 'Lance-Roquette', short: 'RPG', type: 'launcher',
    damage: 78, blastRadius: 115, fireRate: 1.4, range: 920,
    magSize: 2, reloadTime: 2.4, bulletSpeed: 560, spread: 0.02, pellets: 1,
    color: '#fb7185', sound: 'rocket', auto: false, zoom: 1.1,
    barrelLen: 40, recoil: 13, explosive: true,
  },
};

export const GUN_POOL = ['pistol', 'smg', 'shotgun', 'ar', 'sniper', 'crossbow', 'rocket'];

export const BUILD_COSTS = {
  wood:  { res: 'wood',  cost: 10, hp: 130, color: '#92400e', trim: '#d97706' },
  metal: { res: 'metal', cost: 15, hp: 280, color: '#475569', trim: '#94a3b8' },
};

export const STORM_PHASES = [
  { wait: 28, shrink: 22, radius: 1320, dps: 2  },
  { wait: 22, shrink: 18, radius: 880,  dps: 4  },
  { wait: 18, shrink: 15, radius: 520,  dps: 7  },
  { wait: 15, shrink: 14, radius: 240,  dps: 11 },
  { wait: 12, shrink: 12, radius: 0,    dps: 18 },
];

export const POIS = [
  { name: 'Base Militaire', x: 1700, y: 680,  r: 360, biome: 'base' },
  { name: 'Centre-Ville',   x: 1700, y: 1700, r: 420, biome: 'city' },
  { name: 'Port Cargo',     x: 2740, y: 1680, r: 350, biome: 'port' },
  { name: 'Forêt de Pins',  x: 720,  y: 1620, r: 400, biome: 'forest' },
  { name: 'Cratère Rouge',  x: 1680, y: 2740, r: 380, biome: 'desert' },
  { name: 'Avant-Poste',    x: 840,  y: 780,  r: 250, biome: 'forest' },
  { name: 'Oasis Sud',      x: 2580, y: 2660, r: 260, biome: 'desert' },
];

export const SKINS = [
  { id: 'ranger',  name: 'Ranger',  body: '#2f855a', vest: '#1f2937', helmet: '#166534' },
  { id: 'cobalt',  name: 'Cobalt',  body: '#2563eb', vest: '#1e293b', helmet: '#1d4ed8' },
  { id: 'crimson', name: 'Crimson', body: '#dc2626', vest: '#1c1917', helmet: '#991b1b' },
  { id: 'desert',  name: 'Désert',  body: '#d97706', vest: '#451a03', helmet: '#92400e' },
  { id: 'shadow',  name: 'Ombre',   body: '#475569', vest: '#0f172a', helmet: '#334155' },
  { id: 'orchid',  name: 'Viper',   body: '#9333ea', vest: '#1e1b4b', helmet: '#6b21a8' },
  { id: 'snow',    name: 'Arctique',body: '#cbd5e1', vest: '#334155', helmet: '#64748b' },
  { id: 'gold',    name: 'Élite',   body: '#eab308', vest: '#1c1917', helmet: '#ca8a04' },
];

export const BOT_NAMES = [
  'Valkyrie', 'Kobra', 'Nox', 'Faucon', 'Spectre', 'Braise', 'Raptor', 'Zephyr',
  'Titan', 'Kestrel', 'Omega', 'Vex', 'Sable', 'Glitch', 'Orion', 'Pulse',
  'Jager', 'Atlas', 'Mantis', 'Echo', 'Nova', 'Ghost', 'Drift', 'Lynx',
  'Strider', 'Raven', 'Banshee', 'Frost', 'Blaze', 'Rook', 'Zero', 'Wraith',
];

// ===== CONFIGURATION DES TOUCHES (AZERTY / QWERTY) =====
export const KEYBINDS_STORAGE_KEY = 'dz_keybinds_v1';

export const KEYBIND_ACTIONS = [
  { id: 'up',       label: 'Haut',                  defaultCode: 'KeyW',       defaultLabel: 'Z' },
  { id: 'down',     label: 'Bas',                   defaultCode: 'KeyS',       defaultLabel: 'S' },
  { id: 'left',     label: 'Gauche',                defaultCode: 'KeyA',       defaultLabel: 'Q' },
  { id: 'right',    label: 'Droite',                defaultCode: 'KeyD',       defaultLabel: 'D' },
  { id: 'jump',     label: 'Sauter / Roulade',      defaultCode: 'Space',      defaultLabel: 'Espace' },
  { id: 'interact', label: 'Interagir / Véhicule',  defaultCode: 'KeyF',       defaultLabel: 'F' },
  { id: 'reload',   label: 'Recharger',             defaultCode: 'KeyR',       defaultLabel: 'R' },
  { id: 'build',    label: 'Mode Construction',     defaultCode: 'KeyB',       defaultLabel: 'B' },
  { id: 'cycleMat', label: 'Changer matériau',      defaultCode: 'MouseRight', defaultLabel: 'Clic droit' },
  { id: 'slot1',    label: 'Arme 1',                defaultCode: 'Digit1',     defaultLabel: '1' },
  { id: 'slot2',    label: 'Arme 2',                defaultCode: 'Digit2',     defaultLabel: '2' },
  { id: 'slot3',    label: 'Arme 3',                defaultCode: 'Digit3',     defaultLabel: '3' },
  { id: 'slot4',    label: 'Arme 4',                defaultCode: 'Digit4',     defaultLabel: '4' },
  { id: 'grenade',  label: 'Grenade',               defaultCode: 'KeyG',       defaultLabel: 'G' },
  { id: 'heal',     label: 'Soin',                  defaultCode: 'KeyH',       defaultLabel: 'H' },
  { id: 'shield',   label: 'Bouclier',              defaultCode: 'KeyJ',       defaultLabel: 'J' },
  { id: 'map',      label: 'Grande carte',          defaultCode: 'KeyM',       defaultLabel: 'M' },
];

export function formatKeyLabel(code, key = '') {
  if (code === 'MouseRight') return 'Clic droit';
  if (code === 'Space') return 'Espace';
  if (code === 'Tab') return 'Tab';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code === 'Enter') return 'Entrée';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code && code.startsWith('Digit')) return code.slice(5);
  if (code && code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  if (key && key.length === 1) return key.toUpperCase();
  if (code && code.startsWith('Key')) return code.slice(3);
  return code || '?';
}

export function getDefaultKeybinds() {
  const out = {};
  for (const act of KEYBIND_ACTIONS) {
    out[act.id] = { code: act.defaultCode, label: act.defaultLabel };
  }
  return out;
}

export function loadKeybinds() {
  const defaults = getDefaultKeybinds();
  try {
    const raw = localStorage.getItem(KEYBINDS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    for (const act of KEYBIND_ACTIONS) {
      const entry = parsed[act.id];
      if (entry && typeof entry.code === 'string' && entry.code.length > 0) {
        defaults[act.id] = {
          code: entry.code,
          label: typeof entry.label === 'string' && entry.label ? entry.label : formatKeyLabel(entry.code),
        };
      }
    }
  } catch {}
  return defaults;
}

export function saveKeybinds(binds) {
  try {
    localStorage.setItem(KEYBINDS_STORAGE_KEY, JSON.stringify(binds));
  } catch {}
}

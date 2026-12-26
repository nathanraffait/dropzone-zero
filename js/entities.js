import { WEAPONS, RARITIES, PLAYER_RADIUS } from './config.js';

let _nextId = 1;
export function uid() { return _nextId++; }

export function randRange(a, b) {
  return a + Math.random() * (b - a);
}

export function randInt(a, b) {
  return Math.floor(randRange(a, b + 1));
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function pickRarity(boost = 0) {
  let total = 0;
  const weights = RARITIES.map((r, i) => {
    const w = r.weight * (boost > 0 && i >= 2 ? 1 + boost * (i - 1) : 1);
    total += w;
    return w;
  });
  let roll = Math.random() * total;
  for (let i = 0; i < RARITIES.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return i;
  }
  return 0;
}

export function createWeaponInstance(weaponId, rarityIdx = 0) {
  const def = WEAPONS[weaponId];
  const r = RARITIES[rarityIdx] || RARITIES[0];
  return {
    id: weaponId,
    rarity: rarityIdx,
    ammo: def.magSize,
    reserve: def.magSize * (def.type === 'launcher' ? 2 : 3),
    damage: Math.round(def.damage * r.mult),
  };
}

export function createPlayer({ name, skin, isBot = false, teamId = null, x = 0, y = 0 }) {
  const p = {
    id: uid(),
    name,
    skin,
    isBot,
    teamId: teamId ?? uid(),
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: PLAYER_RADIUS,
    hp: 100,
    maxHp: 100,
    shield: 0,
    maxShield: 100,
    alive: true,

    // Parachute / plane state
    state: 'plane', // 'plane' | 'parachute' | 'ground'
    altitude: 1.0,
    planeAngle: 0,

    // Inventory: slots 0..2 guns, slot 3 axe
    weapons: [
      createWeaponInstance('pistol', 0),
      null,
      null,
      createWeaponInstance('axe', 0),
    ],
    activeSlot: 0,
    fireTimer: 0,
    reloadTimer: 0,
    reloadDuration: 0,
    recoilOffset: 0,
    swingTimer: 0,
    swingDir: 1,

    // Resources & utility
    wood: 60,
    metal: 30,
    bandages: 2,
    medkits: 0,
    potions: 1,
    frags: 1,
    smokes: 1,

    // Healing channel
    healTimer: 0,
    healDuration: 0,
    healType: null,

    // Dash
    dashTimer: 0,
    dashCooldown: 0,
    dashVx: 0,
    dashVy: 0,

    // Build mode
    buildMode: false,
    buildMaterial: 'wood',
    buildAngleOffset: 0,

    // Vehicle
    vehicleId: null,

    // Effects & stats
    hitFlash: 0,
    muzzleFlash: 0,
    stepTimer: 0,
    kills: 0,
    damageDealt: 0,
    buildsPlaced: 0,
    aliveTime: 0,
    lastHitBy: null,
    lastHitWeapon: 'Tempête',

    // Bot AI state
    ai: isBot ? {
      state: 'loot',
      targetX: x,
      targetY: y,
      targetId: null,
      thinkTimer: Math.random() * 0.4,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.2,
      ejectTime: randRange(1.5, 11),
      buildCooldown: 0,
      grenadeCooldown: randRange(3, 8),
      skill: randRange(0.52, 0.92),
    } : null,
  };
  return p;
}

export function createLootItem({ x, y, kind, weaponId = null, rarity = 0, amount = 1 }) {
  return {
    id: uid(),
    x,
    y,
    kind, // 'weapon' | 'ammo' | 'bandage' | 'medkit' | 'potion' | 'frag' | 'smoke' | 'wood' | 'metal'
    weaponId,
    rarity,
    amount,
    bob: Math.random() * Math.PI * 2,
  };
}

export function createWall({ x, y, w, h, material = 'wood', ownerId = null }) {
  const maxHp = material === 'metal' ? 280 : 130;
  return {
    id: uid(),
    x,
    y,
    w,
    h,
    material,
    hp: maxHp,
    maxHp,
    ownerId,
    hitFlash: 0,
    destructible: true,
    isPlayerBuild: true,
  };
}

export function createVehicle({ x, y, angle = 0 }) {
  return {
    id: uid(),
    x,
    y,
    vx: 0,
    vy: 0,
    angle,
    speed: 0,
    w: 76,
    h: 42,
    hp: 320,
    maxHp: 320,
    driverId: null,
    boostFuel: 100,
    hitFlash: 0,
    destroyed: false,
    smokeTimer: 0,
    color: ['#d97706', '#2563eb', '#16a34a', '#dc2626', '#475569'][Math.floor(Math.random() * 5)],
  };
}

export function createAirdrop({ x, y }) {
  return {
    id: uid(),
    x,
    y,
    altitude: 1.0, // drops from 1 -> 0
    landed: false,
    opened: false,
    smokeTimer: 0,
  };
}

// Helper: circle vs axis-aligned rect collision response
export function resolveCircleRect(cx, cy, r, rx, ry, rw, rh) {
  const nearestX = clamp(cx, rx, rx + rw);
  const nearestY = clamp(cy, ry, ry + rh);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 === 0) {
    // Inside rect, push out shortest axis
    const left = cx - rx;
    const right = rx + rw - cx;
    const top = cy - ry;
    const bottom = ry + rh - cy;
    const m = Math.min(left, right, top, bottom);
    if (m === left) return { x: rx - r, y: cy };
    if (m === right) return { x: rx + rw + r, y: cy };
    if (m === top) return { x: cx, y: ry - r };
    return { x: cx, y: ry + rh + r };
  }
  const d = Math.sqrt(d2);
  const overlap = r - d;
  return {
    x: cx + (dx / d) * overlap,
    y: cy + (dy / d) * overlap,
  };
}

export function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx, rx + rw - x1, y1 - ry, ry + rh - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

export function segmentIntersectsCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(x1, y1, cx, cy) <= r;
  let t = ((cx - x1) * dx + (cy - y1) * dy) / len2;
  t = clamp(t, 0, 1);
  return dist(x1 + t * dx, y1 + t * dy, cx, cy) <= r;
}

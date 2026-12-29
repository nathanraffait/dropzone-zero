import { WORLD_SIZE, POIS, GUN_POOL } from './config.js';
import { uid, randRange, randInt, dist, pickRarity, createLootItem, createVehicle } from './entities.js';

export function riverXAt(y) {
  return 1080 + Math.sin(y * 0.0021) * 180 + Math.cos(y * 0.0009) * 80;
}

export function isOnBridge(x, y, bridges) {
  for (const b of bridges) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
  }
  return false;
}

export function isInWater(x, y, bridges) {
  if (x < 170 || x > WORLD_SIZE - 170 || y < 170 || y > WORLD_SIZE - 170) return true;
  const rx = riverXAt(y);
  if (Math.abs(x - rx) < 58 && !isOnBridge(x, y, bridges)) return true;
  // Oasis pond
  if (dist(x, y, 2580, 2660) < 95) return true;
  return false;
}

export function getPOIAt(x, y) {
  let best = null;
  let bestD = Infinity;
  for (const poi of POIS) {
    const d = dist(x, y, poi.x, poi.y);
    if (d < poi.r && d < bestD) {
      best = poi;
      bestD = d;
    }
  }
  return best ? best.name : "Plaine Sauvage";
}

function addBuilding(map, { x, y, w, h, floorColor, roofColor, doorSide = 'south', style = 'house' }) {
  const t = 14; // wall thickness
  const doorW = 68;
  const walls = [];
  const doors = [];

  const addHoriz = (yy, hasDoor) => {
    if (!hasDoor) {
      walls.push({ id: uid(), x, y: yy, w, h: t, material: 'brick', hp: 9999, maxHp: 9999, destructible: false });
    } else {
      const sideW = (w - doorW) / 2;
      walls.push({ id: uid(), x, y: yy, w: sideW, h: t, material: 'brick', hp: 9999, maxHp: 9999, destructible: false });
      walls.push({ id: uid(), x: x + sideW + doorW, y: yy, w: sideW, h: t, material: 'brick', hp: 9999, maxHp: 9999, destructible: false });
      doors.push({
        id: uid(),
        x: x + sideW,
        y: yy + (t - 10) / 2,
        w: doorW,
        h: 10,
        vertical: false,
        open: false,
        hingeX: x + sideW,
        hingeY: yy + t / 2,
        closedRect: { x: x + sideW, y: yy + 1, w: doorW, h: t - 2 },
        openRect: { x: x + sideW - 2, y: yy + 2, w: 12, h: doorW - 6 },
      });
    }
  };

  const addVert = (xx, hasDoor) => {
    if (!hasDoor) {
      walls.push({ id: uid(), x: xx, y, w: t, h, material: 'brick', hp: 9999, maxHp: 9999, destructible: false });
    } else {
      const sideH = (h - doorW) / 2;
      walls.push({ id: uid(), x: xx, y, w: t, h: sideH, material: 'brick', hp: 9999, maxHp: 9999, destructible: false });
      walls.push({ id: uid(), x: xx, y: y + sideH + doorW, w: t, h: sideH, material: 'brick', hp: 9999, maxHp: 9999, destructible: false });
      doors.push({
        id: uid(),
        x: xx + (t - 10) / 2,
        y: y + sideH,
        w: 10,
        h: doorW,
        vertical: true,
        open: false,
        closedRect: { x: xx + 1, y: y + sideH, w: t - 2, h: doorW },
        openRect: { x: xx + 2, y: y + sideH - 2, w: doorW - 6, h: 12 },
      });
    }
  };

  addHoriz(y, doorSide === 'north' || doorSide === 'both-ns');
  addHoriz(y + h - t, doorSide === 'south' || doorSide === 'both-ns');
  addVert(x, doorSide === 'west' || doorSide === 'both-ew');
  addVert(x + w - t, doorSide === 'east' || doorSide === 'both-ew');

  const building = {
    id: uid(),
    x, y, w, h,
    floorColor,
    roofColor,
    style,
    roofAlpha: 1,
    walls,
    doors,
  };
  map.buildings.push(building);
  map.obstacles.push(...walls);
  map.doors.push(...doors);

  // Spawn loot inside
  const lootCount = style === 'hangar' ? 5 : style === 'warehouse' ? 4 : 3;
  for (let i = 0; i < lootCount; i++) {
    const lx = randRange(x + 42, x + w - 42);
    const ly = randRange(y + 42, y + h - 42);
    spawnRandomLoot(map, lx, ly, style === 'hangar' ? 0.8 : 0.25);
  }
}

export function spawnRandomLoot(map, x, y, rarityBoost = 0) {
  const r = Math.random();
  if (r < 0.46) {
    const weaponId = GUN_POOL[Math.floor(Math.random() * GUN_POOL.length)];
    map.loot.push(createLootItem({ x, y, kind: 'weapon', weaponId, rarity: pickRarity(rarityBoost) }));
  } else if (r < 0.58) {
    map.loot.push(createLootItem({ x, y, kind: 'bandage', amount: randInt(1, 3) }));
  } else if (r < 0.65) {
    map.loot.push(createLootItem({ x, y, kind: 'medkit', amount: 1 }));
  } else if (r < 0.77) {
    map.loot.push(createLootItem({ x, y, kind: 'potion', amount: 1 }));
  } else if (r < 0.85) {
    map.loot.push(createLootItem({ x, y, kind: 'frag', amount: randInt(1, 2) }));
  } else if (r < 0.91) {
    map.loot.push(createLootItem({ x, y, kind: 'smoke', amount: 1 }));
  } else if (r < 0.96) {
    map.loot.push(createLootItem({ x, y, kind: 'wood', amount: 25 }));
  } else {
    map.loot.push(createLootItem({ x, y, kind: 'metal', amount: 20 }));
  }
}

export function generateMap() {
  const map = {
    size: WORLD_SIZE,
    roads: [],
    bridges: [],
    buildings: [],
    obstacles: [], // walls, shipping containers, player builds
    doors: [],
    trees: [],
    rocks: [],
    crates: [],
    barrels: [],
    loot: [],
    vehicles: [],
    airdrops: [],
    smokeClouds: [],
    decals: [], // craters, scorch marks
    grassTufts: [],
    sandDunes: [],
  };

  // Main roads (horizontal & vertical cross + ring spur)
  map.roads = [
    { x: 420, y: 1640, w: 2560, h: 120 }, // West-East main road
    { x: 1640, y: 420, w: 120, h: 2560 }, // North-South main road
    { x: 1260, y: 650, w: 920, h: 80 },   // Base Militaire tarmac road
    { x: 2500, y: 1280, w: 100, h: 860 }, // Port access road
  ];

  // Bridges crossing the river
  const roadBridgeY = 1625;
  map.bridges.push({
    x: riverXAt(roadBridgeY + 75) - 96,
    y: roadBridgeY,
    w: 192,
    h: 150,
    style: 'road',
  });
  const northBridgeY = 920;
  map.bridges.push({
    x: riverXAt(northBridgeY + 45) - 92,
    y: northBridgeY,
    w: 184,
    h: 92,
    style: 'wood',
  });
  const southBridgeY = 2380;
  map.bridges.push({
    x: riverXAt(southBridgeY + 45) - 92,
    y: southBridgeY,
    w: 184,
    h: 92,
    style: 'wood',
  });

  // ===== BUILDINGS =====
  // Centre-Ville (around 1700, 1700)
  addBuilding(map, { x: 1360, y: 1370, w: 230, h: 190, floorColor: '#8d7b68', roofColor: '#4a5568', doorSide: 'south', style: 'house' });
  addBuilding(map, { x: 1820, y: 1360, w: 250, h: 200, floorColor: '#7c858e', roofColor: '#643a3a', doorSide: 'west', style: 'house' });
  addBuilding(map, { x: 1360, y: 1830, w: 230, h: 210, floorColor: '#8b8378', roofColor: '#3f524a', doorSide: 'north', style: 'house' });
  addBuilding(map, { x: 1820, y: 1830, w: 260, h: 200, floorColor: '#6e7681', roofColor: '#334155', doorSide: 'both-ns', style: 'warehouse' });

  // Base Militaire (north, around 1700, 680)
  addBuilding(map, { x: 1310, y: 380, w: 280, h: 210, floorColor: '#5c6670', roofColor: '#3b4a3f', doorSide: 'both-ns', style: 'hangar' });
  addBuilding(map, { x: 1820, y: 390, w: 290, h: 200, floorColor: '#5c6670', roofColor: '#434d44', doorSide: 'south', style: 'hangar' });
  addBuilding(map, { x: 1470, y: 780, w: 140, h: 130, floorColor: '#6b7280', roofColor: '#4b5563', doorSide: 'east', style: 'house' });

  // Port Cargo (east, around 2740, 1680)
  addBuilding(map, { x: 2650, y: 1320, w: 260, h: 190, floorColor: '#64748b', roofColor: '#334155', doorSide: 'west', style: 'warehouse' });
  addBuilding(map, { x: 2650, y: 1870, w: 240, h: 190, floorColor: '#6b7280', roofColor: '#374151', doorSide: 'north', style: 'warehouse' });

  // Shipping containers at Port Cargo
  const containerDefs = [
    { x: 2660, y: 1555, w: 130, h: 48, color: '#b91c1c' },
    { x: 2820, y: 1555, w: 130, h: 48, color: '#1d4ed8' },
    { x: 2660, y: 1765, w: 140, h: 48, color: '#d97706' },
    { x: 2840, y: 1765, w: 120, h: 48, color: '#15803d' },
  ];
  for (const c of containerDefs) {
    map.obstacles.push({
      id: uid(), x: c.x, y: c.y, w: c.w, h: c.h,
      material: 'container', color: c.color, hp: 9999, maxHp: 9999, destructible: false,
    });
  }

  // Avant-Poste (NW)
  addBuilding(map, { x: 690, y: 660, w: 210, h: 170, floorColor: '#7c6f5b', roofColor: '#4c573c', doorSide: 'south', style: 'house' });

  // Forêt Cabin (West)
  addBuilding(map, { x: 560, y: 1420, w: 190, h: 160, floorColor: '#785a3c', roofColor: '#5c4033', doorSide: 'east', style: 'house' });

  // Cratère Rouge Ruins (South)
  addBuilding(map, { x: 1440, y: 2620, w: 200, h: 170, floorColor: '#a68b67', roofColor: '#7c5338', doorSide: 'north', style: 'warehouse' });
  addBuilding(map, { x: 1780, y: 2650, w: 190, h: 150, floorColor: '#9f825e', roofColor: '#6d4c3d', doorSide: 'west', style: 'house' });

  // Helper to check overlap with buildings/roads/water
  const isClear = (x, y, pad = 28) => {
    if (isInWater(x, y, map.bridges)) return false;
    for (const b of map.buildings) {
      if (x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad) return false;
    }
    for (const r of map.roads) {
      if (x > r.x - pad * 0.5 && x < r.x + r.w + pad * 0.5 && y > r.y - pad * 0.5 && y < r.y + r.h + pad * 0.5) return false;
    }
    for (const o of map.obstacles) {
      if (x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad) return false;
    }
    return true;
  };

  // Trees (more dense in western forest)
  let tries = 0;
  while (map.trees.length < 155 && tries < 1800) {
    tries++;
    const x = randRange(240, WORLD_SIZE - 240);
    const y = randRange(240, WORLD_SIZE - 240);
    // Fewer trees in desert crater & base military tarmac
    if (dist(x, y, 1680, 2740) < 360 && Math.random() < 0.75) continue;
    if (dist(x, y, 1700, 680) < 300 && Math.random() < 0.85) continue;
    if (!isClear(x, y, 36)) continue;
    if (map.trees.some(t => dist(x, y, t.x, t.y) < 58)) continue;
    const isDesert = dist(x, y, 1680, 2740) < 520 || y > 2400 && x > 1200;
    map.trees.push({
      id: uid(),
      x, y,
      radius: randRange(22, 34),
      trunkRadius: 12,
      hp: 110,
      maxHp: 110,
      hitFlash: 0,
      kind: isDesert ? 'palm' : (x < 1100 ? 'pine' : 'oak'),
    });
  }

  // Rocks (harvestable for metal!)
  tries = 0;
  while (map.rocks.length < 52 && tries < 900) {
    tries++;
    const x = randRange(260, WORLD_SIZE - 260);
    const y = randRange(260, WORLD_SIZE - 260);
    if (!isClear(x, y, 34)) continue;
    if (map.trees.some(t => dist(x, y, t.x, t.y) < 50)) continue;
    if (map.rocks.some(r => dist(x, y, r.x, r.y) < 62)) continue;
    map.rocks.push({
      id: uid(),
      x, y,
      radius: randRange(20, 32),
      hp: 160,
      maxHp: 160,
      hitFlash: 0,
      shade: Math.random() > 0.5 ? '#64748b' : '#57534e',
    });
  }

  // Destructible wooden loot crates
  tries = 0;
  while (map.crates.length < 62 && tries < 900) {
    tries++;
    const x = randRange(280, WORLD_SIZE - 280);
    const y = randRange(280, WORLD_SIZE - 280);
    if (isInWater(x, y, map.bridges)) continue;
    if (map.obstacles.some(o => x > o.x - 24 && x < o.x + o.w + 24 && y > o.y - 24 && y < o.y + o.h + 24)) continue;
    map.crates.push({
      id: uid(),
      x, y,
      size: 36,
      hp: 55,
      maxHp: 55,
      hitFlash: 0,
      gold: Math.random() < 0.2,
    });
  }

  // Explosive Red Barrels
  tries = 0;
  while (map.barrels.length < 28 && tries < 500) {
    tries++;
    const x = randRange(320, WORLD_SIZE - 320);
    const y = randRange(320, WORLD_SIZE - 320);
    if (isInWater(x, y, map.bridges)) continue;
    if (map.obstacles.some(o => x > o.x - 22 && x < o.x + o.w + 22 && y > o.y - 22 && y < o.y + o.h + 22)) continue;
    map.barrels.push({
      id: uid(),
      x, y,
      radius: 14,
      hp: 36,
      maxHp: 36,
      hitFlash: 0,
    });
  }

  // Extra scattered outdoor loot
  for (let i = 0; i < 65; i++) {
    const x = randRange(280, WORLD_SIZE - 280);
    const y = randRange(280, WORLD_SIZE - 280);
    if (!isInWater(x, y, map.bridges)) {
      spawnRandomLoot(map, x, y, 0.1);
    }
  }

  // Vehicles along roads & POIs
  const vehSpots = [
    { x: 1520, y: 1700, angle: 0 },
    { x: 2150, y: 1700, angle: Math.PI },
    { x: 1700, y: 1120, angle: Math.PI / 2 },
    { x: 1700, y: 2300, angle: -Math.PI / 2 },
    { x: 760,  y: 1700, angle: 0 },
    { x: 2550, y: 1480, angle: Math.PI / 2 },
    { x: 1620, y: 690,  angle: 0 },
  ];
  for (const s of vehSpots) {
    map.vehicles.push(createVehicle(s));
  }

  // Subtle terrain tufts (visual detail)
  for (let i = 0; i < 260; i++) {
    const x = randRange(200, WORLD_SIZE - 200);
    const y = randRange(200, WORLD_SIZE - 200);
    if (isInWater(x, y, map.bridges)) continue;
    map.grassTufts.push({
      x, y,
      r: randRange(4, 10),
      a: randRange(0.08, 0.18),
    });
  }

  return map;
}

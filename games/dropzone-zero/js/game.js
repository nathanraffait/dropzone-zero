import {
  WORLD_SIZE, TOTAL_PLAYERS, WEAPONS, RARITIES, BUILD_COSTS,
  STORM_PHASES, SKINS, BOT_NAMES, loadKeybinds,
} from './config.js?v=2';
import { audio } from './audio.js';
import {
  uid, randRange, dist, clamp, pickRarity, createWeaponInstance,
  createPlayer, createLootItem, createWall, createAirdrop,
  resolveCircleRect, pointInRect, segmentIntersectsRect,
} from './entities.js';
import { generateMap, isInWater, spawnRandomLoot, getPOIAt } from './map.js';
import { updateBotAI } from './ai.js';

export class Game {
  constructor(onHUDUpdate, onBanner, onKillFeed, onEnd) {
    this.onHUDUpdate = onHUDUpdate;
    this.onBanner = onBanner;
    this.onKillFeed = onKillFeed;
    this.onEnd = onEnd;

    this.phase = 'menu'; // 'menu' | 'playing' | 'ended'
    this.mode = 'solo';
    this.playerName = 'Soldat';
    this.playerSkin = SKINS[0];

    this.time = 0;
    this.shake = 0;
    this.hitmarkerTimer = 0;
    this.hitmarkerCrit = false;

    this.cam = { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2, zoom: 0.92 };
    this.keys = {};
    this.keybinds = loadKeybinds();
    this.mouse = { x: 0, y: 0, worldX: 0, worldY: 0, down: false, rightDown: false };
    this.touch = { moveX: 0, moveY: 0, aimActive: false, aimAngle: 0, firing: false };
    this.showBigMap = false;

    this.map = generateMap();
    this.players = [];
    this.bullets = [];
    this.grenades = [];
    this.particles = [];
    this.floatTexts = [];
    this.me = null;

    this.plane = null;
    this.storm = this._initStorm();
    this.airdropTimer = 36;
    this.hudTimer = 0;

    // Multiplayer state
    this.netRole = 'offline'; // 'offline' | 'host' | 'client'
    this.mp = null;
    this.remoteInputs = new Map(); // peerId -> latest input
    this.myPeerId = null;
    this.snapTimer = 0;
    this.inputTimer = 0;
    this.pendingActions = [];

    // Start live background demo skirmish for the menu
    this._spawnDemoBots();
  }

  _initStorm() {
    const cx = WORLD_SIZE / 2 + randRange(-260, 260);
    const cy = WORLD_SIZE / 2 + randRange(-260, 260);
    return {
      phase: 0,
      state: 'wait', // 'wait' | 'shrink'
      timer: STORM_PHASES[0].wait,
      cx: WORLD_SIZE / 2,
      cy: WORLD_SIZE / 2,
      radius: WORLD_SIZE * 0.72,
      startCx: WORLD_SIZE / 2,
      startCy: WORLD_SIZE / 2,
      startRadius: WORLD_SIZE * 0.72,
      nextCx: cx,
      nextCy: cy,
      nextRadius: STORM_PHASES[0].radius,
      dps: STORM_PHASES[0].dps,
    };
  }

  _spawnDemoBots() {
    this.players = [];
    for (let i = 0; i < 12; i++) {
      const b = createPlayer({
        name: BOT_NAMES[i % BOT_NAMES.length],
        skin: SKINS[i % SKINS.length],
        isBot: true,
        x: 1700 + randRange(-500, 500),
        y: 1700 + randRange(-500, 500),
      });
      b.state = 'ground';
      b.altitude = 0;
      b.weapons[0] = createWeaponInstance(['ar', 'smg', 'shotgun'][i % 3], i % 3);
      this.players.push(b);
    }
    this.me = null;
    this.cam.x = 1700;
    this.cam.y = 1700;
    this.cam.zoom = 0.8;
  }

  startMatch({ name, skin, mode, remotePlayers = [], sameTeam = false, netRole = 'offline', myPeerId = null }) {
    audio.unlock();
    this.playerName = name?.trim() || 'Soldat';
    this.playerSkin = skin || SKINS[0];
    this.mode = mode || 'solo';
    this.netRole = netRole;
    this.myPeerId = myPeerId;
    this.remoteInputs.clear();
    this.pendingActions = [];

    this.map = generateMap();
    this.players = [];
    this.bullets = [];
    this.grenades = [];
    this.particles = [];
    this.floatTexts = [];
    this.time = 0;
    this.shake = 0;
    this.showBigMap = false;
    this.storm = this._initStorm();
    this.airdropTimer = 34;

    // Tactical transport plane flight path across the island
    const ang = randRange(0, Math.PI * 2);
    const flightHalf = 1420;
    const startX = WORLD_SIZE / 2 - Math.cos(ang) * flightHalf;
    const startY = WORLD_SIZE / 2 - Math.sin(ang) * flightHalf;
    const endX = WORLD_SIZE / 2 + Math.cos(ang) * flightHalf;
    const endY = WORLD_SIZE / 2 + Math.sin(ang) * flightHalf;
    this.plane = {
      x: startX, y: startY,
      startX, startY, endX, endY,
      angle: ang,
      speed: 245,
      traveled: 0,
      totalDist: flightHalf * 2,
      active: true,
    };

    // Spawn host player
    this.me = createPlayer({
      name: this.playerName,
      skin: this.playerSkin,
      isBot: false,
      teamId: 1,
      x: startX, y: startY,
    });
    this.me.peerId = myPeerId || 'host';
    this.players.push(this.me);

    // Spawn real remote players (if host)
    for (const rp of remotePlayers) {
      const rpSkin = SKINS.find(s => s.id === rp.skinId) || SKINS[1];
      const remoteP = createPlayer({
        name: rp.name || 'Joueur',
        skin: rpSkin,
        isBot: false,
        teamId: sameTeam ? 1 : undefined,
        x: startX, y: startY,
      });
      remoteP.isRemote = true;
      remoteP.peerId = rp.id;
      this.players.push(remoteP);
    }

    // Optional Co-op AI ally disabled since Duo is now friend room-code mode

    // Fill remaining slots with AI bots up to TOTAL_PLAYERS
    const shuffled = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    let idx = 0;
    while (this.players.length < TOTAL_PLAYERS) {
      const b = createPlayer({
        name: shuffled[idx % shuffled.length] + (idx >= shuffled.length ? idx : ''),
        skin: SKINS[Math.floor(Math.random() * SKINS.length)],
        isBot: true,
        x: startX, y: startY,
      });
      idx++;
      this.players.push(b);
    }

    this.phase = 'playing';
    this.cam.x = startX;
    this.cam.y = startY;
    this.cam.zoom = 0.72;
    this._hideMatchmakingUI();
    this.onBanner('APPUIE SUR [ESPACE] POUR SAUTER EN PARACHUTE', 5.0);

    // Notify connected clients with initial map/world start payload
    if (this.netRole === 'host' && this.mp) {
      this.mp.broadcastStart({
        plane: this.plane,
        storm: this.storm,
        players: this.players.map(p => ({
          id: p.id, peerId: p.peerId || null, name: p.name, skinId: p.skin.id,
          teamId: p.teamId, isBot: p.isBot,
        })),
        mapLite: {
          roads: this.map.roads,
          bridges: this.map.bridges,
          buildings: this.map.buildings.map(b => ({
            id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, floorColor: b.floorColor, roofColor: b.roofColor, roofAlpha: 1,
          })),
          obstacles: this.map.obstacles.map(o => ({ ...o })),
          doors: this.map.doors.map(d => ({ ...d })),
          trees: this.map.trees.map(t => ({ ...t })),
          rocks: this.map.rocks.map(r => ({ ...r })),
          crates: this.map.crates.map(c => ({ ...c })),
          barrels: this.map.barrels.map(b => ({ ...b })),
          grassTufts: this.map.grassTufts,
        },
      });
    }
  }

  _hideMatchmakingUI() {
    for (const id of ['menuOverlay', 'matchBar', 'netStatus', 'endOverlay']) {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    }
    const matchBar = document.getElementById('matchBar');
    if (matchBar) matchBar.style.display = 'none';
    const netEl = document.getElementById('netStatus');
    if (netEl) netEl.textContent = '';
  }

  startAsClient(payload, myPeerId) {
    audio.unlock();
    this.netRole = 'client';
    this.myPeerId = myPeerId;
    this.phase = 'playing';
    this._hideMatchmakingUI();
    this.time = 0;
    this.showBigMap = false;
    this.plane = payload.plane;
    this.storm = payload.storm;
    this.bullets = [];
    this.grenades = [];
    this.particles = [];
    this.floatTexts = [];
    this.map = {
      ...generateMap(),
      roads: payload.mapLite.roads,
      bridges: payload.mapLite.bridges,
      buildings: payload.mapLite.buildings,
      obstacles: payload.mapLite.obstacles,
      doors: payload.mapLite.doors,
      trees: payload.mapLite.trees,
      rocks: payload.mapLite.rocks,
      crates: payload.mapLite.crates,
      barrels: payload.mapLite.barrels,
      grassTufts: payload.mapLite.grassTufts,
      loot: [],
      vehicles: [],
      airdrops: [],
      smokeClouds: [],
      decals: [],
    };
    this.players = payload.players.map(info => {
      const p = createPlayer({
        name: info.name,
        skin: SKINS.find(s => s.id === info.skinId) || SKINS[0],
        isBot: info.isBot,
        teamId: info.teamId,
        x: this.plane.x,
        y: this.plane.y,
      });
      p.id = info.id;
      p.peerId = info.peerId;
      return p;
    });
    this.me = this.players.find(p => p.peerId === myPeerId) || this.players[0];
    this.cam.x = this.plane.x;
    this.cam.y = this.plane.y;
    this.cam.zoom = 0.72;
    this.onBanner('APPUIE SUR [ESPACE] POUR SAUTER EN PARACHUTE', 5.0);
  }

  applyClientInput(peerId, input) {
    if (!input) return;
    this.remoteInputs.set(peerId, input);
    const p = this.players.find(pl => pl.peerId === peerId);
    if (!p || !p.alive) return;
    if (Array.isArray(input.actions)) {
      for (const act of input.actions) {
        if (act.t === 'eject') this.ejectPlayer(p);
        else if (act.t === 'dash') this.tryDash(p);
        else if (act.t === 'reload') this.startReload(p);
        else if (act.t === 'interact') this.interact(p);
        else if (act.t === 'slot') this.switchSlot(p, act.v);
        else if (act.t === 'heal') this.startHeal(p, act.v);
        else if (act.t === 'build') this.tryBuildWallFor(p, act.ang, act.mat);
        else if (act.t === 'grenade') this.throwGrenade(p, act.kind, act.x, act.y);
      }
    }
  }

  getSnapshot() {
    return {
      pl: this.plane ? { x: this.plane.x, y: this.plane.y, a: this.plane.angle, on: this.plane.active } : null,
      st: {
        ph: this.storm.phase, s: this.storm.state, t: Math.round(this.storm.timer * 10) / 10,
        cx: Math.round(this.storm.cx), cy: Math.round(this.storm.cy), r: Math.round(this.storm.radius),
        nx: Math.round(this.storm.nextCx), ny: Math.round(this.storm.nextCy), nr: Math.round(this.storm.nextRadius),
      },
      p: this.players.map(pl => ({
        i: pl.id, x: Math.round(pl.x), y: Math.round(pl.y), a: Math.round(pl.angle * 100) / 100,
        hp: Math.round(pl.hp), sh: Math.round(pl.shield), al: pl.alive ? 1 : 0,
        s: pl.state, alt: Math.round(pl.altitude * 100) / 100,
        sl: pl.activeSlot, k: pl.kills, vid: pl.vehicleId,
        w: pl.weapons.map(ww => (ww ? [ww.id, ww.rarity, ww.ammo, ww.reserve] : null)),
        wd: pl.wood, mt: pl.metal, bd: pl.bandages, mk: pl.medkits, pt: pl.potions, fg: pl.frags, sm: pl.smokes,
      })),
      b: this.bullets.map(bb => [Math.round(bb.prevX), Math.round(bb.prevY), Math.round(bb.x), Math.round(bb.y), bb.color, bb.width]),
      l: this.map.loot.slice(0, 120).map(ll => ({ id: ll.id, x: Math.round(ll.x), y: Math.round(ll.y), k: ll.kind, w: ll.weaponId, r: ll.rarity, a: ll.amount, b: 0 })),
      v: this.map.vehicles.map(vv => ({ id: vv.id, x: Math.round(vv.x), y: Math.round(vv.y), a: vv.angle, hp: Math.round(vv.hp), m: vv.maxHp, d: vv.destroyed, dr: vv.driverId, c: vv.color })),
      ad: this.map.airdrops.map(a => ({ id: a.id, x: Math.round(a.x), y: Math.round(a.y), alt: a.altitude, l: a.landed, o: a.opened })),
    };
  }

  applySnapshot(snap) {
    if (!snap || this.netRole !== 'client') return;
    if (snap.pl && this.plane) {
      this.plane.x = snap.pl.x; this.plane.y = snap.pl.y;
      this.plane.angle = snap.pl.a; this.plane.active = snap.pl.on;
    }
    if (snap.st) {
      this.storm.phase = snap.st.ph; this.storm.state = snap.st.s; this.storm.timer = snap.st.t;
      this.storm.cx = snap.st.cx; this.storm.cy = snap.st.cy; this.storm.radius = snap.st.r;
      this.storm.nextCx = snap.st.nx; this.storm.nextCy = snap.st.ny; this.storm.nextRadius = snap.st.nr;
    }
    if (snap.p) {
      for (const sp of snap.p) {
        const pl = this.players.find(x => x.id === sp.i);
        if (!pl) continue;
        pl.x = sp.x; pl.y = sp.y; pl.angle = sp.a;
        pl.hp = sp.hp; pl.shield = sp.sh; pl.alive = !!sp.al;
        pl.state = sp.s; pl.altitude = sp.alt;
        pl.activeSlot = sp.sl; pl.kills = sp.k; pl.vehicleId = sp.vid;
        pl.wood = sp.wd; pl.metal = sp.mt; pl.bandages = sp.bd;
        pl.medkits = sp.mk; pl.potions = sp.pt; pl.frags = sp.fg; pl.smokes = sp.sm;
        pl.weapons = sp.w.map(ww => (ww ? { id: ww[0], rarity: ww[1], ammo: ww[2], reserve: ww[3], damage: WEAPONS[ww[0]].damage } : null));
      }
      if (this.me && !this.me.alive && this.phase === 'playing') {
        this.phase = 'ended';
        this.onEnd({
          rank: this.getAlivePlayers().length + 1, won: false,
          kills: this.me.kills, damage: 0, builds: 0, time: Math.floor(this.time),
        });
      }
    }
    if (snap.b) {
      this.bullets = snap.b.map(bb => ({ prevX: bb[0], prevY: bb[1], x: bb[2], y: bb[3], color: bb[4], width: bb[5] }));
    }
    if (snap.l) {
      this.map.loot = snap.l.map(ll => ({ id: ll.id, x: ll.x, y: ll.y, kind: ll.k, weaponId: ll.w, rarity: ll.r, amount: ll.a, bob: 0 }));
    }
    if (snap.v) {
      this.map.vehicles = snap.v.map(vv => ({ id: vv.id, x: vv.x, y: vv.y, angle: vv.a, hp: vv.hp, maxHp: vv.m, w: 76, h: 42, destroyed: vv.d, driverId: vv.dr, color: vv.c, hitFlash: 0 }));
    }
    if (snap.ad) {
      this.map.airdrops = snap.ad.map(a => ({ id: a.id, x: a.x, y: a.y, altitude: a.alt, landed: a.l, opened: a.o }));
    }
  }

  returnToMenu() {
    this.phase = 'menu';
    this.showBigMap = false;
    this._spawnDemoBots();
  }

  getAlivePlayers() {
    return this.players.filter(p => p.alive);
  }

  ejectPlayer(p) {
    if (p.state !== 'plane' || !this.plane) return;
    p.state = 'parachute';
    p.altitude = 1.0;
    p.x = this.plane.x + randRange(-25, 25);
    p.y = this.plane.y + randRange(-25, 25);
    if (!p.isBot) {
      audio.playDash();
      this.onBanner('DIRIGE TON PARACHUTE VERS UN LIEU', 3.0);
    }
  }

  // ===== KEYBIND HELPERS =====
  setKeybinds(binds) {
    this.keybinds = binds || loadKeybinds();
  }

  _isActionCode(actionId, code) {
    const b = this.keybinds?.[actionId];
    return !!(b && b.code === code);
  }

  _isActionHeld(actionId) {
    const b = this.keybinds?.[actionId];
    return !!(b && this.keys[b.code]);
  }

  // ===== INPUT HANDLERS =====
  onKeyDown(code, key) {
    this.keys[code] = true;
    const lower = (key || '').toLowerCase();

    if (this.phase !== 'playing' || !this.me || !this.me.alive) return;

    if (this._isActionCode('jump', code)) {
      if (this.netRole === 'client') {
        this.pendingActions.push(this.me.state === 'plane' ? { t: 'eject' } : { t: 'dash' });
        return;
      }
      if (this.me.state === 'plane') {
        this.ejectPlayer(this.me);
      } else if (this.me.state === 'ground') {
        if (this.me.vehicleId) {
          this.boostVehicle(this.me);
        } else {
          this.tryDash(this.me);
        }
      }
      return;
    }

    if (this._isActionCode('map', code) || code === 'Tab') {
      this.showBigMap = !this.showBigMap;
      return;
    }

    if (this.me.state !== 'ground') return;

    // Touches d'armes 1 à 4 : quittent automatiquement le mode construction et équipent l'arme
    for (let i = 0; i < 4; i++) {
      if (this._isActionCode(`slot${i + 1}`, code)) {
        this.me.buildMode = false;
        if (this.netRole === 'client') {
          this.me.activeSlot = i;
          this.pendingActions.push({ t: 'slot', v: i });
        } else {
          this.switchSlot(this.me, i);
        }
        return;
      }
    }

    if (this._isActionCode('build', code)) {
      this.toggleBuildMode();
      return;
    }

    if (this.me.buildMode && this._isActionCode('cycleMat', code)) {
      this.cycleBuildMaterial();
      return;
    }

    if (this.netRole === 'client') {
      if (this._isActionCode('reload', code)) this.pendingActions.push({ t: 'reload' });
      if (this._isActionCode('interact', code) || lower === 'e') this.pendingActions.push({ t: 'interact' });
      if (this._isActionCode('grenade', code)) this.pendingActions.push({ t: 'grenade', kind: 'frag', x: this.mouse.worldX, y: this.mouse.worldY });
      if (lower === 'c') this.pendingActions.push({ t: 'grenade', kind: 'smoke', x: this.mouse.worldX, y: this.mouse.worldY });
      if (this._isActionCode('heal', code)) this.pendingActions.push({ t: 'heal', v: 'bandage' });
      if (lower === 'x') this.pendingActions.push({ t: 'heal', v: 'medkit' });
      if (this._isActionCode('shield', code)) this.pendingActions.push({ t: 'heal', v: 'potion' });
      return;
    }

    if (this._isActionCode('reload', code)) this.startReload(this.me);
    if (this._isActionCode('interact', code) || lower === 'e') this.interact(this.me);
    if (this._isActionCode('grenade', code)) this.throwGrenade(this.me, 'frag', this.mouse.worldX, this.mouse.worldY);
    if (lower === 'c') this.throwGrenade(this.me, 'smoke', this.mouse.worldX, this.mouse.worldY);
    if (this._isActionCode('heal', code)) this.startHeal(this.me, 'bandage');
    if (lower === 'x') this.startHeal(this.me, 'medkit');
    if (this._isActionCode('shield', code)) this.startHeal(this.me, 'potion');
  }

  onKeyUp(code) {
    this.keys[code] = false;
  }

  onMouseDown(btn) {
    if (this.phase !== 'playing' || !this.me || !this.me.alive) return;
    audio.unlock();
    if (this.netRole === 'client') {
      if (btn === 0) {
        this.mouse.down = true;
        if (this.me.state === 'plane') this.pendingActions.push({ t: 'eject' });
        else if (this.me.buildMode) this.pendingActions.push({ t: 'build', ang: this.me.angle + this.me.buildAngleOffset, mat: this.me.buildMaterial });
      } else if (btn === 2) {
        if (this.me.buildMode) {
          if (this._isActionCode('cycleMat', 'MouseRight')) this.cycleBuildMaterial();
        } else {
          this.mouse.rightDown = true;
        }
      }
      return;
    }
    if (btn === 0) {
      this.mouse.down = true;
      if (this.me.state === 'plane') {
        this.ejectPlayer(this.me);
      } else if (this.me.state === 'ground' && this.me.buildMode) {
        this.tryBuildWallFor(this.me, this.me.angle + this.me.buildAngleOffset, this.me.buildMaterial);
      } else if (this.me.state === 'ground' && !this.me.vehicleId) {
        this.tryFireWeapon(this.me);
      }
    } else if (btn === 2) {
      if (this.me.buildMode) {
        if (this._isActionCode('cycleMat', 'MouseRight')) this.cycleBuildMaterial();
      } else {
        this.mouse.rightDown = true;
      }
    }
  }

  onMouseUp(btn) {
    if (btn === 0) this.mouse.down = false;
    if (btn === 2) this.mouse.rightDown = false;
  }

  onWheel(deltaY) {
    if (!this.me || this.phase !== 'playing') return;
    const wasBuilding = this.me.buildMode;
    if (wasBuilding) {
      this.me.buildMode = false;
    }
    const dir = deltaY > 0 ? 1 : -1;
    let next = (this.me.activeSlot + dir + 4) % 4;
    for (let i = 0; i < 4; i++) {
      if (this.me.weapons[next]) break;
      next = (next + dir + 4) % 4;
    }
    if (this.netRole === 'client') {
      this.me.activeSlot = next;
      this.pendingActions.push({ t: 'slot', v: next });
    } else {
      this.switchSlot(this.me, next);
    }
  }

  cycleBuildMaterial() {
    if (!this.me || !this.me.buildMode) return;
    this.me.buildMaterial = this.me.buildMaterial === 'wood' ? 'metal' : 'wood';
    audio.playReload();
    const label = this.me.buildMaterial === 'wood' ? '🪵 BOIS' : '🔩 MÉTAL';
    const col = this.me.buildMaterial === 'wood' ? '#fbbf24' : '#38bdf8';
    this._spawnFloat(this.me.x, this.me.y - 28, label, col);
  }

  toggleBuildMode() {
    if (!this.me || this.me.state !== 'ground' || this.me.vehicleId) return;
    this.me.buildMode = !this.me.buildMode;
    if (this.me.buildMode) this.mouse.rightDown = false;
    audio.playReload();
  }

  switchSlot(p, idx) {
    if (idx < 0 || idx > 3) return;
    p.buildMode = false;
    if (!p.weapons[idx] && idx !== 3) return;
    if (p.activeSlot === idx) return;
    p.activeSlot = idx;
    p.reloadTimer = 0;
    p.healTimer = 0;
  }

  // ===== ACTIONS =====
  tryDash(p) {
    if (p.dashCooldown > 0 || p.dashTimer > 0) return;
    const mag = Math.hypot(p.vx, p.vy);
    const dirX = mag > 10 ? p.vx / mag : Math.cos(p.angle);
    const dirY = mag > 10 ? p.vy / mag : Math.sin(p.angle);
    p.dashVx = dirX * 560;
    p.dashVy = dirY * 560;
    p.dashTimer = 0.2;
    p.dashCooldown = 2.6;
    if (!p.isBot) audio.playDash();
    for (let i = 0; i < 7; i++) {
      this._spawnParticle(p.x, p.y, -dirX * randRange(40, 120) + randRange(-40, 40), -dirY * randRange(40, 120) + randRange(-40, 40), randRange(4, 8), '#e2e8f0', 0.35);
    }
  }

  boostVehicle(p) {
    const v = this.map.vehicles.find(vv => vv.id === p.vehicleId);
    if (!v || v.boostFuel < 15) return;
    v.speed = Math.min(540, v.speed + 190);
    v.boostFuel = Math.max(0, v.boostFuel - 25);
    if (!p.isBot) audio.playDash();
    this._spawnParticle(v.x - Math.cos(v.angle) * 34, v.y - Math.sin(v.angle) * 34, randRange(-40, 40), randRange(-40, 40), 10, '#f59e0b', 0.3);
  }

  interact(p) {
    // 1. Exit vehicle if driving
    if (p.vehicleId) {
      const v = this.map.vehicles.find(vv => vv.id === p.vehicleId);
      if (v) {
        v.driverId = null;
        p.x = v.x + Math.cos(v.angle + Math.PI / 2) * 44;
        p.y = v.y + Math.sin(v.angle + Math.PI / 2) * 44;
      }
      p.vehicleId = null;
      return;
    }

    // 2. Open nearby airdrop
    for (const drop of this.map.airdrops) {
      if (drop.landed && !drop.opened && dist(p.x, p.y, drop.x, drop.y) < 76) {
        drop.opened = true;
        audio.playPickup();
        const w1 = ['ar', 'sniper', 'rocket', 'shotgun'][Math.floor(Math.random() * 4)];
        const w2 = ['smg', 'crossbow', 'ar'][Math.floor(Math.random() * 3)];
        this.map.loot.push(createLootItem({ x: drop.x - 28, y: drop.y + 18, kind: 'weapon', weaponId: w1, rarity: 4 }));
        this.map.loot.push(createLootItem({ x: drop.x + 28, y: drop.y + 18, kind: 'weapon', weaponId: w2, rarity: 3 }));
        this.map.loot.push(createLootItem({ x: drop.x, y: drop.y + 36, kind: 'medkit', amount: 1 }));
        this.map.loot.push(createLootItem({ x: drop.x - 18, y: drop.y - 26, kind: 'potion', amount: 2 }));
        this.map.loot.push(createLootItem({ x: drop.x + 22, y: drop.y - 26, kind: 'frag', amount: 2 }));
        this.onBanner('COLIS STRATÉGIQUE OUVERT !', 2.2);
        return;
      }
    }

    // 3. Enter nearby vehicle
    for (const v of this.map.vehicles) {
      if (!v.destroyed && !v.driverId && dist(p.x, p.y, v.x, v.y) < 74) {
        v.driverId = p.id;
        p.vehicleId = v.id;
        p.buildMode = false;
        p.healTimer = 0;
        audio.playDoor();
        return;
      }
    }

    // 4. Toggle nearby door
    for (const d of this.map.doors) {
      if (dist(p.x, p.y, d.x + d.w / 2, d.y + d.h / 2) < 68) {
        d.open = !d.open;
        audio.playDoor();
        return;
      }
    }

    // 5. Pickup loot explicitly
    this.tryPickupLoot(p, true);
  }

  getWallPreview(p, angle, material) {
    const d = 56;
    const cx = p.x + Math.cos(angle) * d;
    const cy = p.y + Math.sin(angle) * d;
    const horiz = Math.abs(Math.cos(angle)) < Math.abs(Math.sin(angle));
    const w = horiz ? 92 : 16;
    const h = horiz ? 16 : 92;
    return { x: cx - w / 2, y: cy - h / 2, w, h, material };
  }

  tryBuildWallFor(p, angle, material) {
    const cfg = BUILD_COSTS[material];
    if (!cfg || p[cfg.res] < cfg.cost) return false;
    const box = this.getWallPreview(p, angle, material);
    // Avoid overlapping existing player builds right on top
    for (const o of this.map.obstacles) {
      if (o.isPlayerBuild && Math.abs(o.x - box.x) < 18 && Math.abs(o.y - box.y) < 18) return false;
    }
    p[cfg.res] -= cfg.cost;
    p.buildsPlaced++;
    const wall = createWall({ x: box.x, y: box.y, w: box.w, h: box.h, material, ownerId: p.id });
    this.map.obstacles.push(wall);
    if (!p.isBot) audio.playBuild(material);
    for (let i = 0; i < 8; i++) {
      this._spawnParticle(box.x + box.w / 2, box.y + box.h / 2, randRange(-70, 70), randRange(-70, 70), randRange(3, 6), cfg.trim, 0.3);
    }
    return true;
  }

  startReload(p) {
    const w = p.weapons[p.activeSlot];
    if (!w || w.id === 'axe' || p.reloadTimer > 0) return;
    const def = WEAPONS[w.id];
    if (w.ammo >= def.magSize || w.reserve <= 0) return;
    p.reloadTimer = def.reloadTime;
    p.reloadDuration = def.reloadTime;
    p.healTimer = 0;
    if (!p.isBot) audio.playReload();
  }

  startHeal(p, type) {
    if (p.healTimer > 0 || p.state !== 'ground' || p.vehicleId) return;
    if (type === 'bandage' && (p.bandages <= 0 || p.hp >= p.maxHp)) return;
    if (type === 'medkit' && (p.medkits <= 0 || p.hp >= p.maxHp)) return;
    if (type === 'potion' && (p.potions <= 0 || p.shield >= p.maxShield)) return;
    p.healType = type;
    p.healDuration = type === 'bandage' ? 2.2 : type === 'potion' ? 2.6 : 4.0;
    p.healTimer = p.healDuration;
    p.buildMode = false;
  }

  throwGrenade(p, kind, targetX, targetY) {
    if (kind === 'frag' && p.frags <= 0) return;
    if (kind === 'smoke' && p.smokes <= 0) return;
    if (kind === 'frag') p.frags--;
    else p.smokes--;

    const ang = Math.atan2(targetY - p.y, targetX - p.x);
    const d = Math.min(340, dist(p.x, p.y, targetX, targetY));
    const speed = clamp(d * 1.9, 180, 560);
    this.grenades.push({
      id: uid(),
      kind,
      ownerId: p.id,
      x: p.x + Math.cos(ang) * 20,
      y: p.y + Math.sin(ang) * 20,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      z: 18,
      vz: 180,
      fuse: 1.55,
    });
    if (!p.isBot) audio.playDash();
  }

  tryFireWeapon(p) {
    if (p.fireTimer > 0 || p.reloadTimer > 0 || p.state !== 'ground' || p.vehicleId) return;
    const w = p.weapons[p.activeSlot];
    if (!w) return;
    const def = WEAPONS[w.id];
    p.healTimer = 0;

    // Melee axe swing
    if (def.type === 'melee') {
      p.fireTimer = def.fireRate;
      p.swingTimer = 0.22;
      p.swingDir *= -1;
      const vol = this._volumeFor(p.x, p.y);
      audio.playShot('melee', vol);

      const hitX = p.x + Math.cos(p.angle) * 44;
      const hitY = p.y + Math.sin(p.angle) * 44;

      // Harvest trees
      for (let i = this.map.trees.length - 1; i >= 0; i--) {
        const t = this.map.trees[i];
        if (dist(hitX, hitY, t.x, t.y) < t.trunkRadius + 34) {
          t.hp -= def.damage * def.harvestMult;
          t.hitFlash = 0.14;
          p.wood += 8;
          if (!p.isBot) audio.playHarvest('wood');
          this._spawnFloat(t.x, t.y - 20, '+8 🪵', '#fbbf24');
          for (let k = 0; k < 5; k++) this._spawnParticle(t.x, t.y, randRange(-60, 60), randRange(-60, 60), 4, '#92400e', 0.35);
          if (t.hp <= 0) this.map.trees.splice(i, 1);
          break;
        }
      }
      // Harvest rocks
      for (let i = this.map.rocks.length - 1; i >= 0; i--) {
        const r = this.map.rocks[i];
        if (dist(hitX, hitY, r.x, r.y) < r.radius + 32) {
          r.hp -= def.damage * def.harvestMult;
          r.hitFlash = 0.14;
          p.metal += 7;
          if (!p.isBot) audio.playHarvest('metal');
          this._spawnFloat(r.x, r.y - 20, '+7 🔩', '#cbd5e1');
          for (let k = 0; k < 5; k++) this._spawnParticle(r.x, r.y, randRange(-60, 60), randRange(-60, 60), 4, '#94a3b8', 0.35);
          if (r.hp <= 0) this.map.rocks.splice(i, 1);
          break;
        }
      }
      // Break crates
      for (let i = this.map.crates.length - 1; i >= 0; i--) {
        const c = this.map.crates[i];
        if (dist(hitX, hitY, c.x, c.y) < c.size * 0.7 + 26) {
          this._damageCrate(i, def.damage * 1.4, p);
        }
      }
      // Melee players
      for (const other of this.players) {
        if (!other.alive || other.id === p.id || other.teamId === p.teamId || other.state !== 'ground') continue;
        if (dist(hitX, hitY, other.x, other.y) < other.radius + 32) {
          this._damagePlayer(other, def.damage, p, def.name);
        }
      }
      return;
    }

    // Gun / Launcher
    if (w.ammo <= 0) {
      this.startReload(p);
      return;
    }

    w.ammo--;
    p.fireTimer = def.fireRate;
    p.muzzleFlash = 0.08;
    p.recoilOffset = def.recoil || 4;

    const vol = this._volumeFor(p.x, p.y) * (def.silent ? 0.35 : 1);
    audio.playShot(def.sound, vol);

    if (!p.isBot && def.recoil >= 6) {
      this.shake = Math.max(this.shake, def.recoil * 0.7);
    }

    const muzzleX = p.x + Math.cos(p.angle) * (def.barrelLen || 28);
    const muzzleY = p.y + Math.sin(p.angle) * (def.barrelLen || 28);

    for (let i = 0; i < def.pellets; i++) {
      const spread = (Math.random() - 0.5) * 2 * def.spread;
      const a = p.angle + spread;
      this.bullets.push({
        id: uid(),
        ownerId: p.id,
        teamId: p.teamId,
        weaponName: def.name,
        x: muzzleX,
        y: muzzleY,
        prevX: muzzleX,
        prevY: muzzleY,
        vx: Math.cos(a) * def.bulletSpeed,
        vy: Math.sin(a) * def.bulletSpeed,
        damage: w.damage,
        distLeft: def.range,
        explosive: !!def.explosive,
        blastRadius: def.blastRadius || 0,
        color: def.id === 'sniper' ? '#fde047' : def.id === 'crossbow' ? '#6ee7b7' : '#fef08a',
        width: def.id === 'rocket' ? 5 : def.id === 'sniper' ? 3 : 2,
      });
    }

    // Shell casing particle
    if (!def.silent && !def.explosive) {
      const sAng = p.angle + Math.PI / 2 + randRange(-0.3, 0.3);
      this._spawnParticle(p.x + Math.cos(p.angle) * 12, p.y + Math.sin(p.angle) * 12, Math.cos(sAng) * randRange(60, 110), Math.sin(sAng) * randRange(60, 110), 2.5, '#fbbf24', 0.45);
    }

    if (w.ammo === 0 && w.reserve > 0) {
      this.startReload(p);
    }
  }

  tryAutoPickup(p, isBot = false) {
    this.tryPickupLoot(p, false, isBot);
  }

  tryPickupLoot(p, manual = false, isBot = false) {
    for (let i = this.map.loot.length - 1; i >= 0; i--) {
      const l = this.map.loot[i];
      if (dist(p.x, p.y, l.x, l.y) > 40) continue;

      let picked = false;
      if (l.kind === 'bandage') { p.bandages += l.amount; picked = true; }
      else if (l.kind === 'medkit') { p.medkits += l.amount; picked = true; }
      else if (l.kind === 'potion') { p.potions += l.amount; picked = true; }
      else if (l.kind === 'frag') { p.frags += l.amount; picked = true; }
      else if (l.kind === 'smoke') { p.smokes += l.amount; picked = true; }
      else if (l.kind === 'wood') { p.wood += l.amount; picked = true; }
      else if (l.kind === 'metal') { p.metal += l.amount; picked = true; }
      else if (l.kind === 'weapon') {
        // Put in empty slot, or swap if manual or better rarity for bots
        const emptyIdx = [0, 1, 2].find(s => !p.weapons[s]);
        if (emptyIdx !== undefined) {
          p.weapons[emptyIdx] = createWeaponInstance(l.weaponId, l.rarity);
          picked = true;
          if (!isBot && p.weapons[p.activeSlot]?.id === 'pistol') p.activeSlot = emptyIdx;
        } else {
          // Check same weapon for ammo or upgrade
          const sameIdx = [0, 1, 2].find(s => p.weapons[s]?.id === l.weaponId);
          if (sameIdx !== undefined) {
            const cur = p.weapons[sameIdx];
            const def = WEAPONS[l.weaponId];
            if (l.rarity > cur.rarity) {
              cur.rarity = l.rarity;
              cur.damage = Math.round(def.damage * RARITIES[l.rarity].mult);
            }
            cur.reserve += def.magSize * 2;
            picked = true;
          } else if (manual || (isBot && l.rarity > (p.weapons[p.activeSlot]?.rarity ?? 0))) {
            const slot = p.activeSlot < 3 ? p.activeSlot : 0;
            const old = p.weapons[slot];
            p.weapons[slot] = createWeaponInstance(l.weaponId, l.rarity);
            // Drop old weapon
            this.map.loot.push(createLootItem({ x: p.x + randRange(-14, 14), y: p.y + randRange(-14, 14), kind: 'weapon', weaponId: old.id, rarity: old.rarity }));
            picked = true;
          }
        }
      }

      if (picked) {
        this.map.loot.splice(i, 1);
        if (!p.isBot) audio.playPickup();
        if (manual) return;
      }
    }
  }

  _damageCrate(index, dmg, attacker) {
    const c = this.map.crates[index];
    c.hp -= dmg;
    c.hitFlash = 0.12;
    if (c.hp <= 0) {
      this.map.crates.splice(index, 1);
      if (attacker) attacker.wood += 14;
      for (let k = 0; k < 10; k++) {
        this._spawnParticle(c.x, c.y, randRange(-95, 95), randRange(-95, 95), randRange(3, 7), c.gold ? '#fbbf24' : '#b45309', 0.45);
      }
      spawnRandomLoot(this.map, c.x, c.y, c.gold ? 1.4 : 0.35);
      if (c.gold) spawnRandomLoot(this.map, c.x + 18, c.y - 12, 1.0);
    }
  }

  _explode(x, y, radius, maxDamage, owner, weaponName = 'Explosion') {
    const vol = this._volumeFor(x, y);
    audio.playExplosion(vol);
    if (this.me && dist(x, y, this.me.x, this.me.y) < 600) {
      this.shake = Math.max(this.shake, 14 * (1 - dist(x, y, this.me.x, this.me.y) / 650));
    }

    // Crater decal
    this.map.decals.push({ x, y, r: radius * 0.55, alpha: 0.72 });
    if (this.map.decals.length > 40) this.map.decals.shift();

    // Explosion particles
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = randRange(50, 260);
      const col = ['#fde047', '#f97316', '#ef4444', '#475569'][i % 4];
      this._spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, randRange(6, 18), col, randRange(0.35, 0.75));
    }

    // Damage players
    for (const p of this.players) {
      if (!p.alive || p.state !== 'ground') continue;
      const d = dist(x, y, p.x, p.y);
      if (d < radius) {
        const falloff = 1 - (d / radius) * 0.65;
        this._damagePlayer(p, Math.round(maxDamage * falloff), owner, weaponName);
      }
    }

    // Damage destructible walls
    for (let i = this.map.obstacles.length - 1; i >= 0; i--) {
      const o = this.map.obstacles[i];
      if (!o.destructible) continue;
      if (dist(x, y, o.x + o.w / 2, o.y + o.h / 2) < radius + 30) {
        o.hp -= maxDamage * 2.1;
        o.hitFlash = 0.16;
        if (o.hp <= 0) this.map.obstacles.splice(i, 1);
      }
    }

    // Chain-detonate crates
    for (let i = this.map.crates.length - 1; i >= 0; i--) {
      if (dist(x, y, this.map.crates[i].x, this.map.crates[i].y) < radius) {
        this._damageCrate(i, 999, owner);
      }
    }

    // Damage vehicles
    for (const v of this.map.vehicles) {
      if (v.destroyed) continue;
      if (dist(x, y, v.x, v.y) < radius + 24) {
        v.hp -= maxDamage * 1.4;
        v.hitFlash = 0.16;
        if (v.hp <= 0) this._destroyVehicle(v, owner);
      }
    }
  }

  _destroyVehicle(v, owner) {
    if (v.destroyed) return;
    v.destroyed = true;
    v.hp = 0;
    if (v.driverId) {
      const drv = this.players.find(p => p.id === v.driverId);
      if (drv) {
        drv.vehicleId = null;
        this._damagePlayer(drv, 45, owner, 'Explosion Buggy');
      }
      v.driverId = null;
    }
    this._explode(v.x, v.y, 125, 80, owner, 'Buggy');
  }

  _damagePlayer(target, amount, attacker, weaponName) {
    if (!target.alive) return;
    let remaining = amount;
    if (target.shield > 0 && weaponName !== 'Tempête') {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }
    target.hp -= remaining;
    target.hitFlash = 0.16;
    target.lastHitBy = attacker;
    target.lastHitWeapon = weaponName;

    if (attacker && attacker.id !== target.id) {
      attacker.damageDealt += amount;
      if (!attacker.isBot) {
        this.hitmarkerTimer = 0.14;
        this.hitmarkerCrit = target.hp <= 0 || amount >= 40;
        audio.playHit(this.hitmarkerCrit);
        this._spawnFloat(target.x + randRange(-10, 10), target.y - 24, `${amount}`, target.shield > 0 ? '#38bdf8' : '#fde047');
      }
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      if (target.vehicleId) {
        const v = this.map.vehicles.find(vv => vv.id === target.vehicleId);
        if (v) v.driverId = null;
        target.vehicleId = null;
      }

      // Drop loot bag
      for (const w of target.weapons) {
        if (w && w.id !== 'axe') {
          this.map.loot.push(createLootItem({ x: target.x + randRange(-26, 26), y: target.y + randRange(-26, 26), kind: 'weapon', weaponId: w.id, rarity: w.rarity }));
        }
      }
      this.map.loot.push(createLootItem({ x: target.x + randRange(-20, 20), y: target.y + randRange(-20, 20), kind: 'wood', amount: Math.max(20, Math.round(target.wood * 0.5)) }));
      this.map.loot.push(createLootItem({ x: target.x + randRange(-20, 20), y: target.y + randRange(-20, 20), kind: 'potion', amount: 1 }));

      for (let i = 0; i < 16; i++) {
        this._spawnParticle(target.x, target.y, randRange(-140, 140), randRange(-140, 140), randRange(4, 9), '#ef4444', 0.55);
      }

      if (attacker && attacker.id !== target.id) {
        attacker.kills++;
        if (!attacker.isBot) audio.playKill();
      }

      this.onKillFeed({
        killer: attacker ? attacker.name : 'Tempête',
        victim: target.name,
        weapon: weaponName,
        isMe: (attacker && !attacker.isBot) || !target.isBot,
      });
      if (this.netRole === 'host' && this.mp) {
        this.mp.broadcastEvent({ t: 'kill', killer: attacker ? attacker.name : 'Tempête', victim: target.name, weapon: weaponName });
      }

      this._checkMatchEnd();
    }
  }

  _checkMatchEnd() {
    if (this.phase !== 'playing' || !this.me) return;
    const alive = this.getAlivePlayers();
    const myTeamAlive = alive.filter(p => p.teamId === this.me.teamId);

    if (!this.me.alive) {
      this.phase = 'ended';
      this.onEnd({
        rank: alive.length + 1,
        won: false,
        kills: this.me.kills,
        damage: Math.round(this.me.damageDealt),
        builds: this.me.buildsPlaced,
        time: Math.floor(this.me.aliveTime),
      });
    } else if (alive.length === myTeamAlive.length) {
      this.phase = 'ended';
      audio.playVictory();
      this.onEnd({
        rank: 1,
        won: true,
        kills: this.me.kills,
        damage: Math.round(this.me.damageDealt),
        builds: this.me.buildsPlaced,
        time: Math.floor(this.me.aliveTime),
      });
    }
  }

  _volumeFor(x, y) {
    return clamp(1 - dist(x, y, this.cam.x, this.cam.y) / 950, 0, 1);
  }

  _spawnParticle(x, y, vx, vy, r, color, life) {
    this.particles.push({ x, y, vx, vy, r, color, life, maxLife: life });
    if (this.particles.length > 260) this.particles.shift();
  }

  _spawnFloat(x, y, text, color) {
    this.floatTexts.push({ x, y, text, color, life: 0.75, maxLife: 0.75 });
  }

  // ===== MAIN SIMULATION TICK =====
  update(dt, canvasW, canvasH) {
    dt = Math.min(0.05, dt);
    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 32);
    if (this.hitmarkerTimer > 0) this.hitmarkerTimer -= dt;

    // Client mode: send input at ~20Hz and let host drive world state
    if (this.netRole === 'client' && this.phase === 'playing' && this.me) {
      this.mouse.worldX = this.cam.x + (this.mouse.x - canvasW / 2) / this.cam.zoom;
      this.mouse.worldY = this.cam.y + (this.mouse.y - canvasH / 2) / this.cam.zoom;
      if (this.me.state !== 'plane') {
        if (this.touch.aimActive) {
          this.me.angle = this.touch.aimAngle;
        } else {
          this.me.angle = Math.atan2(this.mouse.worldY - this.me.y, this.mouse.worldX - this.me.x);
        }
      }
      this.inputTimer -= dt;
      if (this.inputTimer <= 0) {
        this.inputTimer = 0.05;
        let ix = this.touch.moveX, iy = this.touch.moveY;
        if (this._isActionHeld('up') || this.keys.ArrowUp) iy -= 1;
        if (this._isActionHeld('down') || this.keys.ArrowDown) iy += 1;
        if (this._isActionHeld('left') || this.keys.ArrowLeft) ix -= 1;
        if (this._isActionHeld('right') || this.keys.ArrowRight) ix += 1;
        this.mp?.sendInput({
          ix, iy, ang: this.me.angle, fire: (this.mouse.down || this.touch.firing) && !this.me.buildMode,
          actions: this.pendingActions.splice(0),
        });
      }
      this._updateBuildingRoofs(dt);
      this._updateCamera(dt, canvasW, canvasH);
      this.hudTimer -= dt;
      if (this.hudTimer <= 0) {
        this.hudTimer = 0.08;
        this.onHUDUpdate(this.getHUDState());
      }
      return;
    }

    // Transport plane movement
    if (this.plane && this.plane.active) {
      const step = this.plane.speed * dt;
      this.plane.x += Math.cos(this.plane.angle) * step;
      this.plane.y += Math.sin(this.plane.angle) * step;
      this.plane.traveled += step;
      for (const p of this.players) {
        if (p.alive && p.state === 'plane') {
          p.x = this.plane.x;
          p.y = this.plane.y;
          p.angle = this.plane.angle;
        }
      }
      // Force eject when reaching end of flight path
      if (this.plane.traveled >= this.plane.totalDist) {
        for (const p of this.players) {
          if (p.alive && p.state === 'plane') this.ejectPlayer(p);
        }
        this.plane.active = false;
      }
    }

    // Update storm
    if (this.phase === 'playing') {
      this._updateStorm(dt);
      this._updateAirdrops(dt);
    }

    // Update player input
    if (this.phase === 'playing' && this.me && this.me.alive) {
      this._updateHumanInput(dt, canvasW, canvasH);
    }

    // Update bots & remote real players (on host)
    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.isBot) {
        updateBotAI(p, this, dt);
      } else if (p.isRemote && p.peerId) {
        const inp = this.remoteInputs.get(p.peerId);
        if (inp) {
          if (p.state !== 'plane') p.angle = inp.ang || 0;
          const mag = Math.hypot(inp.ix || 0, inp.iy || 0);
          const speed = p.state === 'parachute' ? 280 : p.healTimer > 0 ? 110 : 228;
          if (mag > 0) {
            p.vx = (inp.ix / mag) * speed;
            p.vy = (inp.iy / mag) * speed;
          } else {
            p.vx = 0; p.vy = 0;
          }
          if (p.state === 'ground' && inp.fire) this.tryFireWeapon(p);
          if (p.state === 'ground') this.tryAutoPickup(p, false);
        }
      }
      this._updatePlayerPhysics(p, dt);
    }

    // Update vehicles
    this._updateVehicles(dt);

    // Update bullets
    this._updateBullets(dt);

    // Update grenades & smoke
    this._updateGrenades(dt);
    for (let i = this.map.smokeClouds.length - 1; i >= 0; i--) {
      const s = this.map.smokeClouds[i];
      s.life -= dt;
      if (s.life <= 0) this.map.smokeClouds.splice(i, 1);
    }

    // Update building roof fade when human is inside or approaching outer walls/doors (85px)
    this._updateBuildingRoofs(dt);

    // Decay hit flashes
    for (const o of this.map.obstacles) if (o.hitFlash > 0) o.hitFlash -= dt;
    for (const t of this.map.trees) if (t.hitFlash > 0) t.hitFlash -= dt;
    for (const r of this.map.rocks) if (r.hitFlash > 0) r.hitFlash -= dt;
    for (const c of this.map.crates) if (c.hitFlash > 0) c.hitFlash -= dt;
    for (const b of this.map.barrels) if (b.hitFlash > 0) b.hitFlash -= dt;

    // Update particles & floating texts
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.y -= 36 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatTexts.splice(i, 1);
    }

    // Camera follow
    this._updateCamera(dt, canvasW, canvasH);

    // Throttled HUD updates & host snapshot broadcast
    this.hudTimer -= dt;
    if (this.phase === 'playing' && this.hudTimer <= 0) {
      this.hudTimer = 0.08;
      this.onHUDUpdate(this.getHUDState());
    }
    if (this.netRole === 'host' && this.phase === 'playing' && this.mp) {
      this.snapTimer -= dt;
      if (this.snapTimer <= 0) {
        this.snapTimer = 0.06;
        this.mp.broadcastSnapshot(this.getSnapshot());
      }
    }
  }

  _updateBuildingRoofs(dt) {
    const p = this.me;
    const active = p && p.alive && p.state === 'ground';
    for (const b of this.map.buildings) {
      let targetA = 1.0;
      if (active) {
        const nx = clamp(p.x, b.x, b.x + b.w);
        const ny = clamp(p.y, b.y, b.y + b.h);
        const d = Math.hypot(p.x - nx, p.y - ny);
        if (d === 0) {
          targetA = 0.08;
        } else if (d <= 85) {
          targetA = 0.15;
        } else if (d <= 125) {
          const toCenterX = b.x + b.w / 2 - p.x;
          const toCenterY = b.y + b.h / 2 - p.y;
          const len = Math.hypot(toCenterX, toCenterY) || 1;
          const dot = (toCenterX / len) * Math.cos(p.angle) + (toCenterY / len) * Math.sin(p.angle);
          if (dot > 0.65) targetA = 0.15;
        }
      }
      b.roofAlpha += (targetA - b.roofAlpha) * Math.min(1, dt * 8.5);
    }
  }

  _updateStorm(dt) {
    const s = this.storm;
    const cfg = STORM_PHASES[Math.min(s.phase, STORM_PHASES.length - 1)];
    s.timer -= dt;

    if (s.state === 'shrink') {
      const t = 1 - Math.max(0, s.timer / cfg.shrink);
      s.cx = s.startCx + (s.nextCx - s.startCx) * t;
      s.cy = s.startCy + (s.nextCy - s.startCy) * t;
      s.radius = s.startRadius + (s.nextRadius - s.startRadius) * t;
    }

    if (s.timer <= 0) {
      if (s.state === 'wait') {
        s.state = 'shrink';
        s.timer = cfg.shrink;
        s.startCx = s.cx;
        s.startCy = s.cy;
        s.startRadius = s.radius;
        s.dps = cfg.dps;
        this.onBanner(`⚠ LA TEMPÊTE SE RESSERRE (PHASE ${s.phase + 1})`, 3.4);
      } else {
        s.phase = Math.min(s.phase + 1, STORM_PHASES.length - 1);
        const nextCfg = STORM_PHASES[s.phase];
        s.state = 'wait';
        s.timer = nextCfg.wait;
        const maxShift = Math.max(0, s.radius - nextCfg.radius) * 0.55;
        const ang = Math.random() * Math.PI * 2;
        s.nextCx = clamp(s.cx + Math.cos(ang) * maxShift * Math.random(), 420, WORLD_SIZE - 420);
        s.nextCy = clamp(s.cy + Math.sin(ang) * maxShift * Math.random(), 420, WORLD_SIZE - 420);
        s.nextRadius = nextCfg.radius;
      }
    }

    // Apply storm damage to grounded players outside zone
    for (const p of this.players) {
      if (!p.alive || p.state !== 'ground') continue;
      if (dist(p.x, p.y, s.cx, s.cy) > s.radius) {
        this._damagePlayer(p, s.dps * dt, null, 'Tempête');
      }
    }
  }

  _updateAirdrops(dt) {
    this.airdropTimer -= dt;
    if (this.airdropTimer <= 0 && this.map.airdrops.length < 3) {
      this.airdropTimer = 42;
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * Math.max(120, this.storm.radius * 0.6);
      const ax = clamp(this.storm.cx + Math.cos(ang) * r, 320, WORLD_SIZE - 320);
      const ay = clamp(this.storm.cy + Math.sin(ang) * r, 320, WORLD_SIZE - 320);
      this.map.airdrops.push(createAirdrop({ x: ax, y: ay }));
      audio.playAirdrop();
      this.onBanner('📦 COLIS STRATÉGIQUE EN APPROCHE !', 3.5);
    }

    for (const d of this.map.airdrops) {
      if (!d.landed) {
        d.altitude -= dt * 0.14;
        if (d.altitude <= 0) {
          d.altitude = 0;
          d.landed = true;
          this._spawnParticle(d.x, d.y, randRange(-40, 40), randRange(-40, 40), 18, '#e2e8f0', 0.6);
        }
      } else if (!d.opened) {
        d.smokeTimer -= dt;
        if (d.smokeTimer <= 0) {
          d.smokeTimer = 0.25;
          this._spawnParticle(d.x, d.y - 10, randRange(-14, 14), -randRange(18, 36), randRange(8, 14), '#ef4444', 0.9);
        }
      }
    }
  }

  _updateHumanInput(dt, canvasW, canvasH) {
    const p = this.me;
    // Update mouse world position
    this.mouse.worldX = this.cam.x + (this.mouse.x - canvasW / 2) / this.cam.zoom;
    this.mouse.worldY = this.cam.y + (this.mouse.y - canvasH / 2) / this.cam.zoom;

    if (p.state === 'plane') return;

    // Movement supporting custom keybinds, Arrows, and Mobile Joystick
    let ix = this.touch.moveX, iy = this.touch.moveY;
    if (this._isActionHeld('up') || this.keys.ArrowUp) iy -= 1;
    if (this._isActionHeld('down') || this.keys.ArrowDown) iy += 1;
    if (this._isActionHeld('left') || this.keys.ArrowLeft) ix -= 1;
    if (this._isActionHeld('right') || this.keys.ArrowRight) ix += 1;

    if (p.vehicleId) {
      const v = this.map.vehicles.find(vv => vv.id === p.vehicleId);
      if (v) {
        if (iy < -0.15) v.speed = Math.min(390, v.speed + 420 * dt);
        else if (iy > 0.15) v.speed = Math.max(-160, v.speed - 360 * dt);
        else v.speed *= Math.pow(0.25, dt);
        if (Math.abs(v.speed) > 15) {
          const turnDir = v.speed >= 0 ? 1 : -1;
          v.angle += ix * 2.7 * dt * turnDir;
        }
      }
      return;
    }

    if (this.touch.aimActive) {
      p.angle = this.touch.aimAngle;
    } else if (Math.hypot(this.touch.moveX, this.touch.moveY) > 0.25 && !this.mouse.down) {
      p.angle = Math.atan2(this.touch.moveY, this.touch.moveX);
    } else {
      p.angle = Math.atan2(this.mouse.worldY - p.y, this.mouse.worldX - p.x);
    }

    const mag = Math.hypot(ix, iy);
    const speed = p.state === 'parachute' ? 280 : p.healTimer > 0 ? 110 : 228;
    if (mag > 0.05) {
      const clampMag = Math.min(1, mag);
      p.vx = (ix / mag) * speed * clampMag;
      p.vy = (iy / mag) * speed * clampMag;
    } else {
      p.vx = 0;
      p.vy = 0;
    }

    // Hold-to-fire for auto weapons (or mobile aim joystick!)
    if (p.state === 'ground' && (this.mouse.down || this.touch.firing) && !p.buildMode) {
      const w = p.weapons[p.activeSlot];
      if (w && (WEAPONS[w.id].auto || this.touch.firing)) this.tryFireWeapon(p);
    }

    // Auto-pickup consumables/ammo/materials
    if (p.state === 'ground') this.tryAutoPickup(p, false);
  }

  _updatePlayerPhysics(p, dt) {
    if (p.state === 'plane') return;
    p.aliveTime += dt;

    if (p.fireTimer > 0) p.fireTimer -= dt;
    if (p.hitFlash > 0) p.hitFlash -= dt;
    if (p.muzzleFlash > 0) p.muzzleFlash -= dt;
    if (p.swingTimer > 0) p.swingTimer -= dt;
    if (p.recoilOffset > 0) p.recoilOffset = Math.max(0, p.recoilOffset - dt * 40);
    if (p.dashCooldown > 0) p.dashCooldown -= dt;

    // Reload timer
    if (p.reloadTimer > 0) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        const w = p.weapons[p.activeSlot];
        if (w && w.id !== 'axe') {
          const def = WEAPONS[w.id];
          const needed = def.magSize - w.ammo;
          const take = Math.min(needed, w.reserve);
          w.ammo += take;
          w.reserve -= take;
        }
      }
    }

    // Healing channel
    if (p.healTimer > 0) {
      p.healTimer -= dt;
      if (p.healTimer <= 0) {
        if (p.healType === 'bandage' && p.bandages > 0) {
          p.bandages--;
          p.hp = Math.min(p.maxHp, p.hp + 25);
        } else if (p.healType === 'medkit' && p.medkits > 0) {
          p.medkits--;
          p.hp = p.maxHp;
        } else if (p.healType === 'potion' && p.potions > 0) {
          p.potions--;
          p.shield = Math.min(p.maxShield, p.shield + 50);
        }
        p.healType = null;
        if (!p.isBot) audio.playHeal();
      }
    }

    // Parachute descent
    if (p.state === 'parachute') {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.altitude -= dt * 0.28;
      if (p.altitude <= 0) {
        p.altitude = 0;
        p.state = 'ground';
        // Push out of water on landing
        if (isInWater(p.x, p.y, this.map.bridges)) {
          p.x = clamp(p.x, 260, WORLD_SIZE - 260);
          p.y = clamp(p.y, 260, WORLD_SIZE - 260);
        }
      }
      return;
    }

    if (p.vehicleId) {
      const v = this.map.vehicles.find(vv => vv.id === p.vehicleId);
      if (v) {
        p.x = v.x;
        p.y = v.y;
        p.angle = v.angle;
      }
      return;
    }

    // Move or dash
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.x += p.dashVx * dt;
      p.y += p.dashVy * dt;
    } else {
      const waterSlow = isInWater(p.x, p.y, this.map.bridges) ? 0.58 : 1.0;
      p.x += p.vx * waterSlow * dt;
      p.y += p.vy * waterSlow * dt;
    }

    // World bounds
    p.x = clamp(p.x, 150, WORLD_SIZE - 150);
    p.y = clamp(p.y, 150, WORLD_SIZE - 150);

    // Collide with obstacles (walls, containers, player builds)
    for (const o of this.map.obstacles) {
      const res = resolveCircleRect(p.x, p.y, p.radius, o.x, o.y, o.w, o.h);
      if (res) { p.x = res.x; p.y = res.y; }
    }
    // Collide with closed doors
    for (const d of this.map.doors) {
      if (d.open) continue;
      const r = d.closedRect;
      const res = resolveCircleRect(p.x, p.y, p.radius, r.x, r.y, r.w, r.h);
      if (res) { p.x = res.x; p.y = res.y; }
    }
    // Collide with tree trunks
    for (const t of this.map.trees) {
      const dx = p.x - t.x, dy = p.y - t.y;
      const minD = p.radius + t.trunkRadius;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < minD) {
        p.x = t.x + (dx / d) * minD;
        p.y = t.y + (dy / d) * minD;
      }
    }
    // Collide with rocks
    for (const r of this.map.rocks) {
      const dx = p.x - r.x, dy = p.y - r.y;
      const minD = p.radius + r.radius;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < minD) {
        p.x = r.x + (dx / d) * minD;
        p.y = r.y + (dy / d) * minD;
      }
    }
    // Collide with crates
    for (const c of this.map.crates) {
      const half = c.size / 2;
      const res = resolveCircleRect(p.x, p.y, p.radius, c.x - half, c.y - half, c.size, c.size);
      if (res) { p.x = res.x; p.y = res.y; }
    }
  }

  _updateVehicles(dt) {
    for (const v of this.map.vehicles) {
      if (v.destroyed) continue;
      if (v.hitFlash > 0) v.hitFlash -= dt;
      if (!v.driverId) v.speed *= Math.pow(0.15, dt);
      if (v.boostFuel < 100) v.boostFuel = Math.min(100, v.boostFuel + dt * 10);

      if (Math.abs(v.speed) > 4) {
        v.x += Math.cos(v.angle) * v.speed * dt;
        v.y += Math.sin(v.angle) * v.speed * dt;
        v.x = clamp(v.x, 180, WORLD_SIZE - 180);
        v.y = clamp(v.y, 180, WORLD_SIZE - 180);

        // Bounce off obstacles
        for (const o of this.map.obstacles) {
          const res = resolveCircleRect(v.x, v.y, 26, o.x, o.y, o.w, o.h);
          if (res) {
            v.x = res.x; v.y = res.y;
            v.speed *= -0.35;
          }
        }

        // Roadkill players at high speed!
        if (Math.abs(v.speed) > 150 && v.driverId) {
          const drv = this.players.find(p => p.id === v.driverId);
          for (const other of this.players) {
            if (!other.alive || other.id === v.driverId || other.state !== 'ground' || other.vehicleId) continue;
            if (dist(v.x, v.y, other.x, other.y) < 38) {
              this._damagePlayer(other, Math.round(Math.abs(v.speed) * 0.19), drv, 'Buggy');
              other.x += Math.cos(v.angle) * 28;
              other.y += Math.sin(v.angle) * 28;
            }
          }
        }
      }
    }
  }

  _updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.prevX = b.x;
      b.prevY = b.y;
      const dx = b.vx * dt;
      const dy = b.vy * dt;
      b.x += dx;
      b.y += dy;
      b.distLeft -= Math.hypot(dx, dy);

      let remove = b.distLeft <= 0 || b.x < 0 || b.x > WORLD_SIZE || b.y < 0 || b.y > WORLD_SIZE;

      // Hit obstacles
      if (!remove) {
        for (let oi = this.map.obstacles.length - 1; oi >= 0; oi--) {
          const o = this.map.obstacles[oi];
          if (segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, o.x, o.y, o.w, o.h)) {
            if (o.destructible) {
              o.hp -= b.damage;
              o.hitFlash = 0.1;
              if (o.hp <= 0) this.map.obstacles.splice(oi, 1);
            }
            this._spawnParticle(b.x, b.y, randRange(-70, 70), randRange(-70, 70), 3, '#cbd5e1', 0.2);
            remove = true;
            break;
          }
        }
      }

      // Hit closed doors
      if (!remove) {
        for (const d of this.map.doors) {
          if (d.open) continue;
          const r = d.closedRect;
          if (segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, r.x, r.y, r.w, r.h)) {
            remove = true;
            break;
          }
        }
      }

      // Hit crates
      if (!remove) {
        for (let ci = this.map.crates.length - 1; ci >= 0; ci--) {
          const c = this.map.crates[ci];
          const half = c.size / 2;
          if (segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, c.x - half, c.y - half, c.size, c.size)) {
            const owner = this.players.find(p => p.id === b.ownerId);
            this._damageCrate(ci, b.damage, owner);
            remove = true;
            break;
          }
        }
      }

      // Hit explosive barrels
      if (!remove) {
        for (let bi = this.map.barrels.length - 1; bi >= 0; bi--) {
          const br = this.map.barrels[bi];
          if (dist(b.x, b.y, br.x, br.y) < br.radius + 4) {
            br.hp -= b.damage;
            br.hitFlash = 0.12;
            if (br.hp <= 0) {
              this.map.barrels.splice(bi, 1);
              const owner = this.players.find(p => p.id === b.ownerId);
              this._explode(br.x, br.y, 130, 82, owner, 'Baril Explosif');
            }
            remove = true;
            break;
          }
        }
      }

      // Hit rocks
      if (!remove) {
        for (const r of this.map.rocks) {
          if (dist(b.x, b.y, r.x, r.y) < r.radius) {
            this._spawnParticle(b.x, b.y, randRange(-60, 60), randRange(-60, 60), 3, '#94a3b8', 0.2);
            remove = true;
            break;
          }
        }
      }

      // Hit vehicles
      if (!remove) {
        for (const v of this.map.vehicles) {
          if (v.destroyed) continue;
          if (dist(b.x, b.y, v.x, v.y) < 30 && v.driverId !== b.ownerId) {
            v.hp -= b.damage;
            v.hitFlash = 0.1;
            const owner = this.players.find(p => p.id === b.ownerId);
            if (v.hp <= 0) this._destroyVehicle(v, owner);
            remove = true;
            break;
          }
        }
      }

      // Hit players
      if (!remove) {
        for (const p of this.players) {
          if (!p.alive || p.id === b.ownerId || p.teamId === b.teamId || p.state !== 'ground' || p.vehicleId) continue;
          if (dist(b.x, b.y, p.x, p.y) < p.radius + 3) {
            const owner = this.players.find(pl => pl.id === b.ownerId);
            this._damagePlayer(p, b.damage, owner, b.weaponName);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        if (b.explosive) {
          const owner = this.players.find(pl => pl.id === b.ownerId);
          this._explode(b.x, b.y, b.blastRadius, b.damage, owner, b.weaponName);
        }
        this.bullets.splice(i, 1);
      }
    }
  }

  _updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.vz -= 520 * dt;
      g.z += g.vz * dt;
      if (g.z < 0) {
        g.z = 0;
        g.vz *= -0.45;
        g.vx *= 0.65;
        g.vy *= 0.65;
      }

      // Bounce off walls
      for (const o of this.map.obstacles) {
        const res = resolveCircleRect(g.x, g.y, 7, o.x, o.y, o.w, o.h);
        if (res) {
          g.x = res.x; g.y = res.y;
          g.vx *= -0.5; g.vy *= -0.5;
        }
      }

      if (g.fuse <= 0) {
        this.grenades.splice(i, 1);
        const owner = this.players.find(p => p.id === g.ownerId);
        if (g.kind === 'frag') {
          this._explode(g.x, g.y, 145, 92, owner, 'Grenade Frag');
        } else {
          this.map.smokeClouds.push({ x: g.x, y: g.y, r: 125, life: 9.0, maxLife: 9.0 });
          audio.playDash();
        }
      }
    }
  }

  _updateCamera(dt, canvasW, canvasH) {
    if (this.phase === 'menu') {
      // Gentle cinematic pan over Centre-Ville
      this.cam.x = 1700 + Math.cos(this.time * 0.14) * 320;
      this.cam.y = 1700 + Math.sin(this.time * 0.11) * 240;
      this.cam.zoom = 0.78;
      return;
    }

    if (!this.me) return;
    let targetX = this.me.x;
    let targetY = this.me.y;
    let targetZoom = 0.96;

    if (this.me.state === 'plane') {
      targetZoom = 0.62;
    } else if (this.me.state === 'parachute') {
      targetZoom = 0.66 + (1 - this.me.altitude) * 0.28;
    } else if (this.me.vehicleId) {
      targetZoom = 0.78;
    } else {
      const w = this.me.weapons[this.me.activeSlot];
      const wZoom = w ? WEAPONS[w.id].zoom : 1.0;
      if (this.mouse.rightDown && !this.me.buildMode) {
        targetZoom = 0.96 / (wZoom * 1.12);
        targetX += Math.cos(this.me.angle) * 160 * wZoom;
        targetY += Math.sin(this.me.angle) * 160 * wZoom;
      } else {
        targetZoom = 0.96 / Math.max(1, (wZoom - 1) * 0.4 + 1);
        targetX += (this.mouse.x - canvasW / 2) * 0.14;
        targetY += (this.mouse.y - canvasH / 2) * 0.14;
      }
    }

    this.cam.x += (targetX - this.cam.x) * Math.min(1, dt * 8);
    this.cam.y += (targetY - this.cam.y) * Math.min(1, dt * 8);
    this.cam.zoom += (targetZoom - this.cam.zoom) * Math.min(1, dt * 6);
  }

  getActionPrompt() {
    const p = this.me;
    if (!p || !p.alive || p.state !== 'ground' || p.vehicleId) return null;
    for (const drop of this.map.airdrops) {
      if (drop.landed && !drop.opened && dist(p.x, p.y, drop.x, drop.y) < 76) return '[F] Ouvrir Colis Stratégique';
    }
    for (const v of this.map.vehicles) {
      if (!v.destroyed && !v.driverId && dist(p.x, p.y, v.x, v.y) < 74) return '[F] Conduire le Buggy';
    }
    for (const d of this.map.doors) {
      if (dist(p.x, p.y, d.x + d.w / 2, d.y + d.h / 2) < 68) return d.open ? '[F] Fermer la porte' : '[F] Ouvrir la porte';
    }
    for (const l of this.map.loot) {
      if (l.kind === 'weapon' && dist(p.x, p.y, l.x, l.y) < 42) {
        return `[F] ${WEAPONS[l.weaponId].name} (${RARITIES[l.rarity].name})`;
      }
    }
    return null;
  }

  getHUDState() {
    const p = this.me;
    const alive = this.getAlivePlayers().length;
    const s = this.storm;
    const mins = Math.floor(Math.max(0, s.timer) / 60);
    const secs = Math.floor(Math.max(0, s.timer) % 60).toString().padStart(2, '0');
    const veh = p?.vehicleId ? this.map.vehicles.find(v => v.id === p.vehicleId) : null;

    return {
      alive,
      kills: p ? p.kills : 0,
      hp: p ? Math.ceil(p.hp) : 0,
      shield: p ? Math.ceil(p.shield) : 0,
      wood: p ? p.wood : 0,
      metal: p ? p.metal : 0,
      bandages: p ? p.bandages : 0,
      medkits: p ? p.medkits : 0,
      potions: p ? p.potions : 0,
      frags: p ? p.frags : 0,
      smokes: p ? p.smokes : 0,
      weapons: p ? p.weapons : [],
      activeSlot: p ? p.activeSlot : 0,
      buildMode: p ? p.buildMode : false,
      buildMaterial: p ? p.buildMaterial : 'wood',
      poi: p ? (p.state === 'plane' ? 'Avion' : p.state === 'parachute' ? 'Parachute' : getPOIAt(p.x, p.y)) : '',
      stormText: `${s.state === 'shrink' ? '⚡ ' : ''}Zone ${s.phase + 1} · ${mins}:${secs}`,
      prompt: this.getActionPrompt(),
      vehicle: veh ? { hpPct: Math.round((veh.hp / veh.maxHp) * 100) } : null,
    };
  }
}

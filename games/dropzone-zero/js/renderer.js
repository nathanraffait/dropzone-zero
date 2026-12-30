import { WORLD_SIZE, POIS, WEAPONS, RARITIES, BUILD_COSTS } from './config.js';
import { riverXAt } from './map.js';

export class Renderer {
  constructor(canvas, minimapCanvas, bigMapCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.minimapCanvas = minimapCanvas;
    this.mctx = minimapCanvas.getContext('2d');
    this.bigMapCanvas = bigMapCanvas;
    this.bctx = bigMapCanvas.getContext('2d');
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  render(game) {
    const ctx = this.ctx;
    ctx.save();

    // Ocean backdrop
    ctx.fillStyle = '#0f3c5c';
    ctx.fillRect(0, 0, this.w, this.h);

    // Camera transform + shake
    const sx = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 1.4 : 0;
    const sy = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 1.4 : 0;

    ctx.translate(this.w / 2 + sx, this.h / 2 + sy);
    ctx.scale(game.cam.zoom, game.cam.zoom);
    ctx.translate(-game.cam.x, -game.cam.y);

    this._drawTerrain(ctx, game);
    this._drawRoadsAndBridges(ctx, game);
    this._drawDecals(ctx, game);
    this._drawBuildingFloors(ctx, game);
    this._drawLoot(ctx, game);
    this._drawCratesAndBarrels(ctx, game);
    this._drawVehicles(ctx, game);
    this._drawDoors(ctx, game);
    this._drawObstacles(ctx, game);
    this._drawRocks(ctx, game);
    this._drawAirdropsGround(ctx, game);

    // Build preview ghost
    if (game.phase === 'playing' && game.me && game.me.alive && game.me.buildMode && game.me.state === 'ground') {
      this._drawBuildPreview(ctx, game);
    }

    // Grounded players
    for (const p of game.players) {
      if (p.alive && p.state === 'ground' && !p.vehicleId) {
        this._drawPlayer(ctx, p, game);
      }
    }

    this._drawBullets(ctx, game);
    this._drawGrenades(ctx, game);
    this._drawTrees(ctx, game);
    this._drawBuildingRoofs(ctx, game);
    this._drawSmokeClouds(ctx, game);
    this._drawParticles(ctx, game);
    this._drawFloatTexts(ctx, game);

    // Parachuting players & falling airdrops
    for (const d of game.map.airdrops) {
      if (!d.landed) this._drawAirdropFalling(ctx, d);
    }
    for (const p of game.players) {
      if (p.alive && p.state === 'parachute') {
        this._drawParachuter(ctx, p, game);
      }
    }

    // Transport plane
    if (game.plane && game.plane.active) {
      this._drawPlane(ctx, game.plane);
    }

    // Storm zone overlay (world space)
    if (game.phase === 'playing') {
      this._drawStorm(ctx, game);
    }

    ctx.restore();

    // Screen-space crosshair, hitmarker, healing/reload arc
    if (game.phase === 'playing' && game.me && game.me.alive) {
      this._drawScreenOverlays(ctx, game);
      this._drawMapWidget(this.mctx, this.minimapCanvas.width, game, false);
      if (game.showBigMap) {
        this._drawMapWidget(this.bctx, this.bigMapCanvas.width, game, true);
      }
    }
  }

  _drawTerrain(ctx, game) {
    // Sandy beach ring
    ctx.fillStyle = '#c8b07a';
    this._roundRect(ctx, 130, 130, WORLD_SIZE - 260, WORLD_SIZE - 260, 110);
    ctx.fill();

    // Animated shoreline foam
    const wave = Math.sin(game.time * 2.2) * 5;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
    ctx.lineWidth = 10;
    this._roundRect(ctx, 122 - wave, 122 - wave, WORLD_SIZE - 244 + wave * 2, WORLD_SIZE - 244 + wave * 2, 116);
    ctx.stroke();

    // Main emerald grass island
    ctx.fillStyle = '#4f7a44';
    this._roundRect(ctx, 185, 185, WORLD_SIZE - 370, WORLD_SIZE - 370, 90);
    ctx.fill();

    // Subtle biome patches
    // Forest (West)
    ctx.fillStyle = '#3b6236';
    ctx.beginPath();
    ctx.arc(720, 1620, 560, 0, Math.PI * 2);
    ctx.fill();

    // Desert Crater (South)
    ctx.fillStyle = '#b79262';
    ctx.beginPath();
    ctx.arc(1680, 2740, 520, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9c7849';
    ctx.beginPath();
    ctx.arc(1680, 2740, 260, 0, Math.PI * 2);
    ctx.fill();

    // Military Base tarmac (North)
    ctx.fillStyle = '#525b64';
    this._roundRect(ctx, 1250, 320, 940, 620, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 14]);
    ctx.strokeRect(1285, 355, 870, 550);
    ctx.setLineDash([]);

    // Port Cargo concrete dock (East)
    ctx.fillStyle = '#606c76';
    this._roundRect(ctx, 2560, 1240, 490, 900, 14);
    ctx.fill();

    // Oasis pond (SE)
    ctx.fillStyle = '#d6be86';
    ctx.beginPath();
    ctx.arc(2580, 2660, 122, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b8a9e';
    ctx.beginPath();
    ctx.arc(2580, 2660, 94, 0, Math.PI * 2);
    ctx.fill();

    // Winding River
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#c8b07a';
    ctx.lineWidth = 148;
    ctx.beginPath();
    for (let y = 140; y <= WORLD_SIZE - 140; y += 60) {
      const rx = riverXAt(y);
      if (y === 140) ctx.moveTo(rx, y);
      else ctx.lineTo(rx, y);
    }
    ctx.stroke();

    ctx.strokeStyle = '#1f6f8b';
    ctx.lineWidth = 112;
    ctx.beginPath();
    for (let y = 140; y <= WORLD_SIZE - 140; y += 60) {
      const rx = riverXAt(y);
      if (y === 140) ctx.moveTo(rx, y);
      else ctx.lineTo(rx, y);
    }
    ctx.stroke();

    // Grass tufts
    for (const g of game.map.grassTufts) {
      ctx.fillStyle = `rgba(25, 50, 20, ${g.a})`;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    const step = 200;
    for (let x = 200; x < WORLD_SIZE - 200; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 200); ctx.lineTo(x, WORLD_SIZE - 200); ctx.stroke();
    }
    for (let y = 200; y < WORLD_SIZE - 200; y += step) {
      ctx.beginPath(); ctx.moveTo(200, y); ctx.lineTo(WORLD_SIZE - 200, y); ctx.stroke();
    }
  }

  _drawRoadsAndBridges(ctx, game) {
    // Roads
    for (const r of game.map.roads) {
      ctx.fillStyle = '#3d454d';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 3;
      ctx.setLineDash([24, 22]);
      ctx.beginPath();
      if (r.w > r.h) {
        ctx.moveTo(r.x + 20, r.y + r.h / 2);
        ctx.lineTo(r.x + r.w - 20, r.y + r.h / 2);
      } else {
        ctx.moveTo(r.x + r.w / 2, r.y + 20);
        ctx.lineTo(r.x + r.w / 2, r.y + r.h - 20);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Bridges
    for (const b of game.map.bridges) {
      ctx.fillStyle = b.style === 'road' ? '#475569' : '#7c5333';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = b.style === 'road' ? '#94a3b8' : '#59371e';
      ctx.fillRect(b.x, b.y, b.w, 10);
      ctx.fillRect(b.x, b.y + b.h - 10, b.w, 10);
      if (b.style === 'wood') {
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 2;
        for (let px = b.x + 16; px < b.x + b.w; px += 16) {
          ctx.beginPath(); ctx.moveTo(px, b.y + 10); ctx.lineTo(px, b.y + b.h - 10); ctx.stroke();
        }
      }
    }
  }

  _drawDecals(ctx, game) {
    for (const d of game.map.decals) {
      const grad = ctx.createRadialGradient(d.x, d.y, 4, d.x, d.y, d.r);
      grad.addColorStop(0, `rgba(15, 15, 15, ${d.alpha})`);
      grad.addColorStop(0.7, `rgba(40, 32, 24, ${d.alpha * 0.6})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawBuildingFloors(ctx, game) {
    for (const b of game.map.buildings) {
      ctx.fillStyle = b.floorColor;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      // Interior subtle plank/tile lines
      ctx.strokeStyle = 'rgba(0,0,0,0.1)';
      ctx.lineWidth = 1;
      for (let y = b.y + 32; y < b.y + b.h; y += 32) {
        ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); ctx.stroke();
      }
    }
  }

  _drawBuildingRoofs(ctx, game) {
    for (const b of game.map.buildings) {
      if (b.roofAlpha < 0.03) continue;
      ctx.save();
      ctx.globalAlpha = b.roofAlpha;
      // Roof shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(b.x + 12, b.y + 12, b.w, b.h);
      // Main roof
      ctx.fillStyle = b.roofColor;
      ctx.fillRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
      // Ridge highlight
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(b.x - 6, b.y - 6, b.w + 12, (b.h + 12) / 2);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
      ctx.restore();
    }
  }

  _drawDoors(ctx, game) {
    for (const d of game.map.doors) {
      const r = d.open ? d.openRect : d.closedRect;
      ctx.fillStyle = '#92400e';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
  }

  _drawObstacles(ctx, game) {
    for (const o of game.map.obstacles) {
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.fillRect(o.x + 5, o.y + 5, o.w, o.h);

      if (o.hitFlash > 0) {
        ctx.fillStyle = '#fef08a';
      } else if (o.material === 'container') {
        ctx.fillStyle = o.color || '#b91c1c';
      } else if (o.material === 'wood') {
        ctx.fillStyle = '#92400e';
      } else if (o.material === 'metal') {
        ctx.fillStyle = '#475569';
      } else {
        ctx.fillStyle = '#1e293b';
      }
      ctx.fillRect(o.x, o.y, o.w, o.h);

      if (o.isPlayerBuild) {
        const dmgRatio = 1 - o.hp / o.maxHp;
        ctx.strokeStyle = o.material === 'metal' ? '#cbd5e1' : '#f59e0b';
        ctx.lineWidth = 2;
        ctx.strokeRect(o.x, o.y, o.w, o.h);
        if (dmgRatio > 0.25) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(o.x + 2, o.y + 2, (o.w - 4) * dmgRatio, o.h - 4);
        }
      } else if (o.material === 'container') {
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 2;
        ctx.strokeRect(o.x, o.y, o.w, o.h);
        for (let cx = o.x + 14; cx < o.x + o.w - 6; cx += 14) {
          ctx.beginPath(); ctx.moveTo(cx, o.y + 4); ctx.lineTo(cx, o.y + o.h - 4); ctx.stroke();
        }
      }
    }
  }

  _drawCratesAndBarrels(ctx, game) {
    for (const c of game.map.crates) {
      const hs = c.size / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(c.x - hs + 4, c.y - hs + 4, c.size, c.size);
      ctx.fillStyle = c.hitFlash > 0 ? '#fef08a' : (c.gold ? '#ca8a04' : '#b45309');
      ctx.fillRect(c.x - hs, c.y - hs, c.size, c.size);
      ctx.strokeStyle = c.gold ? '#fef08a' : '#78350f';
      ctx.lineWidth = 3;
      ctx.strokeRect(c.x - hs, c.y - hs, c.size, c.size);
      // X brace
      ctx.beginPath();
      ctx.moveTo(c.x - hs, c.y - hs); ctx.lineTo(c.x + hs, c.y + hs);
      ctx.moveTo(c.x + hs, c.y - hs); ctx.lineTo(c.x - hs, c.y + hs);
      ctx.stroke();
    }

    for (const b of game.map.barrels) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.arc(b.x + 3, b.y + 4, b.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = b.hitFlash > 0 ? '#fff' : '#dc2626';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  _drawLoot(ctx, game) {
    for (const l of game.map.loot) {
      const bob = Math.sin(game.time * 3.5 + l.bob) * 2.5;
      const y = l.y + bob;
      let glow = '#94a3b8';
      let label = '';
      if (l.kind === 'weapon') {
        glow = RARITIES[l.rarity]?.color || '#cbd5e1';
        label = WEAPONS[l.weaponId].short;
      } else if (l.kind === 'potion') { glow = '#38bdf8'; label = '🧪'; }
      else if (l.kind === 'bandage') { glow = '#4ade80'; label = '🩹'; }
      else if (l.kind === 'medkit') { glow = '#22c55e'; label = '🧰'; }
      else if (l.kind === 'frag') { glow = '#f97316'; label = '💣'; }
      else if (l.kind === 'smoke') { glow = '#e2e8f0'; label = '💨'; }
      else if (l.kind === 'wood') { glow = '#d97706'; label = '🪵'; }
      else if (l.kind === 'metal') { glow = '#94a3b8'; label = '🔩'; }

      // Glow ring
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.22;
      ctx.beginPath(); ctx.arc(l.x, y, l.kind === 'weapon' ? 18 : 13, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;

      ctx.strokeStyle = glow;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(l.x, y, l.kind === 'weapon' ? 13 : 10, 0, Math.PI * 2); ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = l.kind === 'weapon' ? 'bold 10px sans-serif' : '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, l.x, y);
    }
  }

  _drawVehicles(ctx, game) {
    for (const v of game.map.vehicles) {
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.rotate(v.angle);
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      this._roundRect(ctx, -v.w / 2 + 5, -v.h / 2 + 6, v.w, v.h, 8);
      ctx.fill();
      // Wheels
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-26, -v.h / 2 - 4, 18, 7);
      ctx.fillRect(10, -v.h / 2 - 4, 18, 7);
      ctx.fillRect(-26, v.h / 2 - 3, 18, 7);
      ctx.fillRect(10, v.h / 2 - 3, 18, 7);
      // Body
      ctx.fillStyle = v.destroyed ? '#1f2937' : (v.hitFlash > 0 ? '#fef08a' : v.color);
      this._roundRect(ctx, -v.w / 2, -v.h / 2, v.w, v.h, 9);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Windshield
      ctx.fillStyle = v.destroyed ? '#111' : '#93c5fd';
      ctx.fillRect(4, -v.h / 2 + 7, 14, v.h - 14);
      // Headlights
      if (!v.destroyed && v.driverId) {
        ctx.fillStyle = 'rgba(254, 249, 195, 0.9)';
        ctx.fillRect(v.w / 2 - 3, -v.h / 2 + 5, 4, 8);
        ctx.fillRect(v.w / 2 - 3, v.h / 2 - 13, 4, 8);
      }
      ctx.restore();
    }
  }

  _drawAirdropsGround(ctx, game) {
    for (const d of game.map.airdrops) {
      if (!d.landed || d.opened) continue;
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
      ctx.beginPath(); ctx.arc(d.x, d.y, 34 + Math.sin(game.time * 4) * 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(d.x - 22, d.y - 22, 44, 44);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.strokeRect(d.x - 22, d.y - 22, 44, 44);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('★', d.x, d.y + 1);
      ctx.restore();
    }
  }

  _drawAirdropFalling(ctx, d) {
    // Ground target shadow
    ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.beginPath(); ctx.arc(d.x, d.y, 26 + d.altitude * 30, 0, Math.PI * 2); ctx.fill();
    const scale = 1 + d.altitude * 1.1;
    const oy = d.y - d.altitude * 220;
    ctx.save();
    ctx.translate(d.x, oy);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(0, -14, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(-14, -14, 28, 28);
    ctx.restore();
  }

  _drawBuildPreview(ctx, game) {
    const p = game.me;
    const box = game.getWallPreview(p, p.angle + p.buildAngleOffset, p.buildMaterial);
    const cfg = BUILD_COSTS[p.buildMaterial];
    const canAfford = p[cfg.res] >= cfg.cost;
    const isWood = p.buildMaterial === 'wood';
    const strokeCol = !canAfford ? '#FF4D4D' : (isWood ? '#FF8A00' : '#38BDF8');
    const fillCol = !canAfford ? 'rgba(255, 77, 77, 0.32)' : (isWood ? 'rgba(255, 138, 0, 0.34)' : 'rgba(56, 189, 248, 0.34)');
    ctx.save();
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.setLineDash([]);

    // Compact material label above preview
    const lx = box.x + box.w / 2;
    const ly = box.y - 14;
    const label = `${isWood ? 'BOIS' : 'MÉTAL'} (${cfg.cost})`;
    ctx.font = '800 11px Rubik, sans-serif';
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = '#090A0D';
    this._roundRect(ctx, lx - tw / 2, ly - 9, tw, 18, 9);
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = canAfford ? '#FFFFFF' : '#FCA5A5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx, ly + 0.5);
    ctx.restore();
  }

  _drawPlayer(ctx, p, game) {
    ctx.save();
    ctx.translate(p.x, p.y);

    // Team ring for player & duo ally
    if (game.me && p.teamId === game.me.teamId && game.phase === 'playing') {
      ctx.strokeStyle = p.isBot ? '#38bdf8' : 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, p.radius + 7, 0, Math.PI * 2); ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath(); ctx.arc(3, 4, p.radius, 0, Math.PI * 2); ctx.fill();

    ctx.rotate(p.angle);

    // Weapon held
    const w = p.weapons[p.activeSlot];
    if (w && w.id === 'axe') {
      const swingAng = p.swingTimer > 0 ? p.swingDir * (0.9 - p.swingTimer * 4) : -0.3;
      ctx.save();
      ctx.rotate(swingAng);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(8, 12, 26, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(28, 7, 9, 14);
      ctx.restore();
    } else if (w) {
      const def = WEAPONS[w.id];
      const len = (def.barrelLen || 28) - p.recoilOffset;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, 5, len, 7);
      ctx.fillStyle = def.color;
      ctx.fillRect(10, 6, 12, 5);
      // Muzzle flash
      if (p.muzzleFlash > 0) {
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(6 + len + 6, 8.5, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hands
    ctx.fillStyle = '#f1c27d';
    ctx.beginPath(); ctx.arc(14, 10, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(12, -10, 5.5, 0, Math.PI * 2); ctx.fill();

    // Body / vest
    ctx.fillStyle = p.hitFlash > 0 ? '#fff' : p.skin.body;
    ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Helmet cap
    ctx.fillStyle = p.hitFlash > 0 ? '#fef08a' : p.skin.helmet;
    ctx.beginPath(); ctx.arc(-2, 0, p.radius * 0.65, 0, Math.PI * 2); ctx.fill();

    ctx.restore();

    // Nameplate for bots/allies
    if (p.isBot && game.phase === 'playing') {
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = game.me && p.teamId === game.me.teamId ? '#38bdf8' : 'rgba(255,255,255,0.85)';
      ctx.fillText(p.name, p.x, p.y - 28);
    }

    // Overhead mini HP bar when damaged
    if (p.hp < p.maxHp && p.isBot) {
      const bw = 34;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(p.x - bw / 2, p.y - 24, bw, 4);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(p.x - bw / 2, p.y - 24, bw * (p.hp / p.maxHp), 4);
    }
  }

  _drawParachuter(ctx, p) {
    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 12 + p.altitude * 22, 0, Math.PI * 2); ctx.fill();

    const scale = 1 + p.altitude * 1.15;
    ctx.save();
    ctx.translate(p.x, p.y - p.altitude * 85);
    ctx.scale(scale, scale);

    // Canopy
    ctx.fillStyle = p.skin.body;
    ctx.beginPath();
    ctx.ellipse(0, -10, 26, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Center stripe
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-5, -24, 10, 28);

    // Character underneath
    ctx.fillStyle = p.skin.helmet;
    ctx.beginPath(); ctx.arc(0, 6, 8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawPlane(ctx, plane) {
    ctx.save();
    // Soft ground shadow
    ctx.translate(plane.x + 80, plane.y + 90);
    ctx.rotate(plane.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(-85, -18, 170, 36);
    ctx.fillRect(-16, -98, 42, 196);
    ctx.restore();

    ctx.save();
    ctx.translate(plane.x, plane.y);
    ctx.rotate(plane.angle);
    // Wings
    ctx.fillStyle = '#334155';
    ctx.fillRect(-16, -102, 46, 204);
    // Fuselage
    ctx.fillStyle = '#475569';
    this._roundRect(ctx, -88, -20, 176, 40, 18);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Accent stripes
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-10, -20, 18, 40);
    ctx.fillRect(46, -12, 22, 24);
    // Tail
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-84, -44, 24, 88);
    ctx.restore();
  }

  _drawRocks(ctx, game) {
    for (const r of game.map.rocks) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.arc(r.x + 4, r.y + 5, r.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = r.hitFlash > 0 ? '#fef08a' : r.shade;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.arc(r.x - r.radius * 0.25, r.y - r.radius * 0.25, r.radius * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  _drawTrees(ctx, game) {
    for (const t of game.map.trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.arc(t.x + 7, t.y + 8, t.radius, 0, Math.PI * 2); ctx.fill();
      if (t.hitFlash > 0) {
        ctx.fillStyle = '#fde68a';
      } else if (t.kind === 'pine') {
        ctx.fillStyle = '#1f4d2e';
      } else if (t.kind === 'palm') {
        ctx.fillStyle = '#4d7c0f';
      } else {
        ctx.fillStyle = '#2d6a3e';
      }
      ctx.beginPath(); ctx.arc(t.x, t.y, t.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.kind === 'pine' ? '#2e6f40' : '#418c52';
      ctx.beginPath(); ctx.arc(t.x - 4, t.y - 4, t.radius * 0.68, 0, Math.PI * 2); ctx.fill();
      // Trunk dot
      ctx.fillStyle = '#5c4033';
      ctx.beginPath(); ctx.arc(t.x, t.y, t.trunkRadius * 0.65, 0, Math.PI * 2); ctx.fill();
    }
  }

  _drawBullets(ctx, game) {
    for (const b of game.bullets) {
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width;
      ctx.beginPath();
      ctx.moveTo(b.prevX, b.prevY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  _drawGrenades(ctx, game) {
    for (const g of game.grenades) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.arc(g.x, g.y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = g.kind === 'frag' ? '#3f6212' : '#94a3b8';
      ctx.beginPath(); ctx.arc(g.x, g.y - g.z * 0.5, 6.5, 0, Math.PI * 2); ctx.fill();
      if (g.kind === 'frag' && Math.floor(game.time * 12) % 2 === 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath(); ctx.arc(g.x, g.y - g.z * 0.5, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  _drawSmokeClouds(ctx, game) {
    for (const s of game.map.smokeClouds) {
      const a = Math.min(1, s.life / 2.2) * 0.86;
      const grad = ctx.createRadialGradient(s.x, s.y, 12, s.x, s.y, s.r);
      grad.addColorStop(0, `rgba(226, 232, 240, ${a})`);
      grad.addColorStop(0.7, `rgba(148, 163, 184, ${a * 0.78})`);
      grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  _drawParticles(ctx, game) {
    for (const pt of game.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawFloatTexts(ctx, game) {
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    for (const ft of game.floatTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  _drawStorm(ctx, game) {
    const s = game.storm;
    // Outer purple storm mask using evenodd fill
    ctx.save();
    ctx.fillStyle = 'rgba(126, 34, 206, 0.28)';
    ctx.beginPath();
    ctx.rect(-2000, -2000, WORLD_SIZE + 4000, WORLD_SIZE + 4000);
    ctx.arc(s.cx, s.cy, Math.max(0, s.radius), 0, Math.PI * 2, true);
    ctx.fill('evenodd');

    // Storm border ring
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(s.cx, s.cy, Math.max(0, s.radius), 0, Math.PI * 2);
    ctx.stroke();

    // Next safe zone dashed white circle
    if (s.nextRadius > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(s.nextCx, s.nextCy, s.nextRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  _drawScreenOverlays(ctx, game) {
    const mx = game.mouse.x;
    const my = game.mouse.y;
    const p = game.me;

    // Reload / Heal progress ring at cursor
    if (p.reloadTimer > 0 && p.reloadDuration > 0) {
      const pct = 1 - p.reloadTimer / p.reloadDuration;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(mx, my, 20, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    } else if (p.healTimer > 0 && p.healDuration > 0) {
      const pct = 1 - p.healTimer / p.healDuration;
      ctx.strokeStyle = p.healType === 'potion' ? '#38bdf8' : '#4ade80';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(mx, my, 22, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Hitmarker flash
    if (game.hitmarkerTimer > 0) {
      ctx.strokeStyle = game.hitmarkerCrit ? '#ef4444' : '#ffffff';
      ctx.lineWidth = 2.5;
      const g = 5, l = 12;
      ctx.beginPath();
      ctx.moveTo(mx - l, my - l); ctx.lineTo(mx - g, my - g);
      ctx.moveTo(mx + l, my - l); ctx.lineTo(mx + g, my - g);
      ctx.moveTo(mx - l, my + l); ctx.lineTo(mx - g, my + g);
      ctx.moveTo(mx + l, my + l); ctx.lineTo(mx + g, my + g);
      ctx.stroke();
    }
  }

  _drawMapWidget(mctx, size, game, isBig) {
    const scale = size / WORLD_SIZE;
    mctx.clearRect(0, 0, size, size);

    // Ocean
    mctx.fillStyle = '#0f3c5c';
    mctx.fillRect(0, 0, size, size);

    // Island
    mctx.fillStyle = '#3f6a38';
    mctx.fillRect(180 * scale, 180 * scale, (WORLD_SIZE - 360) * scale, (WORLD_SIZE - 360) * scale);

    // Roads
    mctx.fillStyle = '#475569';
    for (const r of game.map.roads) {
      mctx.fillRect(r.x * scale, r.y * scale, r.w * scale, r.h * scale);
    }

    // River
    mctx.strokeStyle = '#1f6f8b';
    mctx.lineWidth = Math.max(3, 100 * scale);
    mctx.beginPath();
    for (let y = 180; y <= WORLD_SIZE - 180; y += 160) {
      const rx = riverXAt(y) * scale;
      if (y === 180) mctx.moveTo(rx, y * scale);
      else mctx.lineTo(rx, y * scale);
    }
    mctx.stroke();

    // Buildings
    mctx.fillStyle = '#cbd5e1';
    for (const b of game.map.buildings) {
      mctx.fillRect(b.x * scale, b.y * scale, b.w * scale, b.h * scale);
    }

    // POI names on big map
    if (isBig) {
      mctx.font = 'bold 11px sans-serif';
      mctx.textAlign = 'center';
      mctx.fillStyle = 'rgba(255,255,255,0.92)';
      for (const poi of POIS) {
        mctx.fillText(poi.name, poi.x * scale, poi.y * scale);
      }
    }

    // Storm circles
    const s = game.storm;
    mctx.strokeStyle = '#c084fc';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.arc(s.cx * scale, s.cy * scale, Math.max(0, s.radius * scale), 0, Math.PI * 2);
    mctx.stroke();

    if (s.nextRadius > 0) {
      mctx.strokeStyle = 'rgba(255,255,255,0.8)';
      mctx.lineWidth = 1.5;
      mctx.setLineDash([4, 3]);
      mctx.beginPath();
      mctx.arc(s.nextCx * scale, s.nextCy * scale, s.nextRadius * scale, 0, Math.PI * 2);
      mctx.stroke();
      mctx.setLineDash([]);
    }

    // Airdrop markers
    for (const d of game.map.airdrops) {
      if (d.opened) continue;
      mctx.fillStyle = '#ef4444';
      mctx.fillRect(d.x * scale - 4, d.y * scale - 4, 8, 8);
    }

    // Plane flight line
    if (game.plane && game.plane.active) {
      mctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      mctx.lineWidth = 1.5;
      mctx.beginPath();
      mctx.moveTo(game.plane.startX * scale, game.plane.startY * scale);
      mctx.lineTo(game.plane.endX * scale, game.plane.endY * scale);
      mctx.stroke();
      mctx.fillStyle = '#fbbf24';
      mctx.beginPath();
      mctx.arc(game.plane.x * scale, game.plane.y * scale, 4, 0, Math.PI * 2);
      mctx.fill();
    }

    // Player & Duo ally markers
    if (game.me) {
      for (const p of game.players) {
        if (!p.alive || p.teamId !== game.me.teamId) continue;
        mctx.fillStyle = p.isBot ? '#38bdf8' : '#fde047';
        mctx.beginPath();
        mctx.arc(p.x * scale, p.y * scale, p.isBot ? 3.5 : 4.5, 0, Math.PI * 2);
        mctx.fill();
        mctx.strokeStyle = '#000';
        mctx.lineWidth = 1;
        mctx.stroke();
      }
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

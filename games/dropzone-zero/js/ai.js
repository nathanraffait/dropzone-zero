import { POIS, WEAPONS } from './config.js';
import { dist, randRange, segmentIntersectsRect } from './entities.js';

export function updateBotAI(bot, game, dt) {
  if (!bot.alive || !bot.ai) return;
  const ai = bot.ai;

  // Plane phase: eject at random time
  if (bot.state === 'plane') {
    ai.ejectTime -= dt;
    if (ai.ejectTime <= 0) {
      game.ejectPlayer(bot);
      const poi = POIS[Math.floor(Math.random() * POIS.length)];
      ai.targetX = poi.x + randRange(-220, 220);
      ai.targetY = poi.y + randRange(-220, 220);
    }
    return;
  }

  // Parachute phase: steer toward target POI
  if (bot.state === 'parachute') {
    const dx = ai.targetX - bot.x;
    const dy = ai.targetY - bot.y;
    const len = Math.hypot(dx, dy);
    const speed = 210;
    if (len > 15) {
      bot.vx = (dx / len) * speed;
      bot.vy = (dy / len) * speed;
      bot.angle = Math.atan2(dy, dx);
    } else {
      bot.vx = 0;
      bot.vy = 0;
    }
    return;
  }

  // Ground AI
  ai.thinkTimer -= dt;
  ai.strafeTimer -= dt;
  if (ai.buildCooldown > 0) ai.buildCooldown -= dt;
  if (ai.grenadeCooldown > 0) ai.grenadeCooldown -= dt;

  if (ai.strafeTimer <= 0) {
    ai.strafeDir = Math.random() < 0.5 ? -1 : 1;
    ai.strafeTimer = randRange(0.7, 1.8);
  }

  // Auto-open nearby doors
  for (const d of game.map.doors) {
    if (!d.open && dist(bot.x, bot.y, d.x + d.w / 2, d.y + d.h / 2) < 58) {
      d.open = true;
    }
  }

  // Check if outside storm safe zone
  const dStorm = dist(bot.x, bot.y, game.storm.cx, game.storm.cy);
  const stormDanger = dStorm > game.storm.radius * 0.9;

  // Heal if injured and not currently channeling
  if (bot.healTimer <= 0) {
    if (bot.hp < 55 && (bot.medkits > 0 || bot.bandages > 0)) {
      game.startHeal(bot, bot.medkits > 0 ? 'medkit' : 'bandage');
    } else if (bot.shield < 45 && bot.potions > 0 && !stormDanger) {
      game.startHeal(bot, 'potion');
    }
  }

  // Pick best weapon in inventory
  const chooseBestWeapon = (enemyDist) => {
    let bestSlot = bot.activeSlot;
    let bestScore = -1;
    for (let i = 0; i < 3; i++) {
      const w = bot.weapons[i];
      if (!w) continue;
      if (w.ammo <= 0 && w.reserve <= 0) continue;
      const def = WEAPONS[w.id];
      let score = 20 + w.rarity * 12;
      if (enemyDist < 190 && def.id === 'shotgun') score += 35;
      else if (enemyDist < 340 && def.id === 'smg') score += 26;
      else if (enemyDist >= 260 && def.id === 'ar') score += 28;
      else if (enemyDist > 420 && def.id === 'sniper') score += 32;
      else if (def.id === 'rocket' && enemyDist > 180) score += 22;
      if (def.id === 'pistol') score -= 10;
      if (score > bestScore) {
        bestScore = score;
        bestSlot = i;
      }
    }
    if (bot.activeSlot !== bestSlot && bot.reloadTimer <= 0) {
      bot.activeSlot = bestSlot;
    }
  };

  // Find nearest visible enemy
  let enemy = null;
  let enemyDist = 660;
  for (const other of game.players) {
    if (!other.alive || other.id === bot.id || other.teamId === bot.teamId || other.state !== 'ground') continue;
    const d = dist(bot.x, bot.y, other.x, other.y);
    if (d < enemyDist) {
      // Check line of sight against non-destructible building walls
      let blocked = false;
      for (const o of game.map.obstacles) {
        if (!o.destructible && segmentIntersectsRect(bot.x, bot.y, other.x, other.y, o.x, o.y, o.w, o.h)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        enemy = other;
        enemyDist = d;
      }
    }
  }

  let moveX = 0, moveY = 0;

  if (stormDanger) {
    const a = Math.atan2(game.storm.cy - bot.y, game.storm.cx - bot.x);
    moveX = Math.cos(a);
    moveY = Math.sin(a);
    bot.angle = a;
  }

  if (enemy) {
    chooseBestWeapon(enemyDist);
    const activeW = bot.weapons[bot.activeSlot];
    const def = activeW ? WEAPONS[activeW.id] : WEAPONS.axe;

    const aimAngle = Math.atan2(enemy.y - bot.y, enemy.x - bot.x);
    const inaccuracy = (1 - ai.skill) * 0.22;
    bot.angle = aimAngle + Math.sin(game.time * 5 + bot.id) * inaccuracy;

    // Movement: strafe & maintain ideal distance
    if (!stormDanger) {
      const idealDist = def.id === 'shotgun' ? 140 : def.id === 'sniper' ? 420 : 250;
      const forward = enemyDist > idealDist + 60 ? 0.8 : enemyDist < idealDist - 60 ? -0.7 : 0;
      const strafe = ai.strafeDir * 0.85;
      moveX = Math.cos(aimAngle) * forward - Math.sin(aimAngle) * strafe;
      moveY = Math.sin(aimAngle) * forward + Math.cos(aimAngle) * strafe;
    }

    // Build cover wall defensively when hurt!
    if (bot.hp < 60 && bot.wood >= 10 && ai.buildCooldown <= 0 && enemyDist > 120) {
      game.tryBuildWallFor(bot, bot.angle, 'wood');
      ai.buildCooldown = randRange(4.0, 7.5);
    }

    // Occasionally throw frag grenade
    if (bot.frags > 0 && ai.grenadeCooldown <= 0 && enemyDist > 190 && enemyDist < 480) {
      game.throwGrenade(bot, 'frag', enemy.x, enemy.y);
      ai.grenadeCooldown = randRange(6, 12);
    }

    // Shoot or reload
    if (activeW && def.type !== 'melee') {
      if (activeW.ammo <= 0) {
        game.startReload(bot);
      } else if (def.range > enemyDist - 40 && bot.healTimer <= 0) {
        game.tryFireWeapon(bot);
      }
    }
  } else {
    // Follow ally player if in Duo mode and no enemy nearby
    const ally = game.players.find(p => p.alive && !p.isBot && p.teamId === bot.teamId && p.state === 'ground');
    if (ally && !stormDanger && dist(bot.x, bot.y, ally.x, ally.y) > 210) {
      const a = Math.atan2(ally.y - bot.y, ally.x - bot.x);
      moveX = Math.cos(a);
      moveY = Math.sin(a);
      bot.angle = a;
    } else if (!stormDanger) {
      // Look for nearby loot or airdrop
      if (ai.thinkTimer <= 0) {
        ai.thinkTimer = randRange(0.5, 1.1);
        let bestTarget = null;
        let bestD = 420;
        for (const drop of game.map.airdrops) {
          if (drop.landed && !drop.opened) {
            const d = dist(bot.x, bot.y, drop.x, drop.y);
            if (d < 520) {
              bestTarget = { x: drop.x, y: drop.y };
              bestD = d;
            }
          }
        }
        if (!bestTarget) {
          for (const l of game.map.loot) {
            if (l.kind === 'weapon' || l.kind === 'potion' || l.kind === 'medkit') {
              const d = dist(bot.x, bot.y, l.x, l.y);
              if (d < bestD) {
                bestD = d;
                bestTarget = { x: l.x, y: l.y };
              }
            }
          }
        }
        if (bestTarget) {
          ai.targetX = bestTarget.x;
          ai.targetY = bestTarget.y;
        } else if (dist(bot.x, bot.y, ai.targetX, ai.targetY) < 60) {
          const r = Math.random() * Math.max(120, game.storm.radius * 0.72);
          const ang = Math.random() * Math.PI * 2;
          ai.targetX = game.storm.cx + Math.cos(ang) * r;
          ai.targetY = game.storm.cy + Math.sin(ang) * r;
        }
      }

      const a = Math.atan2(ai.targetY - bot.y, ai.targetX - bot.x);
      moveX = Math.cos(a) * 0.85;
      moveY = Math.sin(a) * 0.85;
      bot.angle = a;
    }

    // Reload if half empty when idle
    const w = bot.weapons[bot.activeSlot];
    if (w && w.id !== 'axe') {
      const def = WEAPONS[w.id];
      if (w.ammo < def.magSize * 0.5 && w.reserve > 0 && bot.reloadTimer <= 0) {
        game.startReload(bot);
      }
    }
  }

  // Apply movement vector
  const mag = Math.hypot(moveX, moveY);
  const speed = bot.healTimer > 0 ? 95 : 196;
  if (mag > 0.01) {
    bot.vx = (moveX / mag) * speed;
    bot.vy = (moveY / mag) * speed;
  } else {
    bot.vx = 0;
    bot.vy = 0;
  }

  // Bots auto-pickup loot they walk near
  game.tryAutoPickup(bot, true);
}

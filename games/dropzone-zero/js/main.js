import { SKINS, WEAPONS, RARITIES } from './config.js';
import { audio } from './audio.js';
import { Game } from './game.js';
import { Renderer } from './renderer.js';
import { MultiplayerManager } from './multiplayer.js';

const $ = (id) => document.getElementById(id);

const canvas = $('gameCanvas');
const minimapCanvas = $('minimapCanvas');
const bigMapCanvas = $('bigMapCanvas');
const menuOverlay = $('menuOverlay');
const hud = $('hud');
const bigMapOverlay = $('bigMapOverlay');
const endOverlay = $('endOverlay');

let selectedSkin = SKINS[0];
let selectedMode = 'solo';
let bannerTimer = 0;

// Build skin picker swatches
const skinPicker = $('skinPicker');
SKINS.forEach((skin, idx) => {
  const dot = document.createElement('button');
  dot.type = 'button';
  dot.className = 'skin-dot' + (idx === 0 ? ' active' : '');
  dot.title = skin.name;
  dot.style.background = `radial-gradient(circle at 35% 35%, ${skin.helmet}, ${skin.body})`;
  dot.addEventListener('click', () => {
    skinPicker.querySelectorAll('.skin-dot').forEach(d => d.classList.remove('active'));
    dot.classList.add('active');
    selectedSkin = skin;
  });
  skinPicker.appendChild(dot);
});

// Mode selector (ONLY 2 modes: Solo online 10s -> IA, Duo room code + co-op)
$('modeSelect').querySelectorAll('button').forEach(btn => {
  btn.addEventListener('click', () => {
    $('modeSelect').querySelectorAll('button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMode = btn.dataset.mode;
    $('friendPanel').classList.toggle('hidden', selectedMode !== 'duo');
    $('netStatus').classList.add('hidden');
  });
});

function setNetStatus(text) {
  const el = $('netStatus');
  if (!text) {
    el.classList.add('hidden');
    return;
  }
  el.textContent = text;
  el.classList.remove('hidden');
}

function showBanner(text, duration = 2.8) {
  const el = $('centerBanner');
  el.textContent = text;
  el.classList.remove('hidden');
  bannerTimer = duration;
}

function addKillFeed({ killer, victim, weapon, isMe }) {
  const feed = $('killFeed');
  const item = document.createElement('div');
  item.className = 'kill-item' + (isMe ? ' me' : '');
  item.innerHTML = `<b>${escapeHtml(killer)}</b> <span class="k-weapon">[${escapeHtml(weapon)}]</span> <b>${escapeHtml(victim)}</b>`;
  feed.prepend(item);
  while (feed.children.length > 5) feed.lastChild.remove();
  setTimeout(() => item.remove(), 6000);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, s => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[s]));
}

function updateHUD(state) {
  $('aliveCount').textContent = state.alive;
  $('killCount').textContent = state.kills;
  $('hpVal').textContent = state.hp;
  $('hpBar').style.width = `${state.hp}%`;
  $('shieldVal').textContent = state.shield;
  $('shieldBar').style.width = `${state.shield}%`;
  $('woodCount').textContent = state.wood;
  $('metalCount').textContent = state.metal;
  $('bandageCount').textContent = state.bandages;
  $('medkitCount').textContent = state.medkits;
  $('potionCount').textContent = state.potions;
  $('fragCount').textContent = state.frags;
  $('smokeCount').textContent = state.smokes;
  $('poiName').textContent = state.poi;
  $('stormTimer').textContent = state.stormText;

  // Build UI state
  $('btnBuildToggle').classList.toggle('active', state.buildMode);
  $('buildPanel').classList.toggle('hidden', !state.buildMode);
  $('buildPanel').querySelectorAll('.bp-item').forEach(el => {
    el.classList.toggle('active', el.dataset.mat === state.buildMaterial);
  });

  // Vehicle panel
  if (state.vehicle) {
    $('vehiclePanel').classList.remove('hidden');
    $('vehHpBar').style.width = `${state.vehicle.hpPct}%`;
    $('vehHpVal').textContent = `${state.vehicle.hpPct}%`;
  } else {
    $('vehiclePanel').classList.add('hidden');
  }

  // Contextual action prompt
  const promptEl = $('actionPrompt');
  if (state.prompt) {
    promptEl.textContent = state.prompt;
    promptEl.classList.remove('hidden');
  } else {
    promptEl.classList.add('hidden');
  }

  // Big map toggle
  bigMapOverlay.classList.toggle('hidden', !game.showBigMap);

  // Hotbar weapons
  const hotbar = $('hotbar');
  hotbar.innerHTML = '';
  for (let i = 0; i < 4; i++) {
    const w = state.weapons[i];
    const slot = document.createElement('div');
    slot.className = 'slot' + (i === state.activeSlot && !state.buildMode ? ' active' : '');
    if (w) {
      const def = WEAPONS[w.id];
      const rar = RARITIES[w.rarity] || RARITIES[0];
      slot.style.borderColor = i === state.activeSlot && !state.buildMode ? '#fff' : rar.color;
      slot.innerHTML = `
        <span class="slot-num">${i + 1}</span>
        <span class="slot-name" style="color:${rar.color}">${def.short}</span>
        <span class="slot-ammo">${def.type === 'melee' ? '∞' : `${w.ammo} <small>/ ${w.reserve}</small>`}</span>
      `;
    } else {
      slot.innerHTML = `<span class="slot-num">${i + 1}</span><span class="slot-name" style="color:#475569">Vide</span><span class="slot-ammo">—</span>`;
    }
    slot.addEventListener('click', () => {
      if (game.me && game.me.alive) {
        if (game.netRole === 'client') game.pendingActions.push({ t: 'slot', v: i });
        else game.switchSlot(game.me, i);
      }
    });
    hotbar.appendChild(slot);
  }
}

function showEndScreen(stats) {
  hud.classList.add('hidden');
  bigMapOverlay.classList.add('hidden');
  endOverlay.classList.remove('hidden');
  $('endRank').textContent = `#${stats.rank}`;
  $('endTitle').textContent = stats.won ? 'VICTOIRE ROYALE !' : 'ÉLIMINÉ';
  $('endTitle').style.color = stats.won ? '#fbbf24' : '#f87171';
  $('endSubtitle').textContent = stats.won ? "Tu es le dernier survivant sur l'Île d'Émeraude !" : 'Bien tenté — retente ta chance !';
  $('statKills').textContent = stats.kills;
  $('statDamage').textContent = stats.damage;
  $('statBuilds').textContent = stats.builds;
  const m = Math.floor(stats.time / 60);
  const s = (stats.time % 60).toString().padStart(2, '0');
  $('statTime').textContent = `${m}:${s}`;
}

const game = new Game(updateHUD, showBanner, addKillFeed, showEndScreen);
const renderer = new Renderer(canvas, minimapCanvas, bigMapCanvas);
const inlineLobby = $('inlineLobby');

const mp = new MultiplayerManager({
  onStatus: (msg) => setNetStatus(msg),
  onFallbackAI: (reason) => {
    inlineLobby.classList.add('hidden');
    $('roomCodeBox').classList.add('hidden');
    $('playBtn').classList.remove('hidden');
    setNetStatus('');
    launchOfflineMatch('solo');
    showBanner(reason, 3.8);
  },
  onLobbyUpdate: ({ role, roomCode, isPublic, players, countdown }) => {
    // Stay right inside the same menu interface — no separate page!
    inlineLobby.classList.remove('hidden');
    $('playBtn').classList.add('hidden');
    setNetStatus('');

    $('ilTitle').textContent =
      players.length > 1
        ? `${players.length} joueur(s) connecté(s)`
        : isPublic
          ? 'Recherche de joueurs...'
          : 'En attente de ton ami...';

    const showCode = !isPublic && roomCode && roomCode !== 'PUBLIC';
    $('roomCodeBox').classList.toggle('hidden', !showCode);
    if (showCode) $('roomCodeVal').textContent = roomCode;

    $('lobbyPlayers').innerHTML = players
      .map(
        (p) => `
        <div class="lobby-player">
          <span>${escapeHtml(p.name)}</span>
          <span class="lp-tag">${p.isHost ? '👑' : '✓'}</span>
        </div>`
      )
      .join('');

    const cdEl = $('ilCountdown');
    if (isPublic && countdown > 0) {
      cdEl.classList.remove('hidden');
      cdEl.textContent = `${countdown}s → IA`;
    } else {
      cdEl.classList.add('hidden');
    }

    $('lobbyStartBtn').classList.toggle('hidden', role !== 'host');
  },
  onAutoStart: () => launchHostMatch(),
  onStartMatch: (payload) => {
    audio.unlock();
    $('killFeed').innerHTML = '';
    inlineLobby.classList.add('hidden');
    $('roomCodeBox').classList.add('hidden');
    $('playBtn').classList.remove('hidden');
    menuOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    game.startAsClient(payload, mp.myPeerId);
  },
  onSnapshot: (snap) => game.applySnapshot(snap),
  onClientInput: (peerId, input) => game.applyClientInput(peerId, input),
  onEvent: (ev) => {
    if (ev?.t === 'kill') {
      addKillFeed({ killer: ev.killer, victim: ev.victim, weapon: ev.weapon, isMe: false });
    }
  },
});
game.mp = mp;

function launchOfflineMatch(mode = selectedMode) {
  audio.unlock();
  $('killFeed').innerHTML = '';
  inlineLobby.classList.add('hidden');
  $('roomCodeBox').classList.add('hidden');
  $('playBtn').classList.remove('hidden');
  menuOverlay.classList.add('hidden');
  endOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  game.startMatch({
    name: $('playerNameInput').value,
    skin: selectedSkin,
    mode,
    netRole: 'offline',
  });
}

function launchHostMatch() {
  audio.unlock();
  $('killFeed').innerHTML = '';
  inlineLobby.classList.add('hidden');
  $('roomCodeBox').classList.add('hidden');
  $('playBtn').classList.remove('hidden');
  menuOverlay.classList.add('hidden');
  endOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  const remotePlayers = mp.getRemotePlayers();
  const sameTeam = selectedMode === 'duo' && $('sameTeamCheck').checked;
  game.startMatch({
    name: $('playerNameInput').value,
    skin: selectedSkin,
    mode: selectedMode,
    remotePlayers,
    sameTeam,
    netRole: remotePlayers.length > 0 ? 'host' : 'offline',
    myPeerId: mp.myPeerId,
  });
  if (remotePlayers.length === 0) {
    mp.cleanup();
    showBanner('Aucun autre joueur trouvé — partie lancée avec des IA !', 3.4);
  }
}

function startNewMatch() {
  setNetStatus('');
  if (selectedMode === 'solo') {
    mp.startPublicMatchmaking({
      name: $('playerNameInput').value.trim() || 'Soldat',
      skinId: selectedSkin.id,
      waitSeconds: 10,
    });
    return;
  }
  if (selectedMode === 'duo') {
    mp.createPrivateRoom({
      name: $('playerNameInput').value.trim() || 'Soldat',
      skinId: selectedSkin.id,
    });
    return;
  }
  mp.cleanup();
  launchOfflineMatch(selectedMode);
}

$('createRoomBtn').addEventListener('click', () => {
  audio.unlock();
  mp.createPrivateRoom({
    name: $('playerNameInput').value.trim() || 'Soldat',
    skinId: selectedSkin.id,
  });
});

$('joinRoomBtn').addEventListener('click', () => {
  audio.unlock();
  mp.joinPrivateRoom({
    code: $('joinCodeInput').value,
    name: $('playerNameInput').value.trim() || 'Soldat',
    skinId: selectedSkin.id,
  });
});

$('copyLinkBtn').addEventListener('click', () => {
  if (!mp.roomCode) return;
  const url = `${window.location.origin}${window.location.pathname}?room=${mp.roomCode}`;
  navigator.clipboard?.writeText(url).catch(() => {});
  $('copyLinkBtn').textContent = 'Lien copié !';
  setTimeout(() => ($('copyLinkBtn').textContent = 'Copier le lien'), 1800);
});

$('lobbyStartBtn').addEventListener('click', launchHostMatch);
$('lobbyCancelBtn').addEventListener('click', () => {
  mp.cleanup();
  inlineLobby.classList.add('hidden');
  $('roomCodeBox').classList.add('hidden');
  $('playBtn').classList.remove('hidden');
  setNetStatus('');
});

$('playBtn').addEventListener('click', startNewMatch);
$('replayBtn').addEventListener('click', startNewMatch);
$('menuBtn').addEventListener('click', () => {
  mp.cleanup();
  endOverlay.classList.add('hidden');
  hud.classList.add('hidden');
  inlineLobby.classList.add('hidden');
  $('roomCodeBox').classList.add('hidden');
  $('playBtn').classList.remove('hidden');
  menuOverlay.classList.remove('hidden');
  game.returnToMenu();
});

// Auto-join room if opened via ?room=XXXX invite link
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) {
  selectedMode = 'duo';
  $('modeSelect').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === 'duo'));
  $('friendPanel').classList.remove('hidden');
  $('joinCodeInput').value = urlRoom.toUpperCase();
  setNetStatus(`Code d'invitation détecté : ${urlRoom.toUpperCase()} — clique sur "Rejoindre" !`);
}

// ===== MOBILE TOUCH INTERFACE =====
const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
if (isTouchDevice) {
  $('mobileControls').classList.remove('hidden');
}

function setupJoystick(baseEl, knobEl, onChange) {
  let touchId = null;
  const maxDist = 40;
  let cx = 0, cy = 0;

  baseEl.addEventListener('touchstart', (e) => {
    e.preventDefault();
    audio.unlock();
    if (touchId !== null) return;
    const t = e.changedTouches[0];
    touchId = t.identifier;
    const rect = baseEl.getBoundingClientRect();
    cx = rect.left + rect.width / 2;
    cy = rect.top + rect.height / 2;
    update(t.clientX, t.clientY);
  }, { passive: false });

  const update = (tx, ty) => {
    const dx = tx - cx;
    const dy = ty - cy;
    const d = Math.hypot(dx, dy);
    const clamped = Math.min(maxDist, d);
    const ang = Math.atan2(dy, dx);
    const ox = d > 0 ? Math.cos(ang) * clamped : 0;
    const oy = d > 0 ? Math.sin(ang) * clamped : 0;
    knobEl.style.transform = `translate(${ox}px, ${oy}px)`;
    onChange(ox / maxDist, oy / maxDist, ang, clamped / maxDist);
  };

  baseEl.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === touchId) update(t.clientX, t.clientY);
    }
  }, { passive: false });

  const end = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === touchId) {
        touchId = null;
        knobEl.style.transform = 'translate(0px, 0px)';
        onChange(0, 0, 0, 0);
      }
    }
  };
  baseEl.addEventListener('touchend', end);
  baseEl.addEventListener('touchcancel', end);
}

setupJoystick($('moveJoy'), $('moveKnob'), (nx, ny) => {
  game.touch.moveX = nx;
  game.touch.moveY = ny;
});

setupJoystick($('aimJoy'), $('aimKnob'), (nx, ny, ang, strength) => {
  if (strength > 0.15) {
    game.touch.aimActive = true;
    game.touch.aimAngle = ang;
    game.touch.firing = strength > 0.45;
  } else {
    game.touch.aimActive = false;
    game.touch.firing = false;
  }
});

const bindMobBtn = (id, fn) => {
  $(id).addEventListener('touchstart', (e) => {
    e.preventDefault();
    audio.unlock();
    if (game.phase !== 'playing' || !game.me || !game.me.alive) return;
    fn();
  }, { passive: false });
};

bindMobBtn('mobJumpBtn', () => game.onKeyDown('Space', ' '));
bindMobBtn('mobInteractBtn', () => game.onKeyDown('KeyF', 'f'));
bindMobBtn('mobReloadBtn', () => game.onKeyDown('KeyR', 'r'));
bindMobBtn('mobBuildBtn', () => {
  if (game.me.buildMode) {
    // When already in build mode, tapping again places a wall in front of you!
    if (game.netRole === 'client') {
      game.pendingActions.push({ t: 'build', ang: game.me.angle, mat: game.me.buildMaterial });
    } else {
      game.tryBuildWallFor(game.me, game.me.angle, game.me.buildMaterial);
    }
  } else {
    game.toggleBuildMode();
  }
});
bindMobBtn('mobHealBtn', () => game.onKeyDown('KeyH', 'h'));
bindMobBtn('mobShieldBtn', () => game.onKeyDown('KeyJ', 'j'));
bindMobBtn('mobFragBtn', () => game.onKeyDown('KeyG', 'g'));

$('muteBtn').addEventListener('click', () => {
  const muted = audio.toggleMute();
  $('muteBtn').textContent = muted ? '🔇' : '🔊';
});

$('btnBuildToggle').addEventListener('click', () => {
  game.toggleBuildMode();
});

// Window & input events
window.addEventListener('resize', () => renderer.resize());
window.addEventListener('keydown', (e) => {
  if (document.activeElement?.tagName === 'INPUT') return;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
  game.onKeyDown(e.code, e.key);
});
window.addEventListener('keyup', (e) => game.onKeyUp(e.code));
window.addEventListener('mousemove', (e) => {
  game.mouse.x = e.clientX;
  game.mouse.y = e.clientY;
});
window.addEventListener('mousedown', (e) => {
  if (e.target.closest('button, input, .menu-card, .end-card')) return;
  game.onMouseDown(e.button);
});
window.addEventListener('mouseup', (e) => game.onMouseUp(e.button));
window.addEventListener('wheel', (e) => game.onWheel(e.deltaY), { passive: true });
window.addEventListener('contextmenu', (e) => e.preventDefault());

// Main loop
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) $('centerBanner').classList.add('hidden');
  }

  game.update(dt, renderer.w, renderer.h);
  renderer.render(game);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

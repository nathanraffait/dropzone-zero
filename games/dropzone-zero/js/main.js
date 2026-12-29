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

// Mode selector
$('modeSelect').querySelectorAll('button').forEach(btn => {
  btn.addEventListener('click', () => {
    $('modeSelect').querySelectorAll('button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMode = btn.dataset.mode;
    $('friendPanel').classList.toggle('hidden', selectedMode !== 'friend');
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
const lobbyOverlay = $('lobbyOverlay');

const mp = new MultiplayerManager({
  onStatus: (msg) => setNetStatus(msg),
  onFallbackAI: (reason) => {
    lobbyOverlay.classList.add('hidden');
    setNetStatus('');
    launchOfflineMatch('solo');
    showBanner(reason, 3.8);
  },
  onLobbyUpdate: ({ role, roomCode, isPublic, players, countdown }) => {
    menuOverlay.classList.add('hidden');
    lobbyOverlay.classList.remove('hidden');
    $('lobbyBadge').textContent = isPublic ? 'MATCHMAKING EN LIGNE' : 'SALON PRIVÉ AMI';
    $('lobbyTitle').textContent =
      players.length > 1
        ? `${players.length} joueur(s) connecté(s) !`
        : isPublic
          ? 'Recherche de joueurs en ligne...'
          : 'En attente de ton ami...';
    const showCode = !isPublic && roomCode && roomCode !== 'PUBLIC';
    $('roomCodeBox').classList.toggle('hidden', !showCode);
    if (showCode) $('roomCodeVal').textContent = roomCode;

    $('lobbyPlayers').innerHTML = players
      .map(
        (p) => `
        <div class="lobby-player">
          <span>${escapeHtml(p.name)}</span>
          <span class="lp-tag">${p.isHost ? '👑 Hôte' : '✓ Prêt'}</span>
        </div>`
      )
      .join('');

    const cdEl = $('lobbyCountdown');
    if (isPublic && countdown > 0) {
      cdEl.classList.remove('hidden');
      cdEl.textContent = `Lancement auto (avec IA pour compléter) dans ${countdown}s...`;
    } else {
      cdEl.classList.add('hidden');
    }

    $('lobbyStartBtn').classList.toggle('hidden', role !== 'host');
  },
  onAutoStart: () => launchHostMatch(),
  onStartMatch: (payload) => {
    audio.unlock();
    $('killFeed').innerHTML = '';
    lobbyOverlay.classList.add('hidden');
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
  lobbyOverlay.classList.add('hidden');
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
  lobbyOverlay.classList.add('hidden');
  menuOverlay.classList.add('hidden');
  endOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  const remotePlayers = mp.getRemotePlayers();
  const sameTeam = selectedMode === 'friend' && $('sameTeamCheck').checked;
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
  if (selectedMode === 'online') {
    mp.startPublicMatchmaking({
      name: $('playerNameInput').value.trim() || 'Soldat',
      skinId: selectedSkin.id,
      waitSeconds: 8,
    });
    return;
  }
  if (selectedMode === 'friend') {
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
  lobbyOverlay.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
});

$('playBtn').addEventListener('click', startNewMatch);
$('replayBtn').addEventListener('click', startNewMatch);
$('menuBtn').addEventListener('click', () => {
  mp.cleanup();
  endOverlay.classList.add('hidden');
  hud.classList.add('hidden');
  lobbyOverlay.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  game.returnToMenu();
});

// Auto-join room if opened via ?room=XXXX invite link
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) {
  selectedMode = 'friend';
  $('modeSelect').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === 'friend'));
  $('friendPanel').classList.remove('hidden');
  $('joinCodeInput').value = urlRoom.toUpperCase();
  setNetStatus(`Code d'invitation détecté : ${urlRoom.toUpperCase()} — clique sur "Rejoindre" !`);
}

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

import { SKINS, WEAPONS, RARITIES, KEYBIND_ACTIONS, getDefaultKeybinds, loadKeybinds, saveKeybinds, formatKeyLabel } from './config.js?v=2';
import { audio } from './audio.js';
import { Game } from './game.js?v=11';
import { Renderer } from './renderer.js?v=2';
import { MultiplayerManager } from './multiplayer.js?v=10';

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
let sameTeam = true;
let bannerTimer = 0;
let duoRoomReady = false;
let duoAutoStarted = false;
let isSearching = false;
let searchInterval = null;
let searchRemaining = 0;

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

function attachSlidingIndicator(container, itemSelector = 'button') {
  if (!container) return { refresh() {} };
  let pill = container.querySelector(':scope > .seg-indicator');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'seg-indicator';
    pill.setAttribute('aria-hidden', 'true');
    container.prepend(pill);
  }
  container.classList.add('has-slider');
  const update = (animate = true) => {
    const active = container.querySelector(`${itemSelector}.active`);
    if (!active || active.offsetWidth === 0) return;
    if (!animate) container.classList.add('no-anim');
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.height = `${active.offsetHeight}px`;
    pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
    if (!animate) {
      void pill.offsetWidth;
      container.classList.remove('no-anim');
    }
  };
  update(false);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => update(false));
  }
  window.addEventListener('resize', () => update(false));
  return { refresh: update };
}

function animatePanelEnter(el) {
  if (!el) return;
  el.classList.remove('panel-enter');
  void el.offsetWidth;
  el.classList.add('panel-enter');
}

const modeSlider = attachSlidingIndicator($('modeSelect'), 'button');
const duoTeamSlider = attachSlidingIndicator($('duoTeamToggle'), 'button');

// Mode selector: ONLY Solo & Duo
$('modeSelect').querySelectorAll('button').forEach(btn => {
  btn.addEventListener('click', () => {
    const nextMode = btn.dataset.mode;
    const modeChanged = nextMode !== selectedMode;
    $('modeSelect').querySelectorAll('button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    modeSlider.refresh(true);
    selectedMode = nextMode;

    if (!isSearching || modeChanged) {
      stopSearch();
    }
    if (!modeChanged && nextMode === 'duo') return;

    mp.cleanup();
    duoRoomReady = false;
    duoAutoStarted = false;
    stopSearch();

    if (selectedMode === 'duo') {
      $('duoPanel').classList.remove('hidden');
      animatePanelEnter($('duoPanel'));
      duoTeamSlider.refresh(false);
      autoCreateDuoRoom();
    } else {
      $('duoPanel').classList.add('hidden');
    }
  });
});

// Co-op / 1v1 compact toggle
$('duoTeamToggle').querySelectorAll('button').forEach(btn => {
  btn.addEventListener('click', () => {
    $('duoTeamToggle').querySelectorAll('button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    duoTeamSlider.refresh(true);
    sameTeam = btn.dataset.team === 'coop';
  });
});

// Force uppercase 4-char code input
$('joinCodeInput').addEventListener('input', (e) => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
});

function setNetStatus(text) {
  const el = $('netStatus');
  if (!text || game.phase === 'playing') {
    el.textContent = '';
    el.classList.add('hidden');
    return;
  }
  el.textContent = text;
  el.classList.remove('hidden');
}

function showMatchBar(playersCount, countdown) {
  const bar = $('matchBar');
  bar.classList.remove('hidden');
  bar.style.display = '';
  $('matchPlayersText').textContent = `Recherche de joueurs... ${playersCount}/24`;
  $('matchCountdownText').textContent =
    countdown > 0
      ? `Lancement dans ${countdown}s... complété par des IA`
      : 'Lancement de la partie...';
}

function hideMatchBar() {
  const bar = $('matchBar');
  bar.classList.add('hidden');
  bar.style.display = 'none';
  $('playBtn').disabled = false;
}

function stopSearch() {
  isSearching = false;
  clearInterval(searchInterval);
  searchInterval = null;
  searchRemaining = 0;
  mp.stopCountdown();
  hideMatchBar();
  setNetStatus('');
}

function startLocalSearchCountdown(seconds, onExpire) {
  clearInterval(searchInterval);
  isSearching = true;
  searchRemaining = seconds;
  $('playBtn').disabled = true;
  showMatchBar(1, searchRemaining);
  searchInterval = setInterval(() => {
    if (!isSearching) {
      clearInterval(searchInterval);
      searchInterval = null;
      return;
    }
    searchRemaining--;
    const currentPlayers = mp.lobbyPlayers.length > 0 ? mp.lobbyPlayers.length : 1;
    showMatchBar(currentPlayers, Math.max(0, searchRemaining));
    if (searchRemaining <= 0) {
      clearInterval(searchInterval);
      searchInterval = null;
      if (isSearching) {
        onExpire();
      }
    }
  }, 1000);
}

function clearBanner() {
  bannerTimer = 0;
  const el = $('centerBanner');
  el.textContent = '';
  el.classList.add('hidden');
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

const mp = new MultiplayerManager({
  onStatus: (msg) => {
    if (game.phase === 'playing') return;
    setNetStatus(msg);
  },
  onFallbackAI: (reason) => {
    if (game.phase === 'playing') return;
    if (selectedMode === 'duo') {
      stopSearch();
      $('roomCodeVal').textContent = '----';
      $('duoStatus').textContent = 'Salon P2P indisponible';
      $('duoStatus').classList.remove('connected');
      setNetStatus(reason);
    } else if (isSearching) {
      stopSearch();
      launchOfflineMatch('solo');
    }
  },
  onLobbyUpdate: ({ role, roomCode, isPublic, players, countdown }) => {
    if (game.phase === 'playing') return;
    setNetStatus('');

    if (isPublic) {
      if (!isSearching || selectedMode !== 'solo') return;
      if (countdown > 0) searchRemaining = countdown;
      $('playBtn').disabled = true;
      showMatchBar(players.length, searchRemaining > 0 ? searchRemaining : countdown);
      return;
    }

    // DUO room inline update
    duoRoomReady = true;
    if (roomCode && roomCode !== 'PUBLIC') {
      $('roomCodeVal').textContent = roomCode;
    }
    const statusEl = $('duoStatus');
    if (players.length >= 2) {
      statusEl.textContent = 'Partenaire connecté (2/2)';
      statusEl.classList.add('connected');
      // Auto-launch 10s matchmaking countdown when Duo partner joins!
      if (role === 'host' && !duoAutoStarted && countdown <= 0) {
        duoAutoStarted = true;
        isSearching = true;
        mp.startCountdown(10);
        return;
      }
    } else {
      statusEl.textContent = "En attente d'un partenaire (1/2)";
      statusEl.classList.remove('connected');
    }

    if (isSearching && countdown > 0) {
      $('playBtn').disabled = true;
      showMatchBar(players.length, countdown);
    }
  },
  onAutoStart: () => {
    if (!isSearching) return;
    launchHostMatch();
  },
  onStartMatch: (payload) => {
    audio.unlock();
    stopSearch();
    clearBanner();
    $('killFeed').innerHTML = '';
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

function autoCreateDuoRoom() {
  $('roomCodeVal').textContent = '····';
  $('duoStatus').textContent = 'Création du code...';
  $('duoStatus').classList.remove('connected');
  duoRoomReady = false;
  duoAutoStarted = false;
  mp.createPrivateRoom({
    name: $('playerNameInput').value.trim() || 'Soldat',
    skinId: selectedSkin.id,
  });
}

function launchOfflineMatch(mode = selectedMode) {
  audio.unlock();
  stopSearch();
  clearBanner();
  $('killFeed').innerHTML = '';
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
  stopSearch();
  clearBanner();
  $('killFeed').innerHTML = '';
  menuOverlay.classList.add('hidden');
  endOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  const remotePlayers = mp.getRemotePlayers();
  game.startMatch({
    name: $('playerNameInput').value,
    skin: selectedSkin,
    mode: selectedMode,
    remotePlayers,
    sameTeam: selectedMode === 'duo' && sameTeam,
    netRole: remotePlayers.length > 0 ? 'host' : 'offline',
    myPeerId: mp.myPeerId,
  });
  if (remotePlayers.length === 0) {
    mp.cleanup();
  }
}

function startNewMatch() {
  stopSearch();
  if (selectedMode === 'solo') {
    startLocalSearchCountdown(10, () => {
      if (mp.role === 'host' && mp.getRemotePlayers().length > 0) {
        launchHostMatch();
      } else {
        mp.cleanup();
        launchOfflineMatch('solo');
      }
    });
    mp.startPublicMatchmaking({
      name: $('playerNameInput').value.trim() || 'Soldat',
      skinId: selectedSkin.id,
      waitSeconds: 10,
    });
    return;
  }
  // Duo mode: start 10s countdown (or launch directly if already in room)
  if (mp.role === 'host' && duoRoomReady) {
    duoAutoStarted = true;
    isSearching = true;
    $('playBtn').disabled = true;
    mp.startCountdown(10);
  } else if (mp.role === 'client') {
    setNetStatus("En attente que l'hôte lance la partie...");
  } else {
    launchOfflineMatch('solo');
  }
}

$('joinRoomBtn').addEventListener('click', () => {
  audio.unlock();
  const code = $('joinCodeInput').value.trim().toUpperCase();
  if (code.length < 4) {
    setNetStatus('Entre un code à 4 caractères.');
    return;
  }
  mp.joinPrivateRoom({
    code,
    name: $('playerNameInput').value.trim() || 'Soldat',
    skinId: selectedSkin.id,
  });
});

$('copyLinkBtn').addEventListener('click', () => {
  if (!mp.roomCode || mp.roomCode === 'PUBLIC') return;
  const url = `${window.location.origin}${window.location.pathname}?room=${mp.roomCode}`;
  navigator.clipboard?.writeText(url).catch(() => {});
  $('copyLinkBtn').textContent = 'Lien copié !';
  setTimeout(() => ($('copyLinkBtn').textContent = 'Copier le lien'), 1800);
});

$('cancelMatchBtn').addEventListener('click', () => {
  stopSearch();
  duoAutoStarted = false;
  mp.cleanup();
  if (selectedMode === 'duo') {
    autoCreateDuoRoom();
  }
});

$('launchBotsBtn').addEventListener('click', () => {
  stopSearch();
  duoAutoStarted = false;
  menuOverlay.classList.add('hidden');
  endOverlay.classList.add('hidden');
  if (mp.role === 'host' && mp.getRemotePlayers().length > 0) {
    launchHostMatch();
  } else {
    mp.cleanup();
    launchOfflineMatch('solo');
  }
});

$('playBtn').addEventListener('click', startNewMatch);
$('replayBtn').addEventListener('click', () => {
  endOverlay.classList.add('hidden');
  hud.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  startNewMatch();
});
$('menuBtn').addEventListener('click', () => {
  stopSearch();
  mp.cleanup();
  clearBanner();
  endOverlay.classList.add('hidden');
  hud.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  game.returnToMenu();
  if (selectedMode === 'duo') autoCreateDuoRoom();
});

// Auto-switch to Duo & auto-join if URL contains ?room=XXXX
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) {
  const cleanCode = urlRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  selectedMode = 'duo';
  $('modeSelect').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === 'duo'));
  modeSlider.refresh(false);
  $('duoPanel').classList.remove('hidden');
  duoTeamSlider.refresh(false);
  $('joinCodeInput').value = cleanCode;
  $('roomCodeVal').textContent = cleanCode;
  $('duoStatus').textContent = `Connexion au Duo ${cleanCode}...`;
  mp.joinPrivateRoom({
    code: cleanCode,
    name: $('playerNameInput').value.trim() || 'Soldat',
    skinId: selectedSkin.id,
  });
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

$('buildPanel').querySelectorAll('.bp-item').forEach((el) => {
  el.addEventListener('click', () => {
    if (game.me && el.dataset.mat) {
      game.me.buildMaterial = el.dataset.mat;
      audio.playReload();
    }
  });
});

// ===== PARAMÈTRES DES TOUCHES (MODALE + LOCALSTORAGE) =====
let currentKeybinds = loadKeybinds();
let listeningActionId = null;
const settingsModal = $('settingsModal');

function syncControlsLegendAndHUD() {
  const b = currentKeybinds;
  const k = (id) => escapeHtml(b[id]?.label || '?');
  const buildLabel = $('buildStateLabel');
  if (buildLabel) buildLabel.textContent = b.build?.label || 'B';
  const bpBuildKey = $('bpBuildKey');
  if (bpBuildKey) bpBuildKey.textContent = b.build?.label || 'B';
  const bpHint = $('bpHint');
  if (bpHint) {
    bpHint.textContent = `Clic gauche : poser · ${b.cycleMat?.label || 'Clic droit'} : Bois ↔ Métal · ${b.slot1?.label || '1'}–${b.slot4?.label || '4'} / ${b.build?.label || 'B'} : quitter`;
  }
  const legend = $('controlsLegend');
  if (legend) {
    legend.innerHTML = `
      <div><kbd>${k('up')}</kbd><kbd>${k('left')}</kbd><kbd>${k('down')}</kbd><kbd>${k('right')}</kbd> Bouger</div>
      <div><kbd>Souris</kbd> Viser &amp; Tirer</div>
      <div><kbd>${k('cycleMat')}</kbd> Bois ↔ Métal</div>
      <div><kbd>${k('jump')}</kbd> Sauter / Roulade</div>
      <div><kbd>${k('interact')}</kbd> Interagir / Véhicule</div>
      <div><kbd>${k('reload')}</kbd> Recharger</div>
      <div><kbd>${k('build')}</kbd> Mode Construction</div>
      <div><kbd>${k('grenade')}</kbd> Grenade · <kbd>${k('heal')}</kbd> Soin · <kbd>${k('shield')}</kbd> Bouclier</div>
      <div><kbd>${k('slot1')}</kbd>–<kbd>${k('slot4')}</kbd> Armes · <kbd>${k('map')}</kbd> Carte</div>
    `;
  }
}

function renderKeybindsList() {
  const wrap = $('keybindsList');
  wrap.innerHTML = '';
  for (const act of KEYBIND_ACTIONS) {
    const isListening = listeningActionId === act.id;
    const row = document.createElement('div');
    row.className = 'kb-row';
    const labelSpan = document.createElement('span');
    labelSpan.className = 'kb-label';
    labelSpan.textContent = act.label;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `kb-btn${isListening ? ' listening' : ''}`;
    btn.textContent = isListening ? 'Appuie sur une touche…' : (currentKeybinds[act.id]?.label || act.defaultLabel);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      listeningActionId = listeningActionId === act.id ? null : act.id;
      renderKeybindsList();
    });
    row.appendChild(labelSpan);
    row.appendChild(btn);
    wrap.appendChild(row);
  }
}

function openSettingsModal() {
  listeningActionId = null;
  renderKeybindsList();
  settingsModal.classList.remove('hidden');
  game.mouse.down = false;
  game.mouse.rightDown = false;
  game.keys = {};
}

function closeSettingsModal() {
  listeningActionId = null;
  settingsModal.classList.add('hidden');
}

$('openSettingsMenuBtn').addEventListener('click', openSettingsModal);
$('openSettingsHudBtn').addEventListener('click', openSettingsModal);
$('closeSettingsBtn').addEventListener('click', closeSettingsModal);
$('closeSettingsXBtn').addEventListener('click', closeSettingsModal);
$('resetKeybindsBtn').addEventListener('click', () => {
  currentKeybinds = getDefaultKeybinds();
  saveKeybinds(currentKeybinds);
  game.setKeybinds(currentKeybinds);
  listeningActionId = null;
  renderKeybindsList();
  syncControlsLegendAndHUD();
});

syncControlsLegendAndHUD();

// Window & input events
window.addEventListener('resize', () => renderer.resize());
window.addEventListener('keydown', (e) => {
  if (listeningActionId) {
    e.preventDefault();
    e.stopPropagation();
    if (e.code === 'Escape') {
      listeningActionId = null;
      renderKeybindsList();
      return;
    }
    currentKeybinds[listeningActionId] = {
      code: e.code,
      label: formatKeyLabel(e.code, e.key),
    };
    saveKeybinds(currentKeybinds);
    game.setKeybinds(currentKeybinds);
    listeningActionId = null;
    renderKeybindsList();
    syncControlsLegendAndHUD();
    return;
  }

  if (e.code === 'Escape') {
    if (!settingsModal.classList.contains('hidden')) {
      closeSettingsModal();
    } else if (game.showBigMap) {
      game.showBigMap = false;
    } else if (game.phase === 'playing') {
      openSettingsModal();
    }
    return;
  }

  if (!settingsModal.classList.contains('hidden')) return;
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
  if (listeningActionId && e.button === 2 && listeningActionId === 'cycleMat') {
    e.preventDefault();
    e.stopPropagation();
    currentKeybinds.cycleMat = { code: 'MouseRight', label: 'Clic droit' };
    saveKeybinds(currentKeybinds);
    game.setKeybinds(currentKeybinds);
    listeningActionId = null;
    renderKeybindsList();
    syncControlsLegendAndHUD();
    return;
  }
  if (!settingsModal.classList.contains('hidden')) return;
  if (e.target.closest('button, input, .menu-card, .end-card, .settings-card, .bp-item')) return;
  game.onMouseDown(e.button);
});
window.addEventListener('mouseup', (e) => game.onMouseUp(e.button));
window.addEventListener('wheel', (e) => {
  if (!settingsModal.classList.contains('hidden')) return;
  game.onWheel(e.deltaY);
}, { passive: true });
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

import { TILES, COUNTRIES, PLAYER_PRESETS } from './board.js';
import { CapitalEmpireGame, isOwnableTile } from './game.js?v=4';
import { RoomMultiplayer, sanitizeRoomCode } from './multiplayer.js?v=1';

const $ = (id) => document.getElementById(id);

const game = new CapitalEmpireGame();

let setupMode = 'solo';
let setupCount = 4;
let selectedTileIdx = 1;
let popoverTileIdx = null;
let landedTileIdx = null;
let isAnimating = false;
let matchGen = 0;
let botTimer = null;
let cardAutoCloseTimer = null;
let diceDoubleTimer = null;

// État multijoueur en ligne (PeerJS P2P)
let isOnlineGame = false;
let myPlayerId = 0;
let peerToPlayerId = new Map();
let playerIdToPeer = new Map();
let pendingOnlineOffer = null;
let remoteRollPromise = null;
let hostDisconnectedMsg = '';

// États visuels / animations
const visualPositions = new Map();
const hoppingPlayerIds = new Set();
const displayedMoney = new Map();
const lastKnownMoney = new Map();
const moneyRafs = new Map();
const pendingBldgPop = new Set();
const floatCountsByTile = new Map();

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

function cancelAllAnimations() {
  matchGen++;
  clearTimeout(botTimer);
  clearTimeout(cardAutoCloseTimer);
  clearTimeout(diceDoubleTimer);
  for (const raf of moneyRafs.values()) cancelAnimationFrame(raf);
  moneyRafs.clear();
  isAnimating = false;
  hoppingPlayerIds.clear();
  pendingBldgPop.clear();
  floatCountsByTile.clear();
  const fx = $('boardFxLayer');
  if (fx) fx.innerHTML = '';
  const d1 = $('die1');
  const d2 = $('die2');
  if (d1) d1.classList.remove('rolling', 'rolling-phys', 'die-impact', 'die-double');
  if (d2) d2.classList.remove('rolling', 'rolling-phys', 'die-impact', 'die-double');
  const tag = $('diceDoubleTag');
  if (tag) tag.classList.add('hidden');
}

function getTileCenterInBoard(tileIndex) {
  const tileEl = boardEl.querySelector(`.tile[data-index="${tileIndex}"]`);
  if (!tileEl) return null;
  const br = boardEl.getBoundingClientRect();
  const tr = tileEl.getBoundingClientRect();
  return { x: tr.left - br.left + tr.width / 2, y: tr.top - br.top + tr.height / 2 };
}

function spawnTrailOnTile(tileIndex, color) {
  const fx = $('boardFxLayer');
  const pt = getTileCenterInBoard(tileIndex);
  if (!fx || !pt) return;
  const el = document.createElement('div');
  el.className = 'pawn-trail';
  el.style.left = `${pt.x}px`;
  el.style.top = `${pt.y}px`;
  el.style.setProperty('--trail-color', color || '#fbbf24');
  fx.appendChild(el);
  setTimeout(() => el.remove(), 420);
}

function spawnBoardFloat(tileIndex, text, kind = 'gold') {
  const fx = $('boardFxLayer');
  const pt = getTileCenterInBoard(tileIndex);
  if (!fx || !pt) return;
  const count = floatCountsByTile.get(tileIndex) || 0;
  floatCountsByTile.set(tileIndex, count + 1);
  const el = document.createElement('div');
  el.className = `board-float-text ${kind}`;
  el.textContent = text;
  el.style.left = `${pt.x}px`;
  el.style.top = `${pt.y - 10 - (count % 3) * 18}px`;
  fx.appendChild(el);
  setTimeout(() => {
    el.remove();
    const curC = floatCountsByTile.get(tileIndex) || 1;
    if (curC <= 1) floatCountsByTile.delete(tileIndex);
    else floatCountsByTile.set(tileIndex, curC - 1);
  }, 1200);
}

function flashTilePurchase(tileIndex, color) {
  const tileEl = boardEl.querySelector(`.tile[data-index="${tileIndex}"]`);
  if (!tileEl) return;
  tileEl.style.setProperty('--flash-color', color || '#fbbf24');
  tileEl.classList.remove('tile-flash-buy');
  void tileEl.offsetWidth;
  tileEl.classList.add('tile-flash-buy');
  setTimeout(() => tileEl.classList.remove('tile-flash-buy'), 760);
}

function popTileBuilding(tileIndex) {
  pendingBldgPop.add(tileIndex);
  setTimeout(() => pendingBldgPop.delete(tileIndex), 520);
}

function triggerDoubleHalo() {
  const d1 = $('die1');
  const d2 = $('die2');
  const tag = $('diceDoubleTag');
  if (d1) {
    d1.classList.remove('die-double');
    void d1.offsetWidth;
    d1.classList.add('die-double');
  }
  if (d2) {
    d2.classList.remove('die-double');
    void d2.offsetWidth;
    d2.classList.add('die-double');
  }
  if (tag) {
    tag.classList.add('hidden');
    void tag.offsetWidth;
    tag.classList.remove('hidden');
    clearTimeout(diceDoubleTimer);
    diceDoubleTimer = setTimeout(() => tag.classList.add('hidden'), 1120);
  }
}

function buildPlayersListDOM() {
  const list = $('playersList');
  list.innerHTML = '';
  for (const p of game.players) {
    const div = document.createElement('div');
    div.className = 'p-card';
    div.dataset.playerId = String(p.id);
    div.innerHTML = `
      <span class="p-avatar" style="background:${p.color}">${p.icon}</span>
      <div class="p-info">
        <div class="p-name">${p.name}${p.isBot ? ' · IA' : ''}</div>
        <div class="p-meta" data-pmeta="${p.id}"></div>
      </div>
      <div class="p-money-wrap" data-pmoneywrap="${p.id}">
        <div class="p-money" data-pmoney="${p.id}">${p.money} M</div>
      </div>
    `;
    list.appendChild(div);
  }
}

function animatePlayerMoney(p, targetVal, delta, goldStyle = false) {
  const prevRaf = moneyRafs.get(p.id);
  if (prevRaf) cancelAnimationFrame(prevRaf);

  const fromVal = displayedMoney.has(p.id) ? displayedMoney.get(p.id) : targetVal - delta;
  const start = performance.now();
  const duration = 420;
  const moneyEl = document.querySelector(`[data-pmoney="${p.id}"]`);
  const isGain = delta > 0;
  const kind = goldStyle ? 'gold' : isGain ? 'gain' : 'loss';

  if (moneyEl && !p.bankrupt) {
    moneyEl.classList.remove('bump-up', 'bump-down');
    void moneyEl.offsetWidth;
    moneyEl.classList.add(isGain ? 'bump-up' : 'bump-down');
    setTimeout(() => moneyEl.classList.remove('bump-up', 'bump-down'), 520);
  }

  // Float à côté du solde dans le panneau latéral
  const wrap = document.querySelector(`[data-pmoneywrap="${p.id}"]`);
  const label = `${isGain ? '+' : ''}${delta} M`;
  if (wrap) {
    const sf = document.createElement('span');
    sf.className = `side-money-float ${kind}`;
    sf.textContent = label;
    wrap.appendChild(sf);
    setTimeout(() => sf.remove(), 1020);
  }

  // Float au-dessus du pion sur le plateau
  const tileIdx = visualPositions.get(p.id) ?? p.position;
  spawnBoardFloat(tileIdx, label, kind);

  const tick = (now) => {
    const u = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - u, 3);
    const curVal = Math.round(fromVal + (targetVal - fromVal) * eased);
    displayedMoney.set(p.id, curVal);
    if (moneyEl) moneyEl.textContent = p.bankrupt ? '—' : `${curVal} M`;
    const activeMoneyEl = document.getElementById('activeBannerMoney');
    if (activeMoneyEl && game.currentPlayer && game.currentPlayer.id === p.id) {
      activeMoneyEl.textContent = `${curVal} M`;
    }
    if (u < 1) {
      moneyRafs.set(p.id, requestAnimationFrame(tick));
    } else {
      displayedMoney.set(p.id, targetVal);
      moneyRafs.delete(p.id);
    }
  };
  moneyRafs.set(p.id, requestAnimationFrame(tick));
}

function syncAllMoneyCounters(silent = false, goldPlayerId = null) {
  for (const p of game.players) {
    const moneyEl = document.querySelector(`[data-pmoney="${p.id}"]`);
    if (silent || !lastKnownMoney.has(p.id)) {
      lastKnownMoney.set(p.id, p.money);
      displayedMoney.set(p.id, p.money);
      if (moneyEl) moneyEl.textContent = p.bankrupt ? '—' : `${p.money} M`;
      continue;
    }
    const prev = lastKnownMoney.get(p.id);
    if (p.money !== prev) {
      const delta = p.money - prev;
      lastKnownMoney.set(p.id, p.money);
      animatePlayerMoney(p, p.money, delta, p.id === goldPlayerId);
    } else if (moneyEl && p.bankrupt) {
      moneyEl.textContent = '—';
    }
  }
}

// État de négociation / échange
let tradeState = {
  fromId: null,
  toId: null,
  offerTiles: [],
  askTiles: [],
  offerMoney: 0,
  askMoney: 0,
};
let pendingHumanOffer = null;

// ===== SETUP SCREEN & ONLINE LOBBY =====
const PSEUDO_KEY = 'mnpl_pseudo';
const savedPseudo = (() => {
  try { return localStorage.getItem(PSEUDO_KEY) || ''; } catch { return ''; }
})();
if (savedPseudo) $('onlineNameInput').value = savedPseudo;

function getOnlinePseudo() {
  return ($('onlineNameInput').value || '').trim().slice(0, 14) || 'Joueur 1';
}

function showJoinFeedback(text, isOk = false) {
  const el = $('joinFeedback');
  if (!el) return;
  if (!text) {
    el.classList.add('hidden');
    el.textContent = '';
    el.classList.remove('ok');
    return;
  }
  el.textContent = text;
  el.classList.toggle('ok', isOk);
  el.classList.remove('hidden');
}

function canControlPlayer(p) {
  if (!p || p.isBot || p.bankrupt) return false;
  if (isOnlineGame) return p.id === myPlayerId;
  return true;
}

function updateStartButtonState(lobbyInfo = null) {
  const btn = $('startBtn');
  const label = $('startBtnLabel');
  if (setupMode !== 'online') {
    btn.disabled = false;
    label.textContent = 'LANCER LA PARTIE';
    return;
  }
  const role = lobbyInfo ? lobbyInfo.role : mp.role;
  const count = lobbyInfo ? lobbyInfo.players.length : mp.lobbyPlayers.length;
  if (role === 'host') {
    btn.disabled = count < 2;
    label.textContent = count >= 2 ? `LANCER LA PARTIE (${count}/4)` : `En attente de joueurs (${count}/4)…`;
  } else if (role === 'client') {
    btn.disabled = true;
    label.textContent = "En attente de l'hôte…";
  } else {
    btn.disabled = true;
    label.textContent = 'Connexion au salon…';
  }
}

function renderLobbyUI(info) {
  $('onlineRoomCode').textContent = info.roomCode || '----';
  $('onlineCountBadge').textContent = `${info.players.length}/${info.maxPlayers || 4}`;
  $('leaveRoomBtn').classList.toggle('hidden', info.role !== 'client');

  const list = $('onlinePlayersList');
  list.innerHTML = '';
  info.players.forEach((p, idx) => {
    const preset = PLAYER_PRESETS[idx % PLAYER_PRESETS.length];
    const row = document.createElement('div');
    row.className = 'online-player-row';
    const isMe = p.id === mp.myPeerId;
    row.innerHTML = `
      <span class="pi-dot" style="background:${preset.color};width:20px;height:20px;font-size:11px;">${preset.icon}</span>
      <span class="op-name">${p.name}${isMe ? ' (toi)' : ''}</span>
      ${p.isHost ? '<span class="op-role">Hôte</span>' : ''}
    `;
    list.appendChild(row);
  });

  if (setupMode === 'online') updateStartButtonState(info);
}

function broadcastGameState(fx = null) {
  if (!isOnlineGame || mp.role !== 'host') return;
  mp.broadcastState(game.serializeState(), fx);
}

const mp = new RoomMultiplayer({
  onLobbyUpdate: (info) => renderLobbyUI(info),
  onStatus: (msg) => {
    $('onlineStatus').textContent = msg;
  },
  onError: (msg) => {
    showJoinFeedback(msg, false);
    $('onlineStatus').textContent = msg;
  },
  onStartMatch: ({ playerId, snapshot }) => {
    cancelAllAnimations();
    isOnlineGame = true;
    hostDisconnectedMsg = '';
    myPlayerId = Number(playerId) || 0;
    pendingOnlineOffer = null;
    pendingHumanOffer = null;
    remoteRollPromise = null;
    $('cardModal').classList.add('hidden');
    $('endOverlay').classList.add('hidden');
    $('tradeModal').classList.add('hidden');
    $('tradeConfirmModal').classList.add('hidden');
    $('setupOverlay').classList.add('hidden');
    $('gameLayout').classList.remove('hidden');

    game.applySnapshot(snapshot);
    visualPositions.clear();
    lastKnownMoney.clear();
    displayedMoney.clear();
    for (const p of game.players) visualPositions.set(p.id, p.position);
    selectedTileIdx = 1;
    landedTileIdx = null;
    buildPlayersListDOM();
    syncAllMoneyCounters(true);
    renderAll();
  },
  onState: (snapshot, fx) => {
    if (!isOnlineGame || mp.role !== 'client') return;
    game.applySnapshot(snapshot);
    if (!isAnimating) {
      for (const p of game.players) visualPositions.set(p.id, p.position);
    }
    if (fx) {
      if (Array.isArray(fx.flashTiles)) {
        for (const f of fx.flashTiles) flashTilePurchase(f.tileIndex, f.color);
      }
      if (Array.isArray(fx.bldgPops)) {
        for (const idx of fx.bldgPops) popTileBuilding(idx);
      }
      if (typeof fx.landedTileIdx === 'number') {
        landedTileIdx = fx.landedTileIdx;
        selectedTileIdx = fx.landedTileIdx;
      }
    }
    renderAll();
  },
  onEvent: (evt) => {
    if (!isOnlineGame || mp.role !== 'client' || !evt) return;
    if (evt.type === 'roll_anim' && evt.roll) {
      const gen = matchGen;
      isAnimating = true;
      remoteRollPromise = runDiceAndStepsAnimation(evt.roll, gen);
      return;
    }
    if (evt.type === 'roll_done') {
      const gen = matchGen;
      (async () => {
        if (remoteRollPromise) {
          await remoteRollPromise;
          remoteRollPromise = null;
        }
        if (gen !== matchGen) return;
        const player = game.players[evt.playerId];
        if (evt.card) {
          game.lastCard = evt.card;
          maybeShowCardModal(false);
        }
        if (evt.secondaryMove && player) {
          await animateSecondaryMove(player, evt.secondaryMove, gen, !!evt.card);
          if (gen !== matchGen) return;
        }
        game.applySnapshot(evt.snapshot);
        for (const p of game.players) visualPositions.set(p.id, p.position);
        landedTileIdx = typeof evt.landedTileIdx === 'number' ? evt.landedTileIdx : landedTileIdx;
        if (landedTileIdx !== null) selectedTileIdx = landedTileIdx;
        isAnimating = false;
        renderAll();
      })();
      return;
    }
    if (evt.type === 'trade_offer' && evt.offer && evt.offer.toId === myPlayerId) {
      pendingHumanOffer = evt.offer;
      showTradeConfirmModal(evt.offer);
      return;
    }
    if (evt.type === 'trade_feedback') {
      $('tradeFeedback').textContent = evt.reason || 'Offre refusée.';
      $('tradeFeedback').classList.remove('hidden');
      return;
    }
    if (evt.type === 'trade_closed') {
      $('tradeModal').classList.add('hidden');
    }
  },
  onClientAction: (peerId, action) => {
    if (!isOnlineGame || mp.role !== 'host' || !action) return;
    handleRemoteClientAction(peerId, action);
  },
  onPeerLeftInGame: (peerId) => {
    if (!isOnlineGame || mp.role !== 'host') return;
    const pid = peerToPlayerId.get(peerId);
    if (pid === undefined) return;
    const p = game.players[pid];
    if (!p || p.bankrupt) return;
    p.isBot = true;
    game.log({
      kind: 'alert',
      icon: '🔌',
      playerId: p.id,
      html: `<b>${p.name}</b> s'est déconnecté — repris par l'IA.`,
    });
    broadcastGameState();
    renderAll();
    scheduleBotIfNeeded(700);
  },
  onHostDisconnected: (msg) => {
    hostDisconnectedMsg = msg || 'Connexion avec l’hôte perdue.';
    isAnimating = false;
    game.log({ kind: 'alert', icon: '🔌', playerId: null, html: hostDisconnectedMsg });
    renderAll();
  },
});

function renderPlayerInputs() {
  const wrap = $('playerInputs');
  wrap.innerHTML = '';
  for (let i = 0; i < setupCount; i++) {
    const preset = PLAYER_PRESETS[i];
    const isBot = setupMode === 'solo' && i > 0;
    const row = document.createElement('div');
    row.className = 'pi-row';
    row.innerHTML = `
      <span class="pi-dot" style="background:${preset.color}">${preset.icon}</span>
      <input type="text" maxlength="14" data-idx="${i}" value="${isBot ? preset.botName : preset.defaultName}" />
      <span class="pi-tag">${isBot ? 'IA' : 'Humain'}</span>
    `;
    wrap.appendChild(row);
  }
}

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
const countSlider = attachSlidingIndicator($('countSelect'), 'button');

function setSetupMode(mode, autoCreateOnline = true) {
  const prev = setupMode;
  setupMode = mode;
  $('modeSelect').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  modeSlider.refresh(true);
  $('localModeHint').classList.toggle('hidden', mode !== 'local');
  $('offlineSetup').classList.toggle('hidden', mode === 'online');
  $('onlinePanel').classList.toggle('hidden', mode !== 'online');
  if (mode === 'local' && prev !== 'local') animatePanelEnter($('localModeHint'));
  if (mode === 'online' && prev !== 'online') animatePanelEnter($('onlinePanel'));
  if (mode !== 'online') {
    countSlider.refresh(false);
    if (prev === 'online') animatePanelEnter($('offlineSetup'));
  }
  showJoinFeedback('');

  if (mode === 'online') {
    updateStartButtonState();
    if (autoCreateOnline && mp.role === 'offline') {
      mp.createRoom({ name: getOnlinePseudo() });
    }
  } else {
    mp.cleanup();
    renderPlayerInputs();
    if (prev !== mode) animatePanelEnter($('playerInputs'));
    updateStartButtonState();
  }
}

$('modeSelect').querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => setSetupMode(btn.dataset.mode, true));
});

$('countSelect').querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('countSelect').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    countSlider.refresh(true);
    setupCount = Number(btn.dataset.count);
    renderPlayerInputs();
    animatePanelEnter($('playerInputs'));
  });
});

$('onlineNameInput').addEventListener('input', () => {
  const name = getOnlinePseudo();
  try { localStorage.setItem(PSEUDO_KEY, name); } catch {}
  mp.updateMyName(name);
});

$('copyRoomLinkBtn').addEventListener('click', async () => {
  if (!mp.roomCode) return;
  const url = `${window.location.origin}${window.location.pathname}?room=${mp.roomCode}`;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }
  const btn = $('copyRoomLinkBtn');
  const prev = btn.textContent;
  btn.textContent = 'Copié ✓';
  setTimeout(() => { btn.textContent = prev; }, 1600);
});

$('joinCodeInput').addEventListener('input', (e) => {
  e.target.value = sanitizeRoomCode(e.target.value);
});

async function attemptJoinRoom(rawCode) {
  const code = sanitizeRoomCode(rawCode);
  $('joinCodeInput').value = code;
  if (code.length < 3) {
    showJoinFeedback('Entre un code à 4 caractères.');
    return;
  }
  showJoinFeedback(`Connexion à ${code}…`, true);
  const ok = await mp.joinRoom({ code, name: getOnlinePseudo() });
  if (ok) showJoinFeedback(`Salon ${code} rejoint !`, true);
}

$('joinRoomBtn').addEventListener('click', () => attemptJoinRoom($('joinCodeInput').value));
$('joinCodeInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') attemptJoinRoom($('joinCodeInput').value);
});
$('leaveRoomBtn').addEventListener('click', () => {
  showJoinFeedback('');
  $('joinCodeInput').value = '';
  mp.createRoom({ name: getOnlinePseudo() });
});

function startNewMatch() {
  cancelAllAnimations();
  hostDisconnectedMsg = '';
  pendingOnlineOffer = null;
  pendingHumanOffer = null;
  remoteRollPromise = null;
  $('cardModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('tradeModal').classList.add('hidden');
  $('tradeConfirmModal').classList.add('hidden');
  popoverTileIdx = null;
  $('tilePopover').classList.add('hidden');
  $('tilePopover').classList.remove('pop-open');

  if (setupMode === 'online' || isOnlineGame) {
    if (mp.role !== 'host' || mp.lobbyPlayers.length < 2) return;
    isOnlineGame = true;
    myPlayerId = 0;
    peerToPlayerId.clear();
    playerIdToPeer.clear();

    const configs = mp.lobbyPlayers.slice(0, 4).map((lp, i) => {
      const preset = PLAYER_PRESETS[i];
      peerToPlayerId.set(lp.id, i);
      playerIdToPeer.set(i, lp.id);
      return {
        name: lp.name || preset.defaultName,
        color: preset.color,
        icon: preset.icon,
        isBot: false,
      };
    });

    game.startGame({ playerConfigs: configs });
    visualPositions.clear();
    lastKnownMoney.clear();
    displayedMoney.clear();
    for (const p of game.players) visualPositions.set(p.id, p.position);
    selectedTileIdx = 1;
    landedTileIdx = null;
    buildPlayersListDOM();
    syncAllMoneyCounters(true);
    $('setupOverlay').classList.add('hidden');
    $('gameLayout').classList.remove('hidden');

    mp.broadcastStart((peerId) => ({
      playerId: peerToPlayerId.get(peerId) ?? 1,
      snapshot: game.serializeState(),
    }));
    renderAll();
    return;
  }

  isOnlineGame = false;
  myPlayerId = 0;
  const inputs = $('playerInputs').querySelectorAll('input');
  const configs = [];
  for (let i = 0; i < setupCount; i++) {
    const preset = PLAYER_PRESETS[i];
    const isBot = setupMode === 'solo' && i > 0;
    configs.push({
      name: inputs[i]?.value || (isBot ? preset.botName : preset.defaultName),
      color: preset.color,
      icon: preset.icon,
      isBot,
    });
  }

  game.startGame({ playerConfigs: configs });
  visualPositions.clear();
  lastKnownMoney.clear();
  displayedMoney.clear();
  for (const p of game.players) {
    visualPositions.set(p.id, p.position);
  }
  selectedTileIdx = 1;
  landedTileIdx = null;
  buildPlayersListDOM();
  syncAllMoneyCounters(true);
  $('setupOverlay').classList.add('hidden');
  $('gameLayout').classList.remove('hidden');
  renderAll();
  scheduleBotIfNeeded();
}

$('startBtn').addEventListener('click', startNewMatch);
$('replayBtn').addEventListener('click', startNewMatch);

function returnToSetup() {
  cancelAllAnimations();
  hostDisconnectedMsg = '';
  pendingOnlineOffer = null;
  pendingHumanOffer = null;
  remoteRollPromise = null;
  $('cardModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('tradeModal').classList.add('hidden');
  $('tradeConfirmModal').classList.add('hidden');
  popoverTileIdx = null;
  $('tilePopover').classList.add('hidden');
  $('tilePopover').classList.remove('pop-open');
  $('gameLayout').classList.add('hidden');
  $('setupOverlay').classList.remove('hidden');
  popoverTileIdx = null;
  $('tilePopover').classList.add('hidden');
  $('tilePopover').classList.remove('pop-open');

  if (isOnlineGame) {
    isOnlineGame = false;
    peerToPlayerId.clear();
    playerIdToPeer.clear();
    mp.setMatchStarted(false);
    mp.cleanup();
    if (setupMode === 'online') {
      mp.createRoom({ name: getOnlinePseudo() });
    }
    updateStartButtonState();
  }
}
$('menuResetBtn').addEventListener('click', returnToSetup);
$('endMenuBtn').addEventListener('click', returnToSetup);

// ===== DICE RENDERING =====
const PIP_MAP = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function renderDie(el, value) {
  const active = PIP_MAP[value] || [4];
  let html = '';
  for (let i = 0; i < 9; i++) {
    html += `<div class="pip">${active.includes(i) ? '<span class="pip-dot"></span>' : ''}</div>`;
  }
  el.innerHTML = html;
}

// ===== BOARD RENDERING =====
const boardEl = $('board');

function buildBoardDOM() {
  // Keep .board-center, remove previous .tile nodes
  boardEl.querySelectorAll('.tile').forEach((n) => n.remove());
  for (const tile of TILES) {
    const el = document.createElement('div');
    el.className = `tile ${tile.side === 'corner' ? 'corner' : ''}`;
    el.dataset.index = String(tile.index);
    el.style.gridColumn = String(tile.gridCol);
    el.style.gridRow = String(tile.gridRow);

    if (tile.type === 'city') {
      const c = COUNTRIES[tile.country];
      el.innerHTML = `
        <div class="tile-bar" style="background:${c.color}" data-bldg="${tile.index}"></div>
        <div class="tile-name">${tile.shortName || tile.name}</div>
        <div class="tile-price">${tile.price} M</div>
        <div class="tile-owner-dot hidden" data-owner="${tile.index}"></div>
        <div class="tile-pawns" data-pawns="${tile.index}"></div>
      `;
    } else if (tile.side === 'corner') {
      el.innerHTML = `
        <div class="tile-icon">${tile.icon}</div>
        <div class="tile-name">${tile.shortName || tile.name}</div>
        ${tile.subtitle ? `<div class="tile-price">${tile.subtitle}</div>` : ''}
        <div class="tile-pawns" data-pawns="${tile.index}"></div>
      `;
    } else {
      el.innerHTML = `
        <div class="tile-icon">${tile.icon}</div>
        <div class="tile-name">${tile.shortName || tile.name}</div>
        ${tile.price ? `<div class="tile-price">${tile.price} M</div>` : ''}
        ${tile.amount ? `<div class="tile-price">-${tile.amount} M</div>` : ''}
        <div class="tile-owner-dot hidden" data-owner="${tile.index}"></div>
        <div class="tile-pawns" data-pawns="${tile.index}"></div>
      `;
    }

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openTilePopover(tile.index, el);
    });
    boardEl.appendChild(el);
  }
}

function renderBoardState() {
  for (const tile of TILES) {
    const el = boardEl.querySelector(`.tile[data-index="${tile.index}"]`);
    if (!el) continue;
    el.classList.toggle('selected', tile.index === popoverTileIdx);
    el.classList.toggle('tile-landed', tile.index === landedTileIdx);

    const prop = game.getProperty(tile.index);
    el.classList.toggle('mortgaged', !!(prop && prop.mortgaged));

    const ownerDot = el.querySelector(`[data-owner="${tile.index}"]`);
    if (ownerDot) {
      if (prop && prop.ownerId !== null) {
        ownerDot.classList.remove('hidden');
        ownerDot.style.background = game.players[prop.ownerId].color;
      } else {
        ownerDot.classList.add('hidden');
      }
    }

    const bldgEl = el.querySelector(`[data-bldg="${tile.index}"]`);
    if (bldgEl && prop) {
      const pop = pendingBldgPop.has(tile.index);
      if (prop.level === 5) {
        bldgEl.innerHTML = `<span class="bldg-icon${pop ? ' bldg-pop' : ''}">🏙</span>`;
      } else if (prop.level > 0) {
        let html = '';
        for (let i = 0; i < prop.level; i++) {
          const isNewest = pop && i === prop.level - 1;
          html += `<span class="bldg-icon${isNewest ? ' bldg-pop' : ''}">🏠</span>`;
        }
        bldgEl.innerHTML = html;
      } else {
        bldgEl.innerHTML = '';
      }
    }

    const pawnsEl = el.querySelector(`[data-pawns="${tile.index}"]`);
    if (pawnsEl) pawnsEl.innerHTML = '';
  }

  const cur = game.currentPlayer;
  for (const p of game.players) {
    if (p.bankrupt) continue;
    const pos = visualPositions.has(p.id) ? visualPositions.get(p.id) : p.position;
    const pawnsEl = boardEl.querySelector(`[data-pawns="${pos}"]`);
    if (!pawnsEl) continue;
    const pawn = document.createElement('div');
    const isHopping = hoppingPlayerIds.has(p.id);
    pawn.className = `pawn ${cur && p.id === cur.id ? 'active-pawn' : ''} ${isHopping ? 'pawn-hop' : ''}`;
    pawn.style.background = p.color;
    pawn.textContent = p.icon;
    pawn.title = p.name;
    pawnsEl.appendChild(pawn);
  }
}

// ===== ACTION CONSOLE =====
function renderCenterConsole() {
  const cur = game.currentPlayer;
  $('turnBadge').textContent = `Tour ${game.turnNumber}`;

  if (cur) {
    const customsNote = cur.inCustoms ? ' · 🛂 En Douane' : '';
    const botNote = cur.isBot ? ' (IA)' : '';
    const discNote = hostDisconnectedMsg ? ` · ${hostDisconnectedMsg}` : '';
    const shownMoney = displayedMoney.has(cur.id) ? displayedMoney.get(cur.id) : cur.money;
    $('activePlayerBanner').innerHTML = `
      <span class="pawn active-pawn" style="background:${cur.color};width:20px;height:20px;font-size:11px;">${cur.icon}</span>
      <span>${cur.name}${botNote} — <strong id="activeBannerMoney" style="color:#fde68a">${shownMoney} M</strong>${customsNote}${discNote}</span>
    `;
  }

  if (!isAnimating) {
    renderDie($('die1'), game.dice[0]);
    renderDie($('die2'), game.dice[1]);
  }

  const debtEl = $('debtBanner');
  if (game.phase === 'debt' && game.pendingDebt) {
    debtEl.classList.remove('hidden');
    debtEl.textContent = `Dette de ${game.pendingDebt.amount} M (${game.pendingDebt.reason}) — vends ou hypothèque des biens pour payer !`;
  } else {
    debtEl.classList.add('hidden');
  }

  const actions = $('actionArea');
  actions.innerHTML = '';

  if (game.phase === 'game_over') return;

  if (cur && cur.isBot) {
    actions.innerHTML = `<span class="muted-xs">${cur.name} réfléchit…</span>`;
  } else if (cur && isOnlineGame && !canControlPlayer(cur)) {
    actions.innerHTML = `<span class="muted-xs">En attente de ${cur.name}…</span>`;
  } else if (game.phase === 'moving') {
    const movingBtn = makeBtn('🎲 Déplacement…', 'btn-primary', () => {});
    movingBtn.disabled = true;
    actions.appendChild(movingBtn);
  } else if (game.phase === 'await_roll') {
    const rollBtn = makeBtn('🎲 Lancer les dés', 'btn-primary', performRoll);
    if (isAnimating) rollBtn.disabled = true;
    actions.appendChild(rollBtn);
    if (cur.inCustoms) {
      const payBtn = makeBtn('Payer 50 M', 'btn-secondary', () => {
        if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'pay_customs' }); return; }
        if (game.payCustomsFine()) { broadcastGameState(); renderAll(); }
      });
      payBtn.disabled = cur.money < 50 || isAnimating;
      actions.appendChild(payBtn);
      if (cur.customsPasses > 0) {
        const passBtn = makeBtn('Laissez-passer', 'btn-secondary', () => {
          if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'use_customs_pass' }); return; }
          if (game.useCustomsPass()) { broadcastGameState(); renderAll(); }
        });
        passBtn.disabled = isAnimating;
        actions.appendChild(passBtn);
      }
    }
  } else if (game.phase === 'await_buy') {
    const tile = TILES[cur.position];
    const buyBtn = makeBtn(`Acheter (${tile.price} M)`, 'btn-primary', () => {
      if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'buy' }); return; }
      if (game.buyCurrentTile()) {
        selectedTileIdx = tile.index;
        flashTilePurchase(tile.index, cur.color);
        broadcastGameState({ flashTiles: [{ tileIndex: tile.index, color: cur.color }], landedTileIdx: tile.index });
        renderAll();
      }
    });
    buyBtn.disabled = cur.money < tile.price;
    actions.appendChild(buyBtn);
    actions.appendChild(makeBtn('Passer', 'btn-secondary', () => {
      if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'decline_buy' }); return; }
      game.declineBuy();
      broadcastGameState();
      renderAll();
    }));
  } else if (game.phase === 'debt') {
    const settleBtn = makeBtn(`Payer ${game.pendingDebt.amount} M`, 'btn-primary', () => {
      if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'settle_debt' }); return; }
      if (game.settleDebt()) { broadcastGameState(); renderAll(); }
    });
    settleBtn.disabled = cur.money < game.pendingDebt.amount;
    actions.appendChild(settleBtn);
    actions.appendChild(makeBtn('Déclarer faillite', 'btn-danger', () => {
      if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'bankrupt' }); return; }
      game.declareBankruptcy();
      broadcastGameState();
      renderAll();
      scheduleBotIfNeeded();
    }));
  } else if (game.phase === 'await_end') {
    const label = game.lastRolledDouble && !cur.inCustoms ? '🎲 Relancer (Double !)' : 'Fin du tour →';
    actions.appendChild(makeBtn(label, 'btn-primary', () => {
      if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'end_turn' }); return; }
      game.endTurn();
      broadcastGameState();
      renderAll();
      scheduleBotIfNeeded();
    }));
  }

  // Logs (flux d'activité moderne en cartes sans-serif)
  const logList = $('logList');
  logList.innerHTML = game.logs
    .map(
      (l) => `
      <div class="log-entry ${l.kind}" style="--log-color:${l.playerColor || '#64748b'}">
        <span class="log-ico">${l.icon}</span>
        <span class="log-body">${l.html}</span>
      </div>`
    )
    .join('');
}

function makeBtn(text, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

// ===== PLAYERS, INSPECTOR & OWNED LIST =====
function renderSidePanel() {
  const cur = game.currentPlayer;
  const list = $('playersList');
  if (list.children.length !== game.players.length) {
    buildPlayersListDOM();
  }
  for (const p of game.players) {
    const ownedCount = game.getOwnedTiles(p.id).length;
    const card = list.querySelector(`.p-card[data-player-id="${p.id}"]`);
    if (!card) continue;
    card.classList.toggle('active', !!(cur && p.id === cur.id));
    card.classList.toggle('bankrupt', !!p.bankrupt);
    const metaEl = card.querySelector(`[data-pmeta="${p.id}"]`);
    if (metaEl) {
      metaEl.textContent = p.bankrupt
        ? 'Faillite'
        : `${ownedCount} bien${ownedCount > 1 ? 's' : ''}${p.inCustoms ? ' · Douane' : ''}${p.customsPasses > 0 ? ` · 🎫×${p.customsPasses}` : ''}`;
    }
  }
  syncAllMoneyCounters(false);

  // Mes biens (du joueur local en ligne, sinon du joueur courant)
  const ownedOwner = isOnlineGame ? game.players[myPlayerId] : cur;
  const ownedWrap = $('ownedChips');
  const owned = ownedOwner ? game.getOwnedTiles(ownedOwner.id) : [];
  $('ownedCount').textContent = String(owned.length);
  ownedWrap.innerHTML = '';
  if (owned.length === 0) {
    ownedWrap.innerHTML = `<span class="muted-xs">Aucune propriété pour le moment.</span>`;
  } else {
    for (const t of owned) {
      const prop = game.getProperty(t.index);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `owned-chip ${prop.mortgaged ? 'mortgaged' : ''}`;
      chip.style.borderLeftColor = t.country ? COUNTRIES[t.country].color : '#94a3b8';
      const b = prop.level === 5 ? ' 🏙' : prop.level > 0 ? ` 🏠${prop.level}` : '';
      chip.textContent = `${t.shortName || t.name}${b}`;
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        openTilePopover(t.index);
      });
      ownedWrap.appendChild(chip);
    }
  }

  // Bouton Négocier / Échanger
  const tradeBtn = $('openTradeBtn');
  if (tradeBtn) {
    const others = game.getActivePlayers().filter((p) => cur && p.id !== cur.id);
    tradeBtn.disabled = isAnimating || !canControlPlayer(cur) || game.phase === 'game_over' || others.length === 0;
  }

  renderInspector();
}

function closeTilePopover() {
  popoverTileIdx = null;
  const pop = $('tilePopover');
  if (pop) {
    pop.classList.add('hidden');
    pop.classList.remove('pop-open');
  }
  renderBoardState();
}

function positionTilePopover(tileIndex, explicitAnchor = null) {
  const pop = $('tilePopover');
  const anchor = explicitAnchor || boardEl.querySelector(`.tile[data-index="${tileIndex}"]`);
  if (!pop || !anchor || pop.classList.contains('hidden')) return;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const M = 12;
  const G = 12;
  const tr = anchor.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  const pw = pr.width || 296;
  const ph = pr.height || 260;

  const tcx = tr.left + tr.width / 2;
  const tcy = tr.top + tr.height / 2;

  const fits = {
    top: tr.top - G - ph >= M,
    bottom: tr.bottom + G + ph <= vh - M,
    right: tr.right + G + pw <= vw - M,
    left: tr.left - G - pw >= M,
  };

  const order = tr.top < vh * 0.35 ? ['bottom', 'right', 'left', 'top'] : ['top', 'bottom', 'right', 'left'];
  const placement = order.find((p) => fits[p]) || 'center';

  let left = 0;
  let top = 0;
  let arrowPos = '50%';
  let origin = 'center center';

  if (placement === 'top') {
    left = Math.max(M, Math.min(vw - pw - M, tcx - pw / 2));
    top = tr.top - G - ph;
    const ax = Math.max(22, Math.min(pw - 22, tcx - left));
    arrowPos = `${ax}px`;
    origin = `${ax}px bottom`;
  } else if (placement === 'bottom') {
    left = Math.max(M, Math.min(vw - pw - M, tcx - pw / 2));
    top = tr.bottom + G;
    const ax = Math.max(22, Math.min(pw - 22, tcx - left));
    arrowPos = `${ax}px`;
    origin = `${ax}px top`;
  } else if (placement === 'right') {
    left = tr.right + G;
    top = Math.max(M, Math.min(vh - ph - M, tcy - ph / 2));
    const ay = Math.max(22, Math.min(ph - 22, tcy - top));
    arrowPos = `${ay}px`;
    origin = `left ${ay}px`;
  } else if (placement === 'left') {
    left = tr.left - G - pw;
    top = Math.max(M, Math.min(vh - ph - M, tcy - ph / 2));
    const ay = Math.max(22, Math.min(ph - 22, tcy - top));
    arrowPos = `${ay}px`;
    origin = `right ${ay}px`;
  } else {
    left = Math.max(M, (vw - pw) / 2);
    top = Math.max(M, (vh - ph) / 2);
  }

  pop.classList.remove('place-top', 'place-bottom', 'place-left', 'place-right', 'place-center');
  pop.classList.add(`place-${placement}`);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  pop.style.setProperty('--arrow-pos', arrowPos);
  pop.style.setProperty('--pop-origin', origin);
}

function openTilePopover(tileIndex, anchorEl = null) {
  if (popoverTileIdx === tileIndex) {
    closeTilePopover();
    return;
  }
  selectedTileIdx = tileIndex;
  popoverTileIdx = tileIndex;
  renderBoardState();
  renderInspector();

  const pop = $('tilePopover');
  pop.classList.remove('hidden', 'pop-open');
  positionTilePopover(tileIndex, anchorEl);
  void pop.offsetWidth;
  pop.classList.add('pop-open');
}

function renderInspector() {
  if (popoverTileIdx === null) return;
  const wrap = $('tileInspector');
  const tile = TILES[popoverTileIdx];
  if (!tile || !wrap) return;

  if (!isOwnableTile(tile)) {
    wrap.innerHTML = `
      <div class="deed-head" style="background:#334155">
        <div class="deed-country">CASE SPÉCIALE</div>
        <div class="deed-title">${tile.icon || ''} ${tile.name}</div>
      </div>
      <p class="muted-text">${describeSpecialTile(tile)}</p>
    `;
    return;
  }

  const prop = game.getProperty(tile.index);
  const owner = prop.ownerId !== null ? game.players[prop.ownerId] : null;
  const headerColor = tile.type === 'city' ? COUNTRIES[tile.country].color : tile.type === 'airport' ? '#0284c7' : '#7c3aed';
  const subLabel = tile.type === 'city' ? COUNTRIES[tile.country].name : tile.type === 'airport' ? 'Aéroport International' : 'Réseau de Services';

  let tableHTML = '';
  if (tile.type === 'city') {
    const labels = ['Terrain nu', '1 résidence 🏠', '2 résidences', '3 résidences', '4 résidences', 'Gratte-ciel 🏙'];
    tableHTML = `<div class="deed-row ${prop.ownerId !== null && prop.level === 0 ? 'current' : ''}"><span>${labels[0]}</span><b>${tile.rents[0]} M</b></div>`;
    tableHTML += `<div class="deed-row"><span>Monopole complet (×2)</span><b>${tile.rents[0] * 2} M</b></div>`;
    tableHTML += tile.rents
      .slice(1)
      .map((r, i) => `<div class="deed-row ${prop.ownerId !== null && prop.level === i + 1 ? 'current' : ''}"><span>${labels[i + 1]}</span><b>${r} M</b></div>`)
      .join('');
    tableHTML += `<div class="deed-row"><span>Coût construction</span><b>${tile.buildCost} M</b></div>`;
  } else if (tile.type === 'airport') {
    tableHTML = [1, 2, 3, 4]
      .map((n) => `<div class="deed-row"><span>Avec ${n} aéroport${n > 1 ? 's' : ''}</span><b>${25 * Math.pow(2, n - 1)} M</b></div>`)
      .join('');
  } else {
    tableHTML = `
      <div class="deed-row"><span>1 réseau possédé</span><b>4× les dés</b></div>
      <div class="deed-row"><span>2 réseaux possédés</span><b>10× les dés</b></div>
    `;
  }

  wrap.innerHTML = `
    <div class="deed-head" style="background:${headerColor}">
      <div class="deed-country">${subLabel}</div>
      <div class="deed-title">${tile.name}</div>
    </div>
    <div class="deed-owner">
      Prix : <b>${tile.price} M</b> · Hypothèque : <b>${Math.floor(tile.price * 0.5)} M</b><br/>
      Propriétaire : <b>${owner ? `${owner.icon} ${owner.name}` : 'Disponible'}</b>${prop.mortgaged ? ' · <span style="color:#fca5a5">Hypothéquée</span>' : ''}
    </div>
    <div class="deed-table">${tableHTML}</div>
    <div class="deed-actions" id="deedActions"></div>
  `;

  // Actions contextuelles pour le joueur courant humain propriétaire
  const cur = game.currentPlayer;
  const deedActions = $('deedActions');
  if (canControlPlayer(cur) && prop.ownerId === cur.id && game.phase !== 'game_over') {
    if (tile.type === 'city') {
      const bBtn = makeBtn(`Construire (${tile.buildCost} M)`, 'btn-secondary', () => {
        if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'build', tileIndex: tile.index }); return; }
        if (game.buildOnTile(cur.id, tile.index)) {
          popTileBuilding(tile.index);
          broadcastGameState({ bldgPops: [tile.index] });
          renderAll();
          positionTilePopover(tile.index);
        }
      });
      bBtn.disabled = !game.canBuild(cur.id, tile.index);
      deedActions.appendChild(bBtn);

      const sBtn = makeBtn(`Vendre (+${Math.floor(tile.buildCost * 0.5)} M)`, 'btn-secondary', () => {
        if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'sell_bldg', tileIndex: tile.index }); return; }
        if (game.sellBuilding(cur.id, tile.index)) { broadcastGameState(); renderAll(); positionTilePopover(tile.index); }
      });
      sBtn.disabled = !game.canSellBuilding(cur.id, tile.index);
      deedActions.appendChild(sBtn);
    }

    const mLabel = prop.mortgaged
      ? `Lever (${Math.round(tile.price * 0.55)} M)`
      : `Hypothéquer (+${Math.floor(tile.price * 0.5)} M)`;
    const mBtn = makeBtn(mLabel, 'btn-secondary', () => {
      if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'mortgage', tileIndex: tile.index }); return; }
      if (game.toggleMortgage(cur.id, tile.index)) { broadcastGameState(); renderAll(); positionTilePopover(tile.index); }
    });
    mBtn.disabled = prop.mortgaged ? !game.canUnmortgage(cur.id, tile.index) : !game.canMortgage(cur.id, tile.index);
    deedActions.appendChild(mBtn);
  }
}

function describeSpecialTile(tile) {
  if (tile.type === 'start') return 'Encaisse +200 M chaque fois que tu passes ou t’arrêtes sur le Départ.';
  if (tile.type === 'customs') return 'Simple visite si tu passes ici. Si tu es retenu au Contrôle Douanier, fais un double, paie 50 M ou utilise un laissez-passer.';
  if (tile.type === 'freezone') return 'Zone de repos neutre — aucun frais ni bonus.';
  if (tile.type === 'go_customs') return 'Envoie immédiatement ton pion en zone de Contrôle Douanier (case 10) sans toucher les 200 M.';
  if (tile.type === 'tax') return `Prélèvement obligatoire de ${tile.amount} M versé à la banque.`;
  if (tile.type === 'news') return 'Pioche une carte « Actualité Mondiale » (gain, déplacement, taxe ou laissez-passer).';
  if (tile.type === 'unexpected') return 'Pioche une carte « Imprévu » aux effets variés.';
  return '';
}

// ===== EVENT CARD MODAL =====
function maybeShowCardModal(autoClose = false) {
  if (!game.lastCard) return;
  const { deck, card, playerName } = game.lastCard;
  game.lastCard = null;
  $('cardDeckBadge').textContent = deck === 'news' ? 'ACTUALITÉ MONDIALE' : 'IMPRÉVU';
  $('cardIcon').textContent = deck === 'news' ? '🌐' : '⚡';
  $('cardTitle').textContent = card.title;
  $('cardText').textContent = card.text;
  $('cardPlayer').textContent = `Tirée par ${playerName}`;
  const cardEl = $('cardModal').querySelector('.event-card');
  if (cardEl) {
    cardEl.classList.remove('card-flip-in');
    void cardEl.offsetWidth;
    cardEl.classList.add('card-flip-in');
  }
  $('cardModal').classList.remove('hidden');

  if (autoClose) {
    clearTimeout(cardAutoCloseTimer);
    cardAutoCloseTimer = setTimeout(() => $('cardModal').classList.add('hidden'), 1550);
  }
}

$('closeCardBtn').addEventListener('click', () => {
  clearTimeout(cardAutoCloseTimer);
  $('cardModal').classList.add('hidden');
});

// ===== DICE ROLL, STEP-BY-STEP MOVEMENT & BOT TURN FLOW =====
async function runDiceAndStepsAnimation(roll, gen) {
  const player = game.players[roll.playerId];
  if (!player) return false;

  const d1El = $('die1');
  const d2El = $('die2');
  d1El.classList.remove('die-impact', 'die-double', 'rolling-phys');
  d2El.classList.remove('die-impact', 'die-double', 'rolling-phys');
  void d1El.offsetWidth;
  d1El.classList.add('rolling-phys');
  d2El.classList.add('rolling-phys');

  const ticks = setInterval(() => {
    renderDie(d1El, 1 + Math.floor(Math.random() * 6));
    renderDie(d2El, 1 + Math.floor(Math.random() * 6));
  }, 70);

  await sleep(540);
  clearInterval(ticks);
  if (gen !== matchGen) return false;

  renderDie(d1El, roll.d1);
  renderDie(d2El, roll.d2);
  await sleep(160);
  if (gen !== matchGen) return false;

  d1El.classList.remove('rolling-phys');
  d2El.classList.remove('rolling-phys');
  void d1El.offsetWidth;
  d1El.classList.add('die-impact');
  d2El.classList.add('die-impact');
  if (roll.isDouble) triggerDoubleHalo();

  if (roll.outcome === 'move' && Array.isArray(roll.path) && roll.path.length > 0) {
    const ok = await animatePawnSteps(player, roll.path, 135, gen, !isOnlineGame || mp.role === 'host');
    if (!ok) return false;
  } else if (roll.outcome === 'go_customs') {
    spawnTrailOnTile(roll.fromPos, player.color);
    visualPositions.set(player.id, 10);
    hoppingPlayerIds.add(player.id);
    renderBoardState();
    await sleep(220);
    hoppingPlayerIds.delete(player.id);
    if (gen !== matchGen) return false;
  }
  return gen === matchGen;
}

async function animatePawnSteps(player, steps, stepMs = 135, gen, grantBonus = true) {
  let prevTile = visualPositions.has(player.id) ? visualPositions.get(player.id) : player.position;
  for (const stepTile of steps) {
    if (gen !== matchGen) return false;
    spawnTrailOnTile(prevTile, player.color);
    visualPositions.set(player.id, stepTile);
    hoppingPlayerIds.add(player.id);
    renderBoardState();

    // Bonus passage / arrêt sur la case Départ
    if (grantBonus && stepTile === 0) {
      game.grantPassStartBonus(player.id);
      syncAllMoneyCounters(false, player.id);
    }

    prevTile = stepTile;
    await sleep(stepMs);
  }
  hoppingPlayerIds.delete(player.id);
  return gen === matchGen;
}

async function animateSecondaryMove(player, sec, gen, hadCard = false) {
  await sleep(hadCard ? 360 : 200);
  if (gen !== matchGen) return false;
  if (sec.kind === 'move_rel' && sec.delta !== 0) {
    const steps = [];
    const dir = sec.delta > 0 ? 1 : -1;
    for (let i = 1; i <= Math.abs(sec.delta); i++) {
      steps.push((sec.fromPos + i * dir + 40) % 40);
    }
    return animatePawnSteps(player, steps, 135, gen, false);
  }
  if (sec.kind === 'move') {
    const steps = [];
    let p = sec.fromPos;
    let guard = 0;
    while (p !== sec.toPos && guard++ < 40) {
      p = (p + 1) % 40;
      steps.push(p);
    }
    const stepDelay = steps.length > 10 ? 55 : 95;
    let prev = visualPositions.get(player.id) ?? sec.fromPos;
    for (const s of steps) {
      if (gen !== matchGen) return false;
      spawnTrailOnTile(prev, player.color);
      visualPositions.set(player.id, s);
      hoppingPlayerIds.add(player.id);
      renderBoardState();
      prev = s;
      await sleep(stepDelay);
    }
    hoppingPlayerIds.delete(player.id);
    return gen === matchGen;
  }
  if (sec.kind === 'customs') {
    spawnTrailOnTile(sec.fromPos, player.color);
    visualPositions.set(player.id, 10);
    hoppingPlayerIds.add(player.id);
    renderBoardState();
    await sleep(220);
    hoppingPlayerIds.delete(player.id);
    return gen === matchGen;
  }
  return true;
}

async function performRoll(allowRemoteHostCall = false) {
  if (isAnimating || game.phase !== 'await_roll') return;
  const player = game.currentPlayer;
  if (!player || player.bankrupt) return;

  if (isOnlineGame && mp.role === 'client') {
    if (!canControlPlayer(player)) return;
    mp.sendAction({ type: 'roll' });
    return;
  }
  if (!allowRemoteHostCall && isOnlineGame && !player.isBot && !canControlPlayer(player)) return;

  isAnimating = true;
  const gen = matchGen;
  const roll = game.rollDicePrepared();
  if (!roll) {
    isAnimating = false;
    return;
  }

  if (isOnlineGame && mp.role === 'host') {
    mp.broadcastEvent({ type: 'roll_anim', roll });
  }

  renderCenterConsole();
  renderSidePanel();

  const animOk = await runDiceAndStepsAnimation(roll, gen);
  if (!animOk) return;

  // Mettre à jour les soldes (ex: amende douanière 3e essai)
  syncAllMoneyCounters(false);

  // Résolution de la case d'arrivée
  if (roll.outcome === 'move' && roll.path.length > 0) {
    game.completeRollMove(player.id, roll.toPos, roll.passedStart);
    landedTileIdx = roll.toPos;
    selectedTileIdx = roll.toPos;
  } else if (roll.outcome === 'go_customs') {
    landedTileIdx = 10;
    selectedTileIdx = 10;
  } else {
    landedTileIdx = player.position;
  }

  // Mouvement secondaire éventuel (carte événement ou Contrôle Douanier)
  const sec = game.lastSecondaryMove ? { ...game.lastSecondaryMove } : null;
  const cardCopy = game.lastCard ? { ...game.lastCard, card: { ...game.lastCard.card } } : null;
  if (cardCopy) maybeShowCardModal(player.isBot);

  if (sec && sec.playerId === player.id) {
    game.lastSecondaryMove = null;
    const secOk = await animateSecondaryMove(player, sec, gen, !!cardCopy);
    if (!secOk) return;
    landedTileIdx = player.position;
    selectedTileIdx = player.position;
  }

  for (const pl of game.players) {
    visualPositions.set(pl.id, pl.position);
  }
  isAnimating = false;

  if (isOnlineGame && mp.role === 'host') {
    mp.broadcastEvent({
      type: 'roll_done',
      playerId: player.id,
      snapshot: game.serializeState(),
      secondaryMove: sec,
      card: cardCopy,
      landedTileIdx,
    });
  }

  renderAll();
  if (player && player.isBot) scheduleBotIfNeeded(850);
}

function handleRemoteClientAction(peerId, action) {
  const senderId = peerToPlayerId.get(peerId);
  if (senderId === undefined) return;
  const cur = game.currentPlayer;

  if (action.type === 'respond_trade') {
    if (!pendingOnlineOffer || pendingOnlineOffer.toId !== senderId) return;
    const offer = pendingOnlineOffer;
    pendingOnlineOffer = null;
    if (action.accepted) {
      const from = game.players[offer.fromId];
      const to = game.players[offer.toId];
      if (game.executeTrade(offer)) {
        const flashTiles = [
          ...offer.offerTiles.map((idx) => ({ tileIndex: idx, color: to.color })),
          ...offer.askTiles.map((idx) => ({ tileIndex: idx, color: from.color })),
        ];
        for (const f of flashTiles) flashTilePurchase(f.tileIndex, f.color);
        broadcastGameState({ flashTiles });
      }
    } else {
      game.logTradeRefused(offer.fromId, offer.toId);
      broadcastGameState();
    }
    renderAll();
    return;
  }

  if (!cur || cur.id !== senderId || isAnimating) return;

  if (action.type === 'roll') {
    performRoll(true);
  } else if (action.type === 'pay_customs') {
    if (game.payCustomsFine()) { broadcastGameState(); renderAll(); }
  } else if (action.type === 'use_customs_pass') {
    if (game.useCustomsPass()) { broadcastGameState(); renderAll(); }
  } else if (action.type === 'buy') {
    const tile = TILES[cur.position];
    if (game.buyCurrentTile()) {
      selectedTileIdx = tile.index;
      flashTilePurchase(tile.index, cur.color);
      broadcastGameState({ flashTiles: [{ tileIndex: tile.index, color: cur.color }], landedTileIdx: tile.index });
      renderAll();
    }
  } else if (action.type === 'decline_buy') {
    if (game.declineBuy()) { broadcastGameState(); renderAll(); }
  } else if (action.type === 'build') {
    if (game.buildOnTile(cur.id, action.tileIndex)) {
      popTileBuilding(action.tileIndex);
      broadcastGameState({ bldgPops: [action.tileIndex] });
      renderAll();
    }
  } else if (action.type === 'sell_bldg') {
    if (game.sellBuilding(cur.id, action.tileIndex)) { broadcastGameState(); renderAll(); }
  } else if (action.type === 'mortgage') {
    if (game.toggleMortgage(cur.id, action.tileIndex)) { broadcastGameState(); renderAll(); }
  } else if (action.type === 'settle_debt') {
    if (game.settleDebt()) { broadcastGameState(); renderAll(); }
  } else if (action.type === 'bankrupt') {
    if (game.declareBankruptcy()) { broadcastGameState(); renderAll(); scheduleBotIfNeeded(); }
  } else if (action.type === 'end_turn') {
    if (game.endTurn()) { broadcastGameState(); renderAll(); scheduleBotIfNeeded(); }
  } else if (action.type === 'submit_trade' && action.offer) {
    const offer = { ...action.offer, fromId: senderId };
    if (!game.validateTrade(offer)) {
      mp.sendToPeer(peerId, { type: 'trade_feedback', reason: 'Offre invalide ou bien indisponible.' });
      return;
    }
    const target = game.players[offer.toId];
    if (!target) return;
    mp.sendToPeer(peerId, { type: 'trade_closed' });
    if (target.id === myPlayerId) {
      pendingOnlineOffer = offer;
      pendingHumanOffer = offer;
      showTradeConfirmModal(offer);
    } else {
      const targetPeer = playerIdToPeer.get(target.id);
      if (targetPeer) {
        pendingOnlineOffer = offer;
        mp.sendToPeer(targetPeer, { type: 'trade_offer', offer });
      }
    }
  }
}

function scheduleBotIfNeeded(delay = 650) {
  clearTimeout(botTimer);
  if (game.phase === 'game_over' || isAnimating) return;
  if (isOnlineGame && mp.role !== 'host') return;
  const cur = game.currentPlayer;
  if (!cur || !cur.isBot || cur.bankrupt) return;

  botTimer = setTimeout(() => {
    if (game.phase === 'game_over' || isAnimating) return;
    if (game.phase === 'await_roll') {
      if (cur.inCustoms && cur.customsPasses > 0) {
        game.useCustomsPass();
        broadcastGameState();
      } else if (cur.inCustoms && cur.money >= 260) {
        game.payCustomsFine();
        broadcastGameState();
      }
      performRoll(true);
      return;
    }
    if (game.phase === 'await_buy') {
      const tile = TILES[cur.position];
      // Stratégie IA : acheter si trésorerie suffisante avec marge de sécurité
      const reserve = tile.type === 'airport' ? 90 : 120;
      const fx = {};
      if (cur.money - tile.price >= reserve || (tile.price <= 160 && cur.money >= tile.price)) {
        if (game.buyCurrentTile()) {
          flashTilePurchase(tile.index, cur.color);
          fx.flashTiles = [{ tileIndex: tile.index, color: cur.color }];
        }
      } else {
        game.declineBuy();
      }
      broadcastGameState(fx);
      renderAll();
      scheduleBotIfNeeded(550);
      return;
    }
    if (game.phase === 'await_end') {
      const builtTiles = game.botManagePortfolio(cur);
      for (const idx of builtTiles || []) {
        popTileBuilding(idx);
      }
      game.endTurn();
      broadcastGameState(builtTiles && builtTiles.length ? { bldgPops: builtTiles } : null);
      renderAll();
      scheduleBotIfNeeded(650);
    }
  }, delay);
}

// ===== NÉGOCIATION & ÉCHANGES =====
function openTradeModal() {
  const cur = game.currentPlayer;
  if (!cur || cur.isBot || game.phase === 'game_over') return;
  const others = game.getActivePlayers().filter((p) => p.id !== cur.id);
  if (others.length === 0) return;
  closeTilePopover();

  tradeState = {
    fromId: cur.id,
    toId: others[0].id,
    offerTiles: [],
    askTiles: [],
    offerMoney: 0,
    askMoney: 0,
  };

  $('tradeFromName').textContent = `${cur.icon} ${cur.name} (${cur.money} M)`;
  const targetSel = $('tradeTargetSelect');
  targetSel.innerHTML = others
    .map((p) => `<option value="${p.id}">${p.icon} ${p.name}${p.isBot ? ' (IA)' : ''} (${p.money} M)</option>`)
    .join('');

  $('tradeFeedback').classList.add('hidden');
  $('tradeFeedback').textContent = '';
  syncTradeControls();
  renderTradeLists();
  $('tradeModal').classList.remove('hidden');
}

function syncTradeControls() {
  const from = game.players[tradeState.fromId];
  const to = game.players[tradeState.toId];
  if (!from || !to) return;

  tradeState.offerMoney = Math.max(0, Math.min(from.money, Math.floor(tradeState.offerMoney || 0)));
  tradeState.askMoney = Math.max(0, Math.min(to.money, Math.floor(tradeState.askMoney || 0)));

  $('tradeOfferMoneyRange').max = String(from.money);
  $('tradeOfferMoneyRange').value = String(tradeState.offerMoney);
  $('tradeOfferMoneyNum').max = String(from.money);
  $('tradeOfferMoneyNum').value = String(tradeState.offerMoney);

  $('tradeAskMoneyRange').max = String(to.money);
  $('tradeAskMoneyRange').value = String(tradeState.askMoney);
  $('tradeAskMoneyNum').max = String(to.money);
  $('tradeAskMoneyNum').value = String(tradeState.askMoney);

  $('tradeOfferTotal').textContent = `${tradeState.offerTiles.length} bien${tradeState.offerTiles.length > 1 ? 's' : ''} · ${tradeState.offerMoney} M`;
  $('tradeAskTotal').textContent = `${tradeState.askTiles.length} bien${tradeState.askTiles.length > 1 ? 's' : ''} · ${tradeState.askMoney} M`;

  const hasContent =
    tradeState.offerTiles.length > 0 ||
    tradeState.askTiles.length > 0 ||
    tradeState.offerMoney > 0 ||
    tradeState.askMoney > 0;
  $('submitTradeBtn').disabled = !hasContent;
}

function renderTradeTileColumn(wrapId, playerId, selectedArr) {
  const wrap = $(wrapId);
  const tiles = game.getTradableTiles(playerId);
  wrap.innerHTML = '';
  if (tiles.length === 0) {
    wrap.innerHTML = `<span class="muted-xs">Aucun bien échangeable.</span>`;
    return;
  }
  for (const t of tiles) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `trade-tile-chip ${selectedArr.includes(t.index) ? 'selected' : ''}`;
    btn.style.borderLeftColor = t.country ? COUNTRIES[t.country].color : t.type === 'airport' ? '#0284c7' : '#7c3aed';
    btn.textContent = `${t.shortName || t.name} (${t.price} M)`;
    btn.addEventListener('click', () => {
      const i = selectedArr.indexOf(t.index);
      if (i === -1) selectedArr.push(t.index);
      else selectedArr.splice(i, 1);
      btn.classList.toggle('selected');
      syncTradeControls();
    });
    wrap.appendChild(btn);
  }
}

function renderTradeLists() {
  renderTradeTileColumn('tradeOfferTiles', tradeState.fromId, tradeState.offerTiles);
  renderTradeTileColumn('tradeAskTiles', tradeState.toId, tradeState.askTiles);
}

function closeTradeModal() {
  $('tradeModal').classList.add('hidden');
}

function describeOfferList(tileIds, money) {
  const parts = tileIds.map((idx) => `${TILES[idx].name} (${TILES[idx].price} M)`);
  if (money > 0) parts.push(`${money} M`);
  return parts.length ? parts.join('<br/>') : '<span class="muted-xs">Rien</span>';
}

$('openTradeBtn').addEventListener('click', openTradeModal);
$('closeTradeXBtn').addEventListener('click', closeTradeModal);
$('cancelTradeBtn').addEventListener('click', closeTradeModal);

$('tradeTargetSelect').addEventListener('change', (e) => {
  tradeState.toId = Number(e.target.value);
  tradeState.askTiles = [];
  tradeState.askMoney = 0;
  $('tradeFeedback').classList.add('hidden');
  syncTradeControls();
  renderTradeLists();
});

const bindMoneyPair = (rangeId, numId, key) => {
  $(rangeId).addEventListener('input', (e) => {
    tradeState[key] = Number(e.target.value) || 0;
    syncTradeControls();
  });
  $(numId).addEventListener('input', (e) => {
    tradeState[key] = Number(e.target.value) || 0;
    syncTradeControls();
  });
};
bindMoneyPair('tradeOfferMoneyRange', 'tradeOfferMoneyNum', 'offerMoney');
bindMoneyPair('tradeAskMoneyRange', 'tradeAskMoneyNum', 'askMoney');

function showTradeConfirmModal(offer) {
  const from = game.players[offer.fromId];
  const target = game.players[offer.toId];
  if (!from || !target) return;
  $('confirmTradeTitle').textContent = `${target.icon} ${target.name}, acceptes-tu l'offre de ${from.name} ?`;
  $('confirmTradeSummary').innerHTML = `
    <div class="confirm-col">
      <strong>${from.name.toUpperCase()} DONNE</strong>
      ${describeOfferList(offer.offerTiles, offer.offerMoney)}
    </div>
    <div class="confirm-col">
      <strong>${target.name.toUpperCase()} DONNE</strong>
      ${describeOfferList(offer.askTiles, offer.askMoney)}
    </div>
  `;
  $('tradeConfirmModal').classList.remove('hidden');
}

$('submitTradeBtn').addEventListener('click', () => {
  const offer = {
    fromId: tradeState.fromId,
    toId: tradeState.toId,
    offerTiles: [...tradeState.offerTiles],
    askTiles: [...tradeState.askTiles],
    offerMoney: tradeState.offerMoney,
    askMoney: tradeState.askMoney,
  };
  const target = game.players[offer.toId];
  const from = game.players[offer.fromId];
  if (!target || !from) return;

  if (isOnlineGame && mp.role === 'client') {
    mp.sendAction({ type: 'submit_trade', offer });
    return;
  }

  if (target.isBot) {
    const res = game.evaluateBotTrade(offer);
    if (res.accepted) {
      game.executeTrade(offer);
      const flashTiles = [
        ...offer.offerTiles.map((idx) => ({ tileIndex: idx, color: target.color })),
        ...offer.askTiles.map((idx) => ({ tileIndex: idx, color: from.color })),
      ];
      for (const f of flashTiles) flashTilePurchase(f.tileIndex, f.color);
      if (isOnlineGame) broadcastGameState({ flashTiles });
      closeTradeModal();
      renderAll();
    } else {
      game.logTradeRefused(offer.fromId, offer.toId, res.reason);
      if (isOnlineGame) broadcastGameState();
      $('tradeFeedback').textContent = res.reason;
      $('tradeFeedback').classList.remove('hidden');
      renderCenterConsole();
    }
    return;
  }

  if (isOnlineGame && mp.role === 'host') {
    const targetPeer = playerIdToPeer.get(target.id);
    if (targetPeer) {
      pendingOnlineOffer = offer;
      mp.sendToPeer(targetPeer, { type: 'trade_offer', offer });
      closeTradeModal();
      return;
    }
  }

  // Joueur humain local -> afficher la modale Accepter / Refuser
  pendingHumanOffer = offer;
  closeTradeModal();
  showTradeConfirmModal(offer);
});

$('acceptTradeBtn').addEventListener('click', () => {
  if (isOnlineGame && mp.role === 'client') {
    mp.sendAction({ type: 'respond_trade', accepted: true });
    pendingHumanOffer = null;
    $('tradeConfirmModal').classList.add('hidden');
    return;
  }
  const offer = pendingOnlineOffer || pendingHumanOffer;
  if (offer) {
    const from = game.players[offer.fromId];
    const to = game.players[offer.toId];
    if (game.executeTrade(offer)) {
      const flashTiles = [
        ...(to ? offer.offerTiles.map((idx) => ({ tileIndex: idx, color: to.color })) : []),
        ...(from ? offer.askTiles.map((idx) => ({ tileIndex: idx, color: from.color })) : []),
      ];
      for (const f of flashTiles) flashTilePurchase(f.tileIndex, f.color);
      if (isOnlineGame) broadcastGameState({ flashTiles });
    }
    pendingOnlineOffer = null;
    pendingHumanOffer = null;
  }
  $('tradeConfirmModal').classList.add('hidden');
  renderAll();
});

$('refuseTradeBtn').addEventListener('click', () => {
  if (isOnlineGame && mp.role === 'client') {
    mp.sendAction({ type: 'respond_trade', accepted: false });
    pendingHumanOffer = null;
    $('tradeConfirmModal').classList.add('hidden');
    return;
  }
  const offer = pendingOnlineOffer || pendingHumanOffer;
  if (offer) {
    game.logTradeRefused(offer.fromId, offer.toId);
    if (isOnlineGame) broadcastGameState();
    pendingOnlineOffer = null;
    pendingHumanOffer = null;
  }
  $('tradeConfirmModal').classList.add('hidden');
  renderAll();
});

// ===== END SCREEN =====
function checkGameOver() {
  if (game.phase !== 'game_over') return;
  clearTimeout(botTimer);
  const winner = game.players[game.winnerId];
  $('winnerTitle').textContent = winner ? `${winner.icon} ${winner.name} GAGNE !` : 'FIN DE PARTIE';
  $('winnerSubtitle').textContent = 'Tous les autres empires sont en faillite.';

  const ranked = [...game.players].sort((a, b) => {
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    return game.getNetWorth(b.id) - game.getNetWorth(a.id);
  });
  $('finalRanking').innerHTML = ranked
    .map((p, i) => `
      <div class="rank-row">
        <span>#${i + 1} ${p.icon} ${p.name}</span>
        <span style="color:#fde68a">${p.bankrupt ? 'Faillite' : `${game.getNetWorth(p.id)} M`}</span>
      </div>`)
    .join('');
  const replayBtn = $('replayBtn');
  if (isOnlineGame && mp.role === 'client') {
    replayBtn.disabled = true;
    replayBtn.textContent = "En attente de l'hôte…";
  } else {
    replayBtn.disabled = false;
    replayBtn.textContent = 'REJOUER';
  }
  $('endOverlay').classList.remove('hidden');
}

function renderAll() {
  renderBoardState();
  renderCenterConsole();
  renderSidePanel();
  checkGameOver();
}

// ===== RÈGLES & TUTORIEL INTERACTIF =====
const rulesModal = $('rulesModal');
const openRules = () => rulesModal.classList.remove('hidden');
const closeRules = () => rulesModal.classList.add('hidden');
$('setupRulesBtn').addEventListener('click', openRules);
$('inGameRulesBtn').addEventListener('click', openRules);
$('closeRulesBtn').addEventListener('click', closeRules);
$('closeRulesXBtn').addEventListener('click', closeRules);

const TUT_STEPS = [
  {
    selector: '#actionArea',
    title: '1. Lancer les dés',
    text: 'Clique sur « Lancer les dés » pour avancer sur le plateau. Un double te permet de rejouer ; 3 doubles consécutifs envoient en Contrôle Douanier.',
  },
  {
    selector: '#actionArea',
    title: '2. Acheter une ville ou passer',
    text: 'Lorsque tu arrives sur une propriété libre, le bouton « Acheter » apparaît ici. Posséder toutes les villes d’un pays double le loyer nu et débloque la construction.',
  },
  {
    selector: '.tile[data-index="34"]',
    title: '3. Inspecter une case du plateau',
    text: 'Clique sur n’importe quelle case (comme Paris) pour afficher sa fiche de propriété, ses loyers, construire des résidences ou hypothéquer.',
  },
  {
    selector: '#openTradeBtn',
    title: '4. Négocier / Échanger',
    text: 'Ouvre le panneau d’échange à tout moment pendant ton tour pour proposer de l’argent, des villes ou les deux à un joueur humain ou un bot IA.',
  },
  {
    selector: '#actionArea',
    title: '5. Terminer le tour',
    text: 'Une fois tes actions terminées, clique sur « Fin du tour » pour passer la main au joueur suivant.',
  },
];

let tutIdx = -1;
let tutFromLobby = false;
const tutLayer = $('tutorialLayer');
const tutHighlight = $('tutHighlight');
const tutTooltip = $('tutTooltip');

function startTutorialDemoMatch() {
  cancelAllAnimations();
  hostDisconnectedMsg = '';
  pendingOnlineOffer = null;
  pendingHumanOffer = null;
  remoteRollPromise = null;
  isOnlineGame = false;
  myPlayerId = 0;
  $('cardModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('tradeModal').classList.add('hidden');
  $('tradeConfirmModal').classList.add('hidden');
  popoverTileIdx = null;
  $('tilePopover').classList.add('hidden');
  $('tilePopover').classList.remove('pop-open');

  const configs = PLAYER_PRESETS.slice(0, 4).map((preset, i) => ({
    name: i === 0 ? preset.defaultName : preset.botName,
    color: preset.color,
    icon: preset.icon,
    isBot: i > 0,
  }));
  game.startGame({ playerConfigs: configs });
  visualPositions.clear();
  lastKnownMoney.clear();
  displayedMoney.clear();
  for (const p of game.players) visualPositions.set(p.id, p.position);
  selectedTileIdx = 1;
  landedTileIdx = null;
  buildPlayersListDOM();
  syncAllMoneyCounters(true);
  $('setupOverlay').classList.add('hidden');
  $('gameLayout').classList.remove('hidden');
  renderAll();
}

function positionTutorialStep() {
  if (tutIdx < 0 || tutIdx >= TUT_STEPS.length) return;
  const step = TUT_STEPS[tutIdx];
  const target = document.querySelector(step.selector);
  if (!target) return;

  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = target.getBoundingClientRect();
  const pad = 6;
  tutHighlight.style.top = `${Math.max(4, r.top - pad)}px`;
  tutHighlight.style.left = `${Math.max(4, r.left - pad)}px`;
  tutHighlight.style.width = `${Math.min(window.innerWidth - 8, r.width + pad * 2)}px`;
  tutHighlight.style.height = `${Math.min(window.innerHeight - 8, r.height + pad * 2)}px`;

  $('tutStepCount').textContent = `Étape ${tutIdx + 1} / ${TUT_STEPS.length}`;
  $('tutTitle').textContent = step.title;
  $('tutText').textContent = step.text;
  $('tutNextBtn').textContent = tutIdx === TUT_STEPS.length - 1 ? 'Terminer' : 'Suivant';

  const tipW = Math.min(320, window.innerWidth * 0.9);
  const tipH = 165;
  let top = r.bottom + 14;
  if (top + tipH > window.innerHeight - 12) {
    top = Math.max(12, r.top - tipH - 14);
  }
  let left = Math.min(window.innerWidth - tipW - 12, Math.max(12, r.left));
  tutTooltip.style.top = `${top}px`;
  tutTooltip.style.left = `${left}px`;
}

function startTutorial() {
  closeRules();
  tutFromLobby = $('gameLayout').classList.contains('hidden');
  if (tutFromLobby) {
    startTutorialDemoMatch();
  }
  tutIdx = 0;
  tutLayer.classList.remove('hidden');
  setTimeout(positionTutorialStep, 60);
}

function closeTutorial() {
  tutIdx = -1;
  tutLayer.classList.add('hidden');
  if (tutFromLobby) {
    tutFromLobby = false;
    returnToSetup();
  }
}

$('setupTutBtn').addEventListener('click', startTutorial);
$('inGameTutBtn').addEventListener('click', startTutorial);
$('tutCloseBtn').addEventListener('click', closeTutorial);
$('tutNextBtn').addEventListener('click', () => {
  if (tutIdx >= TUT_STEPS.length - 1) closeTutorial();
  else {
    tutIdx++;
    positionTutorialStep();
  }
});
$('closePopoverBtn').addEventListener('click', closeTilePopover);
document.addEventListener('click', (e) => {
  if (popoverTileIdx === null) return;
  const pop = $('tilePopover');
  if (pop && pop.contains(e.target)) return;
  if (e.target.closest('.tile') || e.target.closest('.owned-chip')) return;
  closeTilePopover();
});

window.addEventListener('resize', () => {
  if (tutIdx >= 0) positionTutorialStep();
  if (popoverTileIdx !== null) positionTilePopover(popoverTileIdx);
});
window.addEventListener('scroll', () => {
  if (tutIdx >= 0) positionTutorialStep();
  if (popoverTileIdx !== null) positionTilePopover(popoverTileIdx);
}, { passive: true });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (popoverTileIdx !== null) closeTilePopover();
    else if (tutIdx >= 0) closeTutorial();
    else closeRules();
  }
});

// Init
buildBoardDOM();
renderPlayerInputs();
renderDie($('die1'), 3);
renderDie($('die2'), 5);
modeSlider.refresh(false);
countSlider.refresh(false);

const urlRoom = sanitizeRoomCode(new URLSearchParams(window.location.search).get('room'));
if (urlRoom.length >= 3) {
  setSetupMode('online', false);
  $('joinCodeInput').value = urlRoom;
  attemptJoinRoom(urlRoom);
}

import { getCardTier } from './deck.js';
import { SkyjoGame, PLAYER_PRESETS } from './game.js?v=2';
import { RoomMultiplayer, sanitizeRoomCode } from './multiplayer.js?v=1';

const $ = (id) => document.getElementById(id);

const game = new SkyjoGame();

let setupMode = 'solo';
let setupCount = 4;
let botTimer = null;

// État multijoueur en ligne (PeerJS P2P)
let isOnlineGame = false;
let myPlayerId = 0;
let peerToPlayerId = new Map();
let hostDisconnectedMsg = '';

// ===== SETUP UI & ONLINE LOBBY =====
const PSEUDO_KEY = 'skyj_pseudo';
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

function broadcastSkyjoState() {
  if (!isOnlineGame || mp.role !== 'host') return;
  mp.broadcastState((peerId) => {
    const pid = peerToPlayerId.get(peerId) ?? -1;
    return game.serializeForPlayer(pid);
  });
}

const mp = new RoomMultiplayer({
  onLobbyUpdate: (info) => renderLobbyUI(info),
  onStatus: (msg) => { $('onlineStatus').textContent = msg; },
  onError: (msg) => {
    showJoinFeedback(msg, false);
    $('onlineStatus').textContent = msg;
  },
  onStartMatch: ({ playerId, snapshot }) => {
    clearTimeout(botTimer);
    isOnlineGame = true;
    hostDisconnectedMsg = '';
    myPlayerId = Number(playerId) || 0;
    $('setupOverlay').classList.add('hidden');
    $('roundModal').classList.add('hidden');
    $('endOverlay').classList.add('hidden');
    $('gameLayout').classList.remove('hidden');
    game.applySnapshot(snapshot);
    renderAll();
  },
  onState: (snapshot) => {
    if (!isOnlineGame || mp.role !== 'client') return;
    game.applySnapshot(snapshot);
    if (game.phase !== 'round_over') $('roundModal').classList.add('hidden');
    if (game.phase !== 'game_over') $('endOverlay').classList.add('hidden');
    renderAll();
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
    if (!p) return;
    p.isBot = true;
    game.log({
      icon: '🔌',
      playerId: p.id,
      kind: 'alert',
      html: `<b>${p.name}</b> s'est déconnecté — repris par l'IA.`,
    });
    broadcastSkyjoState();
    renderAll();
    scheduleBotIfNeeded(700);
  },
  onHostDisconnected: (msg) => {
    hostDisconnectedMsg = msg || 'Connexion avec l’hôte perdue.';
    game.log({ icon: '🔌', playerId: null, kind: 'alert', html: hostDisconnectedMsg });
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
      <input type="text" maxlength="14" value="${isBot ? preset.botName : preset.defaultName}" />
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
  clearTimeout(botTimer);
  hostDisconnectedMsg = '';

  if (setupMode === 'online' || isOnlineGame) {
    if (mp.role !== 'host' || mp.lobbyPlayers.length < 2) return;
    isOnlineGame = true;
    myPlayerId = 0;
    peerToPlayerId.clear();

    const configs = mp.lobbyPlayers.slice(0, 4).map((lp, i) => {
      const preset = PLAYER_PRESETS[i];
      peerToPlayerId.set(lp.id, i);
      return {
        name: lp.name || preset.defaultName,
        color: preset.color,
        icon: preset.icon,
        isBot: false,
      };
    });

    $('setupOverlay').classList.add('hidden');
    $('roundModal').classList.add('hidden');
    $('endOverlay').classList.add('hidden');
    $('gameLayout').classList.remove('hidden');

    game.startMatch({ mode: 'online', playerConfigs: configs });
    mp.broadcastStart((peerId) => {
      const pid = peerToPlayerId.get(peerId) ?? 1;
      return { playerId: pid, snapshot: game.serializeForPlayer(pid) };
    });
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
  $('setupOverlay').classList.add('hidden');
  $('roundModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('gameLayout').classList.remove('hidden');

  game.startMatch({ mode: setupMode, playerConfigs: configs });
  renderAll();
  scheduleBotIfNeeded();
}

function returnToSetup() {
  clearTimeout(botTimer);
  hostDisconnectedMsg = '';
  $('roundModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('gameLayout').classList.add('hidden');
  $('setupOverlay').classList.remove('hidden');

  if (isOnlineGame) {
    isOnlineGame = false;
    peerToPlayerId.clear();
    mp.setMatchStarted(false);
    mp.cleanup();
    if (setupMode === 'online') mp.createRoom({ name: getOnlinePseudo() });
    updateStartButtonState();
  }
}

$('startBtn').addEventListener('click', startNewMatch);
$('replayBtn').addEventListener('click', startNewMatch);
$('menuBtn').addEventListener('click', returnToSetup);
$('endMenuBtn').addEventListener('click', returnToSetup);

$('nextRoundBtn').addEventListener('click', () => {
  if (isOnlineGame && mp.role === 'client') return;
  $('roundModal').classList.add('hidden');
  game.startRound();
  broadcastSkyjoState();
  renderAll();
  scheduleBotIfNeeded();
});

function isMyTurnNow() {
  const cur = game.currentPlayer;
  if (!cur || cur.isBot) return false;
  if (isOnlineGame) return cur.id === myPlayerId;
  return true;
}

function handleRemoteClientAction(peerId, action) {
  const senderId = peerToPlayerId.get(peerId);
  if (senderId === undefined) return;
  const cur = game.currentPlayer;
  if (!cur || cur.id !== senderId) return;

  let changed = false;
  if (action.type === 'flip_initial') {
    changed = game.flipInitialCard(senderId, action.slotIndex);
  } else if (action.type === 'draw_deck') {
    changed = game.drawFromDeck();
  } else if (action.type === 'take_discard') {
    changed = game.takeFromDiscard();
  } else if (action.type === 'swap_slot') {
    changed = game.swapDrawnWithSlot(action.slotIndex);
  } else if (action.type === 'discard_drawn') {
    changed = game.discardDrawnCard();
  } else if (action.type === 'flip_hidden') {
    changed = game.flipHiddenSlot(action.slotIndex);
  }

  if (changed) {
    broadcastSkyjoState();
    renderAll();
    scheduleBotIfNeeded();
  }
}

// ===== CENTER PILE ACTIONS =====
$('deckBtn').addEventListener('click', () => {
  if (!isMyTurnNow() || game.phase !== 'choose_source') return;
  if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'draw_deck' }); return; }
  if (game.drawFromDeck()) { broadcastSkyjoState(); renderAll(); }
});

$('discardBtn').addEventListener('click', () => {
  if (!isMyTurnNow() || game.phase !== 'choose_source') return;
  if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'take_discard' }); return; }
  if (game.takeFromDiscard()) { broadcastSkyjoState(); renderAll(); }
});

$('discardDrawnBtn').addEventListener('click', () => {
  if (!isMyTurnNow() || game.phase !== 'drawn_decision') return;
  if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'discard_drawn' }); return; }
  if (game.discardDrawnCard()) {
    broadcastSkyjoState();
    renderAll();
    scheduleBotIfNeeded();
  }
});

// ===== RENDERING HELPERS =====
function applyCardFaceStyle(el, value) {
  const tier = getCardTier(value);
  el.style.background = tier.bg;
  el.style.borderColor = tier.border;
  el.style.color = tier.text;
}

function getTurnPromptText() {
  const cur = game.currentPlayer;
  if (!cur) return '';
  if (hostDisconnectedMsg) return hostDisconnectedMsg;
  if (game.phase === 'round_over') return `Manche ${game.roundNumber} terminée !`;
  if (game.phase === 'game_over') return 'Partie terminée !';
  if (cur.isBot) return `${cur.name} (IA) réfléchit…`;
  if (isOnlineGame && cur.id !== myPlayerId) return `En attente de ${cur.name}…`;

  if (game.phase === 'initial_flip') {
    const left = 2 - cur.initialFlips;
    return `${cur.name} : retourne ${left} carte${left > 1 ? 's' : ''} de ta grille`;
  }
  if (game.phase === 'choose_source') {
    return `${cur.name} : clique sur la Pioche ou la Défausse`;
  }
  if (game.phase === 'must_swap_discard') {
    return `${cur.name} : échange la carte (${game.drawnCard?.value ?? '?'}) avec une case de ta grille`;
  }
  if (game.phase === 'drawn_decision') {
    return `${cur.name} : échange (${game.drawnCard?.value ?? '?'}) dans ta grille ou défausse-la`;
  }
  if (game.phase === 'must_flip_hidden') {
    return `${cur.name} : retourne obligatoirement une carte cachée`;
  }
  return '';
}

function renderStatusBar() {
  $('roundBadge').textContent = `Manche ${game.roundNumber}`;
  $('turnPrompt').textContent = getTurnPromptText();
  $('finalTurnBadge').classList.toggle('hidden', game.roundEnderId === null || game.phase === 'round_over' || game.phase === 'game_over');
}

function renderCenterTable() {
  const canChoose = isMyTurnNow() && game.phase === 'choose_source';

  const deckBtn = $('deckBtn');
  deckBtn.disabled = !canChoose;
  deckBtn.classList.toggle('pulse-target', canChoose);
  $('deckCount').textContent = String(game.deck.drawCount);

  const discardBtn = $('discardBtn');
  const topDiscard = game.deck.peekDiscard();
  discardBtn.disabled = !canChoose || !topDiscard;
  discardBtn.classList.toggle('pulse-target', canChoose && !!topDiscard);
  if (topDiscard) {
    discardBtn.textContent = String(topDiscard.value);
    applyCardFaceStyle(discardBtn, topDiscard.value);
  } else {
    discardBtn.textContent = '—';
    discardBtn.style.background = '';
    discardBtn.style.color = '';
  }

  const holdingSlot = $('holdingSlot');
  const discardDrawnBtn = $('discardDrawnBtn');
  if (game.drawnCard) {
    holdingSlot.classList.remove('empty');
    if (game.drawnCard.hidden || game.drawnCard.value === null) {
      holdingSlot.innerHTML = `<div class="holding-card deck-back">?</div>`;
    } else {
      holdingSlot.innerHTML = `<div class="holding-card" id="heldCard">${game.drawnCard.value}</div>`;
      applyCardFaceStyle($('heldCard'), game.drawnCard.value);
    }
  } else {
    holdingSlot.classList.add('empty');
    holdingSlot.innerHTML = `<span class="holding-hint">${game.phase === 'must_flip_hidden' ? 'Retourne une carte cachée' : 'Pioche ou prends la défausse'}</span>`;
  }

  const showDiscardBtn = isMyTurnNow() && game.phase === 'drawn_decision';
  discardDrawnBtn.classList.toggle('hidden', !showDiscardBtn);
}

function renderOpponents() {
  const cur = game.currentPlayer;
  const mainPlayer = isOnlineGame
    ? game.players[myPlayerId]
    : (game.mode === 'solo' ? game.players[0] : (cur || game.players[0]));
  const opps = game.players.filter((p) => !mainPlayer || p.id !== mainPlayer.id);
  const row = $('opponentsRow');
  row.innerHTML = '';

  for (const p of opps) {
    const card = document.createElement('div');
    card.className = `opp-card ${cur && p.id === cur.id ? 'active' : ''}`;
    const gridHTML = p.grid
      .map((c) => {
        if (c.cleared) return `<div class="mini-card cleared"></div>`;
        if (!c.revealed || c.value === null) return `<div class="mini-card back">?</div>`;
        const t = getCardTier(c.value);
        return `<div class="mini-card" style="background:${t.bg};border-color:${t.border};color:${t.text}">${c.value}</div>`;
      })
      .join('');
    card.innerHTML = `
      <div class="opp-head">
        <span>${p.icon} ${p.name}${p.isBot ? ' · IA' : ''}</span>
        <span class="opp-score">Vis. ${game.getVisibleScore(p.id)}</span>
      </div>
      <div class="mini-grid">${gridHTML}</div>
    `;
    row.appendChild(card);
  }
}

function renderActiveBoard() {
  const cur = game.currentPlayer;
  const mainPlayer = isOnlineGame
    ? game.players[myPlayerId]
    : (game.mode === 'solo' ? game.players[0] : (cur || game.players[0]));
  if (!mainPlayer) return;

  const isHumansTurn = isOnlineGame
    ? !!(cur && !cur.isBot && cur.id === myPlayerId && cur.id === mainPlayer.id)
    : !!(cur && !cur.isBot && cur.id === mainPlayer.id);
  $('activePlayerTitle').innerHTML = `<span>${mainPlayer.icon}</span><span>${mainPlayer.name}</span>`;
  $('activeVisibleScore').textContent = `Visible : ${game.getVisibleScore(mainPlayer.id)}`;

  const grid = $('activeBoard');
  grid.innerHTML = '';

  mainPlayer.grid.forEach((c, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';

    const canInitFlip = isHumansTurn && game.phase === 'initial_flip' && !c.cleared && !c.revealed;
    const canSwap = isHumansTurn && (game.phase === 'must_swap_discard' || game.phase === 'drawn_decision') && !c.cleared;
    const canFlipHidden = isHumansTurn && game.phase === 'must_flip_hidden' && !c.cleared && !c.revealed;
    const selectable = canInitFlip || canSwap || canFlipHidden;

    btn.className = `sky-card ${c.revealed ? 'revealed' : ''} ${c.cleared ? 'cleared' : ''} ${selectable ? 'selectable' : ''}`;
    btn.disabled = !selectable;

    const hasVal = c.revealed && c.value !== null && c.value !== undefined;
    const tier = getCardTier(hasVal ? c.value : 0);
    btn.innerHTML = `
      <div class="card-inner">
        <div class="card-face card-back">?</div>
        <div class="card-face card-front" style="background:${tier.bg};border-color:${tier.border};color:${tier.text}">${hasVal ? c.value : ''}</div>
      </div>
    `;

    btn.addEventListener('click', () => {
      if (canInitFlip) {
        if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'flip_initial', slotIndex: idx }); return; }
        if (game.flipInitialCard(mainPlayer.id, idx)) {
          broadcastSkyjoState();
          renderAll();
          scheduleBotIfNeeded();
        }
      } else if (canSwap) {
        if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'swap_slot', slotIndex: idx }); return; }
        if (game.swapDrawnWithSlot(idx)) {
          broadcastSkyjoState();
          renderAll();
          scheduleBotIfNeeded();
        }
      } else if (canFlipHidden) {
        if (isOnlineGame && mp.role === 'client') { mp.sendAction({ type: 'flip_hidden', slotIndex: idx }); return; }
        if (game.flipHiddenSlot(idx)) {
          broadcastSkyjoState();
          renderAll();
          scheduleBotIfNeeded();
        }
      }
    });

    grid.appendChild(btn);
  });
}

function renderScoreTable() {
  const table = $('scoreTable');
  const rounds = game.roundHistory.length;
  const cur = game.currentPlayer;
  const minTotal = Math.min(...game.players.map((p) => p.totalScore));

  let thead = `<thead><tr><th>Joueur</th>`;
  for (let r = 1; r <= rounds; r++) thead += `<th>M${r}</th>`;
  thead += `<th>Total</th></tr></thead>`;

  let tbody = `<tbody>`;
  for (const p of game.players) {
    const cls = cur && p.id === cur.id ? 'active-row' : '';
    const totCls = p.totalScore >= 75 ? 'danger' : (rounds > 0 && p.totalScore === minTotal ? 'leader' : '');
    tbody += `<tr class="${cls}"><td>${p.icon} ${p.name}</td>`;
    for (let r = 0; r < rounds; r++) {
      const val = p.roundScores[r];
      tbody += `<td>${val !== undefined ? val : '—'}</td>`;
    }
    tbody += `<td class="score-total ${totCls}">${p.totalScore}</td></tr>`;
  }
  tbody += `</tbody>`;
  table.innerHTML = thead + tbody;
}

function renderLogs() {
  const feed = $('logFeed');
  feed.innerHTML = game.logs
    .map(
      (l) => `
      <div class="log-entry" style="--log-color:${l.playerColor}">
        <span class="log-ico">${l.icon}</span>
        <span>${l.html}</span>
      </div>`
    )
    .join('');
}

function checkModals() {
  if (game.phase === 'round_over' && game.lastRoundSummary) {
    clearTimeout(botTimer);
    $('roundModalBadge').textContent = `FIN DE MANCHE ${game.lastRoundSummary.roundNumber}`;
    const sorted = [...game.lastRoundSummary.results].sort((a, b) => a.roundScore - b.roundScore);
    $('roundResults').innerHTML = sorted
      .map(
        (r) => `
        <div class="rr-row ${r.doubled ? 'doubled' : ''}">
          <span>${r.icon} ${r.name}${r.isEnder ? ' 🏁' : ''}${r.doubled ? '<span class="rr-badge">×2 Pénalité</span>' : ''}</span>
          <span>${r.doubled ? `${r.rawScore} → ` : ''}<b>+${r.roundScore}</b> <small style="color:#94a3b8">(${r.totalScore} tot.)</small></span>
        </div>`
      )
      .join('');
    const nextBtn = $('nextRoundBtn');
    if (isOnlineGame && mp.role === 'client') {
      nextBtn.disabled = true;
      nextBtn.textContent = "En attente de l'hôte…";
    } else {
      nextBtn.disabled = false;
      nextBtn.textContent = 'Manche suivante →';
    }
    $('roundModal').classList.remove('hidden');
  }

  if (game.phase === 'game_over') {
    clearTimeout(botTimer);
    const winner = game.players[game.winnerId];
    $('winnerTitle').textContent = winner ? `${winner.icon} ${winner.name} GAGNE !` : 'FIN DE PARTIE';
    $('winnerSubtitle').textContent = 'Un joueur a atteint 100 points — le plus bas score l’emporte !';
    const sorted = [...game.players].sort((a, b) => a.totalScore - b.totalScore);
    $('finalRanking').innerHTML = sorted
      .map(
        (p, i) => `
        <div class="rr-row">
          <span>#${i + 1} ${p.icon} ${p.name}</span>
          <b style="color:${i === 0 ? '#4ade80' : '#fde68a'}">${p.totalScore} pts</b>
        </div>`
      )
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
}

function renderAll() {
  renderStatusBar();
  renderOpponents();
  renderCenterTable();
  renderActiveBoard();
  renderScoreTable();
  renderLogs();
  checkModals();
}

// ===== BOT TURN SCHEDULER =====
function scheduleBotIfNeeded(delay = 600) {
  clearTimeout(botTimer);
  if (game.phase === 'round_over' || game.phase === 'game_over' || game.phase === 'setup') return;
  if (isOnlineGame && mp.role !== 'host') return;
  const cur = game.currentPlayer;
  if (!cur || !cur.isBot) return;

  botTimer = setTimeout(() => {
    if (game.phase === 'initial_flip') {
      const picks = game.botPickInitialSlots(cur);
      if (picks.length > 0) {
        game.flipInitialCard(cur.id, picks[0]);
        broadcastSkyjoState();
        renderAll();
        scheduleBotIfNeeded(350);
      }
      return;
    }

    if (game.phase === 'choose_source') {
      const src = game.botChooseSource(cur);
      if (src === 'discard') game.takeFromDiscard();
      else game.drawFromDeck();
      broadcastSkyjoState();
      renderAll();
      scheduleBotIfNeeded(580);
      return;
    }

    if (game.phase === 'must_swap_discard') {
      const { slot } = game._bestSwapForCard(cur, game.drawnCard.value);
      game.swapDrawnWithSlot(slot >= 0 ? slot : 0);
      broadcastSkyjoState();
      renderAll();
      scheduleBotIfNeeded(650);
      return;
    }

    if (game.phase === 'drawn_decision') {
      const decision = game.botDecideAfterDraw(cur);
      if (decision.action === 'swap') {
        game.swapDrawnWithSlot(decision.slot);
      } else {
        game.discardDrawnCard();
      }
      broadcastSkyjoState();
      renderAll();
      scheduleBotIfNeeded(580);
      return;
    }

    if (game.phase === 'must_flip_hidden') {
      const slot = game.botPickFlipSlot(cur);
      if (slot >= 0) game.flipHiddenSlot(slot);
      broadcastSkyjoState();
      renderAll();
      scheduleBotIfNeeded(650);
    }
  }, delay);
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
    selector: '#activeBoard',
    title: '1. Retourner 2 cartes de départ',
    text: 'Clique sur 2 cartes cachées de ta grille 3×4. Le joueur ayant la plus haute somme commence la manche.',
  },
  {
    selector: '.center-table',
    title: '2. Pioche ou Défausse',
    text: 'À ton tour, clique sur la Défausse pour échanger obligatoirement sa carte visible, ou clique sur la Pioche pour découvrir une carte face cachée.',
  },
  {
    selector: '#activeBoard',
    title: '3. Échanger ou révéler une carte',
    text: 'Si tu pioches, échange la carte avec une case de ta grille ou défausse-la puis retourne obligatoirement une carte cachée.',
  },
  {
    selector: '#scoreTable',
    title: '4. Colonnes identiques et limite des 100 pts',
    text: 'Aligner 3 cartes visibles identiques en colonne les élimine (0 pt). Surveille le tableau des scores : dès qu’un joueur atteint 100 points, le plus bas total gagne.',
  },
];

let tutIdx = -1;
let tutFromLobby = false;
const tutLayer = $('tutorialLayer');
const tutHighlight = $('tutHighlight');
const tutTooltip = $('tutTooltip');

function startTutorialDemoMatch() {
  clearTimeout(botTimer);
  hostDisconnectedMsg = '';
  isOnlineGame = false;
  myPlayerId = 0;
  const configs = PLAYER_PRESETS.slice(0, 4).map((preset, i) => ({
    name: i === 0 ? preset.defaultName : preset.botName,
    color: preset.color,
    icon: preset.icon,
    isBot: i > 0,
  }));
  $('setupOverlay').classList.add('hidden');
  $('roundModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('gameLayout').classList.remove('hidden');
  game.startMatch({ mode: 'solo', playerConfigs: configs });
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
window.addEventListener('resize', () => { if (tutIdx >= 0) positionTutorialStep(); });
window.addEventListener('scroll', () => { if (tutIdx >= 0) positionTutorialStep(); }, { passive: true });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (tutIdx >= 0) closeTutorial();
    else closeRules();
  }
});

// Init
renderPlayerInputs();
modeSlider.refresh(false);
countSlider.refresh(false);

const urlRoom = sanitizeRoomCode(new URLSearchParams(window.location.search).get('room'));
if (urlRoom.length >= 3) {
  setSetupMode('online', false);
  $('joinCodeInput').value = urlRoom;
  attemptJoinRoom(urlRoom);
}

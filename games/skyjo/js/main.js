import { getCardTier } from './deck.js';
import { SkyjoGame, PLAYER_PRESETS } from './game.js';

const $ = (id) => document.getElementById(id);

const game = new SkyjoGame();

let setupMode = 'solo';
let setupCount = 4;
let botTimer = null;

// ===== SETUP UI =====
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

$('modeSelect').querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('modeSelect').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    setupMode = btn.dataset.mode;
    renderPlayerInputs();
  });
});

$('countSelect').querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('countSelect').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    setupCount = Number(btn.dataset.count);
    renderPlayerInputs();
  });
});

function startNewMatch() {
  clearTimeout(botTimer);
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
  $('roundModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('gameLayout').classList.add('hidden');
  $('setupOverlay').classList.remove('hidden');
}

$('startBtn').addEventListener('click', startNewMatch);
$('replayBtn').addEventListener('click', startNewMatch);
$('menuBtn').addEventListener('click', returnToSetup);
$('endMenuBtn').addEventListener('click', returnToSetup);

$('nextRoundBtn').addEventListener('click', () => {
  $('roundModal').classList.add('hidden');
  game.startRound();
  renderAll();
  scheduleBotIfNeeded();
});

// ===== CENTER PILE ACTIONS =====
$('deckBtn').addEventListener('click', () => {
  const cur = game.currentPlayer;
  if (!cur || cur.isBot || game.phase !== 'choose_source') return;
  if (game.drawFromDeck()) renderAll();
});

$('discardBtn').addEventListener('click', () => {
  const cur = game.currentPlayer;
  if (!cur || cur.isBot || game.phase !== 'choose_source') return;
  if (game.takeFromDiscard()) renderAll();
});

$('discardDrawnBtn').addEventListener('click', () => {
  const cur = game.currentPlayer;
  if (!cur || cur.isBot || game.phase !== 'drawn_decision') return;
  if (game.discardDrawnCard()) {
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
  if (game.phase === 'round_over') return `Manche ${game.roundNumber} terminée !`;
  if (game.phase === 'game_over') return 'Partie terminée !';
  if (cur.isBot) return `${cur.name} (IA) réfléchit…`;

  if (game.phase === 'initial_flip') {
    const left = 2 - cur.initialFlips;
    return `${cur.name} : retourne ${left} carte${left > 1 ? 's' : ''} de ta grille`;
  }
  if (game.phase === 'choose_source') {
    return `${cur.name} : clique sur la Pioche ou la Défausse`;
  }
  if (game.phase === 'must_swap_discard') {
    return `${cur.name} : échange la carte (${game.drawnCard.value}) avec une case de ta grille`;
  }
  if (game.phase === 'drawn_decision') {
    return `${cur.name} : échange (${game.drawnCard.value}) dans ta grille ou défausse-la`;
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
  const cur = game.currentPlayer;
  const canChoose = !!(cur && !cur.isBot && game.phase === 'choose_source');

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
    holdingSlot.innerHTML = `<div class="holding-card" id="heldCard">${game.drawnCard.value}</div>`;
    applyCardFaceStyle($('heldCard'), game.drawnCard.value);
  } else {
    holdingSlot.classList.add('empty');
    holdingSlot.innerHTML = `<span class="holding-hint">${game.phase === 'must_flip_hidden' ? 'Retourne une carte cachée' : 'Pioche ou prends la défausse'}</span>`;
  }

  const showDiscardBtn = !!(cur && !cur.isBot && game.phase === 'drawn_decision');
  discardDrawnBtn.classList.toggle('hidden', !showDiscardBtn);
}

function renderOpponents() {
  const cur = game.currentPlayer;
  // In Solo mode, always display bots on top and human on main grid.
  // In Local mode, display everyone except the current active player.
  const mainPlayer = game.mode === 'solo' ? game.players[0] : (cur || game.players[0]);
  const opps = game.players.filter((p) => p.id !== mainPlayer.id);
  const row = $('opponentsRow');
  row.innerHTML = '';

  for (const p of opps) {
    const card = document.createElement('div');
    card.className = `opp-card ${cur && p.id === cur.id ? 'active' : ''}`;
    const gridHTML = p.grid
      .map((c) => {
        if (c.cleared) return `<div class="mini-card cleared"></div>`;
        if (!c.revealed) return `<div class="mini-card back">?</div>`;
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
  const mainPlayer = game.mode === 'solo' ? game.players[0] : (cur || game.players[0]);
  if (!mainPlayer) return;

  const isHumansTurn = !!(cur && !cur.isBot && cur.id === mainPlayer.id);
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

    const tier = getCardTier(c.value);
    btn.innerHTML = `
      <div class="card-inner">
        <div class="card-face card-back">?</div>
        <div class="card-face card-front" style="background:${tier.bg};border-color:${tier.border};color:${tier.text}">${c.value}</div>
      </div>
    `;

    btn.addEventListener('click', () => {
      if (canInitFlip) {
        if (game.flipInitialCard(mainPlayer.id, idx)) {
          renderAll();
          scheduleBotIfNeeded();
        }
      } else if (canSwap) {
        if (game.swapDrawnWithSlot(idx)) {
          renderAll();
          scheduleBotIfNeeded();
        }
      } else if (canFlipHidden) {
        if (game.flipHiddenSlot(idx)) {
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
  const cur = game.currentPlayer;
  if (!cur || !cur.isBot) return;

  botTimer = setTimeout(() => {
    if (game.phase === 'initial_flip') {
      const picks = game.botPickInitialSlots(cur);
      if (picks.length > 0) {
        game.flipInitialCard(cur.id, picks[0]);
        renderAll();
        scheduleBotIfNeeded(350);
      }
      return;
    }

    if (game.phase === 'choose_source') {
      const src = game.botChooseSource(cur);
      if (src === 'discard') game.takeFromDiscard();
      else game.drawFromDeck();
      renderAll();
      scheduleBotIfNeeded(580);
      return;
    }

    if (game.phase === 'must_swap_discard') {
      const { slot } = game._bestSwapForCard(cur, game.drawnCard.value);
      game.swapDrawnWithSlot(slot >= 0 ? slot : 0);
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
      renderAll();
      scheduleBotIfNeeded(580);
      return;
    }

    if (game.phase === 'must_flip_hidden') {
      const slot = game.botPickFlipSlot(cur);
      if (slot >= 0) game.flipHiddenSlot(slot);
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
const tutLayer = $('tutorialLayer');
const tutHighlight = $('tutHighlight');
const tutTooltip = $('tutTooltip');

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
  if ($('gameLayout').classList.contains('hidden')) {
    startNewMatch();
  }
  tutIdx = 0;
  tutLayer.classList.remove('hidden');
  setTimeout(positionTutorialStep, 60);
}

function closeTutorial() {
  tutIdx = -1;
  tutLayer.classList.add('hidden');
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

import { TILES, COUNTRIES, PLAYER_PRESETS } from './board.js';
import { CapitalEmpireGame, isOwnableTile } from './game.js?v=3';

const $ = (id) => document.getElementById(id);

const game = new CapitalEmpireGame();

let setupMode = 'solo';
let setupCount = 4;
let selectedTileIdx = 1;
let landedTileIdx = null;
let isAnimating = false;
let matchGen = 0;
let botTimer = null;
let cardAutoCloseTimer = null;
let diceDoubleTimer = null;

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

// ===== SETUP SCREEN =====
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
  cancelAllAnimations();
  $('cardModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');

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
  $('cardModal').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  $('gameLayout').classList.add('hidden');
  $('setupOverlay').classList.remove('hidden');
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

    el.addEventListener('click', () => {
      selectedTileIdx = tile.index;
      renderBoardState();
      renderInspector();
    });
    boardEl.appendChild(el);
  }
}

function renderBoardState() {
  for (const tile of TILES) {
    const el = boardEl.querySelector(`.tile[data-index="${tile.index}"]`);
    if (!el) continue;
    el.classList.toggle('selected', tile.index === selectedTileIdx);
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
    const shownMoney = displayedMoney.has(cur.id) ? displayedMoney.get(cur.id) : cur.money;
    $('activePlayerBanner').innerHTML = `
      <span class="pawn active-pawn" style="background:${cur.color};width:20px;height:20px;font-size:11px;">${cur.icon}</span>
      <span>${cur.name}${botNote} — <strong id="activeBannerMoney" style="color:#fde68a">${shownMoney} M</strong>${customsNote}</span>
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
        if (game.payCustomsFine()) renderAll();
      });
      payBtn.disabled = cur.money < 50 || isAnimating;
      actions.appendChild(payBtn);
      if (cur.customsPasses > 0) {
        const passBtn = makeBtn('Laissez-passer', 'btn-secondary', () => {
          if (game.useCustomsPass()) renderAll();
        });
        passBtn.disabled = isAnimating;
        actions.appendChild(passBtn);
      }
    }
  } else if (game.phase === 'await_buy') {
    const tile = TILES[cur.position];
    const buyBtn = makeBtn(`Acheter (${tile.price} M)`, 'btn-primary', () => {
      if (game.buyCurrentTile()) {
        selectedTileIdx = tile.index;
        flashTilePurchase(tile.index, cur.color);
        renderAll();
      }
    });
    buyBtn.disabled = cur.money < tile.price;
    actions.appendChild(buyBtn);
    actions.appendChild(makeBtn('Passer', 'btn-secondary', () => {
      game.declineBuy();
      renderAll();
    }));
  } else if (game.phase === 'debt') {
    const settleBtn = makeBtn(`Payer ${game.pendingDebt.amount} M`, 'btn-primary', () => {
      if (game.settleDebt()) renderAll();
    });
    settleBtn.disabled = cur.money < game.pendingDebt.amount;
    actions.appendChild(settleBtn);
    actions.appendChild(makeBtn('Déclarer faillite', 'btn-danger', () => {
      game.declareBankruptcy();
      renderAll();
      scheduleBotIfNeeded();
    }));
  } else if (game.phase === 'await_end') {
    const label = game.lastRolledDouble && !cur.inCustoms ? '🎲 Relancer (Double !)' : 'Fin du tour →';
    actions.appendChild(makeBtn(label, 'btn-primary', () => {
      game.endTurn();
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

  // Mes biens (du joueur courant si humain)
  const ownedWrap = $('ownedChips');
  const owned = cur ? game.getOwnedTiles(cur.id) : [];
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
      chip.addEventListener('click', () => {
        selectedTileIdx = t.index;
        renderBoardState();
        renderInspector();
      });
      ownedWrap.appendChild(chip);
    }
  }

  // Bouton Négocier / Échanger
  const tradeBtn = $('openTradeBtn');
  if (tradeBtn) {
    const others = game.getActivePlayers().filter((p) => cur && p.id !== cur.id);
    tradeBtn.disabled = isAnimating || !cur || cur.isBot || game.phase === 'game_over' || others.length === 0;
  }

  renderInspector();
}

function renderInspector() {
  const wrap = $('tileInspector');
  const tile = TILES[selectedTileIdx];
  if (!tile) return;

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
    const labels = ['Loyer de base', '1 résidence 🏠', '2 résidences', '3 résidences', '4 résidences', 'Gratte-ciel 🏙'];
    tableHTML = tile.rents
      .map((r, lvl) => `<div class="deed-row ${prop.ownerId !== null && prop.level === lvl ? 'current' : ''}"><span>${labels[lvl]}</span><b>${r} M</b></div>`)
      .join('');
    tableHTML += `<div class="deed-row"><span>Coût construction</span><b>${tile.buildCost} M</b></div>`;
    tableHTML += `<div class="deed-row"><span>Monopole pays (nu)</span><b>×2 (${tile.rents[0] * 2} M)</b></div>`;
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

  // Actions pour le joueur courant humain propriétaire
  const cur = game.currentPlayer;
  const deedActions = $('deedActions');
  if (cur && !cur.isBot && prop.ownerId === cur.id && game.phase !== 'game_over') {
    if (tile.type === 'city') {
      const bBtn = makeBtn(`+ Bâtir (${tile.buildCost} M)`, 'btn-secondary', () => {
        if (game.buildOnTile(cur.id, tile.index)) {
          popTileBuilding(tile.index);
          renderAll();
        }
      });
      bBtn.disabled = !game.canBuild(cur.id, tile.index);
      deedActions.appendChild(bBtn);

      const sBtn = makeBtn(`− Vendre (+${Math.floor(tile.buildCost * 0.5)} M)`, 'btn-secondary', () => {
        if (game.sellBuilding(cur.id, tile.index)) renderAll();
      });
      sBtn.disabled = !game.canSellBuilding(cur.id, tile.index);
      deedActions.appendChild(sBtn);
    }

    const mLabel = prop.mortgaged
      ? `Lever (${Math.round(tile.price * 0.55)} M)`
      : `Hypothéquer (+${Math.floor(tile.price * 0.5)} M)`;
    const mBtn = makeBtn(mLabel, 'btn-secondary', () => {
      if (game.toggleMortgage(cur.id, tile.index)) renderAll();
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
async function animatePawnSteps(player, steps, stepMs = 135, gen) {
  let prevTile = visualPositions.has(player.id) ? visualPositions.get(player.id) : player.position;
  for (const stepTile of steps) {
    if (gen !== matchGen) return false;
    spawnTrailOnTile(prevTile, player.color);
    visualPositions.set(player.id, stepTile);
    hoppingPlayerIds.add(player.id);
    renderBoardState();

    // Bonus passage / arrêt sur la case Départ
    if (stepTile === 0) {
      game.grantPassStartBonus(player.id);
      syncAllMoneyCounters(false, player.id);
    }

    prevTile = stepTile;
    await sleep(stepMs);
  }
  hoppingPlayerIds.delete(player.id);
  return gen === matchGen;
}

async function performRoll() {
  if (isAnimating || game.phase !== 'await_roll') return;
  const player = game.currentPlayer;
  if (!player || player.bankrupt) return;

  isAnimating = true;
  const gen = matchGen;
  const roll = game.rollDicePrepared();
  if (!roll) {
    isAnimating = false;
    return;
  }

  renderCenterConsole();
  renderSidePanel();

  // Lancer physique des 2 dés (~0.7s)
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
  if (gen !== matchGen) return;

  renderDie(d1El, roll.d1);
  renderDie(d2El, roll.d2);
  await sleep(160);
  if (gen !== matchGen) return;

  d1El.classList.remove('rolling-phys');
  d2El.classList.remove('rolling-phys');
  void d1El.offsetWidth;
  d1El.classList.add('die-impact');
  d2El.classList.add('die-impact');
  if (roll.isDouble) triggerDoubleHalo();

  // Mettre à jour les soldes (ex: amende douanière 3e essai)
  syncAllMoneyCounters(false);

  // Déplacement case par case
  if (roll.outcome === 'move' && roll.path.length > 0) {
    const ok = await animatePawnSteps(player, roll.path, 135, gen);
    if (!ok) return;
    game.completeRollMove(player.id, roll.toPos, roll.passedStart);
    landedTileIdx = roll.toPos;
    selectedTileIdx = roll.toPos;
  } else if (roll.outcome === 'go_customs') {
    spawnTrailOnTile(roll.fromPos, player.color);
    visualPositions.set(player.id, 10);
    hoppingPlayerIds.add(player.id);
    renderBoardState();
    await sleep(220);
    hoppingPlayerIds.delete(player.id);
    if (gen !== matchGen) return;
    landedTileIdx = 10;
    selectedTileIdx = 10;
  } else {
    landedTileIdx = player.position;
  }

  // Mouvement secondaire éventuel (carte événement ou Contrôle Douanier)
  const sec = game.lastSecondaryMove;
  const hadCard = !!game.lastCard;
  if (hadCard) {
    maybeShowCardModal(player.isBot);
  }
  if (sec && sec.playerId === player.id) {
    game.lastSecondaryMove = null;
    await sleep(hadCard ? 360 : 200);
    if (gen !== matchGen) return;
    if (sec.kind === 'move_rel' && sec.delta !== 0) {
      const steps = [];
      const dir = sec.delta > 0 ? 1 : -1;
      for (let i = 1; i <= Math.abs(sec.delta); i++) {
        steps.push((sec.fromPos + i * dir + 40) % 40);
      }
      const ok = await animatePawnSteps(player, steps, 135, gen);
      if (!ok) return;
    } else if (sec.kind === 'move') {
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
        if (gen !== matchGen) return;
        spawnTrailOnTile(prev, player.color);
        visualPositions.set(player.id, s);
        hoppingPlayerIds.add(player.id);
        renderBoardState();
        prev = s;
        await sleep(stepDelay);
      }
      hoppingPlayerIds.delete(player.id);
    } else if (sec.kind === 'customs') {
      spawnTrailOnTile(sec.fromPos, player.color);
      visualPositions.set(player.id, 10);
      hoppingPlayerIds.add(player.id);
      renderBoardState();
      await sleep(220);
      hoppingPlayerIds.delete(player.id);
      if (gen !== matchGen) return;
    }
    landedTileIdx = player.position;
    selectedTileIdx = player.position;
  }

  for (const pl of game.players) {
    visualPositions.set(pl.id, pl.position);
  }
  isAnimating = false;
  renderAll();
  if (player && player.isBot) scheduleBotIfNeeded(850);
}

function scheduleBotIfNeeded(delay = 650) {
  clearTimeout(botTimer);
  if (game.phase === 'game_over' || isAnimating) return;
  const cur = game.currentPlayer;
  if (!cur || !cur.isBot || cur.bankrupt) return;

  botTimer = setTimeout(() => {
    if (game.phase === 'game_over' || isAnimating) return;
    if (game.phase === 'await_roll') {
      if (cur.inCustoms && cur.customsPasses > 0) {
        game.useCustomsPass();
      } else if (cur.inCustoms && cur.money >= 260) {
        game.payCustomsFine();
      }
      performRoll();
      return;
    }
    if (game.phase === 'await_buy') {
      const tile = TILES[cur.position];
      // Stratégie IA : acheter si trésorerie suffisante avec marge de sécurité
      const reserve = tile.type === 'airport' ? 90 : 120;
      if (cur.money - tile.price >= reserve || (tile.price <= 160 && cur.money >= tile.price)) {
        if (game.buyCurrentTile()) {
          flashTilePurchase(tile.index, cur.color);
        }
      } else {
        game.declineBuy();
      }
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

  if (target.isBot) {
    const res = game.evaluateBotTrade(offer);
    if (res.accepted) {
      game.executeTrade(offer);
      for (const idx of offer.offerTiles) flashTilePurchase(idx, target.color);
      for (const idx of offer.askTiles) flashTilePurchase(idx, from.color);
      closeTradeModal();
      renderAll();
    } else {
      game.logTradeRefused(offer.fromId, offer.toId, res.reason);
      $('tradeFeedback').textContent = res.reason;
      $('tradeFeedback').classList.remove('hidden');
      renderCenterConsole();
    }
    return;
  }

  // Joueur humain local -> afficher la modale Accepter / Refuser
  pendingHumanOffer = offer;
  closeTradeModal();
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
});

$('acceptTradeBtn').addEventListener('click', () => {
  if (pendingHumanOffer) {
    const from = game.players[pendingHumanOffer.fromId];
    const to = game.players[pendingHumanOffer.toId];
    if (game.executeTrade(pendingHumanOffer)) {
      if (to) for (const idx of pendingHumanOffer.offerTiles) flashTilePurchase(idx, to.color);
      if (from) for (const idx of pendingHumanOffer.askTiles) flashTilePurchase(idx, from.color);
    }
    pendingHumanOffer = null;
  }
  $('tradeConfirmModal').classList.add('hidden');
  renderAll();
});

$('refuseTradeBtn').addEventListener('click', () => {
  if (pendingHumanOffer) {
    game.logTradeRefused(pendingHumanOffer.fromId, pendingHumanOffer.toId);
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
buildBoardDOM();
renderPlayerInputs();
renderDie($('die1'), 3);
renderDie($('die2'), 5);

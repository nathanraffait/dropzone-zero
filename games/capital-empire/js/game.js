// Moteur de règles de Monopolis / CAPITAL EMPIRE (100 % JS vanilla, sans dépendance).

import { TILES, NEWS_CARDS, UNEXPECTED_CARDS, getCountryTiles } from './board.js';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (s) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[s]));
}

const bName = (name) => `<b>${escapeHtml(name)}</b>`;
const bCity = (name) => `<span class="log-badge city">${escapeHtml(name)}</span>`;
const bGain = (txt) => `<span class="log-badge gain">${escapeHtml(txt)}</span>`;
const bLoss = (txt) => `<span class="log-badge loss">${escapeHtml(txt)}</span>`;
const bGold = (txt) => `<span class="log-badge gold">${escapeHtml(txt)}</span>`;
const bTrade = (txt) => `<span class="log-badge trade">${escapeHtml(txt)}</span>`;

export function isOwnableTile(tile) {
  return tile.type === 'city' || tile.type === 'airport' || tile.type === 'utility';
}

export class CapitalEmpireGame {
  constructor() {
    this.players = [];
    this.properties = new Map(); // tileIndex -> { ownerId, level: 0..5, mortgaged: false }
    this.newsDeck = [];
    this.unexpectedDeck = [];
    this.currentPlayerIdx = 0;
    this.phase = 'setup'; // 'setup' | 'await_roll' | 'await_buy' | 'debt' | 'await_end' | 'game_over'
    this.dice = [1, 1];
    this.doublesCount = 0;
    this.lastRolledDouble = false;
    this.pendingDebt = null; // { amount, creditorId, reason }
    this.lastCard = null;    // { deck: 'news'|'unexpected', card, playerName }
    this.lastSecondaryMove = null;
    this.winnerId = null;
    this.logs = [];
    this._logSeq = 1;
    this.turnNumber = 1;
  }

  startGame({ playerConfigs }) {
    this.players = playerConfigs.map((cfg, i) => ({
      id: i,
      name: (cfg.name || `Joueur ${i + 1}`).trim().slice(0, 16),
      color: cfg.color,
      icon: cfg.icon,
      isBot: !!cfg.isBot,
      money: 1500,
      position: 0,
      inCustoms: false,
      customsTurns: 0,
      customsPasses: 0,
      bankrupt: false,
    }));

    this.properties.clear();
    for (const tile of TILES) {
      if (isOwnableTile(tile)) {
        this.properties.set(tile.index, { ownerId: null, level: 0, mortgaged: false });
      }
    }

    this.newsDeck = shuffle(NEWS_CARDS);
    this.unexpectedDeck = shuffle(UNEXPECTED_CARDS);
    this.currentPlayerIdx = 0;
    this.phase = 'await_roll';
    this.dice = [1, 1];
    this.doublesCount = 0;
    this.lastRolledDouble = false;
    this.pendingDebt = null;
    this.lastCard = null;
    this.lastSecondaryMove = null;
    this.winnerId = null;
    this.turnNumber = 1;
    this.logs = [];
    this.log({
      kind: 'system',
      icon: '🏁',
      playerId: null,
      html: `Partie lancée — <b>${this.players.length} joueurs</b> démarrent avec ${bGold('1 500 M')}.`,
    });
  }

  log(entry) {
    let rec;
    if (typeof entry === 'string') {
      rec = {
        id: this._logSeq++,
        turn: this.turnNumber,
        kind: 'info',
        icon: 'ℹ️',
        playerId: null,
        playerColor: '#64748b',
        html: escapeHtml(entry),
        replaceKey: null,
      };
    } else {
      const p = entry.playerId !== null && entry.playerId !== undefined ? this.players[entry.playerId] : null;
      rec = {
        id: this._logSeq++,
        turn: this.turnNumber,
        kind: entry.kind || 'info',
        icon: entry.icon || 'ℹ️',
        playerId: entry.playerId ?? null,
        playerColor: entry.playerColor || (p ? p.color : '#64748b'),
        html: entry.html || '',
        replaceKey: entry.replaceKey || null,
      };
    }

    if (rec.replaceKey) {
      const idx = this.logs.findIndex((l) => l.replaceKey === rec.replaceKey);
      if (idx !== -1) {
        this.logs[idx] = rec;
        return;
      }
    }

    this.logs.unshift(rec);
    if (this.logs.length > 50) this.logs.pop();
  }

  get currentPlayer() {
    return this.players[this.currentPlayerIdx] || null;
  }

  getActivePlayers() {
    return this.players.filter((p) => !p.bankrupt);
  }

  getProperty(tileIndex) {
    return this.properties.get(tileIndex) || null;
  }

  getOwnedTiles(playerId) {
    const out = [];
    for (const [idx, prop] of this.properties.entries()) {
      if (prop.ownerId === playerId) out.push(TILES[idx]);
    }
    return out;
  }

  getTradableTiles(playerId) {
    return this.getOwnedTiles(playerId).filter((tile) => {
      const prop = this.properties.get(tile.index);
      if (!prop || prop.mortgaged) return false;
      if (tile.type === 'city') {
        const hasAnyBuilding = getCountryTiles(tile.country).some((t) => this.properties.get(t.index).level > 0);
        if (hasAnyBuilding) return false;
      }
      return true;
    });
  }

  hasMonopoly(playerId, countryId, requireUnmortgaged = true) {
    const tiles = getCountryTiles(countryId);
    return tiles.every((t) => {
      const p = this.properties.get(t.index);
      if (!p || p.ownerId !== playerId) return false;
      if (requireUnmortgaged && p.mortgaged) return false;
      return true;
    });
  }

  countOwnedByType(playerId, type) {
    let count = 0;
    for (const [idx, prop] of this.properties.entries()) {
      if (prop.ownerId === playerId && TILES[idx].type === type && !prop.mortgaged) count++;
    }
    return count;
  }

  calculateRent(tileIndex, diceSum = this.dice[0] + this.dice[1]) {
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    if (!prop || prop.ownerId === null || prop.mortgaged) return 0;

    if (tile.type === 'city') {
      if (prop.level > 0) return tile.rents[prop.level];
      const base = tile.rents[0];
      return this.hasMonopoly(prop.ownerId, tile.country, false) ? base * 2 : base;
    }
    if (tile.type === 'airport') {
      const count = Math.max(1, this.countOwnedByType(prop.ownerId, 'airport'));
      return 25 * Math.pow(2, count - 1);
    }
    if (tile.type === 'utility') {
      const count = this.countOwnedByType(prop.ownerId, 'utility');
      return diceSum * (count >= 2 ? 10 : 4);
    }
    return 0;
  }

  // ===== CONSTRUCTION & HYPOTHÈQUE =====
  canBuild(playerId, tileIndex) {
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    const player = this.players[playerId];
    if (!player || player.bankrupt || !tile || tile.type !== 'city' || !prop) return false;
    if (prop.ownerId !== playerId || prop.mortgaged || prop.level >= 5) return false;
    if (!this.hasMonopoly(playerId, tile.country, true)) return false;
    if (player.money < tile.buildCost) return false;
    const countryLevels = getCountryTiles(tile.country).map((t) => this.properties.get(t.index).level);
    return prop.level === Math.min(...countryLevels);
  }

  buildOnTile(playerId, tileIndex) {
    if (!this.canBuild(playerId, tileIndex)) return false;
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    const player = this.players[playerId];
    player.money -= tile.buildCost;
    prop.level++;
    const label = prop.level === 5 ? 'un gratte-ciel' : `résidence #${prop.level}`;
    this.log({
      kind: 'build',
      icon: prop.level === 5 ? '🏙️' : '🏠',
      playerId: player.id,
      html: `${bName(player.name)} bâtit ${escapeHtml(label)} à ${bCity(tile.name)} ${bLoss(`-${tile.buildCost} M`)}`,
    });
    return true;
  }

  canSellBuilding(playerId, tileIndex) {
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    const player = this.players[playerId];
    if (!player || player.bankrupt || !tile || tile.type !== 'city' || !prop) return false;
    if (prop.ownerId !== playerId || prop.level <= 0) return false;
    const countryLevels = getCountryTiles(tile.country).map((t) => this.properties.get(t.index).level);
    return prop.level === Math.max(...countryLevels);
  }

  sellBuilding(playerId, tileIndex) {
    if (!this.canSellBuilding(playerId, tileIndex)) return false;
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    const player = this.players[playerId];
    const refund = Math.floor(tile.buildCost * 0.5);
    prop.level--;
    player.money += refund;
    this.log({
      kind: 'money',
      icon: '💰',
      playerId: player.id,
      html: `${bName(player.name)} revend un bâtiment à ${bCity(tile.name)} ${bGain(`+${refund} M`)}`,
    });
    return true;
  }

  canMortgage(playerId, tileIndex) {
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    const player = this.players[playerId];
    if (!player || player.bankrupt || !prop || prop.ownerId !== playerId) return false;
    if (prop.mortgaged) return false;
    if (tile.type === 'city') {
      const hasAnyBuilding = getCountryTiles(tile.country).some((t) => this.properties.get(t.index).level > 0);
      if (hasAnyBuilding) return false;
    }
    return true;
  }

  canUnmortgage(playerId, tileIndex) {
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    const player = this.players[playerId];
    if (!player || player.bankrupt || !prop || prop.ownerId !== playerId || !prop.mortgaged) return false;
    const cost = Math.round(tile.price * 0.55);
    return player.money >= cost;
  }

  toggleMortgage(playerId, tileIndex) {
    const tile = TILES[tileIndex];
    const prop = this.properties.get(tileIndex);
    const player = this.players[playerId];
    if (!prop || prop.ownerId !== playerId) return false;

    if (prop.mortgaged) {
      const cost = Math.round(tile.price * 0.55);
      if (player.money < cost) return false;
      player.money -= cost;
      prop.mortgaged = false;
      this.log({
        kind: 'money',
        icon: '🔓',
        playerId: player.id,
        html: `${bName(player.name)} lève l'hypothèque de ${bCity(tile.name)} ${bLoss(`-${cost} M`)}`,
      });
      return true;
    }

    if (!this.canMortgage(playerId, tileIndex)) return false;
    const value = Math.floor(tile.price * 0.5);
    prop.mortgaged = true;
    player.money += value;
    this.log({
      kind: 'money',
      icon: '🏦',
      playerId: player.id,
      html: `${bName(player.name)} hypothèque ${bCity(tile.name)} ${bGain(`+${value} M`)}`,
    });
    return true;
  }

  // ===== ÉCHANGES & RACHATS =====
  validateTrade(offer) {
    if (!offer) return false;
    const { fromId, toId } = offer;
    if (fromId === toId) return false;
    const from = this.players[fromId];
    const to = this.players[toId];
    if (!from || !to || from.bankrupt || to.bankrupt) return false;

    const offerTiles = Array.isArray(offer.offerTiles) ? [...new Set(offer.offerTiles)] : [];
    const askTiles = Array.isArray(offer.askTiles) ? [...new Set(offer.askTiles)] : [];
    const offerMoney = Math.floor(Number(offer.offerMoney) || 0);
    const askMoney = Math.floor(Number(offer.askMoney) || 0);

    if (offerMoney < 0 || askMoney < 0) return false;
    if (offerMoney > from.money || askMoney > to.money) return false;
    if (offerTiles.length === 0 && askTiles.length === 0 && offerMoney === 0 && askMoney === 0) return false;

    const fromTradable = new Set(this.getTradableTiles(fromId).map((t) => t.index));
    const toTradable = new Set(this.getTradableTiles(toId).map((t) => t.index));
    if (!offerTiles.every((idx) => fromTradable.has(idx))) return false;
    if (!askTiles.every((idx) => toTradable.has(idx))) return false;

    return true;
  }

  _tileValueFor(playerId, tileIndex, receiving, otherId) {
    const tile = TILES[tileIndex];
    let val = tile.price * 1.15;

    if (tile.type === 'city') {
      const group = getCountryTiles(tile.country);
      const myOwned = group.filter((t) => this.properties.get(t.index).ownerId === playerId).length;
      const otherOwned = group.filter((t) => this.properties.get(t.index).ownerId === otherId).length;

      if (receiving) {
        if (myOwned === group.length - 1) val += tile.price * 0.9;
        else if (myOwned >= 1) val += tile.price * 0.35;
      } else {
        if (myOwned === group.length) val += tile.price * 1.4;
        if (otherOwned === group.length - 1) val += tile.price * 0.65;
      }
    } else if (tile.type === 'airport' || tile.type === 'utility') {
      const myCount = this.countOwnedByType(playerId, tile.type);
      val += (receiving ? myCount : Math.max(0, myCount - 1)) * 45;
    }

    return val;
  }

  evaluateBotTrade(offer) {
    if (!this.validateTrade(offer)) {
      return { accepted: false, reason: 'Offre invalide ou bien indisponible.' };
    }
    const { fromId, toId } = offer;
    const bot = this.players[toId];
    const offerTiles = [...new Set(offer.offerTiles || [])];
    const askTiles = [...new Set(offer.askTiles || [])];
    const offerMoney = Math.floor(Number(offer.offerMoney) || 0);
    const askMoney = Math.floor(Number(offer.askMoney) || 0);

    let gainValue = offerMoney;
    let botCompletesMonopoly = false;
    for (const idx of offerTiles) {
      const tile = TILES[idx];
      gainValue += this._tileValueFor(toId, idx, true, fromId);
      if (tile.type === 'city') {
        const group = getCountryTiles(tile.country);
        const myOwnedAfter = group.filter((t) => {
          const owner = this.properties.get(t.index).ownerId;
          return owner === toId || offerTiles.includes(t.index);
        }).length;
        if (myOwnedAfter === group.length) botCompletesMonopoly = true;
      }
    }

    let giveValue = askMoney;
    for (const idx of askTiles) {
      giveValue += this._tileValueFor(toId, idx, false, fromId);
    }

    // Réserve de sécurité si l'IA doit verser du cash
    if (askMoney > 0 && bot.money - askMoney < 100 && !botCompletesMonopoly) {
      return {
        accepted: false,
        reason: `${bot.name} refuse : cela viderait trop sa trésorerie.`,
      };
    }

    if (giveValue > 0 && gainValue >= giveValue * 0.98) {
      return { accepted: true, reason: `${bot.name} accepte l'échange !` };
    }

    return {
      accepted: false,
      reason: `${bot.name} refuse : offre trop faible, ajoute des M ou une ville intéressante.`,
    };
  }

  executeTrade(offer) {
    if (!this.validateTrade(offer)) return false;
    const from = this.players[offer.fromId];
    const to = this.players[offer.toId];
    const offerTiles = [...new Set(offer.offerTiles || [])];
    const askTiles = [...new Set(offer.askTiles || [])];
    const offerMoney = Math.floor(Number(offer.offerMoney) || 0);
    const askMoney = Math.floor(Number(offer.askMoney) || 0);

    for (const idx of offerTiles) this.properties.get(idx).ownerId = to.id;
    for (const idx of askTiles) this.properties.get(idx).ownerId = from.id;

    from.money = from.money - offerMoney + askMoney;
    to.money = to.money - askMoney + offerMoney;

    const formatSide = (tileIds, money) => {
      const parts = tileIds.map((id) => bCity(TILES[id].shortName || TILES[id].name));
      if (money > 0) parts.push(bGold(`${money} M`));
      return parts.length ? parts.join(' + ') : 'rien';
    };

    this.log({
      kind: 'trade',
      icon: '🤝',
      playerId: from.id,
      html: `${bTrade('Échange')} ${bName(from.name)} (${formatSide(offerTiles, offerMoney)}) ⇄ ${bName(to.name)} (${formatSide(askTiles, askMoney)})`,
    });
    return true;
  }

  logTradeRefused(fromId, toId, reason = '') {
    const from = this.players[fromId];
    const to = this.players[toId];
    if (!from || !to) return;
    this.log({
      kind: 'trade',
      icon: '🤝',
      playerId: to.id,
      html: `${bName(to.name)} refuse l'échange de ${bName(from.name)}${reason ? ` — ${escapeHtml(reason)}` : '.'}`,
    });
  }

  // ===== DOUANE / CONTRÔLE =====
  sendToCustoms(player) {
    player.position = 10;
    player.inCustoms = true;
    player.customsTurns = 0;
    this.lastRolledDouble = false;
    this.doublesCount = 0;
    this.log({
      kind: 'alert',
      icon: '🛂',
      playerId: player.id,
      html: `${bName(player.name)} est envoyé en ${bLoss('Contrôle Douanier')}`,
    });
    this.phase = 'await_end';
  }

  payCustomsFine() {
    const player = this.currentPlayer;
    if (!player || !player.inCustoms || this.phase !== 'await_roll') return false;
    if (player.money < 50) return false;
    player.money -= 50;
    player.inCustoms = false;
    player.customsTurns = 0;
    this.log({
      kind: 'money',
      icon: '🛂',
      playerId: player.id,
      html: `${bName(player.name)} quitte la Douane ${bLoss('-50 M')}`,
    });
    return true;
  }

  useCustomsPass() {
    const player = this.currentPlayer;
    if (!player || !player.inCustoms || player.customsPasses <= 0 || this.phase !== 'await_roll') return false;
    player.customsPasses--;
    player.inCustoms = false;
    player.customsTurns = 0;
    this.log({
      kind: 'good',
      icon: '🎫',
      playerId: player.id,
      html: `${bName(player.name)} utilise un ${bGold('Laissez-passer')} à la Douane`,
    });
    return true;
  }

  // ===== DÉS & DÉPLACEMENT =====
  grantPassStartBonus(playerId) {
    const player = this.players[playerId];
    if (!player || player.bankrupt) return false;
    player.money += 200;
    this.log({
      kind: 'good',
      icon: '🏁',
      playerId: player.id,
      html: `${bName(player.name)} passe par le Départ ${bGain('+200 M')}`,
    });
    return true;
  }

  _buildForwardPath(fromPos, steps) {
    const path = [];
    for (let i = 1; i <= steps; i++) {
      path.push((fromPos + i) % 40);
    }
    const toPos = path.length ? path[path.length - 1] : fromPos;
    const passedStart = steps > 0 && path.includes(0);
    return { path, toPos, passedStart };
  }

  rollDicePrepared() {
    if (this.phase !== 'await_roll') return null;
    const player = this.currentPlayer;
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const sum = d1 + d2;
    const isDouble = d1 === d2;
    this.dice = [d1, d2];
    this.lastCard = null;
    this.lastSecondaryMove = null;

    const fromPos = player.position;

    if (player.inCustoms) {
      if (isDouble) {
        player.inCustoms = false;
        player.customsTurns = 0;
        this.lastRolledDouble = false;
        this.log({
          kind: 'good',
          icon: '🎲',
          playerId: player.id,
          html: `${bName(player.name)} fait ${bGold(`${d1}-${d2}`)} et sort de la Douane !`,
        });
        this.phase = 'moving';
        return { d1, d2, sum, isDouble, playerId: player.id, outcome: 'move', fromPos, ...this._buildForwardPath(fromPos, sum) };
      }

      player.customsTurns++;
      if (player.customsTurns >= 3) {
        this.log({
          kind: 'alert',
          icon: '🛂',
          playerId: player.id,
          html: `${bName(player.name)} rate son 3e essai (${d1}-${d2}) ${bLoss('-50 M')}`,
        });
        player.inCustoms = false;
        player.customsTurns = 0;
        this.lastRolledDouble = false;
        if (!this._chargePlayer(player, 50, null, 'Amende douanière') || this.phase === 'debt' || player.bankrupt || this.phase === 'game_over') {
          return { d1, d2, sum, isDouble, playerId: player.id, outcome: 'debt', fromPos, toPos: fromPos, path: [], passedStart: false };
        }
        this.phase = 'moving';
        return { d1, d2, sum, isDouble, playerId: player.id, outcome: 'move', fromPos, ...this._buildForwardPath(fromPos, sum) };
      }

      this.lastRolledDouble = false;
      this.log({
        kind: 'info',
        icon: '🛂',
        playerId: player.id,
        html: `${bName(player.name)} fait ${d1}-${d2} — bloqué en Douane (${player.customsTurns}/3)`,
      });
      this.phase = 'await_end';
      return { d1, d2, sum, isDouble, playerId: player.id, outcome: 'stayed', fromPos, toPos: fromPos, path: [], passedStart: false };
    }

    if (isDouble) {
      this.doublesCount++;
      this.lastRolledDouble = true;
      if (this.doublesCount >= 3) {
        this.log({
          kind: 'alert',
          icon: '🚨',
          playerId: player.id,
          html: `${bName(player.name)} enchaîne 3 doubles (${d1}-${d2}) !`,
        });
        this.sendToCustoms(player);
        return { d1, d2, sum, isDouble, playerId: player.id, outcome: 'go_customs', fromPos, toPos: 10, path: [], passedStart: false };
      }
      this.log({
        kind: 'good',
        icon: '🎲',
        playerId: player.id,
        html: `${bName(player.name)} lance <b>${d1} + ${d2} = ${sum}</b> ${bGold('Double !')}`,
      });
    } else {
      this.doublesCount = 0;
      this.lastRolledDouble = false;
      this.log({
        kind: 'info',
        icon: '🎲',
        playerId: player.id,
        html: `${bName(player.name)} lance <b>${d1} + ${d2} = ${sum}</b>`,
      });
    }

    this.phase = 'moving';
    return { d1, d2, sum, isDouble, playerId: player.id, outcome: 'move', fromPos, ...this._buildForwardPath(fromPos, sum) };
  }

  completeRollMove(playerId, toPos, startBonusAlreadyGranted = false) {
    const player = this.players[playerId];
    if (!player || player.bankrupt) return;
    if (!startBonusAlreadyGranted && toPos < player.position) {
      this.grantPassStartBonus(playerId);
    }
    player.position = toPos;
    this.lastCard = null;
    this.lastSecondaryMove = null;
    this.resolveTile(player, toPos);
  }

  rollDice() {
    if (this.phase !== 'await_roll') return null;
    const player = this.currentPlayer;
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const sum = d1 + d2;
    const isDouble = d1 === d2;
    this.dice = [d1, d2];

    if (player.inCustoms) {
      if (isDouble) {
        player.inCustoms = false;
        player.customsTurns = 0;
        this.lastRolledDouble = false;
        this.log({
          kind: 'good',
          icon: '🎲',
          playerId: player.id,
          html: `${bName(player.name)} fait ${bGold(`${d1}-${d2}`)} et sort de la Douane !`,
        });
        this._movePlayerBy(player, sum);
      } else {
        player.customsTurns++;
        if (player.customsTurns >= 3) {
          this.log({
            kind: 'alert',
            icon: '🛂',
            playerId: player.id,
            html: `${bName(player.name)} rate son 3e essai (${d1}-${d2}) ${bLoss('-50 M')}`,
          });
          player.inCustoms = false;
          player.customsTurns = 0;
          this.lastRolledDouble = false;
          if (!this._chargePlayer(player, 50, null, 'Amende douanière')) {
            return { d1, d2, sum, isDouble };
          }
          this._movePlayerBy(player, sum);
        } else {
          this.lastRolledDouble = false;
          this.log({
            kind: 'info',
            icon: '🛂',
            playerId: player.id,
            html: `${bName(player.name)} fait ${d1}-${d2} — bloqué en Douane (${player.customsTurns}/3)`,
          });
          this.phase = 'await_end';
        }
      }
      return { d1, d2, sum, isDouble };
    }

    if (isDouble) {
      this.doublesCount++;
      this.lastRolledDouble = true;
      if (this.doublesCount >= 3) {
        this.log({
          kind: 'alert',
          icon: '🚨',
          playerId: player.id,
          html: `${bName(player.name)} enchaîne 3 doubles (${d1}-${d2}) !`,
        });
        this.sendToCustoms(player);
        return { d1, d2, sum, isDouble };
      }
      this.log({
        kind: 'good',
        icon: '🎲',
        playerId: player.id,
        html: `${bName(player.name)} lance <b>${d1} + ${d2} = ${sum}</b> ${bGold('Double !')}`,
      });
    } else {
      this.doublesCount = 0;
      this.lastRolledDouble = false;
      this.log({
        kind: 'info',
        icon: '🎲',
        playerId: player.id,
        html: `${bName(player.name)} lance <b>${d1} + ${d2} = ${sum}</b>`,
      });
    }

    this._movePlayerBy(player, sum);
    return { d1, d2, sum, isDouble };
  }

  _movePlayerBy(player, steps) {
    const oldPos = player.position;
    let newPos = (oldPos + steps) % 40;
    if (newPos < 0) newPos += 40;
    if (steps > 0 && newPos < oldPos) {
      player.money += 200;
      this.log({
        kind: 'good',
        icon: '🏁',
        playerId: player.id,
        html: `${bName(player.name)} passe par le Départ ${bGain('+200 M')}`,
      });
    }
    player.position = newPos;
    this.resolveTile(player, newPos);
  }

  _movePlayerTo(player, target, passStart = true) {
    const oldPos = player.position;
    if (passStart && (target < oldPos || target === 0)) {
      player.money += 200;
      this.log({
        kind: 'good',
        icon: '🏁',
        playerId: player.id,
        html: `${bName(player.name)} passe par le Départ ${bGain('+200 M')}`,
      });
    }
    player.position = target;
    this.resolveTile(player, target);
  }

  resolveTile(player, tileIndex) {
    const tile = TILES[tileIndex];
    this.lastCard = null;

    if (isOwnableTile(tile)) {
      const prop = this.properties.get(tileIndex);
      if (prop.ownerId === null) {
        this.phase = 'await_buy';
        this.log({
          kind: 'info',
          icon: '📍',
          playerId: player.id,
          replaceKey: `arrive_${this.turnNumber}_${player.id}_${tileIndex}`,
          html: `${bName(player.name)} découvre ${bCity(tile.name)} (${bGold(`${tile.price} M`)})`,
        });
        return;
      }
      if (prop.ownerId === player.id) {
        this.log({
          kind: 'info',
          icon: '🏡',
          playerId: player.id,
          html: `${bName(player.name)} rentre chez lui à ${bCity(tile.name)}`,
        });
        this.phase = 'await_end';
        return;
      }
      if (prop.mortgaged) {
        this.log({
          kind: 'info',
          icon: '🏦',
          playerId: player.id,
          html: `${bCity(tile.name)} est hypothéquée — aucun loyer.`,
        });
        this.phase = 'await_end';
        return;
      }
      const owner = this.players[prop.ownerId];
      const rent = this.calculateRent(tileIndex, this.dice[0] + this.dice[1]);
      this.log({
        kind: 'alert',
        icon: '💸',
        playerId: player.id,
        html: `${bName(player.name)} paie ${bLoss(`-${rent} M`)} à ${bName(owner.name)} (${bCity(tile.name)})`,
      });
      if (this._chargePlayer(player, rent, owner.id, `Loyer ${tile.name}`)) {
        this.phase = 'await_end';
      }
      return;
    }

    if (tile.type === 'tax') {
      this.log({
        kind: 'alert',
        icon: '🧾',
        playerId: player.id,
        html: `${bName(player.name)} règle ${bCity(tile.name)} ${bLoss(`-${tile.amount} M`)}`,
      });
      if (this._chargePlayer(player, tile.amount, null, tile.name)) {
        this.phase = 'await_end';
      }
      return;
    }

    if (tile.type === 'go_customs') {
      this.lastSecondaryMove = { playerId: player.id, fromPos: tileIndex, toPos: 10, kind: 'customs', delta: 0 };
      this.sendToCustoms(player);
      return;
    }

    if (tile.type === 'news' || tile.type === 'unexpected') {
      this._drawCard(player, tile.type);
      return;
    }

    if (tile.type === 'freezone') {
      this.log({
        kind: 'info',
        icon: '🌴',
        playerId: player.id,
        html: `${bName(player.name)} souffle en Zone Franche.`,
      });
    } else if (tile.type === 'customs') {
      this.log({
        kind: 'info',
        icon: '🛂',
        playerId: player.id,
        html: `${bName(player.name)} passe en simple visite à la Douane.`,
      });
    }
    this.phase = 'await_end';
  }

  _drawCard(player, deckType) {
    const deck = deckType === 'news' ? this.newsDeck : this.unexpectedDeck;
    const card = deck.shift();
    deck.push(card);
    this.lastCard = { deck: deckType, card, playerName: player.name };
    this.log({
      kind: 'card',
      icon: deckType === 'news' ? '🌐' : '⚡',
      playerId: player.id,
      html: `${bName(player.name)} tire ${bGold(card.title)} — ${escapeHtml(card.text)}`,
    });

    const ef = card.effect;
    if (ef.type === 'money') {
      if (ef.amount >= 0) {
        player.money += ef.amount;
        this.phase = 'await_end';
      } else {
        if (this._chargePlayer(player, -ef.amount, null, card.title)) {
          this.phase = 'await_end';
        }
      }
      return;
    }
    if (ef.type === 'pass') {
      player.customsPasses++;
      this.phase = 'await_end';
      return;
    }
    if (ef.type === 'customs') {
      this.lastSecondaryMove = { playerId: player.id, fromPos: player.position, toPos: 10, kind: 'customs', delta: 0 };
      this.sendToCustoms(player);
      return;
    }
    if (ef.type === 'move') {
      this.lastSecondaryMove = { playerId: player.id, fromPos: player.position, toPos: ef.target, kind: 'move', delta: 0 };
      this._movePlayerTo(player, ef.target, ef.passStart);
      return;
    }
    if (ef.type === 'move_rel') {
      const targetPos = (player.position + ef.delta + 40) % 40;
      this.lastSecondaryMove = { playerId: player.id, fromPos: player.position, toPos: targetPos, kind: 'move_rel', delta: ef.delta };
      this._movePlayerBy(player, ef.delta);
      return;
    }
    if (ef.type === 'repairs') {
      let resCount = 0;
      let towerCount = 0;
      for (const prop of this.properties.values()) {
        if (prop.ownerId === player.id) {
          if (prop.level === 5) towerCount++;
          else resCount += prop.level;
        }
      }
      const total = resCount * ef.perRes + towerCount * ef.perTower;
      if (total > 0) {
        if (this._chargePlayer(player, total, null, card.title)) this.phase = 'await_end';
      } else {
        this.phase = 'await_end';
      }
      return;
    }
    if (ef.type === 'collect_all') {
      for (const other of this.getActivePlayers()) {
        if (other.id === player.id) continue;
        const paid = Math.min(other.money, ef.amount);
        other.money -= paid;
        player.money += paid;
      }
      this.phase = 'await_end';
      return;
    }
    if (ef.type === 'pay_all') {
      const others = this.getActivePlayers().filter((o) => o.id !== player.id);
      const total = others.length * ef.amount;
      if (player.money >= total) {
        player.money -= total;
        for (const o of others) o.money += ef.amount;
        this.phase = 'await_end';
      } else {
        this._chargePlayer(player, total, null, card.title);
      }
    }
  }

  buyCurrentTile() {
    if (this.phase !== 'await_buy') return false;
    const player = this.currentPlayer;
    const tile = TILES[player.position];
    const prop = this.properties.get(tile.index);
    if (!prop || prop.ownerId !== null || player.money < tile.price) return false;
    player.money -= tile.price;
    prop.ownerId = player.id;
    this.log({
      kind: 'good',
      icon: '🏷️',
      playerId: player.id,
      replaceKey: `arrive_${this.turnNumber}_${player.id}_${tile.index}`,
      html: `${bName(player.name)} achète ${bCity(tile.name)} ${bGain(`-${tile.price} M`)}`,
    });
    this.phase = 'await_end';
    return true;
  }

  declineBuy() {
    if (this.phase !== 'await_buy') return false;
    const player = this.currentPlayer;
    const tile = TILES[player.position];
    this.log({
      kind: 'info',
      icon: '⏭️',
      playerId: player.id,
      replaceKey: `arrive_${this.turnNumber}_${player.id}_${tile.index}`,
      html: `${bName(player.name)} passe son tour sur ${bCity(tile.name)}.`,
    });
    this.phase = 'await_end';
    return true;
  }

  // ===== DETTE & FAILLITE =====
  _chargePlayer(player, amount, creditorId, reason) {
    if (player.money >= amount) {
      player.money -= amount;
      if (creditorId !== null) this.players[creditorId].money += amount;
      return true;
    }
    this.pendingDebt = { amount, creditorId, reason };
    this.phase = 'debt';
    if (player.isBot) {
      this._botTryResolveDebt(player);
    }
    return this.phase !== 'debt';
  }

  settleDebt() {
    if (this.phase !== 'debt' || !this.pendingDebt) return false;
    const player = this.currentPlayer;
    if (player.money < this.pendingDebt.amount) return false;
    player.money -= this.pendingDebt.amount;
    if (this.pendingDebt.creditorId !== null) {
      this.players[this.pendingDebt.creditorId].money += this.pendingDebt.amount;
    }
    this.log({
      kind: 'money',
      icon: '✅',
      playerId: player.id,
      html: `${bName(player.name)} règle sa dette ${bLoss(`-${this.pendingDebt.amount} M`)} (${escapeHtml(this.pendingDebt.reason)})`,
    });
    this.pendingDebt = null;
    this.phase = 'await_end';
    return true;
  }

  declareBankruptcy() {
    if (this.phase !== 'debt' && !this.currentPlayer) return false;
    const player = this.currentPlayer;
    const creditorId = this.pendingDebt?.creditorId ?? null;

    if (creditorId !== null) {
      const creditor = this.players[creditorId];
      creditor.money += Math.max(0, player.money);
      creditor.customsPasses += player.customsPasses;
      for (const prop of this.properties.values()) {
        if (prop.ownerId === player.id) {
          prop.ownerId = creditor.id;
          prop.level = 0;
        }
      }
      this.log({
        kind: 'alert',
        icon: '💥',
        playerId: player.id,
        html: `${bName(player.name)} fait ${bLoss('FAILLITE')} — biens cédés à ${bName(creditor.name)}`,
      });
    } else {
      for (const prop of this.properties.values()) {
        if (prop.ownerId === player.id) {
          prop.ownerId = null;
          prop.level = 0;
          prop.mortgaged = false;
        }
      }
      this.log({
        kind: 'alert',
        icon: '💥',
        playerId: player.id,
        html: `${bName(player.name)} fait ${bLoss('FAILLITE')} — biens rendus à la banque`,
      });
    }

    player.money = 0;
    player.customsPasses = 0;
    player.bankrupt = true;
    this.pendingDebt = null;
    this.lastRolledDouble = false;
    this.doublesCount = 0;

    const alive = this.getActivePlayers();
    if (alive.length <= 1) {
      this.winnerId = alive[0]?.id ?? null;
      this.phase = 'game_over';
      if (alive[0]) {
        this.log({
          kind: 'good',
          icon: '🏆',
          playerId: alive[0].id,
          html: `${bName(alive[0].name)} remporte ${bGold('Monopolis')} !`,
        });
      }
      return true;
    }

    this._advanceToNextPlayer();
    return true;
  }

  endTurn() {
    if (this.phase !== 'await_end') return false;
    const player = this.currentPlayer;
    if (this.lastRolledDouble && !player.inCustoms && !player.bankrupt) {
      this.phase = 'await_roll';
      this.log({
        kind: 'good',
        icon: '🎲',
        playerId: player.id,
        html: `${bName(player.name)} rejoue grâce au ${bGold('Double !')}`,
      });
      return true;
    }
    this._advanceToNextPlayer();
    return true;
  }

  _advanceToNextPlayer() {
    let safety = 0;
    do {
      this.currentPlayerIdx = (this.currentPlayerIdx + 1) % this.players.length;
      if (this.currentPlayerIdx === 0) this.turnNumber++;
      safety++;
    } while (this.players[this.currentPlayerIdx].bankrupt && safety < this.players.length + 2);
    this.doublesCount = 0;
    this.lastRolledDouble = false;
    this.phase = 'await_roll';
  }

  // ===== IA DES BOTS =====
  _botTryResolveDebt(bot) {
    let guard = 0;
    while (bot.money < this.pendingDebt.amount && guard++ < 40) {
      const sellable = this.getOwnedTiles(bot.id).find((t) => this.canSellBuilding(bot.id, t.index));
      if (!sellable) break;
      this.sellBuilding(bot.id, sellable.index);
    }
    while (bot.money < this.pendingDebt.amount && guard++ < 80) {
      const mort = this.getOwnedTiles(bot.id)
        .filter((t) => this.canMortgage(bot.id, t.index))
        .sort((a, b) => a.price - b.price)[0];
      if (!mort) break;
      this.toggleMortgage(bot.id, mort.index);
    }
    if (bot.money >= this.pendingDebt.amount) {
      this.settleDebt();
    } else {
      this.declareBankruptcy();
    }
  }

  botManagePortfolio(bot) {
    for (const tile of this.getOwnedTiles(bot.id)) {
      const cost = Math.round(tile.price * 0.55);
      if (this.canUnmortgage(bot.id, tile.index) && bot.money - cost > 420) {
        this.toggleMortgage(bot.id, tile.index);
      }
    }
    const builtTiles = [];
    let built = 0;
    while (built < 4) {
      const buildable = this.getOwnedTiles(bot.id)
        .filter((t) => this.canBuild(bot.id, t.index) && bot.money - t.buildCost >= 220)
        .sort((a, b) => b.price - a.price)[0];
      if (!buildable) break;
      this.buildOnTile(bot.id, buildable.index);
      builtTiles.push(buildable.index);
      built++;
    }
    return builtTiles;
  }

  getNetWorth(playerId) {
    const p = this.players[playerId];
    if (!p || p.bankrupt) return 0;
    let total = p.money;
    for (const [idx, prop] of this.properties.entries()) {
      if (prop.ownerId === playerId) {
        const tile = TILES[idx];
        total += prop.mortgaged ? Math.floor(tile.price * 0.5) : tile.price;
        if (tile.buildCost) total += prop.level * tile.buildCost;
      }
    }
    return total;
  }

  // ===== SÉRIALISATION MULTIJOUEUR EN LIGNE =====
  serializeState() {
    return {
      players: this.players.map((p) => ({ ...p })),
      properties: [...this.properties.entries()].map(([k, v]) => [k, { ...v }]),
      currentPlayerIdx: this.currentPlayerIdx,
      phase: this.phase,
      dice: [...this.dice],
      doublesCount: this.doublesCount,
      lastRolledDouble: this.lastRolledDouble,
      pendingDebt: this.pendingDebt ? { ...this.pendingDebt } : null,
      lastCard: this.lastCard ? { ...this.lastCard, card: { ...this.lastCard.card } } : null,
      winnerId: this.winnerId,
      logs: this.logs.map((l) => ({ ...l })),
      turnNumber: this.turnNumber,
    };
  }

  applySnapshot(snap) {
    if (!snap || !Array.isArray(snap.players)) return;
    this.players = snap.players.map((p) => ({ ...p }));
    this.properties = new Map((snap.properties || []).map(([k, v]) => [Number(k), { ...v }]));
    this.currentPlayerIdx = Number(snap.currentPlayerIdx) || 0;
    this.phase = snap.phase || 'await_roll';
    this.dice = Array.isArray(snap.dice) ? [...snap.dice] : [1, 1];
    this.doublesCount = Number(snap.doublesCount) || 0;
    this.lastRolledDouble = !!snap.lastRolledDouble;
    this.pendingDebt = snap.pendingDebt ? { ...snap.pendingDebt } : null;
    this.lastCard = snap.lastCard ? { ...snap.lastCard, card: { ...snap.lastCard.card } } : null;
    this.winnerId = snap.winnerId ?? null;
    this.logs = Array.isArray(snap.logs) ? snap.logs.map((l) => ({ ...l })) : [];
    this.turnNumber = Number(snap.turnNumber) || 1;
    this.lastSecondaryMove = null;
  }
}

// Moteur de règles de CAPITAL EMPIRE (100 % JS vanilla, sans dépendance).

import { TILES, COUNTRIES, NEWS_CARDS, UNEXPECTED_CARDS, getCountryTiles } from './board.js';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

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
    this.winnerId = null;
    this.logs = [];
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
    this.winnerId = null;
    this.turnNumber = 1;
    this.logs = [];
    this.log(`Nouvelle partie lancée avec ${this.players.length} joueurs (1 500 M chacun).`);
  }

  log(msg, type = 'info') {
    this.logs.unshift({ msg, type, turn: this.turnNumber });
    if (this.logs.length > 45) this.logs.pop();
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
    const label = prop.level === 5 ? 'un gratte-ciel 🏙️' : `une résidence #${prop.level} 🏠`;
    this.log(`${player.name} construit ${label} à ${tile.name} (-${tile.buildCost} M).`, 'build');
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
    this.log(`${player.name} revend un bâtiment à ${tile.name} (+${refund} M).`, 'money');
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
      this.log(`${player.name} lève l'hypothèque de ${tile.name} (-${cost} M).`, 'money');
      return true;
    }

    if (!this.canMortgage(playerId, tileIndex)) return false;
    const value = Math.floor(tile.price * 0.5);
    prop.mortgaged = true;
    player.money += value;
    this.log(`${player.name} hypothèque ${tile.name} (+${value} M).`, 'money');
    return true;
  }

  // ===== DOUANE / CONTRÔLE =====
  sendToCustoms(player) {
    player.position = 10;
    player.inCustoms = true;
    player.customsTurns = 0;
    this.lastRolledDouble = false;
    this.doublesCount = 0;
    this.log(`${player.name} est envoyé en Contrôle Douanier !`, 'alert');
    this.phase = 'await_end';
  }

  payCustomsFine() {
    const player = this.currentPlayer;
    if (!player || !player.inCustoms || this.phase !== 'await_roll') return false;
    if (player.money < 50) return false;
    player.money -= 50;
    player.inCustoms = false;
    player.customsTurns = 0;
    this.log(`${player.name} paie 50 M et quitte le Contrôle Douanier.`, 'money');
    return true;
  }

  useCustomsPass() {
    const player = this.currentPlayer;
    if (!player || !player.inCustoms || player.customsPasses <= 0 || this.phase !== 'await_roll') return false;
    player.customsPasses--;
    player.inCustoms = false;
    player.customsTurns = 0;
    this.log(`${player.name} utilise un Laissez-passer et quitte la Douane.`, 'good');
    return true;
  }

  // ===== DÉS & DÉPLACEMENT =====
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
        this.lastRolledDouble = false; // Sortie sur double = pas de lancer bonus
        this.log(`${player.name} fait un double (${d1}-${d2}) et sort de la Douane !`, 'good');
        this._movePlayerBy(player, sum);
      } else {
        player.customsTurns++;
        if (player.customsTurns >= 3) {
          this.log(`${player.name} rate son 3e essai (${d1}-${d2}) et doit payer 50 M.`, 'alert');
          player.inCustoms = false;
          player.customsTurns = 0;
          this.lastRolledDouble = false;
          if (!this._chargePlayer(player, 50, null, 'Amende douanière')) {
            return { d1, d2, sum, isDouble };
          }
          this._movePlayerBy(player, sum);
        } else {
          this.lastRolledDouble = false;
          this.log(`${player.name} fait ${d1}-${d2} et reste en Douane (${player.customsTurns}/3).`, 'info');
          this.phase = 'await_end';
        }
      }
      return { d1, d2, sum, isDouble };
    }

    if (isDouble) {
      this.doublesCount++;
      this.lastRolledDouble = true;
      if (this.doublesCount >= 3) {
        this.log(`${player.name} enchaîne 3 doubles (${d1}-${d2}) !`, 'alert');
        this.sendToCustoms(player);
        return { d1, d2, sum, isDouble };
      }
      this.log(`${player.name} lance ${d1} + ${d2} = ${sum} (Double !).`, 'good');
    } else {
      this.doublesCount = 0;
      this.lastRolledDouble = false;
      this.log(`${player.name} lance ${d1} + ${d2} = ${sum}.`, 'info');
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
      this.log(`${player.name} passe par le Départ (+200 M).`, 'good');
    }
    player.position = newPos;
    this.resolveTile(player, newPos);
  }

  _movePlayerTo(player, target, passStart = true) {
    const oldPos = player.position;
    if (passStart && (target < oldPos || target === 0)) {
      player.money += 200;
      this.log(`${player.name} passe par le Départ (+200 M).`, 'good');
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
        this.log(`${player.name} arrive à ${tile.name} (disponible à ${tile.price} M).`, 'info');
        return;
      }
      if (prop.ownerId === player.id) {
        this.log(`${player.name} arrive sur sa propriété ${tile.name}.`, 'info');
        this.phase = 'await_end';
        return;
      }
      if (prop.mortgaged) {
        this.log(`${tile.name} est hypothéquée : aucun loyer à payer.`, 'info');
        this.phase = 'await_end';
        return;
      }
      const owner = this.players[prop.ownerId];
      const rent = this.calculateRent(tileIndex, this.dice[0] + this.dice[1]);
      this.log(`${player.name} doit ${rent} M de loyer à ${owner.name} (${tile.name}).`, 'alert');
      if (this._chargePlayer(player, rent, owner.id, `Loyer ${tile.name}`)) {
        this.phase = 'await_end';
      }
      return;
    }

    if (tile.type === 'tax') {
      this.log(`${player.name} paie ${tile.amount} M (${tile.name}).`, 'alert');
      if (this._chargePlayer(player, tile.amount, null, tile.name)) {
        this.phase = 'await_end';
      }
      return;
    }

    if (tile.type === 'go_customs') {
      this.sendToCustoms(player);
      return;
    }

    if (tile.type === 'news' || tile.type === 'unexpected') {
      this._drawCard(player, tile.type);
      return;
    }

    if (tile.type === 'freezone') {
      this.log(`${player.name} se repose en Zone Franche.`, 'info');
    } else if (tile.type === 'customs') {
      this.log(`${player.name} est en simple visite à la Douane.`, 'info');
    }
    this.phase = 'await_end';
  }

  _drawCard(player, deckType) {
    const deck = deckType === 'news' ? this.newsDeck : this.unexpectedDeck;
    const card = deck.shift();
    deck.push(card);
    this.lastCard = { deck: deckType, card, playerName: player.name };
    this.log(`Carte ${deckType === 'news' ? 'Actualité Mondiale' : 'Imprévu'} — ${card.title} : ${card.text}`, 'card');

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
      this.sendToCustoms(player);
      return;
    }
    if (ef.type === 'move') {
      this._movePlayerTo(player, ef.target, ef.passStart);
      return;
    }
    if (ef.type === 'move_rel') {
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
    this.log(`${player.name} achète ${tile.name} pour ${tile.price} M !`, 'good');
    this.phase = 'await_end';
    return true;
  }

  declineBuy() {
    if (this.phase !== 'await_buy') return false;
    const player = this.currentPlayer;
    this.log(`${player.name} choisit de ne pas acheter ${TILES[player.position].name}.`, 'info');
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
    this.log(`${player.name} règle sa dette de ${this.pendingDebt.amount} M (${this.pendingDebt.reason}).`, 'money');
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
      this.log(`${player.name} est en FAILLITE ! Ses biens vont à ${creditor.name}.`, 'alert');
    } else {
      for (const prop of this.properties.values()) {
        if (prop.ownerId === player.id) {
          prop.ownerId = null;
          prop.level = 0;
          prop.mortgaged = false;
        }
      }
      this.log(`${player.name} est en FAILLITE ! Ses biens retournent à la banque.`, 'alert');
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
      if (alive[0]) this.log(`🏆 ${alive[0].name} remporte CAPITAL EMPIRE !`, 'good');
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
      this.log(`${player.name} rejoue grâce à son double !`, 'good');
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
    // 1. Vendre les bâtiments
    let guard = 0;
    while (bot.money < this.pendingDebt.amount && guard++ < 40) {
      const sellable = this.getOwnedTiles(bot.id).find((t) => this.canSellBuilding(bot.id, t.index));
      if (!sellable) break;
      this.sellBuilding(bot.id, sellable.index);
    }
    // 2. Hypothéquer les propriétés les moins rentables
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
    // Lever hypothèques si trésorerie confortable
    for (const tile of this.getOwnedTiles(bot.id)) {
      const cost = Math.round(tile.price * 0.55);
      if (this.canUnmortgage(bot.id, tile.index) && bot.money - cost > 420) {
        this.toggleMortgage(bot.id, tile.index);
      }
    }
    // Construire sur les monopoles en gardant une réserve de sécurité
    let built = 0;
    while (built < 4) {
      const buildable = this.getOwnedTiles(bot.id)
        .filter((t) => this.canBuild(bot.id, t.index) && bot.money - t.buildCost >= 220)
        .sort((a, b) => b.price - a.price)[0];
      if (!buildable) break;
      this.buildOnTile(bot.id, buildable.index);
      built++;
    }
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
}

// Moteur de règles complet pour Skyjo (150 cartes, manches jusqu'à 100 pts, IA probabiliste).

import { Deck, CARD_DISTRIBUTION } from './deck.js';

export const PLAYER_PRESETS = [
  { color: '#f59e0b', icon: '👑', defaultName: 'Joueur 1', botName: 'Vega-IA' },
  { color: '#38bdf8', icon: '🎯', defaultName: 'Joueur 2', botName: 'Nova-IA' },
  { color: '#22c55e', icon: '💎', defaultName: 'Joueur 3', botName: 'Zéphyr-IA' },
  { color: '#f472b6', icon: '⚡', defaultName: 'Joueur 4', botName: 'Pulse-IA' },
];

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (s) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[s]));
}

export class SkyjoGame {
  constructor() {
    this.deck = new Deck();
    this.players = [];
    this.mode = 'solo';
    this.roundNumber = 0;
    this.roundHistory = []; // Array of [{ playerId, rawScore, roundScore, doubled, isEnder }]
    this.lastRoundSummary = null;
    this.currentPlayerIdx = 0;
    this.initialFlipPlayerIdx = 0;
    this.phase = 'setup';
    // 'setup' | 'initial_flip' | 'choose_source' | 'must_swap_discard' | 'drawn_decision' | 'must_flip_hidden' | 'round_over' | 'game_over'
    this.drawnCard = null;
    this.drawnFrom = null; // 'deck' | 'discard' | null
    this.roundEnderId = null;
    this.finalTurnsRemaining = 0;
    this.winnerId = null;
    this.lastClearedEvents = []; // [{ playerId, col, value }]
    this.logs = [];
    this._logSeq = 1;
  }

  startMatch({ mode = 'solo', playerConfigs }) {
    this.mode = mode;
    this.players = playerConfigs.map((cfg, idx) => ({
      id: idx,
      name: (cfg.name || `Joueur ${idx + 1}`).trim().slice(0, 16),
      color: cfg.color,
      icon: cfg.icon,
      isBot: !!cfg.isBot,
      totalScore: 0,
      roundScores: [],
      grid: [],
      initialFlips: 0,
    }));
    this.roundNumber = 0;
    this.roundHistory = [];
    this.lastRoundSummary = null;
    this.winnerId = null;
    this.logs = [];
    this.startRound();
  }

  startRound() {
    this.roundNumber++;
    this.deck.resetAndShuffle();
    this.drawnCard = null;
    this.drawnFrom = null;
    this.roundEnderId = null;
    this.finalTurnsRemaining = 0;
    this.lastClearedEvents = [];
    this.lastRoundSummary = null;

    for (const p of this.players) {
      p.grid = [];
      p.initialFlips = 0;
      for (let i = 0; i < 12; i++) {
        const card = this.deck.draw();
        card.revealed = false;
        card.cleared = false;
        p.grid.push(card);
      }
    }

    const firstDiscard = this.deck.draw();
    this.deck.discard(firstDiscard);

    this.phase = 'initial_flip';
    this.initialFlipPlayerIdx = 0;
    this.currentPlayerIdx = 0;
    this.log({
      icon: '🃏',
      playerId: null,
      html: `<b>Manche ${this.roundNumber}</b> — Retourne 2 cartes pour commencer !`,
    });
  }

  log({ icon = 'ℹ️', playerId = null, html = '', kind = 'info' }) {
    const p = playerId !== null && playerId !== undefined ? this.players[playerId] : null;
    this.logs.unshift({
      id: this._logSeq++,
      icon,
      kind,
      playerColor: p ? p.color : '#64748b',
      html,
    });
    if (this.logs.length > 32) this.logs.pop();
  }

  get currentPlayer() {
    if (this.phase === 'initial_flip') {
      return this.players[this.initialFlipPlayerIdx] || null;
    }
    return this.players[this.currentPlayerIdx] || null;
  }

  getVisibleScore(playerId) {
    const p = this.players[playerId];
    if (!p) return 0;
    let sum = 0;
    for (const c of p.grid) {
      if (!c.cleared && c.revealed) sum += c.value;
    }
    return sum;
  }

  getHiddenSlots(playerId) {
    const p = this.players[playerId];
    if (!p) return [];
    const out = [];
    for (let i = 0; i < 12; i++) {
      if (!p.grid[i].cleared && !p.grid[i].revealed) out.push(i);
    }
    return out;
  }

  getActiveSlots(playerId) {
    const p = this.players[playerId];
    if (!p) return [];
    const out = [];
    for (let i = 0; i < 12; i++) {
      if (!p.grid[i].cleared) out.push(i);
    }
    return out;
  }

  // ===== INITIAL 2-CARD FLIP =====
  flipInitialCard(playerId, slotIndex) {
    if (this.phase !== 'initial_flip') return false;
    const p = this.players[playerId];
    if (!p || p.id !== this.initialFlipPlayerIdx) return false;
    if (p.initialFlips >= 2) return false;
    const card = p.grid[slotIndex];
    if (!card || card.cleared || card.revealed) return false;

    card.revealed = true;
    p.initialFlips++;

    if (p.initialFlips >= 2) {
      const sum = this.getVisibleScore(p.id);
      this.log({
        icon: '👀',
        playerId: p.id,
        html: `<b>${escapeHtml(p.name)}</b> révèle ses 2 cartes (somme : <span class="badge">${sum}</span>)`,
      });

      // Advance to next player needing initial flips
      const nextIdx = this.players.findIndex((pl) => pl.initialFlips < 2);
      if (nextIdx !== -1) {
        this.initialFlipPlayerIdx = nextIdx;
        this.currentPlayerIdx = nextIdx;
      } else {
        // Determine starting player: highest 2-card sum
        let bestIdx = 0;
        let bestSum = -Infinity;
        for (let i = 0; i < this.players.length; i++) {
          const s = this.getVisibleScore(i);
          if (s > bestSum) {
            bestSum = s;
            bestIdx = i;
          }
        }
        this.currentPlayerIdx = bestIdx;
        this.phase = 'choose_source';
        const starter = this.players[bestIdx];
        this.log({
          icon: '🚦',
          playerId: starter.id,
          kind: 'good',
          html: `<b>${escapeHtml(starter.name)}</b> a la plus haute somme (${bestSum}) et commence !`,
        });
      }
    }
    return true;
  }

  // ===== TURN ACTIONS =====
  takeFromDiscard() {
    if (this.phase !== 'choose_source') return false;
    const card = this.deck.takeDiscard();
    if (!card) return false;
    this.drawnCard = card;
    this.drawnFrom = 'discard';
    this.phase = 'must_swap_discard';
    const p = this.currentPlayer;
    this.log({
      icon: '♻️',
      playerId: p.id,
      html: `<b>${escapeHtml(p.name)}</b> prend <span class="badge">${card.value}</span> de la défausse`,
    });
    return true;
  }

  drawFromDeck() {
    if (this.phase !== 'choose_source') return false;
    const card = this.deck.draw();
    if (!card) return false;
    card.revealed = true;
    this.drawnCard = card;
    this.drawnFrom = 'deck';
    this.phase = 'drawn_decision';
    const p = this.currentPlayer;
    this.log({
      icon: '🎴',
      playerId: p.id,
      html: `<b>${escapeHtml(p.name)}</b> pioche une carte`,
    });
    return true;
  }

  swapDrawnWithSlot(slotIndex) {
    if (this.phase !== 'must_swap_discard' && this.phase !== 'drawn_decision') return false;
    const p = this.currentPlayer;
    const target = p.grid[slotIndex];
    if (!this.drawnCard || !target || target.cleared) return false;

    const incoming = this.drawnCard;
    incoming.revealed = true;
    incoming.cleared = false;

    target.revealed = true;
    p.grid[slotIndex] = incoming;
    this.deck.discard(target);

    this.log({
      icon: '🔄',
      playerId: p.id,
      html: `<b>${escapeHtml(p.name)}</b> place <span class="badge good">${incoming.value}</span> et défausse <span class="badge">${target.value}</span>`,
    });

    this.drawnCard = null;
    this.drawnFrom = null;
    this._afterTurnAction(p);
    return true;
  }

  discardDrawnCard() {
    if (this.phase !== 'drawn_decision' || !this.drawnCard) return false;
    const p = this.currentPlayer;
    const discarded = this.drawnCard;
    this.deck.discard(discarded);
    this.drawnCard = null;
    this.drawnFrom = null;

    this.log({
      icon: '🗑️',
      playerId: p.id,
      html: `<b>${escapeHtml(p.name)}</b> défausse <span class="badge">${discarded.value}</span> et doit retourner une carte`,
    });

    if (this.getHiddenSlots(p.id).length > 0) {
      this.phase = 'must_flip_hidden';
    } else {
      this._afterTurnAction(p);
    }
    return true;
  }

  flipHiddenSlot(slotIndex) {
    if (this.phase !== 'must_flip_hidden') return false;
    const p = this.currentPlayer;
    const card = p.grid[slotIndex];
    if (!card || card.cleared || card.revealed) return false;
    card.revealed = true;
    this.log({
      icon: '✨',
      playerId: p.id,
      html: `<b>${escapeHtml(p.name)}</b> révèle <span class="badge">${card.value}</span>`,
    });
    this._afterTurnAction(p);
    return true;
  }

  // ===== COLUMN ELIMINATION =====
  _checkColumns(player) {
    const cleared = [];
    for (let col = 0; col < 4; col++) {
      const i1 = col;
      const i2 = col + 4;
      const i3 = col + 8;
      const c1 = player.grid[i1];
      const c2 = player.grid[i2];
      const c3 = player.grid[i3];
      if (!c1.cleared && !c2.cleared && !c3.cleared &&
          c1.revealed && c2.revealed && c3.revealed &&
          c1.value === c2.value && c2.value === c3.value) {
        const val = c1.value;
        for (const c of [c1, c2, c3]) {
          c.cleared = true;
          this.deck.discard({ id: c.id, value: c.value, revealed: true, cleared: false });
        }
        cleared.push({ playerId: player.id, col, value: val });
        this.log({
          icon: '💥',
          playerId: player.id,
          kind: 'good',
          html: `<b>${escapeHtml(player.name)}</b> élimine une colonne de <span class="badge good">${val}</span> (0 pt) !`,
        });
      }
    }
    return cleared;
  }

  // ===== END OF TURN / ROUND / MATCH =====
  _afterTurnAction(player) {
    this.lastClearedEvents = this._checkColumns(player);

    const hiddenLeft = this.getHiddenSlots(player.id).length;
    if (this.roundEnderId === null && hiddenLeft === 0) {
      this.roundEnderId = player.id;
      this.finalTurnsRemaining = this.players.length - 1;
      this.log({
        icon: '🔔',
        playerId: player.id,
        kind: 'alert',
        html: `<b>${escapeHtml(player.name)}</b> a tout révélé ! <b>Dernier tour</b> pour les autres.`,
      });
    } else if (this.roundEnderId !== null) {
      this.finalTurnsRemaining--;
    }

    if (this.roundEnderId !== null && this.finalTurnsRemaining <= 0) {
      this._finishRound();
      return;
    }

    this.currentPlayerIdx = (this.currentPlayerIdx + 1) % this.players.length;
    this.phase = 'choose_source';
  }

  _finishRound() {
    // 1. Reveal all remaining cards & check any final identical columns
    for (const p of this.players) {
      for (const c of p.grid) {
        if (!c.cleared) c.revealed = true;
      }
      const extra = this._checkColumns(p);
      this.lastClearedEvents.push(...extra);
    }

    // 2. Compute raw scores
    const results = this.players.map((p) => {
      const rawScore = p.grid.reduce((acc, c) => acc + (c.cleared ? 0 : c.value), 0);
      return {
        playerId: p.id,
        name: p.name,
        icon: p.icon,
        color: p.color,
        rawScore,
        roundScore: rawScore,
        doubled: false,
        isEnder: p.id === this.roundEnderId,
      };
    });

    // 3. Doubling rule: if round ender does NOT have strictly the lowest raw score (even tie), double positive points!
    if (this.roundEnderId !== null) {
      const enderRes = results.find((r) => r.playerId === this.roundEnderId);
      const minOther = Math.min(...results.filter((r) => r.playerId !== this.roundEnderId).map((r) => r.rawScore));
      if (enderRes && enderRes.rawScore > 0 && enderRes.rawScore >= minOther) {
        enderRes.doubled = true;
        enderRes.roundScore = enderRes.rawScore * 2;
        this.log({
          icon: '⚠️',
          playerId: enderRes.playerId,
          kind: 'alert',
          html: `<b>${escapeHtml(enderRes.name)}</b> n'a pas le plus bas score : <span class="badge loss">${enderRes.rawScore} × 2 = ${enderRes.roundScore}</span> !`,
        });
      }
    }

    // 4. Add to cumulative scores
    for (const r of results) {
      const p = this.players[r.playerId];
      p.roundScores.push(r.roundScore);
      p.totalScore += r.roundScore;
      r.totalScore = p.totalScore;
    }

    this.roundHistory.push(results);
    this.lastRoundSummary = {
      roundNumber: this.roundNumber,
      results,
    };

    // 5. Check >= 100 pts end-of-match trigger
    const reachedLimit = this.players.some((p) => p.totalScore >= 100);
    if (reachedLimit) {
      let best = this.players[0];
      for (const p of this.players) {
        if (p.totalScore < best.totalScore) best = p;
      }
      this.winnerId = best.id;
      this.phase = 'game_over';
      this.log({
        icon: '🏆',
        playerId: best.id,
        kind: 'good',
        html: `<b>${escapeHtml(best.name)}</b> gagne la partie avec <span class="badge good">${best.totalScore} pts</span> !`,
      });
    } else {
      this.phase = 'round_over';
    }
  }

  // ===== IA PROBABILISTE (calcul de moyenne restante, colonnes, timing fin de manche) =====
  estimateHiddenValue(viewerId) {
    // Count all known cards (revealed across all grids + discard pile)
    const counts = new Map();
    for (const e of CARD_DISTRIBUTION) counts.set(e.value, e.count);

    const markSeen = (val) => {
      const cur = counts.get(val) || 0;
      if (cur > 0) counts.set(val, cur - 1);
    };

    for (const p of this.players) {
      for (const c of p.grid) {
        if (!c.cleared && c.revealed) markSeen(c.value);
      }
    }
    for (const c of this.deck.discardPile) markSeen(c.value);
    if (this.drawnCard && this.drawnFrom === 'deck' && this.currentPlayer?.id === viewerId) {
      markSeen(this.drawnCard.value);
    }

    let totalCards = 0;
    let totalValue = 0;
    for (const [val, cnt] of counts.entries()) {
      totalCards += cnt;
      totalValue += val * cnt;
    }
    return totalCards > 0 ? totalValue / totalCards : 5.0;
  }

  _columnMatchScore(player, col, value) {
    const idxs = [col, col + 4, col + 8];
    const active = idxs.map((i) => player.grid[i]).filter((c) => !c.cleared);
    if (active.length !== 3) return { matches: 0, hiddenInCol: 0 };
    const revealedSame = active.filter((c) => c.revealed && c.value === value).length;
    const revealedDiff = active.filter((c) => c.revealed && c.value !== value).length;
    const hiddenInCol = active.filter((c) => !c.revealed).length;
    if (revealedDiff > 0) return { matches: 0, hiddenInCol };
    return { matches: revealedSame, hiddenInCol };
  }

  _bestSwapForCard(player, value) {
    const avgHidden = this.estimateHiddenValue(player.id);
    const hiddenSlots = this.getHiddenSlots(player.id);
    let bestSlot = -1;
    let bestGain = -Infinity;

    for (let i = 0; i < 12; i++) {
      const c = player.grid[i];
      if (c.cleared) continue;
      const col = i % 4;

      // Current value contribution of this slot
      const slotVal = c.revealed ? c.value : avgHidden;
      let gain = slotVal - value;

      // Huge bonus for completing a 3-of-a-kind column (removes all 3 cards!)
      const { matches, hiddenInCol } = this._columnMatchScore(player, col, value);
      if (matches === 2 && (c.revealed ? c.value !== value : true)) {
        gain += Math.max(10, value * 3 + 4);
      } else if (matches === 1 && (!c.revealed || c.value > value)) {
        // Pair-building bonus if card value is reasonable
        gain += value <= 6 ? 4.5 : 1.5;
      }

      // Penalty for breaking an existing revealed pair
      if (c.revealed && c.value !== value) {
        const pairInfo = this._columnMatchScore(player, col, c.value);
        if (pairInfo.matches === 2) gain -= 9;
      }

      // End-of-round timing safety: avoid flipping the last hidden card if score looks dangerously high
      if (!c.revealed && hiddenSlots.length === 1 && this.roundEnderId === null) {
        const projected = this.getVisibleScore(player.id) + value;
        const minOppEst = Math.min(
          ...this.players
            .filter((o) => o.id !== player.id)
            .map((o) => this.getVisibleScore(o.id) + this.getHiddenSlots(o.id).length * (avgHidden - 0.5))
        );
        if (projected >= minOppEst) gain -= 8;
      }

      // Mild nudge toward resolving columns with fewer unknowns when matching
      if (matches === 1 && hiddenInCol > 0) gain += 0.3;

      if (gain > bestGain) {
        bestGain = gain;
        bestSlot = i;
      }
    }

    return { slot: bestSlot, gain: bestGain };
  }

  botPickInitialSlots(player) {
    const slots = this.getHiddenSlots(player.id);
    // Pick 2 distinct hidden slots randomly
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    return slots.slice(0, 2 - player.initialFlips);
  }

  botChooseSource(player) {
    const top = this.deck.peekDiscard();
    if (!top) return 'deck';
    const { gain } = this._bestSwapForCard(player, top.value);
    // Always grab -2/-1/0 or column-completing cards, or clearly profitable swaps
    if (top.value <= 1 || gain >= 3.2) return 'discard';
    return 'deck';
  }

  botDecideAfterDraw(player) {
    if (!this.drawnCard) return { action: 'discard' };
    const { slot, gain } = this._bestSwapForCard(player, this.drawnCard.value);
    const hasHidden = this.getHiddenSlots(player.id).length > 0;
    if (slot !== -1 && (gain >= 0.5 || !hasHidden)) {
      return { action: 'swap', slot };
    }
    return { action: 'discard' };
  }

  botPickFlipSlot(player) {
    const hidden = this.getHiddenSlots(player.id);
    if (hidden.length === 0) return -1;
    // Prefer flipping in columns that already have a revealed pair or low revealed card
    let best = hidden[0];
    let bestScore = -Infinity;
    for (const idx of hidden) {
      const col = idx % 4;
      const colCards = [col, col + 4, col + 8].map((i) => player.grid[i]).filter((c) => !c.cleared && c.revealed);
      let s = Math.random() * 0.5;
      if (colCards.length === 2 && colCards[0].value === colCards[1].value) s += 5;
      else if (colCards.length === 1) s += 1.5;
      if (s > bestScore) {
        bestScore = s;
        best = idx;
      }
    }
    return best;
  }

  // ===== SÉRIALISATION MULTIJOUEUR EN LIGNE (MASQUAGE DES CARTES CACHÉES) =====
  serializeForPlayer(viewerPlayerId) {
    const topDiscard = this.deck.peekDiscard();
    let drawnCard = null;
    if (this.drawnCard) {
      const hideDrawn = this.drawnFrom === 'deck' && this.currentPlayerIdx !== viewerPlayerId;
      drawnCard = hideDrawn
        ? { id: -1, value: null, revealed: false, cleared: false, hidden: true }
        : { id: this.drawnCard.id, value: this.drawnCard.value, revealed: true, cleared: false, hidden: false };
    }

    return {
      mode: 'online',
      roundNumber: this.roundNumber,
      roundHistory: this.roundHistory.map((r) => r.map((item) => ({ ...item }))),
      lastRoundSummary: this.lastRoundSummary
        ? {
            roundNumber: this.lastRoundSummary.roundNumber,
            results: this.lastRoundSummary.results.map((item) => ({ ...item })),
          }
        : null,
      currentPlayerIdx: this.currentPlayerIdx,
      initialFlipPlayerIdx: this.initialFlipPlayerIdx,
      phase: this.phase,
      drawnCard,
      drawnFrom: this.drawnFrom,
      roundEnderId: this.roundEnderId,
      finalTurnsRemaining: this.finalTurnsRemaining,
      winnerId: this.winnerId,
      lastClearedEvents: this.lastClearedEvents.map((e) => ({ ...e })),
      logs: this.logs.map((l) => ({ ...l })),
      deckDrawCount: this.deck.drawCount,
      topDiscard: topDiscard ? { id: -1, value: topDiscard.value, revealed: true, cleared: false } : null,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        icon: p.icon,
        isBot: !!p.isBot,
        totalScore: p.totalScore,
        roundScores: [...p.roundScores],
        initialFlips: p.initialFlips,
        grid: p.grid.map((c) => ({
          id: c.id,
          value: c.revealed ? c.value : null,
          revealed: !!c.revealed,
          cleared: !!c.cleared,
        })),
      })),
    };
  }

  applySnapshot(snap) {
    if (!snap || !Array.isArray(snap.players)) return;
    this.mode = 'online';
    this.roundNumber = Number(snap.roundNumber) || 1;
    this.roundHistory = Array.isArray(snap.roundHistory) ? snap.roundHistory.map((r) => r.map((item) => ({ ...item }))) : [];
    this.lastRoundSummary = snap.lastRoundSummary || null;
    this.currentPlayerIdx = Number(snap.currentPlayerIdx) || 0;
    this.initialFlipPlayerIdx = Number(snap.initialFlipPlayerIdx) || 0;
    this.phase = snap.phase || 'initial_flip';
    this.drawnCard = snap.drawnCard ? { ...snap.drawnCard } : null;
    this.drawnFrom = snap.drawnFrom || null;
    this.roundEnderId = snap.roundEnderId ?? null;
    this.finalTurnsRemaining = Number(snap.finalTurnsRemaining) || 0;
    this.winnerId = snap.winnerId ?? null;
    this.lastClearedEvents = Array.isArray(snap.lastClearedEvents) ? snap.lastClearedEvents : [];
    this.logs = Array.isArray(snap.logs) ? snap.logs.map((l) => ({ ...l })) : [];
    this.deck.drawPile = new Array(Math.max(0, Number(snap.deckDrawCount) || 0)).fill(null);
    this.deck.discardPile = snap.topDiscard ? [{ ...snap.topDiscard }] : [];
    this.players = snap.players.map((p) => ({
      ...p,
      roundScores: [...(p.roundScores || [])],
      grid: (p.grid || []).map((c) => ({ ...c })),
    }));
  }
}

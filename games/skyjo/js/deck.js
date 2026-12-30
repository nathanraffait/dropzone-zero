// Paquet officiel de 150 cartes Skyjo avec codes couleur lisibles.

export const CARD_DISTRIBUTION = [
  { value: -2, count: 5,  tier: 'indigo' },
  { value: -1, count: 10, tier: 'blue'   },
  { value: 0,  count: 15, tier: 'cyan'   },
  { value: 1,  count: 10, tier: 'green'  },
  { value: 2,  count: 10, tier: 'green'  },
  { value: 3,  count: 10, tier: 'green'  },
  { value: 4,  count: 10, tier: 'green'  },
  { value: 5,  count: 10, tier: 'amber'  },
  { value: 6,  count: 10, tier: 'amber'  },
  { value: 7,  count: 10, tier: 'amber'  },
  { value: 8,  count: 10, tier: 'amber'  },
  { value: 9,  count: 10, tier: 'red'    },
  { value: 10, count: 10, tier: 'red'    },
  { value: 11, count: 10, tier: 'red'    },
  { value: 12, count: 10, tier: 'red'    },
];

export const TIER_STYLES = {
  indigo: { tier: 'indigo', bg: 'linear-gradient(155deg, #6366f1, #4338ca)', border: '#a5b4fc', text: '#ffffff' },
  blue:   { tier: 'blue',   bg: 'linear-gradient(155deg, #3b82f6, #1d4ed8)', border: '#93c5fd', text: '#ffffff' },
  cyan:   { tier: 'cyan',   bg: 'linear-gradient(155deg, #22d3ee, #0891b2)', border: '#a5f3fc', text: '#082f49' },
  green:  { tier: 'green',  bg: 'linear-gradient(155deg, #4ade80, #16a34a)', border: '#bbf7d0', text: '#052e16' },
  amber:  { tier: 'amber',  bg: 'linear-gradient(155deg, #facc15, #f59e0b)', border: '#fef08a', text: '#422006' },
  red:    { tier: 'red',    bg: 'linear-gradient(155deg, #f87171, #dc2626)', border: '#fecaca', text: '#ffffff' },
};

export function getCardTier(value) {
  if (value <= -2) return TIER_STYLES.indigo;
  if (value === -1) return TIER_STYLES.blue;
  if (value === 0) return TIER_STYLES.cyan;
  if (value <= 4) return TIER_STYLES.green;
  if (value <= 8) return TIER_STYLES.amber;
  return TIER_STYLES.red;
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class Deck {
  constructor() {
    this.drawPile = [];
    this.discardPile = [];
    this._nextCardId = 1;
    this.resetAndShuffle();
  }

  resetAndShuffle() {
    this.drawPile = [];
    this.discardPile = [];
    this._nextCardId = 1;
    for (const entry of CARD_DISTRIBUTION) {
      for (let i = 0; i < entry.count; i++) {
        this.drawPile.push({
          id: this._nextCardId++,
          value: entry.value,
          revealed: false,
          cleared: false,
        });
      }
    }
    shuffleInPlace(this.drawPile);
  }

  get drawCount() {
    return this.drawPile.length;
  }

  _reshuffleDiscardIntoDraw() {
    if (this.discardPile.length <= 1) return false;
    const top = this.discardPile.pop();
    const recycled = this.discardPile.splice(0, this.discardPile.length);
    for (const c of recycled) {
      c.revealed = false;
      c.cleared = false;
    }
    this.drawPile.push(...shuffleInPlace(recycled));
    this.discardPile.push(top);
    return true;
  }

  draw() {
    if (this.drawPile.length === 0) {
      this._reshuffleDiscardIntoDraw();
    }
    return this.drawPile.pop() || null;
  }

  discard(card) {
    if (!card) return;
    card.revealed = true;
    card.cleared = false;
    this.discardPile.push(card);
  }

  peekDiscard() {
    return this.discardPile.length > 0 ? this.discardPile[this.discardPile.length - 1] : null;
  }

  takeDiscard() {
    return this.discardPile.pop() || null;
  }
}

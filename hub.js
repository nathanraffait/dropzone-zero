// Catalogue des jeux du hub jmefaischier.
// Pour ajouter un nouveau jeu :
// 1. Place son dossier dans ./games/<slug>/ (avec son index.html)
// 2. Ajoute une entrée dans le tableau GAMES ci-dessous !

const GAMES = [
  {
    id: 'dropzone-zero',
    title: 'DROPZONE: ZERO',
    description:
      'Battle Royale 2D cartoon : avion & parachute, île multi-biomes, murs en bois/métal, buggys, colis légendaires et tempête.',
    url: './games/dropzone-zero/',
    status: 'live',
    categories: ['action', 'battle-royale'],
    tags: ['Battle Royale', 'Solo / Duo IA', '2D'],
    emoji: '🪂',
    bg: 'linear-gradient(135deg, #38bdf8 0%, #4ade80 55%, #facc15 100%)',
  },
  {
    id: 'turbo-kart',
    title: 'Turbo Kart Mini',
    description: 'Des courses nerveuses en vue du dessus avec boosts, dérapages et pièges rigolos.',
    url: null,
    status: 'soon',
    categories: ['arcade', 'soon'],
    tags: ['Bientôt', 'Course'],
    emoji: '🏎️',
    bg: 'linear-gradient(135deg, #fb7185 0%, #fb923c 100%)',
  },
  {
    id: 'ninja-jump',
    title: 'Saut Ninja',
    description: 'Grimpe le plus haut possible en évitant les shurikens et en chopant les étoiles dorées.',
    url: null,
    status: 'soon',
    categories: ['action', 'arcade', 'soon'],
    tags: ['Bientôt', 'Arcade'],
    emoji: '🥷',
    bg: 'linear-gradient(135deg, #a78bfa 0%, #6366f1 100%)',
  },
  {
    id: 'bubble-pop',
    title: 'Bubble Blast',
    description: 'Explose un max de bulles colorées en chaîne avant la fin du chrono !',
    url: null,
    status: 'soon',
    categories: ['arcade', 'soon'],
    tags: ['Bientôt', 'Réflexes'],
    emoji: '🫧',
    bg: 'linear-gradient(135deg, #2dd4bf 0%, #38bdf8 100%)',
  },
];

const LS_FAVS = 'jmefaischier_favs';
const LS_RECENT = 'jmefaischier_recent';
const LS_THEME = 'jmefaischier_theme';

const $ = (id) => document.getElementById(id);

const gamesGrid = $('gamesGrid');
const recentSection = $('recentSection');
const recentGrid = $('recentGrid');
const searchInput = $('searchInput');
const filterBar = $('filterBar');
const emptyState = $('emptyState');
const emptyText = $('emptyText');
const liveCount = $('liveCount');
const themeBtn = $('themeBtn');
const randomBtn = $('randomBtn');
const toastEl = $('toast');

let activeCategory = 'all';
let toastTimer = null;

function loadJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

let favs = loadJSON(LS_FAVS, []);
let recent = loadJSON(LS_RECENT, []);

// ===== THEME (Apple Light / Dark) =====
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem(LS_THEME, theme);
}

applyTheme(localStorage.getItem(LS_THEME) || 'light');
themeBtn.addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  applyTheme(cur === 'dark' ? 'light' : 'dark');
});

// ===== TOAST =====
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2000);
}

// ===== FAVORITES & RECENT =====
function toggleFav(gameId) {
  if (favs.includes(gameId)) {
    favs = favs.filter((id) => id !== gameId);
    showToast('Retiré des favoris');
  } else {
    favs.push(gameId);
    showToast('❤️ Ajouté aux favoris !');
  }
  saveJSON(LS_FAVS, favs);
  syncSpotlightFav();
  renderGames();
}

function syncSpotlightFav() {
  const btn = document.querySelector('[data-fav="dropzone-zero"]');
  if (btn) btn.textContent = favs.includes('dropzone-zero') ? '❤️' : '🤍';
}

function recordRecent(gameId) {
  recent = [gameId, ...recent.filter((id) => id !== gameId)].slice(0, 4);
  saveJSON(LS_RECENT, recent);
}

function renderRecent() {
  const items = recent
    .map((id) => GAMES.find((g) => g.id === id && g.status === 'live'))
    .filter(Boolean);
  recentSection.classList.toggle('hidden', items.length === 0);
  recentGrid.innerHTML = items
    .map(
      (g) => `
      <a href="${g.url}" class="recent-pill" data-launch="${g.id}">
        <span>${g.emoji}</span>
        <span>${g.title}</span>
      </a>`
    )
    .join('');
}

// ===== RENDER CATALOG =====
const playableGames = GAMES.filter((g) => g.status === 'live');
liveCount.textContent = `${playableGames.length} jeu${playableGames.length > 1 ? 'x' : ''} jouable${playableGames.length > 1 ? 's' : ''}`;

function renderGames() {
  const q = searchInput.value.trim().toLowerCase();
  const filtered = GAMES.filter((g) => {
    const matchCat =
      activeCategory === 'all' ||
      (activeCategory === 'favs' ? favs.includes(g.id) : g.categories.includes(activeCategory));
    const hay = `${g.title} ${g.description} ${g.tags.join(' ')}`.toLowerCase();
    const matchQ = !q || hay.includes(q);
    return matchCat && matchQ;
  });

  gamesGrid.innerHTML = '';
  emptyState.classList.toggle('hidden', filtered.length > 0);
  if (!filtered.length) {
    emptyText.textContent =
      activeCategory === 'favs'
        ? 'Tu n’as pas encore de favoris — clique sur le 🤍 d’un jeu !'
        : 'Aucun jeu ne correspond à ta recherche.';
  }

  for (const game of filtered) {
    const isLive = game.status === 'live';
    const isFav = favs.includes(game.id);
    const card = document.createElement('article');
    card.className = `game-card ${isLive ? 'playable' : 'soon'}`;
    card.innerHTML = `
      <div class="card-thumb" style="background: ${game.bg}">
        <span class="card-badge ${isLive ? 'live' : 'soon'}">${isLive ? 'Jouable' : 'Bientôt'}</span>
        ${isLive ? `<button type="button" class="card-fav" data-fav="${game.id}" title="Favori">${isFav ? '❤️' : '🤍'}</button>` : ''}
        <span class="thumb-emoji">${game.emoji}</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${game.title}</h3>
        <p class="card-desc">${game.description}</p>
        <div class="card-tags">
          ${game.tags.map((t) => `<span class="tag">${t}</span>`).join('')}
        </div>
        ${
          isLive
            ? `<a href="${game.url}" class="card-btn play" data-launch="${game.id}">▶ JOUER</a>`
            : `<span class="card-btn locked">🔒 Bientôt disponible</span>`
        }
      </div>
    `;
    gamesGrid.appendChild(card);
  }
}

// ===== EVENTS =====
document.addEventListener('click', (e) => {
  const favBtn = e.target.closest('[data-fav]');
  if (favBtn) {
    e.preventDefault();
    toggleFav(favBtn.dataset.fav);
    return;
  }
  const launch = e.target.closest('[data-launch]');
  if (launch) {
    recordRecent(launch.dataset.launch);
  }
});

searchInput.addEventListener('input', renderGames);

filterBar.querySelectorAll('.filter-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    filterBar.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    activeCategory = chip.dataset.cat;
    renderGames();
  });
});

randomBtn.addEventListener('click', () => {
  if (!playableGames.length) return;
  const pick = playableGames[Math.floor(Math.random() * playableGames.length)];
  recordRecent(pick.id);
  window.location.href = pick.url;
});

// Apple-style Ctrl+K / Cmd+K quick search shortcut
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

syncSpotlightFav();
renderRecent();
renderGames();

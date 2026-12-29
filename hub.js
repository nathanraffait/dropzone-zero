// Catalogue des jeux du hub jmefaischier.
// Pour ajouter un nouveau jeu plus tard :
// 1. Mets son dossier dans ./games/<slug>/ (avec son index.html)
// 2. Ajoute une entrée dans ce tableau GAMES !

const GAMES = [
  {
    id: 'dropzone-zero',
    title: 'DROPZONE: ZERO',
    description:
      "Battle Royale 2D tactique : saut en avion & parachute, île multi-biomes, constructions bois/métal, buggys, colis stratégiques et tempête.",
    url: './games/dropzone-zero/',
    status: 'live',
    categories: ['action', 'battle-royale'],
    tags: ['Battle Royale', 'Solo / Duo IA', '2D'],
    thumbType: 'dropzone',
  },
  {
    id: 'soon-arcade-1',
    title: 'Nouveau jeu #2',
    description:
      "Emplacement prêt pour le prochain jeu du hub jmefaischier. Propose une idée quand tu veux !",
    url: null,
    status: 'soon',
    categories: ['arcade', 'soon'],
    tags: ['Bientôt', 'Arcade'],
    icon: '🕹️',
  },
  {
    id: 'soon-action-2',
    title: 'Nouveau jeu #3',
    description:
      "Un autre mini-jeu rapide et fun rejoindra bientôt le catalogue.",
    url: null,
    status: 'soon',
    categories: ['action', 'soon'],
    tags: ['Bientôt', 'Action'],
    icon: '⚡',
  },
];

const gamesGrid = document.getElementById('gamesGrid');
const searchInput = document.getElementById('searchInput');
const filterBar = document.getElementById('filterBar');
const emptyState = document.getElementById('emptyState');
const resultCount = document.getElementById('resultCount');
const liveCount = document.getElementById('liveCount');
const randomBtn = document.getElementById('randomBtn');

let activeCategory = 'all';

const playableGames = GAMES.filter((g) => g.status === 'live');
liveCount.textContent = `${playableGames.length} jeu${playableGames.length > 1 ? 'x' : ''} dispo`;

function renderThumb(game) {
  if (game.thumbType === 'dropzone') {
    return `
      <div class="card-thumb dropzone">
        <span class="card-badge live">Jouable</span>
        <div class="dz-art">
          <svg viewBox="0 0 120 42" width="120" height="42" aria-hidden="true">
            <circle cx="60" cy="21" r="18" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" stroke-dasharray="4 3"/>
            <path d="M40 21h40M60 4v34" stroke="#fbbf24" stroke-width="2" stroke-linecap="round"/>
            <circle cx="60" cy="21" r="3" fill="#ef4444"/>
          </svg>
          <div class="dz-art-title">DROPZONE<span>: ZERO</span></div>
        </div>
      </div>
    `;
  }
  return `
    <div class="card-thumb soon-bg">
      <span class="card-badge upcoming">Bientôt</span>
      <span class="soon-icon">${game.icon || '🎮'}</span>
    </div>
  `;
}

function renderGames() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = GAMES.filter((g) => {
    const matchCat = activeCategory === 'all' || g.categories.includes(activeCategory);
    const haystack = `${g.title} ${g.description} ${g.tags.join(' ')}`.toLowerCase();
    const matchQuery = !query || haystack.includes(query);
    return matchCat && matchQuery;
  });

  gamesGrid.innerHTML = '';
  resultCount.textContent = `${filtered.length} résultat${filtered.length > 1 ? 's' : ''}`;
  emptyState.classList.toggle('hidden', filtered.length > 0);

  for (const game of filtered) {
    const isLive = game.status === 'live';
    const card = document.createElement('article');
    card.className = `game-card ${isLive ? 'playable' : 'soon'}`;
    card.innerHTML = `
      ${renderThumb(game)}
      <div class="card-body">
        <div class="card-title-row">
          <h3 class="card-title">${game.title}</h3>
        </div>
        <p class="card-desc">${game.description}</p>
        <div class="card-tags">
          ${game.tags.map((t) => `<span class="tag">${t}</span>`).join('')}
        </div>
        ${
          isLive
            ? `<a href="${game.url}" class="card-play">JOUER →</a>`
            : `<span class="card-play disabled">BIENTÔT DISPONIBLE</span>`
        }
      </div>
    `;
    gamesGrid.appendChild(card);
  }
}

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
  window.location.href = pick.url;
});

renderGames();

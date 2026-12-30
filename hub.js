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
    id: 'capital-empire',
    title: 'Monopolis',
    description:
      "Capital Empire — Jeu de plateau stratégique : achète des villes du monde entier, bâtis des gratte-ciel, négocie tes échanges et mène tes adversaires à la faillite.",
    url: './games/capital-empire/index.html',
    status: 'live',
    categories: ['arcade'],
    tags: ['Plateau', 'Stratégie', 'Solo IA / Local'],
    thumbType: 'capital',
  },
  {
    id: 'skyjo',
    title: 'Skyjo',
    description:
      "Jeu de cartes stratégique : minimise ton score sur ta grille de 12 cartes, élimine les colonnes identiques et surveille la limite des 100 points.",
    url: './games/skyjo/index.html',
    status: 'live',
    categories: ['arcade'],
    tags: ['Cartes', 'Stratégie', 'Solo IA / Local'],
    thumbType: 'skyjo',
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
  if (game.thumbType === 'capital') {
    return `
      <div class="card-thumb" style="background: radial-gradient(circle at 22% 24%, rgba(245,158,11,0.36), transparent 52%), radial-gradient(circle at 80% 76%, rgba(56,189,248,0.28), transparent 55%), linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #064e3b 100%);">
        <span class="card-badge live">Jouable</span>
        <div class="dz-art">
          <svg viewBox="0 0 120 44" width="120" height="44" aria-hidden="true">
            <rect x="26" y="14" width="22" height="22" rx="5" fill="#f8fafc" stroke="#0f172a" stroke-width="2"/>
            <circle cx="32" cy="20" r="2.2" fill="#0f172a"/>
            <circle cx="42" cy="30" r="2.2" fill="#0f172a"/>
            <circle cx="37" cy="25" r="2.2" fill="#0f172a"/>
            <rect x="54" y="6" width="12" height="30" rx="2" fill="#fbbf24"/>
            <rect x="70" y="14" width="12" height="22" rx="2" fill="#38bdf8"/>
            <rect x="86" y="20" width="10" height="16" rx="2" fill="#4ade80"/>
          </svg>
          <div class="dz-art-title">MONO<span>POLIS</span></div>
        </div>
      </div>
    `;
  }
  if (game.thumbType === 'skyjo') {
    return `
      <div class="card-thumb" style="background: radial-gradient(circle at 20% 22%, rgba(99,102,241,0.42), transparent 52%), radial-gradient(circle at 82% 76%, rgba(34,211,238,0.34), transparent 54%), linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #0c4a6e 100%);">
        <span class="card-badge live">Jouable</span>
        <div class="dz-art">
          <svg viewBox="0 0 120 48" width="120" height="48" aria-hidden="true">
            <g transform="translate(30,26) rotate(-14)">
              <rect x="-11" y="-16" width="22" height="32" rx="4" fill="#4f46e5" stroke="#c7d2fe" stroke-width="1.5"/>
              <text x="0" y="5" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">-2</text>
            </g>
            <g transform="translate(50,23) rotate(-4)">
              <rect x="-11" y="-16" width="22" height="32" rx="4" fill="#06b6d4" stroke="#cffafe" stroke-width="1.5"/>
              <text x="0" y="5" text-anchor="middle" fill="#082f49" font-size="12" font-weight="900">0</text>
            </g>
            <g transform="translate(70,23) rotate(5)">
              <rect x="-11" y="-16" width="22" height="32" rx="4" fill="#22c55e" stroke="#dcfce7" stroke-width="1.5"/>
              <text x="0" y="5" text-anchor="middle" fill="#052e16" font-size="12" font-weight="900">4</text>
            </g>
            <g transform="translate(90,26) rotate(14)">
              <rect x="-11" y="-16" width="22" height="32" rx="4" fill="#ef4444" stroke="#fee2e2" stroke-width="1.5"/>
              <text x="0" y="5" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="900">12</text>
            </g>
          </svg>
          <div class="dz-art-title">SKY<span>JO</span></div>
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

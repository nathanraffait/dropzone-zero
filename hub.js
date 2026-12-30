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
      <div class="card-thumb" style="background:#101114;">
        <span class="card-badge live">Jouable</span>
        <div class="dz-art">
          <svg viewBox="0 0 120 42" width="120" height="42" aria-hidden="true">
            <circle cx="60" cy="21" r="17" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5" stroke-dasharray="4 3"/>
            <path d="M36 21h48M60 3v36" stroke="#FFFFFF" stroke-width="1.8"/>
            <circle cx="60" cy="21" r="4" fill="#E3120B"/>
          </svg>
          <div class="dz-art-title">DROPZONE<span>: ZERO</span></div>
        </div>
      </div>
    `;
  }
  if (game.thumbType === 'capital') {
    return `
      <div class="card-thumb" style="background:#101114;">
        <span class="card-badge live">Jouable</span>
        <div class="dz-art">
          <svg viewBox="0 0 120 44" width="120" height="44" aria-hidden="true">
            <rect x="26" y="14" width="22" height="22" rx="4" fill="#FFFFFF"/>
            <circle cx="32" cy="20" r="2.2" fill="#0C0C0D"/>
            <circle cx="42" cy="30" r="2.2" fill="#0C0C0D"/>
            <circle cx="37" cy="25" r="2.2" fill="#E3120B"/>
            <rect x="55" y="6" width="12" height="30" rx="1" fill="#E3120B"/>
            <rect x="71" y="14" width="12" height="22" rx="1" fill="#DCE3E9"/>
            <rect x="87" y="21" width="10" height="15" rx="1" fill="#FFFFFF"/>
          </svg>
          <div class="dz-art-title">MONO<span>POLIS</span></div>
        </div>
      </div>
    `;
  }
  if (game.thumbType === 'skyjo') {
    return `
      <div class="card-thumb" style="background:#101114;">
        <span class="card-badge live">Jouable</span>
        <div class="dz-art">
          <svg viewBox="0 0 120 48" width="120" height="48" aria-hidden="true">
            <g transform="translate(30,26) rotate(-14)">
              <rect x="-11" y="-16" width="22" height="32" rx="3" fill="#FFFFFF"/>
              <text x="0" y="5" text-anchor="middle" fill="#0C0C0D" font-size="11" font-weight="800">-2</text>
            </g>
            <g transform="translate(50,23) rotate(-4)">
              <rect x="-11" y="-16" width="22" height="32" rx="3" fill="#DCE3E9"/>
              <text x="0" y="5" text-anchor="middle" fill="#0C0C0D" font-size="12" font-weight="800">0</text>
            </g>
            <g transform="translate(70,23) rotate(5)">
              <rect x="-11" y="-16" width="22" height="32" rx="3" fill="#2A2E36" stroke="#FFFFFF" stroke-width="1"/>
              <text x="0" y="5" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="800">4</text>
            </g>
            <g transform="translate(90,26) rotate(14)">
              <rect x="-11" y="-16" width="22" height="32" rx="3" fill="#E3120B"/>
              <text x="0" y="5" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800">12</text>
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

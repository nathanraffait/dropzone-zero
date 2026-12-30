// Catalogue du Launcher jmefaischier.fr
// Pour ajouter un jeu : place son dossier dans ./games/<slug>/ et ajoute une entrée dans GAMES.

const GAMES = [
  {
    id: 'dropzone-zero',
    title: 'DROPZONE: ZERO',
    genre: 'Battle Royale',
    description:
      'Saut en parachute, île multi-biomes, constructions, véhicules et tempête. Solo en ligne avec remplissage IA ou Duo par code.',
    url: './games/dropzone-zero/',
    status: 'live',
    categories: ['action'],
    accent: '#0078F2',
  },
  {
    id: 'capital-empire',
    title: 'Monopolis',
    genre: 'Stratégie',
    description:
      'Plateau de 40 cases sur 8 pays : achète des villes, bâtis des gratte-ciel, négocie tes échanges et mène tes rivaux à la faillite.',
    url: './games/capital-empire/index.html',
    status: 'live',
    categories: ['strategie'],
    accent: '#F59E0B',
  },
  {
    id: 'skyjo',
    title: 'Skyjo',
    genre: 'Cartes',
    description:
      'Paquet de 150 cartes : minimise ton score sur ta grille 3×4, élimine les colonnes identiques et surveille la limite des 100 points.',
    url: './games/skyjo/index.html',
    status: 'live',
    categories: ['cartes', 'strategie'],
    accent: '#22D3EE',
  },
  {
    id: 'soon-next',
    title: 'Prochain titre',
    genre: 'En développement',
    description: 'Emplacement réservé pour le prochain jeu du launcher.',
    url: null,
    status: 'soon',
    categories: ['soon'],
    accent: '#6C7382',
  },
];

// Jaquettes vectorielles sans texte (le titre s'affiche uniquement sous la jaquette)
function renderCoverArt(id) {
  if (id === 'dropzone-zero') {
    return `
      <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="dzBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0F2942"/>
            <stop offset="55%" stop-color="#1A3B34"/>
            <stop offset="100%" stop-color="#0E1722"/>
          </linearGradient>
          <radialGradient id="dzStorm" cx="72%" cy="32%" r="60%">
            <stop offset="0%" stop-color="#0078F2" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="#0078F2" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="300" height="400" fill="url(#dzBg)"/>
        <rect width="300" height="400" fill="url(#dzStorm)"/>
        <!-- Terrain contour rings -->
        <circle cx="150" cy="230" r="145" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2" stroke-dasharray="10 8"/>
        <circle cx="150" cy="230" r="102" fill="rgba(45,106,62,0.45)" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
        <!-- River line -->
        <path d="M98 110 C138 190, 92 260, 146 370" fill="none" stroke="#1E6091" stroke-width="22" stroke-linecap="round"/>
        <!-- Road cross -->
        <rect x="0" y="220" width="300" height="18" fill="#1F2937" opacity="0.85"/>
        <line x1="0" y1="229" x2="300" y2="229" stroke="#F59E0B" stroke-width="2" stroke-dasharray="12 10"/>
        <!-- Stylized parachute silhouette -->
        <g transform="translate(152,148)">
          <path d="M-54 0 A54 34 0 0 1 54 0 Z" fill="#F59E0B"/>
          <path d="M-16 -32 L-10 0 L10 0 L16 -32 Z" fill="#F8FAFC"/>
          <line x1="-46" y1="0" x2="-6" y2="54" stroke="rgba(248,250,252,0.75)" stroke-width="2"/>
          <line x1="46" y1="0" x2="6" y2="54" stroke="rgba(248,250,252,0.75)" stroke-width="2"/>
          <circle cx="0" cy="60" r="11" fill="#F8FAFC"/>
        </g>
        <!-- Tactical crosshair -->
        <g stroke="#F8FAFC" stroke-width="2" opacity="0.78">
          <circle cx="215" cy="295" r="24" fill="none"/>
          <line x1="215" y1="262" x2="215" y2="278"/>
          <line x1="215" y1="312" x2="215" y2="328"/>
          <line x1="182" y1="295" x2="198" y2="295"/>
          <line x1="232" y1="295" x2="248" y2="295"/>
          <circle cx="215" cy="295" r="3" fill="#0078F2" stroke="none"/>
        </g>
      </svg>
    `;
  }
  if (id === 'capital-empire') {
    return `
      <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="cpBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1E2430"/>
            <stop offset="55%" stop-color="#121822"/>
            <stop offset="100%" stop-color="#221910"/>
          </linearGradient>
        </defs>
        <rect width="300" height="400" fill="url(#cpBg)"/>
        <!-- Subtle board perspective grid -->
        <g opacity="0.16" stroke="#F59E0B" stroke-width="1.5">
          <polygon points="40,340 260,340 290,260 10,260" fill="none"/>
          <line x1="95" y1="340" x2="80" y2="260"/>
          <line x1="150" y1="340" x2="150" y2="260"/>
          <line x1="205" y1="340" x2="220" y2="260"/>
        </g>
        <!-- Skyline towers -->
        <rect x="46" y="185" width="38" height="115" rx="3" fill="#2A3242"/>
        <rect x="92" y="138" width="44" height="162" rx="3" fill="#3B82F6"/>
        <rect x="144" y="88" width="48" height="212" rx="3" fill="#F59E0B"/>
        <rect x="165" y="64" width="6" height="24" fill="#F59E0B"/>
        <rect x="200" y="156" width="40" height="144" rx="3" fill="#22C55E"/>
        <!-- Minimal windows -->
        <g fill="rgba(14,15,18,0.45)">
          <rect x="154" y="106" width="10" height="14" rx="1"/>
          <rect x="172" y="106" width="10" height="14" rx="1"/>
          <rect x="154" y="132" width="10" height="14" rx="1"/>
          <rect x="172" y="132" width="10" height="14" rx="1"/>
          <rect x="102" y="156" width="9" height="12" rx="1"/>
          <rect x="117" y="156" width="9" height="12" rx="1"/>
        </g>
        <!-- Foreground die -->
        <g transform="translate(88, 290) rotate(-14)">
          <rect x="-32" y="-32" width="64" height="64" rx="12" fill="#F5F7FA" stroke="#0E0F12" stroke-width="3"/>
          <circle cx="-14" cy="-14" r="5.5" fill="#0E0F12"/>
          <circle cx="0" cy="0" r="5.5" fill="#0E0F12"/>
          <circle cx="14" cy="14" r="5.5" fill="#0E0F12"/>
        </g>
      </svg>
    `;
  }
  // skyjo
  return `
    <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="skBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#191732"/>
          <stop offset="55%" stop-color="#0E1726"/>
          <stop offset="100%" stop-color="#0E2833"/>
        </linearGradient>
      </defs>
      <rect width="300" height="400" fill="url(#skBg)"/>
      <circle cx="150" cy="195" r="120" fill="#22D3EE" opacity="0.1"/>
      <!-- Fanned cards -->
      <g transform="translate(86,216) rotate(-18)">
        <rect x="-40" y="-58" width="80" height="116" rx="10" fill="#4338CA" stroke="#C7D2FE" stroke-width="2.5"/>
        <text x="0" y="13" text-anchor="middle" fill="#FFFFFF" font-size="38" font-weight="800" font-family="system-ui, sans-serif">-2</text>
      </g>
      <g transform="translate(130,196) rotate(-5)">
        <rect x="-40" y="-58" width="80" height="116" rx="10" fill="#0891B2" stroke="#CFFAFE" stroke-width="2.5"/>
        <text x="0" y="13" text-anchor="middle" fill="#082F49" font-size="40" font-weight="800" font-family="system-ui, sans-serif">0</text>
      </g>
      <g transform="translate(174,196) rotate(7)">
        <rect x="-40" y="-58" width="80" height="116" rx="10" fill="#16A34A" stroke="#DCFCE7" stroke-width="2.5"/>
        <text x="0" y="13" text-anchor="middle" fill="#052E16" font-size="40" font-weight="800" font-family="system-ui, sans-serif">4</text>
      </g>
      <g transform="translate(216,218) rotate(19)">
        <rect x="-40" y="-58" width="80" height="116" rx="10" fill="#DC2626" stroke="#FEE2E2" stroke-width="2.5"/>
        <text x="0" y="13" text-anchor="middle" fill="#FFFFFF" font-size="34" font-weight="800" font-family="system-ui, sans-serif">12</text>
      </g>
    </svg>
  `;
}

// Wide backdrop art for Hero « À la une »
function renderHeroArt(id) {
  if (id === 'dropzone-zero') {
    return `
      <svg viewBox="0 0 960 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hDz" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0E1520"/>
            <stop offset="50%" stop-color="#132D3D"/>
            <stop offset="100%" stop-color="#1C3D31"/>
          </linearGradient>
          <radialGradient id="hDzGlow" cx="76%" cy="46%" r="48%">
            <stop offset="0%" stop-color="#0078F2" stop-opacity="0.42"/>
            <stop offset="100%" stop-color="#0078F2" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="960" height="400" fill="url(#hDz)"/>
        <rect width="960" height="400" fill="url(#hDzGlow)"/>
        <!-- Subtle map grid -->
        <g stroke="rgba(255,255,255,0.04)" stroke-width="1">
          <line x1="560" y1="0" x2="560" y2="400"/><line x1="640" y1="0" x2="640" y2="400"/>
          <line x1="720" y1="0" x2="720" y2="400"/><line x1="800" y1="0" x2="800" y2="400"/>
          <line x1="880" y1="0" x2="880" y2="400"/>
          <line x1="480" y1="100" x2="960" y2="100"/><line x1="480" y1="200" x2="960" y2="200"/>
          <line x1="480" y1="300" x2="960" y2="300"/>
        </g>
        <!-- Storm circle -->
        <circle cx="740" cy="210" r="158" fill="none" stroke="rgba(192,132,252,0.45)" stroke-width="3" stroke-dasharray="14 10"/>
        <circle cx="740" cy="210" r="105" fill="rgba(45,106,62,0.35)" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
        <!-- Plane silhouette -->
        <g transform="translate(650,155) rotate(-18)">
          <rect x="-12" y="-76" width="24" height="152" rx="4" fill="#334155"/>
          <rect x="-78" y="-13" width="156" height="26" rx="12" fill="#E2E8F0"/>
          <rect x="-14" y="-13" width="16" height="26" fill="#0078F2"/>
        </g>
        <!-- Parachute -->
        <g transform="translate(795,220)">
          <path d="M-38 0 A38 24 0 0 1 38 0 Z" fill="#F59E0B"/>
          <line x1="-32" y1="0" x2="-4" y2="40" stroke="#F8FAFC" stroke-width="1.8"/>
          <line x1="32" y1="0" x2="4" y2="40" stroke="#F8FAFC" stroke-width="1.8"/>
          <circle cx="0" cy="44" r="8" fill="#F8FAFC"/>
        </g>
      </svg>
    `;
  }
  if (id === 'capital-empire') {
    return `
      <svg viewBox="0 0 960 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hCp" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#111318"/>
            <stop offset="55%" stop-color="#192130"/>
            <stop offset="100%" stop-color="#2B2111"/>
          </linearGradient>
        </defs>
        <rect width="960" height="400" fill="url(#hCp)"/>
        <!-- Skyline on right -->
        <rect x="570" y="185" width="54" height="215" fill="#232C3D"/>
        <rect x="636" y="128" width="64" height="272" fill="#2563EB"/>
        <rect x="712" y="64" width="70" height="336" fill="#F59E0B"/>
        <rect x="743" y="34" width="8" height="30" fill="#F59E0B"/>
        <rect x="794" y="150" width="58" height="250" fill="#16A34A"/>
        <rect x="864" y="210" width="54" height="190" fill="#334155"/>
        <!-- Perspective dice -->
        <g transform="translate(610,290) rotate(-14)">
          <rect x="-38" y="-38" width="76" height="76" rx="14" fill="#F5F7FA"/>
          <circle cx="-16" cy="-16" r="6.5" fill="#0E0F12"/>
          <circle cx="0" cy="0" r="6.5" fill="#0E0F12"/>
          <circle cx="16" cy="16" r="6.5" fill="#0E0F12"/>
        </g>
        <g transform="translate(715,320) rotate(12)">
          <rect x="-34" y="-34" width="68" height="68" rx="12" fill="#E2E8F0"/>
          <circle cx="-14" cy="-14" r="5.5" fill="#0E0F12"/>
          <circle cx="14" cy="-14" r="5.5" fill="#0E0F12"/>
          <circle cx="-14" cy="14" r="5.5" fill="#0E0F12"/>
          <circle cx="14" cy="14" r="5.5" fill="#0E0F12"/>
        </g>
      </svg>
    `;
  }
  return `
    <svg viewBox="0 0 960 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="hSk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#11121B"/>
          <stop offset="55%" stop-color="#19183A"/>
          <stop offset="100%" stop-color="#0D2C3A"/>
        </linearGradient>
      </defs>
      <rect width="960" height="400" fill="url(#hSk)"/>
      <circle cx="725" cy="200" r="190" fill="#22D3EE" opacity="0.09"/>
      <g transform="translate(605,215) rotate(-16)">
        <rect x="-52" y="-76" width="104" height="152" rx="12" fill="#4338CA" stroke="#C7D2FE" stroke-width="3"/>
        <text x="0" y="17" text-anchor="middle" fill="#FFFFFF" font-size="48" font-weight="800" font-family="system-ui, sans-serif">-2</text>
      </g>
      <g transform="translate(680,192) rotate(-5)">
        <rect x="-52" y="-76" width="104" height="152" rx="12" fill="#0891B2" stroke="#CFFAFE" stroke-width="3"/>
        <text x="0" y="17" text-anchor="middle" fill="#082F49" font-size="52" font-weight="800" font-family="system-ui, sans-serif">0</text>
      </g>
      <g transform="translate(758,194) rotate(7)">
        <rect x="-52" y="-76" width="104" height="152" rx="12" fill="#16A34A" stroke="#DCFCE7" stroke-width="3"/>
        <text x="0" y="17" text-anchor="middle" fill="#052E16" font-size="52" font-weight="800" font-family="system-ui, sans-serif">4</text>
      </g>
      <g transform="translate(832,218) rotate(18)">
        <rect x="-52" y="-76" width="104" height="152" rx="12" fill="#DC2626" stroke="#FEE2E2" stroke-width="3"/>
        <text x="0" y="17" text-anchor="middle" fill="#FFFFFF" font-size="44" font-weight="800" font-family="system-ui, sans-serif">12</text>
      </g>
    </svg>
  `;
}

const liveGames = GAMES.filter((g) => g.status === 'live');
let activeView = 'discover';
let activeCategory = 'all';
let featuredIdx = 0;
let heroTimer = null;

const quickAccessList = document.getElementById('quickAccessList');
const heroSection = document.getElementById('heroSection');
const heroStage = document.getElementById('heroStage');
const heroThumbs = document.getElementById('heroThumbs');
const gamesGrid = document.getElementById('gamesGrid');
const searchInput = document.getElementById('searchInput');
const filterBar = document.getElementById('filterBar');
const emptyState = document.getElementById('emptyState');
const catalogTitle = document.getElementById('catalogTitle');

function renderQuickAccess() {
  quickAccessList.innerHTML = liveGames
    .map(
      (g) => `
      <a href="${g.url}" class="quick-item">
        <span class="quick-icon">${renderCoverArt(g.id)}</span>
        <span class="quick-meta">
          <div class="quick-title">${g.title}</div>
          <div class="quick-sub">${g.genre}</div>
        </span>
      </a>`
    )
    .join('');
}

function renderHero() {
  const game = liveGames[featuredIdx] || liveGames[0];
  heroStage.innerHTML = `
    <div class="hero-art">${renderHeroArt(game.id)}</div>
    <div class="hero-scrim"></div>
    <div class="hero-content">
      <div class="hero-meta">${game.genre}</div>
      <h2 class="hero-title">${game.title}</h2>
      <p class="hero-desc">${game.description}</p>
      <div class="hero-actions">
        <a href="${game.url}" class="btn-play">JOUER</a>
      </div>
    </div>
  `;

  heroThumbs.innerHTML = liveGames
    .map(
      (g, i) => `
      <button type="button" class="hero-thumb ${i === featuredIdx ? 'active' : ''}" data-idx="${i}">
        <span class="ht-cover">${renderCoverArt(g.id)}</span>
        <span class="ht-text">
          <div class="ht-title">${g.title}</div>
          <div class="ht-genre">${g.genre}</div>
        </span>
      </button>`
    )
    .join('');

  heroThumbs.querySelectorAll('.hero-thumb').forEach((btn) => {
    btn.addEventListener('click', () => {
      featuredIdx = Number(btn.dataset.idx);
      clearInterval(heroTimer);
      renderHero();
    });
  });
}

function renderCatalog() {
  const query = searchInput.value.trim().toLowerCase();
  const pool = activeView === 'library' ? liveGames : GAMES;

  const filtered = pool.filter((g) => {
    const matchCat = activeCategory === 'all' || g.categories.includes(activeCategory);
    const haystack = `${g.title} ${g.genre} ${g.description}`.toLowerCase();
    return matchCat && (!query || haystack.includes(query));
  });

  catalogTitle.textContent = activeView === 'library' ? 'Bibliothèque' : 'Catalogue';
  gamesGrid.innerHTML = '';
  emptyState.classList.toggle('hidden', filtered.length > 0);

  for (const game of filtered) {
    const isLive = game.status === 'live';
    const card = document.createElement(isLive ? 'a' : 'div');
    card.className = `poster-card ${isLive ? 'playable' : 'soon'}`;
    if (isLive) card.href = game.url;

    card.innerHTML = `
      <div class="poster-art">
        ${isLive ? renderCoverArt(game.id) : '<span class="poster-soon-mark">Bientôt</span>'}
      </div>
      <div class="poster-info">
        <span class="poster-tag">${game.genre}</span>
        <span class="poster-title">${game.title}</span>
      </div>
    `;
    gamesGrid.appendChild(card);
  }
}

// Sidebar navigation
document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeView = btn.dataset.view;
    heroSection.classList.toggle('hidden', activeView !== 'discover');
    filterBar.classList.toggle('hidden', activeView === 'library');
    if (activeView === 'library') {
      activeCategory = 'all';
      filterBar.querySelectorAll('.filter-tab').forEach((t) => t.classList.toggle('active', t.dataset.cat === 'all'));
    }
    renderCatalog();
  });
});

document.getElementById('randomBtn').addEventListener('click', () => {
  if (!liveGames.length) return;
  const pick = liveGames[Math.floor(Math.random() * liveGames.length)];
  window.location.href = pick.url;
});

searchInput.addEventListener('input', renderCatalog);

filterBar.querySelectorAll('.filter-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    filterBar.querySelectorAll('.filter-tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    activeCategory = tab.dataset.cat;
    renderCatalog();
  });
});

// Init
renderQuickAccess();
renderHero();
renderCatalog();
heroTimer = setInterval(() => {
  featuredIdx = (featuredIdx + 1) % liveGames.length;
  renderHero();
}, 8000);

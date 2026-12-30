// Catalogue des jeux du hub jmefaischier.
// Pour ajouter un nouveau jeu plus tard :
// 1. Mets son dossier dans ./games/<slug>/ (avec son index.html)
// 2. Ajoute une entrée dans ce tableau GAMES !

const GAMES = [
  {
    id: 'dropzone-zero',
    title: 'DROPZONE',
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
    title: 'Mono-polis',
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
    title: 'Sky-jo',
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
    icon: '+',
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
  if (game.thumbType === 'dropzone' || game.thumbType === 'capital' || game.thumbType === 'skyjo') {
    return `
      <div class="card-thumb">
        <canvas class="card-preview-canvas" data-preview="${game.thumbType}" aria-hidden="true"></canvas>
        <span class="card-badge live">Jouable</span>
      </div>
    `;
  }
  return `
    <div class="card-thumb soon-bg">
      <span class="card-badge upcoming">Bientôt</span>
      <span class="soon-icon">${game.icon || '+'}</span>
    </div>
  `;
}

// ===== APERÇUS GAMEPLAY ANIMÉS (60 FPS, pause hors écran via IntersectionObserver) =====
function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawDropzonePreview(ctx, w, h, t) {
  // Océan profond
  ctx.fillStyle = '#0c2c47';
  ctx.fillRect(0, 0, w, h);

  // Vagues animées subtiles
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const wy = ((i * h) / 5.5 + (t * 10) % 28) - 10;
    ctx.beginPath();
    for (let x = -10; x <= w + 10; x += 18) {
      const y = wy + Math.sin(x * 0.045 + t * 1.8 + i) * 3;
      if (x === -10) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const cx = w * 0.5;
  const cy = h * 0.52;
  const rx = w * 0.41;
  const ry = h * 0.44;

  // Plage sableuse
  ctx.fillStyle = '#d4b475';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx + 12, ry + 10, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Île herbeuse
  ctx.fillStyle = '#2d6a3e';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Zones forêt plus sombres
  ctx.fillStyle = '#225230';
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.45, cy - ry * 0.35, rx * 0.36, ry * 0.3, 0.3, 0, Math.PI * 2);
  ctx.ellipse(cx + rx * 0.42, cy + ry * 0.36, rx * 0.34, ry * 0.28, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Chemin en terre croisé
  ctx.strokeStyle = 'rgba(180, 140, 88, 0.65)';
  ctx.lineWidth = Math.max(8, h * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.78, cy + 4);
  ctx.quadraticCurveTo(cx, cy - 6, cx + rx * 0.76, cy + 8);
  ctx.moveTo(cx - 8, cy - ry * 0.72);
  ctx.quadraticCurveTo(cx + 8, cy, cx - 4, cy + ry * 0.72);
  ctx.stroke();

  // Deux petits bâtiments avec ombres
  const drawHouse = (hx, hy, hw, hh, roof) => {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    roundRectPath(ctx, hx + 4, hy + 4, hw, hh, 3);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    roundRectPath(ctx, hx, hy, hw, hh, 3);
    ctx.fill();
    ctx.fillStyle = roof;
    roundRectPath(ctx, hx + 2, hy + 2, hw - 4, hh - 4, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx + 2, hy + hh * 0.5);
    ctx.lineTo(hx + hw - 2, hy + hh * 0.5);
    ctx.stroke();
  };
  drawHouse(cx - rx * 0.56, cy + ry * 0.14, 28, 20, '#9a3412');
  drawHouse(cx + rx * 0.28, cy - ry * 0.52, 32, 20, '#475569');

  // Arbres stylisés
  const trees = [
    [-0.64, -0.35, 11], [-0.46, -0.5, 9], [-0.22, -0.62, 10],
    [0.58, -0.22, 11], [0.64, 0.22, 10], [0.35, 0.52, 12],
    [-0.36, 0.52, 9], [0.1, 0.62, 10],
  ];
  for (let i = 0; i < trees.length; i++) {
    const [tx, ty, tr] = trees[i];
    const px = cx + tx * rx + Math.sin(t * 1.4 + i) * 1.1;
    const py = cy + ty * ry + Math.cos(t * 1.2 + i) * 0.9;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(px + 3, py + 3, tr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#166534';
    ctx.beginPath();
    ctx.arc(px, py, tr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
    ctx.beginPath();
    ctx.arc(px - tr * 0.28, py - tr * 0.28, tr * 0.48, 0, Math.PI * 2);
    ctx.fill();
  }

  // Colis stratégique doré pulsant
  const dropX = cx + rx * 0.08;
  const dropY = cy - ry * 0.46;
  const dropPulse = 1 + 0.12 * Math.sin(t * 4);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
  ctx.beginPath();
  ctx.arc(dropX, dropY, 15 * dropPulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, dropX - 7, dropY - 7, 14, 14, 2);
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  roundRectPath(ctx, dropX - 5.5, dropY - 5.5, 11, 11, 1.5);
  ctx.fill();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(dropX - 4, dropY);
  ctx.lineTo(dropX + 4, dropY);
  ctx.moveTo(dropX, dropY - 4);
  ctx.lineTo(dropX, dropY + 4);
  ctx.stroke();

  // Positions des 2 soldats en duel
  const hx = cx - rx * 0.28 + Math.sin(t * 1.6) * 14;
  const hy = cy + ry * 0.06 + Math.cos(t * 1.25) * 12;
  const ex = cx + rx * 0.34 + Math.cos(t * 1.45) * 12;
  const ey = cy - ry * 0.04 + Math.sin(t * 1.7) * 13;

  const hAngle = Math.atan2(ey - hy, ex - hx);
  const eAngle = Math.atan2(hy - ey, hx - ex);

  // Murs construits (bois & métal) apparaissant devant le héros
  const buildCycle = t % 4.2;
  const drawWall = (wx, wy, ang, mat, alpha, pop) => {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(ang);
    ctx.scale(pop, pop);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-3, -15, 7, 30);
    ctx.fillStyle = mat === 'wood' ? '#b45309' : '#64748b';
    ctx.strokeStyle = mat === 'wood' ? '#fde68a' : '#e2e8f0';
    ctx.lineWidth = 1.3;
    roundRectPath(ctx, -3, -16, 6, 32, 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  const wallDist = 26;
  const w1x = cx - rx * 0.06;
  const w1y = cy + ry * 0.02;
  const w1Pop = Math.min(1, buildCycle / 0.28);
  const w1Alpha = buildCycle < 3.6 ? 1 : Math.max(0, 1 - (buildCycle - 3.6) / 0.6);
  if (w1Alpha > 0.02) {
    drawWall(w1x, w1y, hAngle, 'wood', w1Alpha, 0.4 + 0.6 * w1Pop);
    if (buildCycle < 0.26) {
      ctx.strokeStyle = `rgba(251, 191, 36, ${1 - buildCycle / 0.26})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w1x, w1y, 12 + buildCycle * 45, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const w2Cycle = (t + 1.9) % 4.2;
  const w2Pop = Math.min(1, w2Cycle / 0.28);
  const w2Alpha = w2Cycle < 3.5 ? 1 : Math.max(0, 1 - (w2Cycle - 3.5) / 0.7);
  if (w2Alpha > 0.02) {
    drawWall(hx + Math.cos(hAngle + 0.55) * wallDist, hy + Math.sin(hAngle + 0.55) * wallDist, hAngle + 0.55, 'metal', w2Alpha, 0.4 + 0.6 * w2Pop);
  }

  // Balles traçantes & étincelles d'impact
  const drawBullet = (sx, sy, tx, ty, phase, color) => {
    const p = phase % 1;
    if (p > 0.85) return;
    const u = p / 0.85;
    const bx = sx + (tx - sx) * u;
    const by = sy + (ty - sy) * u;
    const tail = Math.max(0, u - 0.16);
    const bx0 = sx + (tx - sx) * tail;
    const by0 = sy + (ty - sy) * tail;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.lineTo(bx, by);
    ctx.stroke();
    if (u < 0.14) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sx, sy, 5 * (1 - u / 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
    if (u > 0.86) {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(tx, ty, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawBullet(hx + Math.cos(hAngle) * 12, hy + Math.sin(hAngle) * 12, ex, ey, t * 2.1, '#fde047');
  drawBullet(hx + Math.cos(hAngle) * 12, hy + Math.sin(hAngle) * 12, ex, ey, t * 2.1 + 0.48, '#fb923c');
  drawBullet(ex + Math.cos(eAngle) * 12, ey + Math.sin(eAngle) * 12, w1x, w1y, t * 1.85 + 0.2, '#f87171');
  if ((t * 1.85 + 0.2) % 1 > 0.78) {
    for (let s = 0; s < 4; s++) {
      const sa = s * 1.6 + t * 5;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(w1x + Math.cos(sa) * 7, w1y + Math.sin(sa) * 7, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soldat top-down
  const drawSoldier = (sx, sy, ang, vest) => {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(2, 3, 8, 0, Math.PI * 2);
    ctx.fill();
    // Canon d'arme
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(3, 2, 11, 3.2);
    // Corps
    ctx.fillStyle = vest;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Casque
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(-1.5, -1.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawSoldier(hx, hy, hAngle, '#f59e0b');
  drawSoldier(ex, ey, eAngle, '#ef4444');

  // Zone de tempête active (violette qui respire)
  const scx = cx + 6 + Math.sin(t * 0.45) * 8;
  const scy = cy - 4 + Math.cos(t * 0.35) * 5;
  const zoneRadius = Math.min(w, h) * (0.43 - 0.09 * (0.5 + 0.5 * Math.sin(t * 0.55)));
  ctx.save();
  ctx.fillStyle = 'rgba(124, 58, 237, 0.34)';
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.arc(scx, scy, zoneRadius, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  ctx.strokeStyle = '#c4b5fd';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(scx, scy, zoneRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(scx + 6, scy - 2, zoneRadius * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawMonopolisPreview(ctx, w, h, t) {
  // Fond sombre arcade
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#09111f');
  bg.addColorStop(0.6, '#0f172a');
  bg.addColorStop(1, '#06281f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Zoom / léger mouvement caméra dynamique sur le plateau
  const zoom = 1.03 + 0.05 * Math.sin(t * 0.72);
  const panX = Math.sin(t * 0.5) * 8;
  const panY = Math.cos(t * 0.42) * 5;

  ctx.save();
  ctx.translate(w / 2 + panX, h / 2 + panY);
  ctx.scale(zoom, zoom);
  ctx.translate(-w / 2, -h / 2);

  // Plateau en perspective légère (coin Départ + 2 côtés colorés)
  const boardX = w * 0.1;
  const boardY = h * 0.14;
  const boardW = w * 0.8;
  const boardH = h * 0.76;

  // Ombre du plateau
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRectPath(ctx, boardX + 6, boardY + 8, boardW, boardH, 10);
  ctx.fill();

  // Base plateau
  ctx.fillStyle = '#0d1522';
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, boardX, boardY, boardW, boardH, 10);
  ctx.fill();
  ctx.stroke();

  // Intérieur du plateau
  ctx.fillStyle = '#0b1220';
  roundRectPath(ctx, boardX + 34, boardY + 26, boardW - 68, boardH - 52, 6);
  ctx.fill();

  // Cases stylisées autour du cadre
  const tileColorsBottom = ['#b45309', '#b45309', '#0284c7', '#0284c7', '#f59e0b'];
  const tileColorsRight = ['#16a34a', '#16a34a', '#2563eb', '#2563eb'];
  const tileColorsLeft = ['#db2777', '#ea580c', '#dc2626', '#facc15'];
  const tileCenters = [];

  // Rangée du bas (droite → gauche)
  const bw = (boardW - 68) / 5;
  for (let i = 0; i < 5; i++) {
    const tx = boardX + 34 + (4 - i) * bw;
    const ty = boardY + boardH - 28;
    ctx.fillStyle = '#141f31';
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.fillRect(tx, ty, bw - 2, 26);
    ctx.strokeRect(tx, ty, bw - 2, 26);
    ctx.fillStyle = tileColorsBottom[i];
    ctx.fillRect(tx, ty, bw - 2, 6);
    tileCenters.push({ x: tx + (bw - 2) / 2, y: ty + 14 });
  }
  // Colonne de gauche (bas → haut)
  const lh = (boardH - 54) / 4;
  for (let i = 0; i < 4; i++) {
    const tx = boardX + 2;
    const ty = boardY + boardH - 28 - (i + 1) * lh;
    ctx.fillStyle = '#141f31';
    ctx.fillRect(tx, ty, 30, lh - 2);
    ctx.strokeRect(tx, ty, 30, lh - 2);
    ctx.fillStyle = tileColorsLeft[i];
    ctx.fillRect(tx + 24, ty, 6, lh - 2);
    tileCenters.push({ x: tx + 14, y: ty + lh / 2 });
  }
  // Colonne de droite (haut → bas)
  for (let i = 0; i < 4; i++) {
    const tx = boardX + boardW - 32;
    const ty = boardY + 26 + i * lh;
    ctx.fillStyle = '#141f31';
    ctx.fillRect(tx, ty, 30, lh - 2);
    ctx.strokeRect(tx, ty, 30, lh - 2);
    ctx.fillStyle = tileColorsRight[i];
    ctx.fillRect(tx, ty, 6, lh - 2);
  }
  // Coin Départ (bas-droit)
  const goX = boardX + boardW - 34;
  const goY = boardY + boardH - 28;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(goX, goY, 32, 26);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(goX, goY, 32, 26);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 7px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GO', goX + 16, goY + 15);

  // Immeubles qui surgissent avec rebond élastique sur les villes
  const drawBuilding = (bx, by, height, color, phaseOffset) => {
    const cyc = (t + phaseOffset) % 3.6;
    let sc = 1;
    if (cyc < 0.38) {
      const u = cyc / 0.38;
      sc = u < 0.7 ? (u / 0.7) * 1.25 : 1.25 - ((u - 0.7) / 0.3) * 0.25;
    } else if (cyc > 3.1) {
      sc = Math.max(0, 1 - (cyc - 3.1) / 0.5);
    }
    if (sc <= 0.02) return;
    const bh = height * sc;
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, bx - 5, by - bh, 10, bh, 2);
    ctx.fill();
    ctx.stroke();
    // Fenêtres lumineuses
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    if (bh > 12) ctx.fillRect(bx - 2.5, by - bh + 4, 2, 2.5);
    if (bh > 12) ctx.fillRect(bx + 0.5, by - bh + 4, 2, 2.5);
    if (bh > 20) ctx.fillRect(bx - 2.5, by - bh + 10, 2, 2.5);
    if (bh > 20) ctx.fillRect(bx + 0.5, by - bh + 10, 2, 2.5);
    ctx.restore();
  };
  drawBuilding(boardX + 34 + bw * 0.5, boardY + boardH - 28, 22, '#22c55e', 0.2);
  drawBuilding(boardX + 34 + bw * 1.5, boardY + boardH - 28, 30, '#f59e0b', 1.1);
  drawBuilding(boardX + 34 + bw * 2.5, boardY + boardH - 28, 18, '#38bdf8', 1.8);
  drawBuilding(boardX + 34 + bw * 3.5, boardY + boardH - 28, 26, '#fbbf24', 2.5);
  drawBuilding(boardX + boardW - 36, boardY + 62, 24, '#4ade80', 0.7);
  drawBuilding(boardX + boardW - 36, boardY + 96, 30, '#f59e0b', 1.6);

  // Pions qui sautillent de case en case
  const pathPts = [{ x: goX + 16, y: goY + 13 }, ...tileCenters];
  const drawHoppingPawn = (color, speed, offset) => {
    const pos = (t * speed + offset) % pathPts.length;
    const i0 = Math.floor(pos);
    const i1 = (i0 + 1) % pathPts.length;
    const frac = pos - i0;
    const p0 = pathPts[i0];
    const p1 = pathPts[i1];
    const px = p0.x + (p1.x - p0.x) * frac;
    const py = p0.y + (p1.y - p0.y) * frac - Math.abs(Math.sin(frac * Math.PI)) * 12;
    // Anneau lumineux d'atterrissage
    if (frac < 0.35) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.65 * (1 - frac / 0.35);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 7 + frac * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(px, p0.y + (p1.y - p0.y) * frac + 2, 5.5, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  drawHoppingPawn('#f59e0b', 1.15, 0);
  drawHoppingPawn('#38bdf8', 0.9, 3.2);
  drawHoppingPawn('#22c55e', 0.78, 6.1);

  // Deux dés 3D qui rebondissent toutes les 2.8s
  const dCycle = t % 2.8;
  const rollActive = dCycle < 0.95;
  const u = Math.min(1, dCycle / 0.95);
  const bounce = rollActive ? Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) * 26 : 0;
  const rot1 = rollActive ? u * Math.PI * 4 : -0.1;
  const rot2 = rollActive ? -u * Math.PI * 3.5 : 0.14;
  const val1 = rollActive ? ((Math.floor(t * 14) % 6) + 1) : 6;
  const val2 = rollActive ? ((Math.floor(t * 11 + 2) % 6) + 1) : 6;
  const drawDie3D = (dx, dy, val, rot, isGold) => {
    ctx.save();
    ctx.translate(dx, dy - bounce);
    ctx.rotate(rot);
    if (isGold) {
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 14;
    }
    // Épaisseur 3D
    ctx.fillStyle = '#94a3b8';
    roundRectPath(ctx, -11, -9, 24, 24, 5);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = isGold ? '#f59e0b' : '#0f172a';
    ctx.lineWidth = isGold ? 2 : 1.5;
    roundRectPath(ctx, -12, -12, 24, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    const pipMap = {
      1: [[0, 0]],
      2: [[-5, -5], [5, 5]],
      3: [[-5, -5], [0, 0], [5, 5]],
      4: [[-5, -5], [5, -5], [-5, 5], [5, 5]],
      5: [[-5, -5], [5, -5], [0, 0], [-5, 5], [5, 5]],
      6: [[-5, -5], [5, -5], [-5, 0], [5, 0], [-5, 5], [5, 5]],
    };
    ctx.fillStyle = '#0f172a';
    for (const [px, py] of pipMap[val] || pipMap[1]) {
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  const showDoubleGlow = !rollActive && dCycle < 1.85;
  drawDie3D(w * 0.43, h * 0.44, val1, rot1, showDoubleGlow);
  drawDie3D(w * 0.57, h * 0.47, val2, rot2, showDoubleGlow);

  // Pluie de billets dorés / verts
  for (let i = 0; i < 8; i++) {
    const bt = (t * 0.45 + i * 0.37) % 1;
    const bx = w * (0.15 + ((i * 0.13 + Math.sin(t + i) * 0.04) % 0.72));
    const by = bt * (h + 24) - 12;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.sin(t * 2.5 + i) * 0.8 + i);
    ctx.globalAlpha = Math.sin(bt * Math.PI) * 0.85;
    ctx.fillStyle = i % 3 === 0 ? '#fbbf24' : '#22c55e';
    ctx.strokeStyle = i % 3 === 0 ? '#fef08a' : '#bbf7d0';
    ctx.lineWidth = 0.8;
    ctx.fillRect(-7, -3.5, 14, 7);
    ctx.strokeRect(-7, -3.5, 14, 7);
    ctx.restore();
  }

  // Texte flottant +200 M au-dessus de Départ
  const ft = (t * 0.75) % 1;
  ctx.save();
  ctx.globalAlpha = Math.sin(ft * Math.PI);
  ctx.font = '900 10.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde047';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 4;
  ctx.fillText('+200 M', goX + 10, goY - 6 - ft * 22);
  ctx.restore();

  ctx.restore();
}

function getSkyjoColor(val) {
  if (val === -2) return { bg: '#4f46e5', border: '#c7d2fe', text: '#fff' };
  if (val === -1) return { bg: '#2563eb', border: '#bfdbfe', text: '#fff' };
  if (val === 0) return { bg: '#06b6d4', border: '#cffafe', text: '#082f49' };
  if (val <= 4) return { bg: '#22c55e', border: '#dcfce7', text: '#052e16' };
  if (val <= 8) return { bg: '#f59e0b', border: '#fef3c7', text: '#451a03' };
  return { bg: '#ef4444', border: '#fee2e2', text: '#fff' };
}

function drawSkyjoPreview(ctx, w, h, t) {
  // Tapis indigo/ardoise
  const bg = ctx.createRadialGradient(w * 0.45, h * 0.48, 12, w * 0.5, h * 0.5, w * 0.65);
  bg.addColorStop(0, '#1e1b4b');
  bg.addColorStop(0.65, '#0f172a');
  bg.addColorStop(1, '#090d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cycle = t % 6.0;
  const cw = Math.min(34, w * 0.115);
  const ch = Math.min(46, h * 0.25);
  const gapX = 7;
  const gapY = 6;
  const gridW = cw * 4 + gapX * 3;
  const gridH = ch * 3 + gapY * 2;
  const gx0 = w * 0.11;
  const gy0 = (h - gridH) / 2;

  const drawCard = (cx, cy, val, faceUp, scaleX = 1, alpha = 1, glow = null) => {
    if (alpha <= 0.02 || Math.abs(scaleX) <= 0.03) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scaleX, 1);
    ctx.globalAlpha = alpha;
    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = 14;
    }
    if (faceUp) {
      const col = getSkyjoColor(val);
      ctx.fillStyle = col.bg;
      ctx.strokeStyle = col.border;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, -cw / 2, -ch / 2, cw, ch, 5);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = col.text;
      ctx.font = `900 ${Math.round(cw * 0.46)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(val), 0, 1);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, -cw / 2, -ch / 2, cw, ch, 5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -ch * 0.28);
      ctx.lineTo(cw * 0.26, 0);
      ctx.lineTo(0, ch * 0.28);
      ctx.lineTo(-cw * 0.26, 0);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  };

  // Valeurs de base (colonne 2 prête à aligner trois "2")
  const values = [
    [-2, 5, 2, 9],
    [0, 12, 11, -1],
    [4, 7, 2, 8],
  ];

  // Pioche & Défausse à droite
  const pileX = gx0 + gridW + Math.min(44, w * 0.14);
  const deckY = h * 0.32;
  const discY = h * 0.68;

  // Pioche empilée
  drawCard(pileX + 2, deckY + 2, 0, false, 1, 0.6);
  drawCard(pileX, deckY, 0, false, 1, 1);

  // Carte visible sur la défausse
  const discardVal = cycle < 2.2 ? 2 : 11;
  drawCard(pileX, discY, discardVal, true, 1, 1);

  // Grille 3×4
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const cx = gx0 + c * (cw + gapX) + cw / 2;
      const cy = gy0 + r * (ch + gapY) + ch / 2;
      let val = values[r][c];
      let faceUp = !(c === 0 && r === 1) && !(c === 3 && r === 2);
      let sx = 1;
      let alpha = 1;
      let glow = null;

      // Phase 0–1.4s : retournement 3D de 2 cartes
      if (cycle < 1.4 && ((c === 0 && r === 1) || (c === 3 && r === 2))) {
        const delay = c === 0 ? 0.1 : 0.45;
        const p = Math.max(0, Math.min(1, (cycle - delay) / 0.7));
        sx = Math.cos(p * Math.PI);
        faceUp = sx < 0;
        sx = Math.abs(sx);
      } else if (cycle >= 1.4 && ((c === 0 && r === 1) || (c === 3 && r === 2))) {
        faceUp = true;
      }

      // Colonne 2 (index 2) : échange puis explosion ×3
      if (c === 2) {
        if (r === 1 && cycle >= 2.2) val = 2;
        if (cycle >= 3.2 && cycle < 3.6) {
          glow = '#fde047';
        } else if (cycle >= 3.6 && cycle < 4.9) {
          alpha = 0;
        } else if (cycle >= 4.9) {
          // Redistribution douce pour boucle fluide
          const p = (cycle - 4.9) / 1.1;
          alpha = Math.min(1, p * 1.4);
          sx = 0.3 + 0.7 * Math.min(1, p * 1.2);
          if (r === 1) val = 11;
        }
      }

      // Masquer la case (1,2) pendant le vol d'échange
      if (c === 2 && r === 1 && cycle >= 1.5 && cycle < 2.9) {
        drawCard(cx, cy, 11, true, 1, 0.25);
      } else {
        drawCard(cx, cy, val, faceUp, sx, alpha, glow);
      }
    }
  }

  // Phase 1.5–2.9s : échange courbé entre la défausse et (r=1, c=2)
  if (cycle >= 1.5 && cycle < 2.9) {
    const p = (cycle - 1.5) / 1.4;
    const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const tx = gx0 + 2 * (cw + gapX) + cw / 2;
    const ty = gy0 + 1 * (ch + gapY) + ch / 2;
    const arc = Math.sin(ease * Math.PI) * 26;
    // "2" qui va vers la grille
    drawCard(pileX + (tx - pileX) * ease, discY + (ty - discY) * ease - arc, 2, true, 1, 1, '#4ade80');
    // "11" qui part vers la défausse
    drawCard(tx + (pileX - tx) * ease, ty + (discY - ty) * ease + arc * 0.5, 11, true, 1, 1);
  }

  // Phase 3.55–4.85s : explosion de particules sur la colonne 2
  if (cycle >= 3.55 && cycle < 4.9) {
    const p = (cycle - 3.55) / 1.35;
    const ex = gx0 + 2 * (cw + gapX) + cw / 2;
    const ey = gy0 + gridH / 2;
    const colors = ['#4ade80', '#fde047', '#38bdf8', '#fb923c', '#f472b6', '#fff'];
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2 + (i % 3) * 0.17;
      const dist = (18 + (i % 5) * 14) * Math.pow(p, 0.72);
      const px = ex + Math.cos(ang) * dist;
      const py = ey + Math.sin(ang) * dist + p * p * 18;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.arc(px, py, 2.2 + (1 - p) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = Math.sin(Math.min(1, p * 1.1) * Math.PI);
    ctx.fillStyle = '#fde047';
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 6;
    ctx.fillText('COLONNE ×3 !', ex, ey - 10 - p * 18);
    ctx.restore();
  }
}

const PREVIEW_DRAWERS = {
  dropzone: drawDropzonePreview,
  capital: drawMonopolisPreview,
  skyjo: drawSkyjoPreview,
};

const PreviewManager = {
  entries: new Map(), // canvas -> { ctx, type, width, height, visible }
  rafId: null,
  lastTs: 0,
  elapsed: 0,
  observer: null,

  init() {
    if ('IntersectionObserver' in window) {
      this.observer = new IntersectionObserver(
        (items) => {
          for (const item of items) {
            const entry = this.entries.get(item.target);
            if (entry) entry.visible = item.isIntersecting;
          }
          this._syncLoop();
        },
        { threshold: 0.05 }
      );
    }

    document.addEventListener('visibilitychange', () => this._syncLoop());
    window.addEventListener('resize', () => {
      for (const [canvas, entry] of this.entries) {
        this._sizeCanvas(canvas, entry);
        this._drawEntry(entry, this.elapsed);
      }
    });
  },

  reset() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.observer) {
      for (const canvas of this.entries.keys()) this.observer.unobserve(canvas);
    }
    this.entries.clear();
  },

  mount(container) {
    const canvases = container.querySelectorAll('canvas[data-preview]');
    canvases.forEach((canvas) => {
      const type = canvas.dataset.preview;
      if (!PREVIEW_DRAWERS[type]) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const entry = { ctx, type, width: 320, height: 175, visible: !this.observer };
      this._sizeCanvas(canvas, entry);
      this.entries.set(canvas, entry);
      this._drawEntry(entry, this.elapsed);
      if (this.observer) this.observer.observe(canvas);
    });
    this._syncLoop();
  },

  _sizeCanvas(canvas, entry) {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width || canvas.parentElement?.clientWidth || 320));
    const cssH = Math.max(100, Math.round(rect.height || canvas.parentElement?.clientHeight || 175));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    entry.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    entry.width = cssW;
    entry.height = cssH;
  },

  _drawEntry(entry, t) {
    const drawer = PREVIEW_DRAWERS[entry.type];
    if (drawer) drawer(entry.ctx, entry.width, entry.height, t);
  },

  _hasVisible() {
    if (document.hidden) return false;
    for (const entry of this.entries.values()) {
      if (entry.visible) return true;
    }
    return false;
  },

  _syncLoop() {
    if (this._hasVisible()) {
      if (this.rafId === null) {
        this.lastTs = performance.now();
        this.rafId = requestAnimationFrame((ts) => this._tick(ts));
      }
    } else if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  },

  _tick(ts) {
    if (!this._hasVisible()) {
      this.rafId = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.elapsed += dt;

    for (const entry of this.entries.values()) {
      if (entry.visible) this._drawEntry(entry, this.elapsed);
    }
    this.rafId = requestAnimationFrame((nextTs) => this._tick(nextTs));
  },
};

PreviewManager.init();

function renderGames() {
  PreviewManager.reset();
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
  PreviewManager.mount(gamesGrid);
}

function attachSlidingIndicator(container, itemSelector = 'button') {
  if (!container) return { refresh() {} };
  let pill = container.querySelector(':scope > .seg-indicator');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'seg-indicator';
    pill.setAttribute('aria-hidden', 'true');
    container.prepend(pill);
  }
  container.classList.add('has-slider');
  const update = (animate = true) => {
    const active = container.querySelector(`${itemSelector}.active`);
    if (!active || active.offsetWidth === 0) return;
    if (!animate) container.classList.add('no-anim');
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.height = `${active.offsetHeight}px`;
    pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
    if (!animate) {
      void pill.offsetWidth;
      container.classList.remove('no-anim');
    }
  };
  update(false);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => update(false));
  }
  window.addEventListener('resize', () => update(false));
  return { refresh: update };
}

function animatePanelEnter(el) {
  if (!el) return;
  el.classList.remove('panel-enter');
  void el.offsetWidth;
  el.classList.add('panel-enter');
}

const filterSlider = attachSlidingIndicator(filterBar, '.filter-chip');

searchInput.addEventListener('input', renderGames);

filterBar.querySelectorAll('.filter-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    filterBar.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    filterSlider.refresh(true);
    activeCategory = chip.dataset.cat;
    renderGames();
    animatePanelEnter(gamesGrid);
  });
});

randomBtn.addEventListener('click', () => {
  if (!playableGames.length) return;
  const pick = playableGames[Math.floor(Math.random() * playableGames.length)];
  window.location.href = pick.url;
});

renderGames();
filterSlider.refresh(false);

// Données du plateau CAPITAL EMPIRE — 100 % original, sans éléments protégés.

export const COUNTRIES = {
  bresil:     { id: 'bresil',     name: 'Brésil',      color: '#b45309', light: '#d97706', buildCost: 50  },
  espagne:    { id: 'espagne',    name: 'Espagne',     color: '#0284c7', light: '#38bdf8', buildCost: 50  },
  italie:     { id: 'italie',     name: 'Italie',      color: '#db2777', light: '#f472b6', buildCost: 100 },
  canada:     { id: 'canada',     name: 'Canada',      color: '#ea580c', light: '#fb923c', buildCost: 100 },
  allemagne:  { id: 'allemagne',  name: 'Allemagne',   color: '#dc2626', light: '#f87171', buildCost: 150 },
  japon:      { id: 'japon',      name: 'Japon',       color: '#ca8a04', light: '#facc15', buildCost: 150 },
  france:     { id: 'france',     name: 'France',      color: '#16a34a', light: '#4ade80', buildCost: 200 },
  etatsunis:  { id: 'etatsunis',  name: 'États-Unis',  color: '#2563eb', light: '#60a5fa', buildCost: 200 },
};

export const PLAYER_PRESETS = [
  { color: '#f59e0b', icon: '👑', defaultName: 'Joueur 1', botName: 'Apex-IA' },
  { color: '#38bdf8', icon: '🚀', defaultName: 'Joueur 2', botName: 'Nova-IA' },
  { color: '#22c55e', icon: '💎', defaultName: 'Joueur 3', botName: 'Émeraude-IA' },
  { color: '#f472b6', icon: '⚡', defaultName: 'Joueur 4', botName: 'Volt-IA' },
];

export function computeGridPos(index) {
  // 11×11 grid perimeter, sens horaire à partir du coin bas-droit (0 = Départ)
  if (index <= 10) return { gridCol: 11 - index, gridRow: 11, side: index === 0 || index === 10 ? 'corner' : 'bottom' };
  if (index <= 20) return { gridCol: 1, gridRow: 11 - (index - 10), side: index === 20 ? 'corner' : 'left' };
  if (index <= 30) return { gridCol: 1 + (index - 20), gridRow: 1, side: index === 30 ? 'corner' : 'top' };
  return { gridCol: 11, gridRow: 1 + (index - 30), side: 'right' };
}

const RAW_TILES = [
  { index: 0,  type: 'start',       name: 'Départ',            icon: '🏁', subtitle: '+200 M' },
  { index: 1,  type: 'city',        name: 'Salvador',          country: 'bresil',    price: 60,  buildCost: 50,  rents: [2, 10, 30, 90, 160, 250] },
  { index: 2,  type: 'news',        name: 'Actualité Mondiale', shortName: 'Actualité', icon: '🌐' },
  { index: 3,  type: 'city',        name: 'Rio de Janeiro',    shortName: 'Rio',       country: 'bresil',    price: 60,  buildCost: 50,  rents: [4, 20, 60, 180, 320, 450] },
  { index: 4,  type: 'tax',         name: 'Taxe Foncière',     shortName: 'Taxe Fonc.', icon: '🧾', amount: 200 },
  { index: 5,  type: 'airport',     name: 'Aéroport Sud',      shortName: 'Aér. Sud',   icon: '✈️', price: 200 },
  { index: 6,  type: 'city',        name: 'Séville',           country: 'espagne',   price: 100, buildCost: 50,  rents: [6, 30, 90, 270, 400, 550] },
  { index: 7,  type: 'unexpected',  name: 'Imprévu',           icon: '⚡' },
  { index: 8,  type: 'city',        name: 'Barcelone',         country: 'espagne',   price: 100, buildCost: 50,  rents: [6, 30, 90, 270, 400, 550] },
  { index: 9,  type: 'city',        name: 'Madrid',            country: 'espagne',   price: 120, buildCost: 50,  rents: [8, 40, 100, 300, 450, 600] },

  { index: 10, type: 'customs',     name: 'Douane / Contrôle', shortName: 'Douane', icon: '🛂', subtitle: 'Visite' },
  { index: 11, type: 'city',        name: 'Naples',            country: 'italie',    price: 140, buildCost: 100, rents: [10, 50, 150, 450, 625, 750] },
  { index: 12, type: 'utility',     name: 'Réseau Solaire',    shortName: 'Solaire',    icon: '☀️', price: 150 },
  { index: 13, type: 'city',        name: 'Milan',             country: 'italie',    price: 140, buildCost: 100, rents: [10, 50, 150, 450, 625, 750] },
  { index: 14, type: 'city',        name: 'Rome',              country: 'italie',    price: 160, buildCost: 100, rents: [12, 60, 180, 500, 700, 900] },
  { index: 15, type: 'airport',     name: 'Aéroport Ouest',    shortName: 'Aér. Ouest', icon: '✈️', price: 200 },
  { index: 16, type: 'city',        name: 'Vancouver',         country: 'canada',    price: 180, buildCost: 100, rents: [14, 70, 200, 550, 750, 950] },
  { index: 17, type: 'news',        name: 'Actualité Mondiale', shortName: 'Actualité', icon: '🌐' },
  { index: 18, type: 'city',        name: 'Montréal',          country: 'canada',    price: 180, buildCost: 100, rents: [14, 70, 200, 550, 750, 950] },
  { index: 19, type: 'city',        name: 'Toronto',           country: 'canada',    price: 200, buildCost: 100, rents: [16, 80, 220, 600, 800, 1000] },

  { index: 20, type: 'freezone',    name: 'Zone Franche',      icon: '🌴', subtitle: 'Repos' },
  { index: 21, type: 'city',        name: 'Hambourg',          country: 'allemagne', price: 220, buildCost: 150, rents: [18, 90, 250, 700, 875, 1050] },
  { index: 22, type: 'unexpected',  name: 'Imprévu',           icon: '⚡' },
  { index: 23, type: 'city',        name: 'Munich',            country: 'allemagne', price: 220, buildCost: 150, rents: [18, 90, 250, 700, 875, 1050] },
  { index: 24, type: 'city',        name: 'Berlin',            country: 'allemagne', price: 240, buildCost: 150, rents: [20, 100, 300, 750, 925, 1100] },
  { index: 25, type: 'airport',     name: 'Aéroport Nord',     shortName: 'Aér. Nord',  icon: '✈️', price: 200 },
  { index: 26, type: 'city',        name: 'Osaka',             country: 'japon',     price: 260, buildCost: 150, rents: [22, 110, 330, 800, 975, 1150] },
  { index: 27, type: 'city',        name: 'Kyoto',             country: 'japon',     price: 260, buildCost: 150, rents: [22, 110, 330, 800, 975, 1150] },
  { index: 28, type: 'utility',     name: 'Fibre Mondiale',    shortName: 'Fibre',      icon: '📡', price: 150 },
  { index: 29, type: 'city',        name: 'Tokyo',             country: 'japon',     price: 280, buildCost: 150, rents: [24, 120, 360, 850, 1025, 1200] },

  { index: 30, type: 'go_customs',  name: 'Contrôle Douanier', shortName: 'Contrôle', icon: '🚨', subtitle: '→ Case 10' },
  { index: 31, type: 'city',        name: 'Marseille',         country: 'france',    price: 300, buildCost: 200, rents: [26, 130, 390, 900, 1100, 1275] },
  { index: 32, type: 'city',        name: 'Lyon',              country: 'france',    price: 300, buildCost: 200, rents: [26, 130, 390, 900, 1100, 1275] },
  { index: 33, type: 'news',        name: 'Actualité Mondiale', shortName: 'Actualité', icon: '🌐' },
  { index: 34, type: 'city',        name: 'Paris',             country: 'france',    price: 320, buildCost: 200, rents: [28, 150, 450, 1000, 1200, 1400] },
  { index: 35, type: 'airport',     name: 'Aéroport Est',      shortName: 'Aér. Est',   icon: '✈️', price: 200 },
  { index: 36, type: 'unexpected',  name: 'Imprévu',           icon: '⚡' },
  { index: 37, type: 'city',        name: 'San Francisco',     shortName: 'San Fran.', country: 'etatsunis', price: 350, buildCost: 200, rents: [35, 175, 500, 1100, 1300, 1500] },
  { index: 38, type: 'tax',         name: 'Impôt sur le Capital', shortName: 'Impôt Cap.', icon: '💼', amount: 100 },
  { index: 39, type: 'city',        name: 'New York',          country: 'etatsunis', price: 400, buildCost: 200, rents: [50, 200, 600, 1400, 1700, 2000] },
];

export const TILES = RAW_TILES.map((tile) => ({
  ...tile,
  ...computeGridPos(tile.index),
}));

export function getCountryTiles(countryId) {
  return TILES.filter((t) => t.type === 'city' && t.country === countryId);
}

// Cartes « Actualité Mondiale » (12 cartes originales)
export const NEWS_CARDS = [
  { id: 'n1',  title: 'Dividende international',   text: 'Tes investissements mondiaux rapportent +150 M.',                     effect: { type: 'money', amount: 150 } },
  { id: 'n2',  title: 'Sommet économique',         text: 'Subvention d’innovation : reçois +100 M de la banque.',               effect: { type: 'money', amount: 100 } },
  { id: 'n3',  title: 'Contrat d’export',          text: 'Tes usines tournent à plein régime : encaisse +200 M.',               effect: { type: 'money', amount: 200 } },
  { id: 'n4',  title: 'Hausse de l’énergie',       text: 'La facture grimpe : paie 75 M à la banque.',                          effect: { type: 'money', amount: -75 } },
  { id: 'n5',  title: 'Taxe carbone',              text: 'Rénovation écologique : paie 25 M par résidence et 90 M par gratte-ciel.', effect: { type: 'repairs', perRes: 25, perTower: 90 } },
  { id: 'n6',  title: 'Laissez-passer diplomatique', text: 'Conserve cette carte pour sortir gratuitement de la Douane.',        effect: { type: 'pass' } },
  { id: 'n7',  title: 'Escapade à Tokyo',          text: 'Rends-toi directement à Tokyo (+200 M si tu passes par le Départ).',  effect: { type: 'move', target: 29, passStart: true } },
  { id: 'n8',  title: 'Salon tech à Paris',        text: 'Direction Paris ! (+200 M si tu passes par le Départ.)',              effect: { type: 'move', target: 34, passStart: true } },
  { id: 'n9',  title: 'Contrôle d’audit',          text: 'Rends-toi immédiatement en zone de Contrôle Douanier (sans +200 M).', effect: { type: 'customs' } },
  { id: 'n10', title: 'Remboursement fiscal',      text: 'Trop-perçu régularisé : reçois +60 M.',                               effect: { type: 'money', amount: 60 } },
  { id: 'n11', title: 'Partenariat global',        text: 'Chaque joueur te verse 25 M pour un projet commun.',                  effect: { type: 'collect_all', amount: 25 } },
  { id: 'n12', title: 'Frais de conformité',       text: 'Mise aux normes réglementaires : paie 120 M.',                        effect: { type: 'money', amount: -120 } },
];

// Cartes « Imprévu » (12 cartes originales)
export const UNEXPECTED_CARDS = [
  { id: 'u1',  title: 'Vol surclassé',             text: 'Avance jusqu’au Départ et encaisse immédiatement +200 M.',            effect: { type: 'move', target: 0, passStart: true } },
  { id: 'u2',  title: 'Correspondance express',    text: 'Rends-toi à l’Aéroport Nord (+200 M si tu passes par le Départ).',    effect: { type: 'move', target: 25, passStart: true } },
  { id: 'u3',  title: 'Congrès à Montréal',        text: 'File vers Montréal (+200 M si tu passes par le Départ).',             effect: { type: 'move', target: 18, passStart: true } },
  { id: 'u4',  title: 'Turbine en panne',          text: 'Réparation urgente : paie 40 M par résidence et 110 M par gratte-ciel.', effect: { type: 'repairs', perRes: 40, perTower: 110 } },
  { id: 'u5',  title: 'Bonus de parrainage',       text: 'Un contact signe un gros contrat : +120 M.',                          effect: { type: 'money', amount: 120 } },
  { id: 'u6',  title: 'Amende logistique',         text: 'Retard de cargaison : paie 50 M à la banque.',                        effect: { type: 'money', amount: -50 } },
  { id: 'u7',  title: 'Badge prioritaire',         text: 'Conserve cette carte pour quitter gratuitement la Douane.',           effect: { type: 'pass' } },
  { id: 'u8',  title: 'Bagage égaré',              text: 'Tu es retenu au Contrôle Douanier (sans +200 M).',                    effect: { type: 'customs' } },
  { id: 'u9',  title: 'Déviation routière',        text: 'Recule de 3 cases.',                                                  effect: { type: 'move_rel', delta: -3 } },
  { id: 'u10', title: 'Cadeau de lancement',       text: 'Tu invites tous les joueurs : verse 20 M à chacun.',                  effect: { type: 'pay_all', amount: 20 } },
  { id: 'u11', title: 'Vente flash',               text: 'Tes actifs se vendent bien : +80 M.',                                 effect: { type: 'money', amount: 80 } },
  { id: 'u12', title: 'Assurance voyage',          text: 'Indemnisation exceptionnelle : +50 M.',                               effect: { type: 'money', amount: 50 } },
];

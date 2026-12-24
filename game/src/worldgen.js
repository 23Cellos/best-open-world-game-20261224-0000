// World generation: biomes, roads, water, the village, scatter and colliders.
// The ground (grass patches, biomes, roads, shores) is painted once onto an
// offscreen canvas, so a frame only copies the visible slice of it — that is
// what keeps a 3400x2400 world cheap to draw. Everything solid (trees, rocks,
// houses) is kept in a spatial hash so collision checks touch a handful of
// neighbours instead of the whole map.
import { WORLD, PLACES, PALETTE } from './config.js';
import { createRandom, randRange, randInt, pick, dist2 } from './random.js';

const LAKE = { x: 900, y: 2000, rx: 680, ry: 360 };
const RIVER = [
  [1850, 420], [1760, 720], [1640, 1020], [1500, 1320], [1330, 1560], [1160, 1760], [1030, 1900],
];
export const ROADS = [
  [[950, 1200], [900, 1500], [900, 1680]],                                  // village -> pier
  [[950, 1200], [820, 920], [700, 650], [640, 470]],                       // village -> Pinewood
  [[950, 1200], [1350, 1150], [1800, 1120], [2250, 1080], [2620, 950], [2760, 820]], // -> shrine
  [[1350, 1150], [1420, 1520], [1650, 1680], [2050, 1760], [2250, 1760]],  // -> farm & flower fields
  [[1500, 1120], [1620, 820], [1760, 560], [1820, 380]],                   // -> Sunspire Peaks
  [[950, 1200], [620, 1420]],                                              // -> stable
];

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = ax + dx * t, y = ay + dy * t;
  return Math.hypot(px - x, py - y);
}
export function distToRoad(x, y) {
  let best = 1e9;
  for (const road of ROADS) for (let i = 0; i < road.length - 1; i++) {
    best = Math.min(best, segDist(x, y, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]));
  }
  return best;
}
export function distToRiver(x, y) {
  let best = 1e9;
  for (let i = 0; i < RIVER.length - 1; i++) {
    best = Math.min(best, segDist(x, y, RIVER[i][0], RIVER[i][1], RIVER[i + 1][0], RIVER[i + 1][1]));
  }
  return best;
}

export function biomeAt(x, y) {
  const inLake = ((x - LAKE.x) / LAKE.rx) ** 2 + ((y - LAKE.y) / LAKE.ry) ** 2;
  if (inLake < 0.82) return 'water';
  if (inLake < 1.15) return 'shore';
  if (dist2(x, y, PLACES.volcano.x, PLACES.volcano.y) < 330 * 330) return 'volcano';
  if (x > 2380) return 'wastes';
  const peaks = ((x - 1820) / 520) ** 2 + ((y - 300) / 340) ** 2;
  if (peaks < 1) return 'peaks';
  if (y < 880 && x < 1380) return 'pinewood';
  const marsh = ((x - 1150) / 620) ** 2 + ((y - 1850) / 380) ** 2;
  if (marsh < 1) return 'marsh';
  return 'meadow';
}
export function isDeepWater(x, y) {
  const e = ((x - LAKE.x) / (LAKE.rx * 0.78)) ** 2 + ((y - LAKE.y) / (LAKE.ry * 0.78)) ** 2;
  return e < 1 || distToRiver(x, y) < 22;
}
export function isWater(x, y) {
  const e = ((x - LAKE.x) / LAKE.rx) ** 2 + ((y - LAKE.y) / LAKE.ry) ** 2;
  return e < 1 || distToRiver(x, y) < 34;
}

const BIOME_GROUND = {
  meadow: ['#79b45c', '#84bd63', '#6fae55', '#97c46f'],
  pinewood: ['#55855c', '#4d7c55', '#5f8f60', '#6b9a68'],
  marsh: ['#6d9a68', '#7dab6d', '#86a860', '#5f915f'],
  shore: ['#dec98d', '#d6be7e'],
  water: ['#4f9fd8'],
  peaks: ['#9a9aa2', '#8b8b94', '#a8a8b0', '#7e7e88'],
  wastes: ['#8a7f78', '#7d726c', '#968a82', '#6f645e'],
  volcano: ['#6f645e', '#5d554f', '#7d726c'],
};

export function generateWorld() {
  const rng = createRandom(20261224);
  const terrain = document.createElement('canvas');
  terrain.width = WORLD.w; terrain.height = WORLD.h;
  const g = terrain.getContext('2d');

  // Base ground patches per biome.
  g.fillStyle = PALETTE.grass; g.fillRect(0, 0, WORLD.w, WORLD.h);
  for (let i = 0; i < 3200; i++) {
    const x = rng() * WORLD.w, y = rng() * WORLD.h;
    const cols = BIOME_GROUND[biomeAt(x, y)] || BIOME_GROUND.meadow;
    g.fillStyle = pick(rng, cols);
    g.globalAlpha = randRange(rng, 0.16, 0.34);
    g.beginPath();
    g.ellipse(x, y, randRange(rng, 24, 150), randRange(rng, 16, 90), rng() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // Snow caps and rocky shading on the peaks.
  for (let i = 0; i < 46; i++) {
    const x = randRange(rng, 1380, 2280), y = randRange(rng, 60, 560);
    g.fillStyle = pick(rng, ['#a8a8b0', '#8b8b94', '#95959e']);
    g.globalAlpha = 0.5;
    g.beginPath(); g.ellipse(x, y, randRange(rng, 40, 110), randRange(rng, 26, 70), 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4f7fa'; g.globalAlpha = 0.8;
    g.beginPath(); g.ellipse(x - randRange(rng, 0, 18), y - randRange(rng, 8, 26), randRange(rng, 16, 42), randRange(rng, 10, 24), 0, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;

  // Ash cracks and ember flecks in the wastes & around the volcano.
  g.strokeStyle = 'rgba(40,32,28,0.5)'; g.lineWidth = 3;
  for (let i = 0; i < 60; i++) {
    const x = randRange(rng, 2400, 3350), y = randRange(rng, 80, 2250);
    g.beginPath(); g.moveTo(x, y);
    let cx = x, cy = y;
    for (let s = 0; s < 4; s++) { cx += randRange(rng, -50, 50); cy += randRange(rng, -40, 40); g.lineTo(cx, cy); }
    g.stroke();
  }

  // Lava pools (hazard zones, also exported for damage checks).
  const lavaPools = [];
  function lava(x, y, rx, ry) {
    lavaPools.push({ x, y, rx, ry });
    const grad = g.createRadialGradient(x, y, 4, x, y, rx);
    grad.addColorStop(0, '#ffd23e'); grad.addColorStop(0.45, '#ff7a26'); grad.addColorStop(1, '#c23b12');
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3a332e'; g.lineWidth = 7;
    g.beginPath(); g.ellipse(x, y, rx + 3, ry + 3, 0, 0, Math.PI * 2); g.stroke();
  }
  lava(3000, 430, 120, 92);           // crater lake
  lava(2820, 640, 56, 40); lava(2610, 1150, 70, 46); lava(3030, 1240, 84, 52);
  lava(2720, 1690, 62, 42); lava(3160, 900, 48, 34); lava(2920, 1980, 66, 44);

  // The volcano cone rings.
  for (let r = 320; r > 130; r -= 42) {
    g.strokeStyle = r % 84 < 42 ? 'rgba(90,80,74,0.55)' : 'rgba(120,108,98,0.5)';
    g.lineWidth = 20;
    g.beginPath(); g.ellipse(3000, 430, r, r * 0.82, 0, 0, Math.PI * 2); g.stroke();
  }

  // River, then lake with sandy shore.
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = PALETTE.sand; g.lineWidth = 86;
  pathStroke(g, RIVER);
  g.strokeStyle = '#57a8dc'; g.lineWidth = 64;
  pathStroke(g, RIVER);
  g.strokeStyle = 'rgba(140,210,245,0.55)'; g.lineWidth = 22;
  pathStroke(g, RIVER);
  g.fillStyle = PALETTE.sand;
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx + 34, LAKE.ry + 30, 0, 0, Math.PI * 2); g.fill();
  const lakeGrad = g.createRadialGradient(LAKE.x, LAKE.y - 60, 80, LAKE.x, LAKE.y, LAKE.rx);
  lakeGrad.addColorStop(0, '#6db9e8'); lakeGrad.addColorStop(0.7, '#4f9fd8'); lakeGrad.addColorStop(1, '#3a86c4');
  g.fillStyle = lakeGrad;
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, Math.PI * 2); g.fill();

  // Roads over the ground (bridges where they cross the river).
  for (const road of ROADS) {
    g.strokeStyle = '#a9895c'; g.lineWidth = 40; pathStroke(g, road);
    g.strokeStyle = PALETTE.road; g.lineWidth = 32; pathStroke(g, road);
    g.strokeStyle = PALETTE.roadInner; g.lineWidth = 20; pathStroke(g, road);
  }
  bridge(g, 1640, 1020, 0.5); bridge(g, 1500, 1320, 0.4);

  // Village plaza, farm plots, shrine platform, pier.
  g.fillStyle = PALETTE.plaza;
  g.beginPath(); g.ellipse(PLACES.fountain.x, PLACES.fountain.y, 300, 250, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(120,105,80,0.5)'; g.lineWidth = 3;
  for (let r = 60; r < 300; r += 45) { g.beginPath(); g.ellipse(PLACES.fountain.x, PLACES.fountain.y, r, r * 0.84, 0, 0, Math.PI * 2); g.stroke(); }
  for (let i = 0; i < 6; i++) { // farm rows
    g.fillStyle = i % 2 ? '#9a7b4a' : '#7fae56';
    g.fillRect(1260 + i * 52, 1440, 42, 250);
  }
  g.fillStyle = '#8a5a33';
  for (let i = 0; i < 7; i++) g.fillRect(1240 + i * 52, 1432, 44, 8);
  g.fillStyle = '#a8a29a';
  g.beginPath(); g.ellipse(PLACES.shrine.x, PLACES.shrine.y, 150, 110, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#7e7a72'; g.lineWidth = 5;
  g.beginPath(); g.ellipse(PLACES.shrine.x, PLACES.shrine.y, 112, 80, 0, 0, Math.PI * 2); g.stroke();
  // Sunspire beacon platform on the peaks summit (the beacon itself is drawn live)
  g.fillStyle = '#9a9aa2';
  g.beginPath(); g.ellipse(PLACES.peaks.x, PLACES.peaks.y, 78, 58, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#76767e'; g.lineWidth = 4;
  g.beginPath(); g.ellipse(PLACES.peaks.x, PLACES.peaks.y, 54, 40, 0, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#8a5a33'; // pier planks into the lake
  for (let i = 0; i < 9; i++) g.fillRect(872, 1640 + i * 22, 56, 17);
  g.fillStyle = '#6e4525';
  g.fillRect(866, 1630, 8, 200); g.fillRect(926, 1630, 8, 200);

  // Flower sprinkles in the fields and meadow; grass tufts everywhere dry.
  const flowerCols = ['#ff8fb3', '#ffd23e', '#b388ff', '#ffffff', '#ff7a59'];
  for (let i = 0; i < 900; i++) {
    const inField = rng() < 0.55;
    const x = inField ? randRange(rng, 1950, 2560) : rng() * WORLD.w;
    const y = inField ? randRange(rng, 1500, 2050) : rng() * WORLD.h;
    if (biomeAt(x, y) === 'water' || biomeAt(x, y) === 'wastes') continue;
    g.fillStyle = pick(rng, flowerCols);
    g.beginPath(); g.arc(x, y, randRange(rng, 2, 4.5), 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = 'rgba(70,120,60,0.6)'; g.lineWidth = 2;
  for (let i = 0; i < 2600; i++) {
    const x = rng() * WORLD.w, y = rng() * WORLD.h;
    const b = biomeAt(x, y);
    if (b === 'water' || b === 'wastes' || b === 'peaks') continue;
    g.beginPath();
    g.moveTo(x, y); g.lineTo(x - 3, y - 7); g.moveTo(x + 3, y); g.lineTo(x + 5, y - 8);
    g.stroke();
  }

  // ---- placement of solid & interactive things ----
  const houses = [
    { x: 1120, y: 980, w: 150, h: 105, roof: PALETTE.roofRed, label: "Elder Marrow's House" },
    { x: 720, y: 1010, w: 130, h: 95, roof: PALETTE.roofBlue, label: "Sela's Cottage" },
    { x: 1180, y: 1330, w: 140, h: 100, roof: PALETTE.roofGold, label: 'Village Hall' },
    { x: 680, y: 1310, w: 125, h: 92, roof: PALETTE.roofRed, label: 'Miller’s House' },
    { x: 960, y: 880, w: 120, h: 88, roof: PALETTE.roofBlue, label: 'Bakery' },
    { x: 760, y: 1500, w: 110, h: 80, roof: PALETTE.roofGold, label: 'Stable' },
  ];
  const trees = [], rocks = [], bushes = [], coins = [], scales = [];
  const clearOf = (x, y, pad) => {
    if (distToRoad(x, y) < 34 + pad || distToRiver(x, y) < 52) return false;
    if (isWater(x, y)) return false;
    if (dist2(x, y, PLACES.fountain.x, PLACES.fountain.y) < (330 + pad) ** 2) return false;
    if (dist2(x, y, PLACES.shrine.x, PLACES.shrine.y) < (170 + pad) ** 2) return false;
    if (dist2(x, y, PLACES.pier.x, PLACES.pier.y) < (90 + pad) ** 2) return false;
    for (const h of houses) if (x > h.x - h.w / 2 - pad - 20 && x < h.x + h.w / 2 + pad + 20 && y > h.y - h.h / 2 - pad - 20 && y < h.y + h.h / 2 + pad + 20) return false;
    return true;
  };
  const treeTypeFor = (b) => b === 'pinewood' ? 'pine' : b === 'wastes' || b === 'volcano' ? 'dead' : b === 'marsh' ? 'willow' : pick(rng, ['oak', 'oak', 'apple', 'birch']);
  for (let tries = 0; tries < 5200 && trees.length < 470; tries++) {
    const x = randRange(rng, 40, WORLD.w - 40), y = randRange(rng, 40, WORLD.h - 40);
    const b = biomeAt(x, y);
    if (!clearOf(x, y, 8)) continue;
    let density = b === 'pinewood' ? 0.95 : b === 'meadow' ? 0.42 : b === 'marsh' ? 0.3 : b === 'wastes' || b === 'volcano' ? 0.08 : b === 'peaks' ? 0.16 : 0;
    if (rng() > density) continue;
    const type = treeTypeFor(b);
    trees.push({ x, y, type, r: randRange(rng, 22, 36), sway: rng() * 6.28, solidR: 11 });
  }
  // hero trees framing the village square
  [[830, 1060], [1080, 1060], [830, 1340], [1080, 1340]].forEach(([x, y]) =>
    trees.push({ x, y, type: 'oak', r: 44, sway: rng() * 6.28, solidR: 12 }));
  for (let tries = 0; tries < 900 && rocks.length < 130; tries++) {
    const x = randRange(rng, 40, WORLD.w - 40), y = randRange(rng, 40, WORLD.h - 40);
    if (!clearOf(x, y, 6) || isWater(x, y)) continue;
    const b = biomeAt(x, y);
    rocks.push({ x, y, r: randRange(rng, 14, b === 'peaks' ? 46 : 30), solidR: 0, shade: rng() });
    rocks[rocks.length - 1].solidR = rocks[rocks.length - 1].r * 0.72;
  }
  for (let tries = 0; tries < 500 && bushes.length < 46; tries++) {
    const x = randRange(rng, 60, WORLD.w - 60), y = randRange(rng, 60, WORLD.h - 60);
    const b = biomeAt(x, y);
    if ((b !== 'meadow' && b !== 'pinewood' && b !== 'marsh') || !clearOf(x, y, 4)) continue;
    bushes.push({ x, y, berries: 3, timer: 0, r: randRange(rng, 18, 26) });
  }
  for (let i = 0; i < 80; i++) { // coin caches along roads & landmarks
    const road = pick(rng, ROADS);
    const seg = road[randInt(rng, 0, road.length - 2)];
    const nxt = road[road.indexOf(seg) + 1] || seg;
    coins.push({
      x: seg[0] + (nxt[0] - seg[0]) * rng() + randRange(rng, -26, 26),
      y: seg[1] + (nxt[1] - seg[1]) * rng() + randRange(rng, -26, 26),
      taken: false, timer: 0, value: randInt(rng, 3, 8),
    });
  }
  for (let i = 0; i < 26; i++) { // silver scales glinting along the shore & marsh
    const a = rng() * Math.PI * 2, rr = randRange(rng, 0.9, 1.18);
    const x = LAKE.x + Math.cos(a) * LAKE.rx * rr, y = LAKE.y + Math.sin(a) * LAKE.ry * rr;
    if (!isWater(x, y) || distToRiver(x, y) < 40) scales.push({ x, y, taken: false, timer: 0, bob: rng() * 6.28 });
  }
  for (let i = 0; i < 14; i++) { // extra marsh scales
    const x = randRange(rng, 900, 1650), y = randRange(rng, 1700, 2100);
    if (isWater(x, y)) scales.push({ x, y, taken: false, timer: 0, bob: rng() * 6.28 });
  }

  const landmarks = Object.entries(PLACES).map(([key, p]) => ({ key, ...p }));
  const minimap = document.createElement('canvas');
  minimap.width = 340; minimap.height = 240;
  minimap.getContext('2d').drawImage(terrain, 0, 0, 340, 240);

  // Spatial hash over solid circles (trees, rocks, fountain, houses as AABBs).
  const CELL = 90;
  const grid = new Map();
  const key = (cx, cy) => cx + ',' + cy;
  function insertSolid(s) {
    const cx = Math.floor(s.x / CELL), cy = Math.floor(s.y / CELL);
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) {
      const k = key(ix, iy);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(s);
    }
  }
  for (const t of trees) insertSolid({ x: t.x, y: t.y, r: t.solidR });
  for (const r of rocks) insertSolid({ x: r.x, y: r.y, r: r.solidR });
  insertSolid({ x: PLACES.fountain.x, y: PLACES.fountain.y, r: 46 });
  insertSolid({ x: PLACES.peaks.x, y: PLACES.peaks.y, r: 24 }); // beacon pillar base

  function collideCircle(x, y, r) {
    // returns corrected {x,y}; houses resolved as rectangles afterwards.
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    const cell = grid.get(key(cx, cy)) || [];
    for (const s of cell) {
      const dx = x - s.x, dy = y - s.y;
      const min = s.r + r, d2 = dx * dx + dy * dy;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        x = s.x + (dx / d) * min; y = s.y + (dy / d) * min;
      }
    }
    for (const h of houses) {
      const hw = h.w / 2 + r, hh = h.h / 2 + r;
      if (Math.abs(x - h.x) < hw && Math.abs(y - h.y) < hh) {
        const pushX = hw - Math.abs(x - h.x), pushY = hh - Math.abs(y - h.y);
        if (pushX < pushY) x = h.x + (x < h.x ? -hw : hw); else y = h.y + (y < h.y ? -hh : hh);
      }
    }
    return { x: Math.max(26, Math.min(WORLD.w - 26, x)), y: Math.max(26, Math.min(WORLD.h - 26, y)) };
  }

  function inLava(x, y) {
    for (const p of lavaPools) {
      const e = ((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2;
      if (e < 1) return true;
    }
    return false;
  }

  return {
    terrain, minimap, trees, rocks, houses, bushes, coins, scales, lavaPools,
    landmarks, lake: LAKE, river: RIVER, collideCircle, inLava,
  };
}

function pathStroke(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.stroke();
}
function bridge(g, x, y, ang) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = '#8a5a33'; g.fillRect(-52, -26, 104, 52);
  g.fillStyle = '#a06a3a';
  for (let i = -44; i < 48; i += 12) g.fillRect(i, -26, 9, 52);
  g.fillStyle = '#6e4525'; g.fillRect(-52, -30, 104, 6); g.fillRect(-52, 24, 104, 6);
  g.restore();
}

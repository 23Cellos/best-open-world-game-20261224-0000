// Living things: villagers who wander and talk, wildlife that grazes and
// flees, hostile creatures that hunt, and Bramble the horse. Each agent is a
// plain object with an update() behaviour picked by its `kind`; main owns
// combat damage, this module owns movement and mood.
import { WORLD, PLACES } from './config.js';
import { createRandom, randRange, pick, angleTo, angleLerp, dist2 } from './random.js';
import { biomeAt, isWater } from './worldgen.js';

export function createEntities(world) {
  const rng = createRandom(987654);
  const npcs = [
    makeNpc('elder', 'Elder Marrow', '#7a4fa3', 1010, 1120, PLACES.fountain, 130),
    makeNpc('pip', 'Fisher Pip', '#2f7fbf', 900, 1642, PLACES.pier, 46),
    makeNpc('bram', 'Bram the Merchant', '#c9912f', 1278, 1210, PLACES.market, 40),
    makeNpc('sela', 'Sela Thorn', '#5da653', 660, 1115, PLACES.garden, 90),
    makeNpc('miller', 'Old Miller Fen', '#8a6a4a', 720, 1340, PLACES.village, 170),
    makeNpc('kid', 'Wren', '#e56b9a', 920, 1280, PLACES.village, 210),
  ];
  const wildlife = [];
  for (let i = 0; i < 9; i++) wildlife.push(makeDeer(rng, i));
  for (let i = 0; i < 10; i++) wildlife.push(makeRabbit(rng, i));
  for (let i = 0; i < 7; i++) wildlife.push(makeBird(rng, i));
  for (let i = 0; i < 6; i++) wildlife.push(makeDuck(rng, i));

  const enemies = [];
  const spawnSets = [
    ['slime', 9, { x: 1580, y: 950 }, 480, 430],
    ['wolf', 8, PLACES.pinewood, 380, 460],
    ['imp', 9, PLACES.wastes, 430, 900],
    ['imp', 3, PLACES.volcano, 300, 300],
  ];
  for (const [kind, count, place, spreadX, spreadY] of spawnSets) {
    for (let i = 0; i < count; i++) {
      let x = place.x, y = place.y;
      for (let tries = 0; tries < 10; tries++) {
        x = place.x + randRange(rng, -spreadX, spreadX);
        y = place.y + randRange(rng, -spreadY, spreadY);
        if (!isWater(x, y)) break;
      }
      enemies.push(makeEnemy(kind, x, y, rng));
    }
  }
  const golem = makeEnemy('golem', PLACES.shrine.x, PLACES.shrine.y - 40, rng);
  golem.home = { x: PLACES.shrine.x, y: PLACES.shrine.y - 40 };
  golem.boss = true;
  enemies.push(golem); // the boss fights alongside the other creatures

  const horse = {
    kind: 'horse', name: 'Bramble', x: 640, y: 1440, vx: 0, vy: 0,
    angle: 0.6, speed: 300, phase: 0, mounted: false, home: { x: 640, y: 1440 },
  };

  function makeNpc(id, name, color, x, y, anchor, wanderR) {
    return {
      kind: 'npc', id, name, color, x, y, vx: 0, vy: 0, angle: randRange(rng, 0, 6.28),
      anchor: { x: anchor.x, y: anchor.y }, wanderR, speed: 52,
      state: 'idle', timer: randRange(rng, 1, 5), phase: rng() * 6.28, target: null,
    };
  }
  function makeDeer(r, i) {
    const spots = [[1200, 900], [1500, 1400], [700, 700], [2100, 1300], [1100, 1550], [2400, 900]];
    const s = pick(r, spots);
    return { kind: 'deer', x: s[0] + randRange(r, -160, 160), y: s[1] + randRange(r, -160, 160), vx: 0, vy: 0, angle: r() * 6.28, speed: 250, state: 'graze', timer: r() * 4, phase: r() * 6.28 };
  }
  function makeRabbit(r) {
    const spots = [[1300, 1200], [1700, 1700], [900, 900], [2200, 1500], [600, 1300]];
    const s = pick(r, spots);
    return { kind: 'rabbit', x: s[0] + randRange(r, -200, 200), y: s[1] + randRange(r, -200, 200), vx: 0, vy: 0, angle: r() * 6.28, speed: 190, state: 'sit', timer: r() * 3, phase: r() * 6.28, hop: 0 };
  }
  function makeBird(r) {
    const c = pick(r, [[950, 1200], [1800, 900], [900, 1900], [2400, 1200]]);
    return { kind: 'bird', cx: c[0], cy: c[1], x: c[0], y: c[1], vx: 0, vy: 0, angle: 0, radius: randRange(r, 90, 240), speed: randRange(r, 0.25, 0.5), phase: r() * 6.28, flap: r() * 6.28 };
  }
  function makeDuck(r) {
    return { kind: 'duck', x: 900 + randRange(r, -420, 420), y: 1980 + randRange(r, -200, 200), vx: 0, vy: 0, angle: r() * 6.28, speed: 46, state: 'swim', timer: r() * 4, phase: r() * 6.28 };
  }
  function makeEnemy(kind, x, y, r) {
    const stats = {
      slime: { hp: 30, speed: 96, dmg: 8, xp: 8, r: 17, sense: 260, coins: [2, 6] },
      wolf:  { hp: 46, speed: 172, dmg: 13, xp: 14, r: 17, sense: 340, coins: [4, 10] },
      imp:   { hp: 38, speed: 132, dmg: 11, xp: 16, r: 16, sense: 360, coins: [6, 14] },
      golem: { hp: 190, speed: 74, dmg: 26, xp: 120, r: 38, sense: 430, coins: [60, 90] },
    }[kind];
    return {
      kind, x, y, vx: 0, vy: 0, angle: r() * 6.28, phase: r() * 6.28,
      home: { x, y }, spawnX: x, spawnY: y,
      ...stats, maxHp: stats.hp, state: 'idle', timer: r() * 2,
      hurtFlash: 0, attackCd: 0, fireCd: randRange(r, 1.2, 2.6), dead: false, respawn: 0,
      slam: 0, slamX: 0, slamY: 0,
    };
  }

  function wander(a, dt, speedScale = 1) {
    a.timer -= dt;
    if (a.timer <= 0) {
      a.timer = randRange(rng, 1.6, 4.5);
      if (rng() < 0.55) {
        a.state = 'idle'; a.tx = null;
      } else {
        a.state = 'walk';
        const r = a.wanderR || 170;
        a.tx = a.anchorX + randRange(rng, -r, r);
        a.ty = a.anchorY + randRange(rng, -r, r);
      }
    }
    if (a.state === 'walk' && a.tx !== null) {
      const d = Math.hypot(a.tx - a.x, a.ty - a.y);
      if (d < 8) { a.state = 'idle'; a.tx = null; }
      else {
        const ang = Math.atan2(a.ty - a.y, a.tx - a.x);
        a.angle = angleLerp(a.angle, ang, Math.min(1, dt * 6));
        a.vx = Math.cos(ang) * a.speed * speedScale;
        a.vy = Math.sin(ang) * a.speed * speedScale;
      }
    } else { a.vx *= 0.8; a.vy *= 0.8; }
  }

  function stepNpc(a, dt) {
    a.anchorX = a.anchor?.x ?? a.x; a.anchorY = a.anchor?.y ?? a.y;
    wander(a, dt, a.id === 'kid' ? 1.8 : 1);
    a.x += a.vx * dt; a.y += a.vy * dt;
    const c = world.collideCircle(a.x, a.y, 13); a.x = c.x; a.y = c.y;
    a.phase += dt * (Math.hypot(a.vx, a.vy) > 8 ? 9 : 1.6);
  }

  function stepWildlife(a, dt, player, night) {
    a.phase += dt * 2;
    if (a.kind === 'bird') {
      a.phase += dt * a.speed * 2.2; a.flap += dt * 14;
      a.x = a.cx + Math.cos(a.phase) * a.radius;
      a.y = a.cy + Math.sin(a.phase) * a.radius * 0.55;
      a.angle = a.phase + Math.PI / 2;
      return;
    }
    const dP = Math.hypot(player.x - a.x, player.y - a.y);
    const fleeR = a.kind === 'deer' ? 150 : a.kind === 'rabbit' ? 120 : 90;
    a.timer -= dt;
    if (a.kind === 'duck') {
      if (a.timer <= 0) { a.timer = randRange(rng, 2, 5); a.angle += randRange(rng, -1.2, 1.2); }
      if (dP < 130) a.angle = angleTo(a.x, a.y, player.x, player.y) + Math.PI;
      a.x += Math.cos(a.angle) * a.speed * dt; a.y += Math.sin(a.angle) * a.speed * dt;
      a.x = Math.max(280, Math.min(1520, a.x)); a.y = Math.max(1720, Math.min(2270, a.y));
      return;
    }
    if (dP < fleeR && a.state !== 'flee') { a.state = 'flee'; a.timer = 2.2; }
    if (a.state === 'flee') {
      const ang = angleTo(a.x, a.y, player.x, player.y) + Math.PI + Math.sin(a.phase) * 0.35;
      a.angle = angleLerp(a.angle, ang, Math.min(1, dt * 7));
      const sp = a.speed * (night && a.kind === 'deer' ? 0.85 : 1);
      a.x += Math.cos(a.angle) * sp * dt; a.y += Math.sin(a.angle) * sp * dt;
      a.hop = (a.hop || 0) + dt * 11;
      if (a.timer <= 0) a.state = 'idle';
    } else if (a.kind === 'deer') {
      if (a.timer <= 0) {
        a.timer = randRange(rng, 2, 5);
        a.state = rng() < 0.5 ? 'graze' : 'walk';
        if (a.state === 'walk') { a.tx = a.x + randRange(rng, -180, 180); a.ty = a.y + randRange(rng, -180, 180); }
      }
      if (a.state === 'walk' && a.tx !== undefined) {
        const ang = angleTo(a.x, a.y, a.tx, a.ty);
        a.angle = angleLerp(a.angle, ang, Math.min(1, dt * 4));
        a.x += Math.cos(a.angle) * 42 * dt; a.y += Math.sin(a.angle) * 42 * dt;
        if (Math.hypot(a.tx - a.x, a.ty - a.y) < 10) a.state = 'graze';
      }
    } else { // rabbit sit/hop
      a.hop = (a.hop || 0) + dt * 9;
      if (a.timer <= 0) {
        a.timer = randRange(rng, 1.4, 3.4);
        a.state = rng() < 0.55 ? 'hop' : 'sit';
        if (a.state === 'hop') { a.angle += randRange(rng, -1.4, 1.4); a.tx = a.x + Math.cos(a.angle) * randRange(rng, 40, 120); a.ty = a.y + Math.sin(a.angle) * randRange(rng, 40, 120); }
      }
      if (a.state === 'hop') {
        a.x += Math.cos(a.angle) * 95 * dt; a.y += Math.sin(a.angle) * 95 * dt;
        if (Math.hypot(a.tx - a.x, a.ty - a.y) < 8) a.state = 'sit';
      }
    }
    if (isWater(a.x, a.y)) { a.x -= Math.cos(a.angle) * 30 * dt * 4; a.y -= Math.sin(a.angle) * 30 * dt * 4; }
    const c = world.collideCircle(a.x, a.y, 12); a.x = c.x; a.y = c.y;
  }

  function stepEnemy(e, dt, player, night, fireballs, onMelee, onSlam) {
    if (e.dead) {
      e.respawn -= dt;
      if (e.respawn <= 0 && !e.boss) {
        e.dead = false; e.hp = e.maxHp; e.x = e.spawnX; e.y = e.spawnY; e.state = 'idle';
      }
      return;
    }
    e.phase += dt * (Math.hypot(e.vx, e.vy) > 6 ? 8 : 2);
    e.hurtFlash = Math.max(0, e.hurtFlash - dt * 5);
    e.attackCd = Math.max(0, e.attackCd - dt);
    const d = Math.hypot(player.x - e.x, player.y - e.y);
    const sense = e.sense * (night && e.kind === 'wolf' ? 1.35 : 1);
    const aggro = d < sense || dist2(player.x, player.y, e.home.x, e.home.y) < 1 || e.state === 'chase';
    if (e.boss && e.hp < e.maxHp) e.state = 'chase';

    // Golem slam telegraph.
    if (e.slam > 0) {
      e.slam -= dt;
      if (e.slam <= 0 && onSlam) onSlam(e);
      e.vx = 0; e.vy = 0;
      return;
    }

    if (aggro && e.state !== 'chase' && d < sense * 1.6) e.state = 'chase';
    if (e.state === 'chase') {
      if (d > sense * 2.4 && dist2(e.x, e.y, e.home.x, e.home.y) > 120 * 120) e.state = 'return';
      const ang = angleTo(e.x, e.y, player.x, player.y);
      e.angle = angleLerp(e.angle, ang, Math.min(1, dt * 5));
      let sp = e.speed;
      if (e.kind === 'imp') {
        // imps keep a caster's distance and throw fire
        if (d < 190) sp *= -0.55;
        else if (d > 300) sp *= 1.1;
        else sp *= 0.25;
        e.fireCd -= dt;
        if (d < 390 && e.fireCd <= 0) {
          e.fireCd = night ? 1.5 : 2.1;
          fireballs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 310, vy: Math.sin(ang) * 310, life: 2.2, dmg: 12 });
        }
      }
      if (e.kind === 'wolf' && night) sp *= 1.18;
      if (e.kind === 'slime') {
        e.hopT = (e.hopT || 0) + dt;
        const hop = Math.sin(Math.min(1, e.hopT / 0.55) * Math.PI) * 26;
        e.hopLift = hop;
        if (e.hopT > 0.55) e.hopT = 0;
      }
      e.vx = Math.cos(ang) * sp; e.vy = Math.sin(ang) * sp;
      if (e.kind === 'golem' && d < 150 && e.attackCd <= 0) {
        e.slam = 0.85; e.slamX = player.x; e.slamY = player.y; e.attackCd = 2.6;
      } else if (d < e.r + 24 && e.attackCd <= 0) {
        e.attackCd = e.kind === 'golem' ? 1.1 : 0.85;
        if (onMelee) onMelee(e, e.dmg);
      }
    } else if (e.state === 'return') {
      const ang = angleTo(e.x, e.y, e.home.x, e.home.y);
      e.angle = angleLerp(e.angle, ang, Math.min(1, dt * 4));
      e.vx = Math.cos(ang) * e.speed * 0.9; e.vy = Math.sin(ang) * e.speed * 0.9;
      if (Math.hypot(e.home.x - e.x, e.home.y - e.y) < 14) { e.state = 'idle'; e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.25); }
    } else {
      e.vx *= 0.85; e.vy *= 0.85;
      e.timer -= dt;
      if (e.timer <= 0) {
        e.timer = randRange(rng, 2, 5);
        e.angle += randRange(rng, -1.1, 1.1);
      }
      e.vx = Math.cos(e.angle) * 22; e.vy = Math.sin(e.angle) * 22;
    }
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (e.kind === 'imp' || e.kind === 'golem') {
      // fire creatures dislike deep water; nudge them to shore
      if (isWater(e.x, e.y)) { e.x -= e.vx * dt * 2; e.y -= e.vy * dt * 2; }
    }
    const c = world.collideCircle(e.x, e.y, e.r * 0.8); e.x = c.x; e.y = c.y;
    if (e.boss) { // golem never leaves the shrine plateau
      const dd = Math.hypot(e.x - e.home.x, e.y - e.home.y);
      if (dd > 320) { e.x = e.home.x + (e.x - e.home.x) / dd * 320; e.y = e.home.y + (e.y - e.home.y) / dd * 320; }
    }
  }

  function stepHorse(dt, player, onFoot) {
    horse.phase += dt * (Math.hypot(horse.vx, horse.vy) > 8 ? 10 : 1.4);
    if (horse.mounted) {
      horse.x = player.x - Math.cos(player.angle) * 6;
      horse.y = player.y - Math.sin(player.angle) * 6 + 4;
      horse.angle = player.angle;
      horse.vx = player.vx; horse.vy = player.vy;
      return;
    }
    const d = Math.hypot(player.x - horse.x, player.y - horse.y);
    if (onFoot && d > 240) {
      const ang = angleTo(horse.x, horse.y, player.x, player.y);
      horse.angle = angleLerp(horse.angle, ang, Math.min(1, dt * 5));
      horse.x += Math.cos(ang) * 290 * dt; horse.y += Math.sin(ang) * 290 * dt;
      horse.vx = Math.cos(ang) * 290; horse.vy = Math.sin(ang) * 290;
    } else {
      horse.vx *= 0.85; horse.vy *= 0.85;
      if (Math.hypot(horse.home.x - horse.x, horse.home.y - horse.y) > 20 && d > 320) {
        const ang = angleTo(horse.x, horse.y, horse.home.x, horse.home.y);
        horse.x += Math.cos(ang) * 120 * dt; horse.y += Math.sin(ang) * 120 * dt;
      }
    }
    const c = world.collideCircle(horse.x, horse.y, 20); horse.x = c.x; horse.y = c.y;
  }

  return {
    npcs, wildlife, enemies, golem, horse, rng,
    stepNpc, stepWildlife, stepEnemy, stepHorse,
    makeEnemy,
    spawnImp(x, y) { const e = makeEnemy('imp', x, y, rng); e.home = { x: PLACES.shrine.x, y: PLACES.shrine.y }; e.state = 'chase'; enemies.push(e); return e; },
  };
}

export function npcById(npcs, id) { return npcs.find((n) => n.id === id) || null; }
export function biomeEdge(x, y) { return biomeAt(x, y); }

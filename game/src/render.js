// All drawing: pre-rendered terrain slice, y-sorted solid objects and
// characters, water sparkle, lava glow, weather, day/night lighting with
// lamp glows, fireflies, particles and quest markers. Only things inside
// the camera view (plus a margin) are drawn, so entity counts stay cheap.
import { WORLD, PLACES, PALETTE, DISPLAY_FONT, FONT } from './config.js';
import { isWater, biomeAt } from './worldgen.js';
import { clamp, lerp } from './random.js';

export function daylight(t) {
  // t: 0..1 across 24h starting at midnight. Returns 0 (deep night) .. 1 (midday).
  const hour = t * 24;
  const sun = Math.sin(((hour - 6) / 13) * Math.PI); // rises 6h, sets 19h
  return clamp(sun, 0, 1);
}
export function isNight(t) { return daylight(t) < 0.25; }

const SIGNS = [
  { x: 880, y: 1420, text: 'Shimmer Lake ↓' },
  { x: 800, y: 990, text: 'Pinewood ↑' },
  { x: 1390, y: 1140, text: 'Ember Wastes →' },
  { x: 905, y: 1630, text: 'Pier' },
  { x: 2620, y: 920, text: 'Fallen Star Shrine' },
  { x: 1790, y: 605, text: 'Sunspire Peaks' },
];

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let vw = 0, vh = 0, dpr = 1;
  const rainDrops = [];
  for (let i = 0; i < 170; i++) rainDrops.push({ x: Math.random(), y: Math.random(), s: 0.7 + Math.random() * 0.6 });

  function resize() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    vw = window.innerWidth; vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    canvas.style.width = vw + 'px'; canvas.style.height = vh + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  function draw(game, dt) {
    const { world, ents, player, cam, time, weather, particles, fireballs, questMark, shardState, beaconLit } = game;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#20301e';
    ctx.fillRect(0, 0, vw, vh);

    const shakeX = game.shake > 0 ? Math.sin(time * 71) * game.shake : 0;
    const shakeY = game.shake > 0 ? Math.cos(time * 63) * game.shake : 0;
    const cx = clamp(cam.x + shakeX, vw / 2 - 120, WORLD.w - vw / 2 + 120);
    const cy = clamp(cam.y + shakeY, vh / 2 - 120, WORLD.h - vh / 2 + 120);
    const view = { x: cx - vw / 2, y: cy - vh / 2, x2: cx + vw / 2, y2: cy + vh / 2 };
    const SX = (x) => x - view.x, SY = (y) => y - view.y;
    const visible = (x, y, pad = 110) => x > view.x - pad && x < view.x2 + pad && y > view.y - pad && y < view.y2 + pad;

    // Ground slice from the pre-rendered terrain canvas.
    ctx.drawImage(world.terrain, view.x, view.y, vw, vh, 0, 0, vw, vh);

    // Animated water sparkles + lava pulse where visible.
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    const step = 84;
    for (let gx = Math.floor(view.x / step) * step; gx < view.x2; gx += step) {
      for (let gy = Math.floor(view.y / step) * step; gy < view.y2; gy += step) {
        const wx = gx + ((gx * 37 + gy * 91) % 53), wy = gy + ((gy * 53 + gx * 71) % 47);
        if (!isWater(wx, wy)) continue;
        const tw = (Math.sin(time * 2.2 + (gx + gy) * 0.013) + 1) / 2;
        if (tw < 0.55) continue;
        ctx.globalAlpha = (tw - 0.55) * 0.9;
        ctx.beginPath(); ctx.arc(SX(wx), SY(wy), 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    for (const p of world.lavaPools) {
      if (!visible(p.x, p.y, p.rx)) continue;
      const pulse = 0.16 + Math.sin(time * 2.4 + p.x) * 0.07;
      ctx.fillStyle = `rgba(255,140,40,${pulse})`;
      ctx.beginPath(); ctx.ellipse(SX(p.x), SY(p.y), p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // Cloud shadows drifting over the valley.
    if (weather !== 'clear') {
      ctx.fillStyle = weather === 'rain' ? 'rgba(30,40,60,0.20)' : 'rgba(40,50,70,0.12)';
      for (let i = 0; i < 4; i++) {
        const px = ((i * 1237 + time * (14 + i * 5)) % (WORLD.w + 700)) - 350;
        const py = (i * 719 + 260) % WORLD.h;
        if (!visible(px, py, 500)) continue;
        ctx.beginPath(); ctx.ellipse(SX(px), SY(py), 420, 190, 0, 0, Math.PI * 2); ctx.fill();
      }
    }

    // ---- y-sorted drawables ----
    const drawList = [];
    const push = (y, fn) => drawList.push({ y, fn });
    for (const h of world.houses) if (visible(h.x, h.y, 220)) push(h.y + h.h / 2, () => drawHouse(h, SX, SY));
    for (const t of world.trees) if (visible(t.x, t.y, 130)) push(t.y + 6, () => drawTree(t, SX, SY, time, weather));
    for (const r of world.rocks) if (visible(r.x, r.y, 90)) push(r.y + r.r * 0.5, () => drawRock(r, SX, SY));
    for (const b of world.bushes) if (visible(b.x, b.y, 80)) push(b.y + 8, () => drawBush(b, SX, SY, time));
    if (visible(PLACES.fountain.x, PLACES.fountain.y, 200)) push(PLACES.fountain.y + 30, () => drawFountain(SX, SY, time));
    if (visible(PLACES.market.x, PLACES.market.y, 160)) push(PLACES.market.y + 26, () => drawStall(SX, SY));
    if (visible(PLACES.stable.x, PLACES.stable.y, 160)) push(PLACES.stable.y + 20, () => drawStable(SX, SY));
    // street lamps in the village & along the pier
    const lamps = [[880, 1120], [1020, 1120], [880, 1280], [1020, 1280], [900, 1580], [900, 1700], [2760, 880]];
    for (const [lx, ly] of lamps) if (visible(lx, ly, 70)) push(ly + 6, () => drawLamp(SX(lx), SY(ly)));
    if (visible(PLACES.peaks.x, PLACES.peaks.y, 160)) push(PLACES.peaks.y + 14, () => drawBeacon(SX(PLACES.peaks.x), SY(PLACES.peaks.y), time, beaconLit));
    for (const s of SIGNS) if (visible(s.x, s.y, 80)) push(s.y + 4, () => drawSign(s, SX, SY));

    // pickups (flat on the ground, drawn under actors)
    for (const c of world.coins) {
      if (c.taken || !visible(c.x, c.y, 50)) continue;
      const bob = Math.sin(time * 3 + c.x * 0.05) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(SX(c.x), SY(c.y) + 7, 8, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2c94c';
      ctx.beginPath(); ctx.arc(SX(c.x), SY(c.y) + bob, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a3';
      ctx.beginPath(); ctx.arc(SX(c.x) - 2, SY(c.y) + bob - 2, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    for (const s of world.scales) {
      if (s.taken || !visible(s.x, s.y, 50)) continue;
      const bob = Math.sin(time * 2.4 + s.bob) * 2.5;
      ctx.fillStyle = 'rgba(20,40,60,0.25)';
      ctx.beginPath(); ctx.ellipse(SX(s.x), SY(s.y) + 5, 9, 3.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfe8ff';
      ctx.beginPath(); ctx.ellipse(SX(s.x), SY(s.y) + bob, 9, 6, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9fd0ff';
      ctx.beginPath(); ctx.ellipse(SX(s.x), SY(s.y) + bob, 5.5, 3.6, 0.4, 0, Math.PI * 2); ctx.fill();
      if (Math.sin(time * 3 + s.bob) > 0.82) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'center';
        ctx.fillText('✦', SX(s.x) + 8, SY(s.y) + bob - 8);
      }
    }

    // the Fallen Star shard (revealed once the golem falls)
    if (shardState.show && visible(PLACES.shrine.x, PLACES.shrine.y, 220)) push(PLACES.shrine.y, () => drawShard(SX, SY, time, shardState.taken));

    for (const a of ents.wildlife) if (visible(a.x, a.y, 80)) push(a.y + 8, () => drawWildlife(a, SX, SY, time));
    for (const a of ents.npcs) if (visible(a.x, a.y, 90)) push(a.y + 10, () => drawPerson(a.x, a.y, a.angle, a.phase, a.color, Math.hypot(a.vx, a.vy) > 6, 1, SX, SY, a.name));
    if (!ents.horse.mounted) push(ents.horse.y + 16, () => drawHorse(ents.horse, SX, SY, time));
    for (const e of ents.enemies) {
      if (e.dead || !visible(e.x, e.y, 120)) continue;
      push(e.y + e.r * 0.7, () => drawEnemy(e, SX, SY, time));
    }
    if (!player.mounted) push(player.y + 12, () => drawPlayer(player, SX, SY, time));
    else push(player.y + 18, () => { drawHorse(ents.horse, SX, SY, time); drawPlayer(player, SX, SY, time); });

    drawList.sort((a, b) => a.y - b.y);
    for (const d of drawList) d.fn();

    // fireballs
    for (const f of fireballs) {
      const fx = SX(f.x), fy = SY(f.y);
      const grad = ctx.createRadialGradient(fx, fy, 1, fx, fy, 13);
      grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.5, '#ff8c2e'); grad.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(fx, fy, 13, 0, Math.PI * 2); ctx.fill();
    }

    // particles (world space, capped by main)
    for (const p of particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'spark') {
        ctx.fillRect(SX(p.x) - 1.5, SY(p.y) - 5, 3, 10);
      } else if (p.shape === 'ring') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(SX(p.x), SY(p.y), p.size * (1.6 - a), 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(SX(p.x), SY(p.y), p.size * a + 0.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // golem slam telegraph
    const golem = ents.golem;
    if (golem && golem.slam > 0 && !golem.dead) {
      const gx = SX(golem.slamX), gy = SY(golem.slamY);
      const frac = 1 - golem.slam / 0.85;
      ctx.strokeStyle = 'rgba(255,70,40,0.9)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(gx, gy, 78, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,70,40,0.28)';
      ctx.beginPath(); ctx.arc(gx, gy, 78 * frac, 0, Math.PI * 2); ctx.fill();
    }

    // enemy mini health bars
    for (const e of ents.enemies) {
      if (e.dead || e.hp >= e.maxHp || !visible(e.x, e.y, 90)) continue;
      const w = Math.max(34, e.r * 2), bx = SX(e.x) - w / 2, by = SY(e.y) - e.r - 22;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(bx - 1, by - 1, w + 2, 7);
      ctx.fillStyle = '#e5534b'; ctx.fillRect(bx, by, w * clamp(e.hp / e.maxHp, 0, 1), 5);
    }

    // quest marker beam + diamond
    if (questMark && visible(questMark.x, questMark.y, 60)) {
      const mx = SX(questMark.x), my = SY(questMark.y);
      const grad = ctx.createLinearGradient(0, my - 130, 0, my);
      grad.addColorStop(0, 'rgba(255,210,62,0)'); grad.addColorStop(1, 'rgba(255,210,62,0.35)');
      ctx.fillStyle = grad;
      ctx.fillRect(mx - 5, my - 130, 10, 130);
      const bob = Math.sin(time * 3.2) * 5;
      ctx.save(); ctx.translate(mx, my - 58 + bob); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffd23e'; ctx.fillRect(-10, -10, 20, 20);
      ctx.fillStyle = '#fff3b0'; ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }

    // interact prompt ring handled by HUD DOM; here a soft ring under the
    // nearest interactable so the eye lands in the world.
    if (game.interactTarget && visible(game.interactTarget.x, game.interactTarget.y, 40)) {
      const t = game.interactTarget;
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + Math.sin(time * 5) * 0.25})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(SX(t.x), SY(t.y) + 10, 26, 10, 0, 0, Math.PI * 2); ctx.stroke();
    }

    // ---------- day / night lighting ----------
    const day = daylight(game.timeOfDay);
    const hour = game.timeOfDay * 24;
    const duskWarm = Math.max(0, 1 - Math.abs(hour - 18.4) / 1.6) + Math.max(0, 1 - Math.abs(hour - 6.2) / 1.2);
    const darkness = 1 - day;
    const cloudDim = weather === 'rain' ? 0.16 : weather === 'cloudy' ? 0.08 : 0;
    if (darkness > 0.02 || cloudDim > 0) {
      ctx.fillStyle = `rgba(16,22,58,${clamp(darkness * 0.52 + cloudDim, 0, 0.62)})`;
      ctx.fillRect(0, 0, vw, vh);
    }
    if (duskWarm > 0.03 && day > 0.02) {
      ctx.fillStyle = `rgba(255,130,50,${duskWarm * 0.13})`;
      ctx.fillRect(0, 0, vw, vh);
    }
    if (darkness > 0.25) {
      // light pools: lamps, the fountain, the player's lantern, the shard
      ctx.globalCompositeOperation = 'lighter';
      const pool = (x, y, r, a) => {
        const grd = ctx.createRadialGradient(x, y, 2, x, y, r);
        grd.addColorStop(0, `rgba(255,205,120,${a})`);
        grd.addColorStop(1, 'rgba(255,205,120,0)');
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      };
      for (const [lx, ly] of [[880, 1120], [1020, 1120], [880, 1280], [1020, 1280], [900, 1580], [900, 1700], [2760, 880]])
        if (visible(lx, ly, 240)) pool(SX(lx), SY(ly), 78, 0.24 * darkness);
      if (visible(PLACES.fountain.x, PLACES.fountain.y, 260)) pool(SX(PLACES.fountain.x), SY(PLACES.fountain.y), 110, 0.16 * darkness);
      pool(SX(player.x), SY(player.y), 118, 0.20 * darkness);
      if (shardState.show && !shardState.taken) pool(SX(PLACES.shrine.x), SY(PLACES.shrine.y), 120, 0.3 * darkness);
      if (beaconLit && visible(PLACES.peaks.x, PLACES.peaks.y, 320)) pool(SX(PLACES.peaks.x), SY(PLACES.peaks.y) - 40, 170, 0.34 * darkness);
      ctx.globalCompositeOperation = 'source-over';

      // fireflies around the camera at night
      ctx.fillStyle = '#ffe98a';
      for (let i = 0; i < 26; i++) {
        const fx = (i * 131.7 + time * 23 * (1 + (i % 3))) % Math.max(1, vw);
        const fy = (i * 97.3 + Math.sin(time * 0.7 + i) * 40 + vh * 0.4) % Math.max(1, vh);
        if (Math.sin(time * 2.6 + i * 1.7) < 0.1) continue;
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // rain (screen space)
    if (weather === 'rain') {
      ctx.strokeStyle = 'rgba(190,220,255,0.55)'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const d of rainDrops) {
        d.y += dt * d.s * 1.5; d.x += dt * 0.05;
        if (d.y > 1) { d.y = 0; d.x = Math.random(); }
        if (d.x > 1) d.x = 0;
        const x = d.x * vw, y = d.y * vh;
        ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 15 * d.s);
      }
      ctx.stroke();
    }

    // vignette
    const vig = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.42, vw / 2, vh / 2, Math.max(vw, vh) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(8,10,20,0.26)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, vw, vh);
  }

  function shadow(x, y, rx, ry) {
    ctx.fillStyle = 'rgba(20,40,18,0.28)';
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawTree(t, SX, SY, time, weather) {
    const x = SX(t.x), y = SY(t.y);
    const sway = Math.sin(time * 1.3 + t.sway) * (weather === 'wind' ? 3.2 : 1.1);
    shadow(x + 4, y + 8, t.r * 0.55, t.r * 0.22);
    ctx.fillStyle = '#6e4525';
    ctx.fillRect(x - 4, y - 6, 8, 16);
    if (t.type === 'pine') {
      const tiers = ['#3f6b46', '#4d7c52', '#5d8f60'];
      for (let i = 0; i < 3; i++) {
        const w = t.r * (1.15 - i * 0.26), top = y - 14 - i * t.r * 0.5;
        ctx.fillStyle = tiers[i];
        ctx.beginPath();
        ctx.moveTo(x + sway * i * 0.5, top - t.r * 0.55);
        ctx.lineTo(x - w / 2 + sway, top + 8);
        ctx.lineTo(x + w / 2 + sway, top + 8);
        ctx.closePath(); ctx.fill();
      }
    } else if (t.type === 'dead') {
      ctx.strokeStyle = '#7a6a5c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y + 8); ctx.lineTo(x + sway, y - t.r - 6);
      ctx.moveTo(x + sway, y - t.r * 0.5); ctx.lineTo(x - t.r * 0.7, y - t.r * 0.95);
      ctx.moveTo(x + sway, y - t.r * 0.72); ctx.lineTo(x + t.r * 0.75, y - t.r * 1.1);
      ctx.stroke();
    } else {
      const cols = t.type === 'willow' ? ['#7fae6d', '#8fbc79', '#a5c98c'] : t.type === 'birch' ? ['#7db36b', '#93c47f', '#a9d195'] : ['#5d9c4e', '#6fae5c', '#84bd6d'];
      if (t.type === 'birch') { ctx.fillStyle = '#eef0e8'; ctx.fillRect(x - 4, y - 12, 8, 20); ctx.fillStyle = '#5a5a52'; ctx.fillRect(x - 4, y - 4, 8, 3); }
      const blobs = [[0, -t.r * 0.75, t.r], [-t.r * 0.55, -t.r * 0.35, t.r * 0.68], [t.r * 0.55, -t.r * 0.4, t.r * 0.72], [0, -t.r * 0.15, t.r * 0.8]];
      blobs.forEach(([dx, dy, r], i) => {
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath(); ctx.arc(x + dx + sway * (i * 0.4), y + dy, r, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath(); ctx.arc(x - t.r * 0.34 + sway, y - t.r * 0.98, t.r * 0.2, 0, Math.PI * 2); ctx.fill();
      if (t.type === 'apple') {
        ctx.fillStyle = '#e5534b';
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9 + t.sway;
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * t.r * 0.62, y - t.r * 0.55 + Math.sin(a) * t.r * 0.42, 4, 0, Math.PI * 2); ctx.fill();
        }
      }
      if (t.type === 'willow') {
        ctx.strokeStyle = 'rgba(120,170,100,0.8)'; ctx.lineWidth = 3;
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath(); ctx.moveTo(x + i * t.r * 0.24 + sway, y - t.r * 0.7);
          ctx.quadraticCurveTo(x + i * t.r * 0.3 + sway, y - t.r * 0.1, x + i * t.r * 0.34 + sway + Math.sin(time * 2 + i) * 2, y + t.r * 0.25);
          ctx.stroke();
        }
      }
    }
  }

  function drawRock(r, SX, SY) {
    const x = SX(r.x), y = SY(r.y);
    shadow(x + 3, y + r.r * 0.45, r.r * 0.9, r.r * 0.3);
    ctx.fillStyle = r.shade > 0.5 ? '#9a9aa2' : '#8b8b94';
    ctx.beginPath();
    ctx.moveTo(x - r.r, y + r.r * 0.4);
    ctx.lineTo(x - r.r * 0.55, y - r.r * 0.75);
    ctx.lineTo(x + r.r * 0.25, y - r.r);
    ctx.lineTo(x + r.r * 0.95, y - r.r * 0.2);
    ctx.lineTo(x + r.r * 0.8, y + r.r * 0.45);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.moveTo(x - r.r * 0.55, y - r.r * 0.75); ctx.lineTo(x + r.r * 0.25, y - r.r); ctx.lineTo(x + r.r * 0.45, y - r.r * 0.3); ctx.lineTo(x - r.r * 0.2, y - r.r * 0.35); ctx.closePath(); ctx.fill();
  }

  function drawHouse(h, SX, SY) {
    const x = SX(h.x - h.w / 2), y = SY(h.y - h.h / 2);
    shadow(x + h.w / 2 + 8, y + h.h + 6, h.w * 0.58, 16);
    ctx.fillStyle = '#e8dcc4'; ctx.fillRect(x, y + 22, h.w, h.h - 22);           // walls
    ctx.fillStyle = '#d9c9a6'; ctx.fillRect(x, y + h.h - 12, h.w, 12);
    ctx.fillStyle = h.roof;                                                       // roof
    ctx.beginPath();
    ctx.moveTo(x - 12, y + 26); ctx.lineTo(x + h.w / 2, y - 22); ctx.lineTo(x + h.w + 12, y + 26);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.moveTo(x + h.w / 2, y - 22); ctx.lineTo(x + h.w + 12, y + 26); ctx.lineTo(x + h.w / 2, y + 26); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a5a33'; ctx.fillRect(x + h.w - 38, y - 16, 16, 26);        // chimney
    ctx.fillStyle = '#6e4525'; ctx.fillRect(x + h.w / 2 - 15, y + h.h - 48, 30, 48); // door
    ctx.fillStyle = '#ffd23e'; ctx.beginPath(); ctx.arc(x + h.w / 2 + 8, y + h.h - 26, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a3';                                                    // windows
    ctx.fillRect(x + 14, y + 44, 22, 20); ctx.fillRect(x + h.w - 36, y + 44, 22, 20);
    ctx.strokeStyle = '#6e4525'; ctx.lineWidth = 2;
    ctx.strokeRect(x + 14, y + 44, 22, 20); ctx.strokeRect(x + h.w - 36, y + 44, 22, 20);
  }

  function drawFountain(SX, SY, time) {
    const x = SX(PLACES.fountain.x), y = SY(PLACES.fountain.y);
    shadow(x, y + 14, 56, 16);
    ctx.fillStyle = '#9b968c';
    ctx.beginPath(); ctx.ellipse(x, y, 52, 30, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6db9e8';
    ctx.beginPath(); ctx.ellipse(x, y - 2, 42, 23, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(x, y - 2, 12 + i * 11 + Math.sin(time * 2 + i) * 2, 7 + i * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a857c'; ctx.fillRect(x - 6, y - 34, 12, 34);
    ctx.beginPath(); ctx.arc(x, y - 38, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(160,220,255,0.85)'; ctx.lineWidth = 2.5;
    for (let i = 0; i < 5; i++) {
      const a = time * 1.7 + i * 1.26;
      const fx = x + Math.cos(a) * 13, fy = y - 40 + Math.abs(Math.sin(a * 1.3)) * 16;
      ctx.beginPath(); ctx.moveTo(x, y - 42); ctx.quadraticCurveTo(x + Math.cos(a) * 8, y - 48, fx, fy); ctx.stroke();
    }
  }

  function drawStall(SX, SY) {
    const x = SX(PLACES.market.x), y = SY(PLACES.market.y);
    shadow(x, y + 22, 62, 14);
    ctx.fillStyle = '#8a5a33'; ctx.fillRect(x - 48, y - 2, 96, 22);
    ctx.fillStyle = '#b8503c';
    for (let i = 0; i < 6; i++) ctx.fillRect(x - 54 + i * 18, y - 34, 17, 12);
    ctx.fillStyle = '#f2e3c2';
    for (let i = 0; i < 6; i++) ctx.fillRect(x - 45 + i * 18, y - 34, 8, 12);
    const goods = ['#e5534b', '#f2a03d', '#7cb75a', '#ffd23e', '#9fd0ff'];
    goods.forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x - 36 + i * 18, y + 4, 6, 0, Math.PI * 2); ctx.fill(); });
  }

  function drawStable(SX, SY) {
    const x = SX(PLACES.stable.x), y = SY(PLACES.stable.y);
    shadow(x, y + 30, 80, 14);
    ctx.fillStyle = '#7a4f2c'; ctx.fillRect(x - 70, y - 8, 140, 44);
    ctx.fillStyle = '#5d3c20';
    ctx.beginPath(); ctx.moveTo(x - 78, y - 4); ctx.lineTo(x, y - 44); ctx.lineTo(x + 78, y - 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3d2812'; ctx.fillRect(x - 22, y + 8, 44, 28);
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 4;
    ctx.strokeRect(x - 76, y + 26, 152, 20);
  }

  function drawLamp(x, y) {
    shadow(x + 3, y + 4, 10, 4);
    ctx.fillStyle = '#3a3a3e'; ctx.fillRect(x - 2, y - 26, 4, 28);
    ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.arc(x, y - 30, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a3a3e'; ctx.fillRect(x - 7, y - 40, 14, 4);
  }

  function drawBeacon(x, y, time, lit) {
    shadow(x + 4, y + 16, 38, 11);
    ctx.fillStyle = '#5d5d66'; ctx.fillRect(x - 15, y - 36, 30, 50);
    ctx.fillStyle = '#8b8b94'; ctx.fillRect(x - 12, y - 33, 24, 47);
    ctx.fillStyle = '#b8b8c0'; ctx.fillRect(x - 12, y - 33, 8, 47);
    ctx.fillStyle = '#8a6a2f'; ctx.fillRect(x - 20, y - 44, 40, 9);
    ctx.fillStyle = '#3f3f47'; ctx.fillRect(x - 17, y - 51, 34, 9);
    if (lit) {
      const flick = Math.sin(time * 11) * 3 + Math.sin(time * 23) * 1.5;
      ctx.fillStyle = '#ff8c2e';
      ctx.beginPath();
      ctx.moveTo(x - 13, y - 46);
      ctx.quadraticCurveTo(x - 4 + flick, y - 78, x + flick, y - 84);
      ctx.quadraticCurveTo(x + 6 + flick, y - 68, x + 13, y - 46);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(x - 7, y - 46);
      ctx.quadraticCurveTo(x + flick, y - 66, x + 3 + flick, y - 68);
      ctx.quadraticCurveTo(x + 7, y - 56, x + 7, y - 46);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(200,205,215,0.55)';
      ctx.beginPath(); ctx.arc(x + 4 + Math.sin(time * 1.7) * 3, y - 56, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 9 + Math.sin(time * 1.7 + 1) * 4, y - 66, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawSign(s, SX, SY) {
    const x = SX(s.x), y = SY(s.y);
    ctx.font = `700 9.5px ${FONT}`;
    const bw = Math.max(52, ctx.measureText(s.text).width + 16);
    ctx.fillStyle = '#6e4525'; ctx.fillRect(x - 3, y - 16, 6, 22);
    ctx.fillStyle = '#a97c50'; ctx.fillRect(x - bw / 2, y - 26, bw, 16);
    ctx.fillStyle = '#3d2812'; ctx.textAlign = 'center';
    ctx.fillText(s.text, x, y - 14);
  }

  function drawBush(b, SX, SY, time) {
    const x = SX(b.x), y = SY(b.y);
    shadow(x, y + 8, b.r, b.r * 0.36);
    ctx.fillStyle = '#4d7c4f';
    for (const [dx, dy, r] of [[-b.r * 0.5, -4, b.r * 0.62], [b.r * 0.5, -4, b.r * 0.62], [0, -b.r * 0.55, b.r * 0.75]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill();
    }
    if (b.berries > 0) {
      const glow = 0.75 + Math.sin(time * 3 + b.x) * 0.25;
      ctx.fillStyle = `rgba(190,240,255,${glow})`;
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + b.x * 0.01;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * b.r * 0.7, y - b.r * 0.4 + Math.sin(a) * b.r * 0.42, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawShard(SX, SY, time, taken) {
    const x = SX(PLACES.shrine.x), y = SY(PLACES.shrine.y);
    ctx.fillStyle = '#7e7a72'; ctx.fillRect(x - 16, y - 26, 32, 30);
    ctx.fillStyle = '#9b968c'; ctx.fillRect(x - 22, y - 32, 44, 10);
    if (taken) return;
    const bob = Math.sin(time * 2) * 6;
    const grd = ctx.createRadialGradient(x, y - 58 + bob, 2, x, y - 58 + bob, 46);
    grd.addColorStop(0, 'rgba(190,230,255,0.85)'); grd.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y - 58 + bob, 46, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, y - 58 + bob); ctx.rotate(time * 0.8);
    ctx.fillStyle = '#bfe9ff';
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(11, 0); ctx.lineTo(0, 24); ctx.lineTo(-11, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eaf9ff';
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(6, 0); ctx.lineTo(0, 12); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawPerson(x0, y0, angle, phase, color, moving, scale, SX, SY, label) {
    const x = SX(x0), y = SY(y0);
    const s = scale, bob = moving ? Math.abs(Math.sin(phase)) * 2.4 : Math.sin(phase * 0.4) * 0.8;
    shadow(x, y + 13 * s, 14 * s, 5 * s);
    const step = moving ? Math.sin(phase) * 6 : 0;
    ctx.fillStyle = '#3d2812';
    ctx.beginPath(); ctx.ellipse(x - 5 * s + (moving ? step * 0.5 : 0), y + 11 * s, 4.4 * s, 3 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 5 * s - (moving ? step * 0.5 : 0), y + 11 * s, 4.4 * s, 3 * s, 0, 0, Math.PI * 2); ctx.fill();
    // cloak / body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y + 2 * s - bob, 12 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.beginPath(); ctx.ellipse(x - 4 * s, y - 3 * s - bob, 5 * s, 7 * s, 0, 0, Math.PI * 2); ctx.fill();
    // head
    const hy = y - 12 * s - bob;
    ctx.fillStyle = '#f2c79b';
    ctx.beginPath(); ctx.arc(x, hy, 9 * s, 0, Math.PI * 2); ctx.fill();
    // hair cap shifted toward facing
    const fx = Math.cos(angle), fy = Math.sin(angle);
    ctx.fillStyle = shadeOf(color);
    ctx.beginPath(); ctx.arc(x - fx * 2.2 * s, hy - 2.6 * s - fy * 1.5 * s, 9 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    // eyes (only roughly front-facing)
    if (fy > -0.2) {
      ctx.fillStyle = '#2b2118';
      ctx.beginPath(); ctx.arc(x - 3.2 * s + fx * 2 * s, hy + 1 * s + fy * s, 1.3 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 3.2 * s + fx * 2 * s, hy + 1 * s + fy * s, 1.3 * s, 0, Math.PI * 2); ctx.fill();
    }
    if (label) {
      ctx.font = `700 ${11 * s}px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,26,18,0.55)';
      const w = ctx.measureText(label).width + 12;
      roundRect(x - w / 2, hy - 26 * s, w, 17, 8); ctx.fill();
      ctx.fillStyle = '#fff8e6';
      ctx.fillText(label, x, hy - 13 * s);
    }
  }

  function shadeOf(hex) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v * 0.55)));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawPlayer(p, SX, SY, time) {
    const x = SX(p.x), y = SY(p.y);
    const moving = Math.hypot(p.vx, p.vy) > 12;
    // attack swing arc behind/under body first
    if (p.swing > 0) {
      const frac = 1 - p.swing / 0.22;
      const a0 = p.angle - 0.9 + frac * 1.8;
      ctx.strokeStyle = `rgba(255,255,255,${0.85 * (1 - frac)})`;
      ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(x, y - 4, 44, a0 - 0.5, a0 + 0.35); ctx.stroke();
      ctx.strokeStyle = `rgba(160,220,255,${0.5 * (1 - frac)})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y - 4, 54, a0 - 0.5, a0 + 0.35); ctx.stroke();
    }
    const flash = p.invuln > 0 && Math.floor(time * 16) % 2 === 0;
    ctx.globalAlpha = flash ? 0.45 : 1;
    drawPerson(p.x, p.y, p.angle, p.phase, p.mounted ? '#2f8f86' : '#2f8f86', moving, p.mounted ? 1 : 1.05, SX, SY, null);
    // sword in hand, pointing along facing (rotates through swing)
    if (!p.mounted) {
      const sw = p.swing > 0 ? (1 - p.swing / 0.22) : 0;
      const sa = p.angle + (p.swing > 0 ? -0.9 + sw * 1.8 : 0.55);
      const hx = x + Math.cos(p.angle) * 12, hy = y - 2 + Math.sin(p.angle) * 9;
      const tx = hx + Math.cos(sa) * 26, ty = hy - 4 + Math.sin(sa) * 26;
      ctx.strokeStyle = '#c9ced6'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty - 4); ctx.stroke();
      ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(hx - Math.cos(sa) * 5, hy + Math.sin(sa) * 5); ctx.lineTo(hx + Math.cos(sa) * 4, hy - Math.sin(sa) * 4); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // scarf + satchel accents
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath(); ctx.arc(x + Math.cos(p.angle) * 6, y - 6 + Math.sin(p.angle) * 4, 3.4, 0, Math.PI * 2); ctx.fill();
  }

  function drawHorse(h, SX, SY, time) {
    const x = SX(h.x), y = SY(h.y);
    const moving = Math.hypot(h.vx || 0, h.vy || 0) > 8 || h.mounted;
    const bob = moving ? Math.abs(Math.sin(h.phase)) * 2.5 : 0;
    const fx = Math.cos(h.angle), fy = Math.sin(h.angle);
    shadow(x, y + 16, 30, 9);
    ctx.save(); ctx.translate(x, y - bob); ctx.rotate(h.angle);
    // legs
    ctx.fillStyle = '#6e4525';
    const lp = moving ? Math.sin(h.phase) * 7 : 0;
    ctx.fillRect(-16 + lp, 6, 6, 13); ctx.fillRect(10 - lp, 6, 6, 13);
    ctx.fillRect(-16 - lp, -12, 6, 12); ctx.fillRect(10 + lp, -12, 6, 12);
    // body
    ctx.fillStyle = '#a9713d';
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.ellipse(-4, -5, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
    // neck + head
    ctx.fillStyle = '#a9713d';
    ctx.beginPath(); ctx.ellipse(30, -6, 13, 8, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(43, -11, 11, 7, -0.35, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath(); ctx.ellipse(26, -12, 9, 5, -0.8, 0, Math.PI * 2); ctx.fill(); // mane
    ctx.fillStyle = '#3d2812';
    ctx.beginPath(); ctx.ellipse(52, -9, 4, 3.4, 0, 0, Math.PI * 2); ctx.fill();    // muzzle
    ctx.beginPath(); ctx.arc(41, -14, 2, 0, Math.PI * 2); ctx.fill();              // eye
    // tail
    ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-28, -2);
    ctx.quadraticCurveTo(-38, 2 + Math.sin(time * 3) * 3, -36, 12); ctx.stroke();
    // saddle
    ctx.fillStyle = '#b8503c';
    ctx.beginPath(); ctx.ellipse(-2, -3, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23e'; ctx.fillRect(-8, -7, 12, 3);
    ctx.restore();
    void fx; void fy;
  }

  function drawWildlife(a, SX, SY, time) {
    const x = SX(a.x), y = SY(a.y);
    if (a.kind === 'bird') {
      shadow(x + 14, y + 26, 14, 5);
      const flap = Math.sin(a.flap) * 9;
      ctx.strokeStyle = '#3b4a63'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 14, y - flap); ctx.quadraticCurveTo(x - 5, y + 2, x, y);
      ctx.quadraticCurveTo(x + 5, y + 2, x + 14, y - flap);
      ctx.stroke();
      return;
    }
    if (a.kind === 'duck') {
      shadow(x, y + 6, 13, 4.5);
      ctx.fillStyle = '#f4f1e6';
      ctx.beginPath(); ctx.ellipse(x, y, 13, 8, a.angle, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3f7d4e';
      ctx.beginPath(); ctx.arc(x + Math.cos(a.angle) * 11, y + Math.sin(a.angle) * 7 - 4, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2a03d';
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a.angle) * 17, y + Math.sin(a.angle) * 11 - 3, 4, 2.4, a.angle, 0, Math.PI * 2); ctx.fill();
      return;
    }
    if (a.kind === 'rabbit') {
      const hopLift = a.state === 'hop' || a.state === 'flee' ? Math.abs(Math.sin(a.hop || 0)) * 7 : 0;
      shadow(x, y + 8, 10, 3.6);
      ctx.fillStyle = '#e8e2d4';
      ctx.beginPath(); ctx.ellipse(x, y - hopLift, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + Math.cos(a.angle) * 9, y - 5 - hopLift + Math.sin(a.angle) * 5, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      const ex = x + Math.cos(a.angle) * 9, ey = y - 10 - hopLift + Math.sin(a.angle) * 5;
      ctx.beginPath(); ctx.moveTo(ex - 3, ey); ctx.lineTo(ex - 5, ey - 11); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex + 3, ey); ctx.lineTo(ex + 5, ey - 11); ctx.stroke();
      ctx.fillStyle = '#ffb3c8';
      ctx.beginPath(); ctx.arc(ex - 5, ey - 11, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + 5, ey - 11, 1.8, 0, Math.PI * 2); ctx.fill();
      return;
    }
    // deer
    const moving = a.state === 'walk' || a.state === 'flee';
    const graze = a.state === 'graze';
    shadow(x, y + 13, 22, 7);
    ctx.save(); ctx.translate(x, y - (moving ? Math.abs(Math.sin(a.phase * 2)) * 2 : 0)); ctx.rotate(a.angle);
    ctx.fillStyle = '#a5713d';
    ctx.fillRect(-14, 5, 5, 11); ctx.fillRect(9, 5, 5, 11); ctx.fillRect(-14, -9, 5, 10); ctx.fillRect(9, -9, 5, 10);
    ctx.beginPath(); ctx.ellipse(0, 0, 24, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c08a52';
    ctx.beginPath(); ctx.ellipse(-3, -3, 15, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4e8d4';
    ctx.beginPath(); ctx.ellipse(-24, 0, 5, 4, 0, 0, Math.PI * 2); ctx.fill(); // tail puff
    const neckDown = graze ? 10 : 0;
    ctx.fillStyle = '#a5713d';
    ctx.beginPath(); ctx.ellipse(24, -4 + neckDown * 0.5, 10, 6, -0.6 + neckDown * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(33, -9 + neckDown, 8, 5, -0.3 + neckDown * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4f2c'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(30, -13 + neckDown); ctx.lineTo(27, -20 + neckDown); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(35, -13 + neckDown); ctx.lineTo(36, -20 + neckDown); ctx.stroke();
    ctx.restore();
  }

  function drawEnemy(e, SX, SY, time) {
    const x = SX(e.x), y = SY(e.y);
    const hurt = e.hurtFlash > 0.05;
    if (e.kind === 'slime') {
      const sq = 1 + Math.sin(e.phase * 1.6) * 0.14;
      const lift = e.hopLift || 0;
      shadow(x, y + 10, 17 * sq, 6);
      ctx.fillStyle = hurt ? '#ffb3ab' : '#7dd87d';
      ctx.beginPath(); ctx.ellipse(x, y - lift, 17 * sq, 14 / sq + lift * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(x - 5, y - 6 - lift, 6, 4, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#22401e';
      const fx = Math.cos(e.angle) * 5, fy = Math.sin(e.angle) * 4;
      ctx.beginPath(); ctx.arc(x - 5 + fx, y - 2 - lift + fy, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 5 + fx, y - 2 - lift + fy, 2.2, 0, Math.PI * 2); ctx.fill();
      return;
    }
    if (e.kind === 'wolf') {
      const moving = Math.hypot(e.vx, e.vy) > 10;
      shadow(x, y + 12, 24, 7);
      ctx.save(); ctx.translate(x, y); ctx.rotate(e.angle);
      ctx.fillStyle = hurt ? '#d8c8c8' : '#7d7f8a';
      const lp = moving ? Math.sin(e.phase * 1.4) * 7 : 0;
      ctx.fillRect(-15 + lp, 4, 5, 11); ctx.fillRect(10 - lp, 4, 5, 11); ctx.fillRect(-15 - lp, -8, 5, 10); ctx.fillRect(10 + lp, -8, 5, 10);
      ctx.beginPath(); ctx.ellipse(0, 0, 25, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hurt ? '#e8d8d8' : '#9a9ca8';
      ctx.beginPath(); ctx.ellipse(25, -3, 10, 7, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(34, -7, 8, 5.5, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a3a40';
      ctx.beginPath(); ctx.moveTo(28, -11); ctx.lineTo(26, -18); ctx.lineTo(32, -13); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(33, -9, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f4f1e6';
      ctx.beginPath(); ctx.moveTo(38, -4); ctx.lineTo(40, -4); ctx.lineTo(39, -1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d5f68'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-24, 0); ctx.quadraticCurveTo(-34, -3, -38, -8 + Math.sin(time * 4) * 2); ctx.stroke();
      ctx.restore();
      return;
    }
    if (e.kind === 'imp') {
      const bob = Math.sin(e.phase * 1.5) * 3;
      shadow(x, y + 12, 15, 5);
      ctx.fillStyle = hurt ? '#ffd9b0' : '#ff8c42';
      ctx.beginPath(); ctx.ellipse(x, y - 4 + bob, 12, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hurt ? '#ffe9c9' : '#ffab5e';
      ctx.beginPath(); ctx.ellipse(x - 3, y - 8 + bob, 5, 7, 0, 0, Math.PI * 2); ctx.fill();
      // little horns + wings
      ctx.fillStyle = '#8a3b12';
      ctx.beginPath(); ctx.moveTo(x - 8, y - 14 + bob); ctx.lineTo(x - 12, y - 22 + bob); ctx.lineTo(x - 3, y - 16 + bob); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 8, y - 14 + bob); ctx.lineTo(x + 12, y - 22 + bob); ctx.lineTo(x + 3, y - 16 + bob); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(180,60,20,0.75)';
      const flap = Math.sin(time * 14 + e.phase) * 6;
      ctx.beginPath(); ctx.ellipse(x - 13, y - 6 + bob + flap * 0.3, 9, 4.5, -0.7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + 13, y - 6 + bob - flap * 0.3, 9, 4.5, 0.7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath(); ctx.arc(x - 3.5, y - 5 + bob, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 3.5, y - 5 + bob, 2, 0, Math.PI * 2); ctx.fill();
      // fire in hand when winding up
      if (e.fireCd < 0.45) {
        ctx.fillStyle = '#ffdf6b';
        ctx.beginPath(); ctx.arc(x + Math.cos(e.angle) * 14, y - 2 + Math.sin(e.angle) * 10, 5, 0, Math.PI * 2); ctx.fill();
      }
      return;
    }
    // Ember Golem (boss)
    const bob = Math.sin(e.phase * 0.7) * 2;
    const slamLift = e.slam > 0 ? Math.sin((1 - e.slam / 0.85) * Math.PI) * 18 : 0;
    shadow(x, y + 28, 44, 13);
    ctx.save(); ctx.translate(x, y - slamLift + bob);
    ctx.fillStyle = hurt ? '#b8a89a' : '#8a7a68';
    ctx.beginPath(); ctx.ellipse(-24, 18, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(24, 18, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hurt ? '#cbb8a8' : '#9c8a76';
    ctx.beginPath(); ctx.ellipse(0, 0, 40, 34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,140,40,0.5)';
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3 + e.phase * 0.1;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 24, Math.sin(a) * 18, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = hurt ? '#d8c8b8' : '#ab9984';
    ctx.beginPath(); ctx.ellipse(-42, 6, 13, 22, 0.4, Math.PI * 2, 0); ctx.fill();
    ctx.beginPath(); ctx.ellipse(42, 6, 13, 22, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a6852';
    ctx.beginPath(); ctx.arc(0, -34, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff9a2e';
    ctx.beginPath(); ctx.arc(-6, -36, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6, -36, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffb35e';
    ctx.beginPath(); ctx.moveTo(-4, -52); ctx.lineTo(2, -64); ctx.lineTo(7, -52); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -52); ctx.lineTo(12, -62); ctx.lineTo(15, -50); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  return { draw, resize, viewport: () => ({ w: vw, h: vh }) };
}

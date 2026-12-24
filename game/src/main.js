// Aldermere: Starfall — boot, main loop and the rules that tie the modules
// together: player movement & combat, interactions and dialog, the quest
// chain, weather and day/night, particles, autosave, and the title / pause /
// death / victory screens. The world itself is built by worldgen.js, its
// creatures by entities.js, its look by render.js and its voice by hud.js.
import { WORLD, PLACES, PLAYER, SWORD_DAMAGE, BOOTS_NAMES, ITEM, DAY_LENGTH, STEP, PARTICLE_CAP } from './config.js';
import { createRandom, clamp, lerp, angleLerp, angleTo, dist2 } from './random.js';
import { generateWorld, biomeAt, isWater, isDeepWater, distToRoad } from './worldgen.js';
import { createEntities, npcById } from './entities.js';
import { QUESTS, questTarget, makeQuestState } from './quests.js';
import { createAudio } from './audio.js';
import { defaultSave, readSave, writeSave, clearSave } from './savegame.js';
import { createInput, ACT } from './input.js';
import { createRenderer, isNight } from './render.js';
import { createHud } from './hud.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const rng = createRandom((parseInt(params.get('seed') || '7', 10) || 7) * 7919 + 13);

const world = generateWorld();
const ents = createEntities(world);
const audio = createAudio();
const input = createInput(canvas);
const renderer = createRenderer(canvas);

const game = {
  world, ents, rng,
  player: null,
  quest: makeQuestState(),
  stats: { kills: 0, deaths: 0, playtime: 0, berriesPicked: 0, scalesPicked: 0, coinsFound: 0 },
  time: 0, timeOfDay: 0.36, weather: 'clear', weatherTimer: 55,
  particles: [], fireballs: [], cam: { x: PLACES.fountain.x, y: PLACES.fountain.y },
  shake: 0, interactTarget: null, shardState: { show: false, taken: false },
  won: false, golemDead: false, golemSpawnedImps: false,
  beaconLit: false, questMarkObj: null,
  rival: null,
};

window.__aldermere = game;       // handy for automated play-tests & screenshots
let screen = 'title';            // title | play | paused | dead | win
let helpOpen = false, helpFrom = 'play';
let inventoryOpen = false;
let dialogNpc = null;
let saveTimer = 0, stepTimer = 0, splashTimer = 0, lavaTimer = 0, dustTimer = 0, ambientTimer = 0, lastWindedToast = -9;
const MAX_FRAME = 0.25;

function freshPlayer(savePlayer) {
  return {
    x: savePlayer?.x ?? 950, y: savePlayer?.y ?? 1380,
    vx: 0, vy: 0, angle: -Math.PI / 2, phase: 0,
    hp: savePlayer?.hp ?? 100, maxHp: savePlayer?.maxHp ?? 100,
    stamina: 100, staminaWait: 0,
    coins: savePlayer?.coins ?? 12, berries: savePlayer?.berries ?? 2, potions: savePlayer?.potions ?? 1,
    sword: savePlayer?.sword ?? 0, boots: savePlayer?.boots ?? 0,
    level: savePlayer?.level ?? 1, xp: savePlayer?.xp ?? 0, scales: savePlayer?.scales ?? 0,
    invuln: 0, attackCd: 0, swing: 0, sprinting: false, mounted: false,
    radius: PLAYER.radius,
  };
}
game.player = freshPlayer(null);

const hud = createHud({
  onNewGame: () => startNewGame(),
  onContinue: () => { const s = readSave(); if (s) startFromSave(s); else startNewGame(); },
  onResume: () => resumeGame(),
  onPauseToggle: () => togglePause(),
  onHelpToggle: (open) => setHelp(open),
  onInventoryToggle: (open) => setInventory(open),
  onQuitToTitle: () => quitToTitle(),
  onRespawn: () => respawn(),
  onContinueExplore: () => { screen = 'play'; hud.showScreen(null); announce('Free roam. The valley is yours.'); },
  onToggleSound: () => toggleMute(),
  onUseBerry: () => useBerry(),
  onUsePotion: () => usePotion(),
  onDialogChoice: (opt) => { if (opt && typeof opt.onPick === 'function') opt.onPick(); },
});

// ---------------- save / state ----------------
function collectSave() {
  const p = game.player;
  return {
    version: 1,
    player: {
      x: Math.round(p.x), y: Math.round(p.y), hp: Math.round(p.hp), maxHp: p.maxHp,
      coins: p.coins, berries: p.berries, potions: p.potions, sword: p.sword, boots: p.boots,
      level: p.level, xp: p.xp, scales: p.scales || 0,
    },
    quest: { ...game.quest },
    stats: { ...game.stats },
    timeOfDay: game.timeOfDay,
    won: game.won, shardTaken: game.shardState.taken, golemDead: game.golemDead,
    beaconLit: game.beaconLit,
  };
}
function persist() { writeSave(collectSave()); }

function applySave(save) {
  game.player = freshPlayer(save.player);
  const p = game.player;
  // Clamp loaded values so a tampered/old save can never soft-lock the game.
  p.sword = clamp(p.sword | 0, 0, 3);
  p.boots = clamp(p.boots | 0, 0, 2);
  p.level = Math.max(1, p.level | 0);
  p.maxHp = Math.max(50, p.maxHp | 0);
  p.coins = Math.max(0, p.coins | 0);
  p.berries = Math.max(0, p.berries | 0);
  p.potions = Math.max(0, p.potions | 0);
  p.scales = Math.max(0, p.scales | 0);
  p.xp = Math.max(0, p.xp | 0);
  if (!(p.hp > 0)) { // died when the save was written: wake at the fountain, not a 0-HP zombie
    p.hp = p.maxHp;
    p.x = PLACES.fountain.x; p.y = PLACES.fountain.y + 150;
  }
  p.hp = Math.min(p.hp, p.maxHp);
  game.quest = { ...makeQuestState(), ...(save.quest || {}) };
  game.quest.stage = clamp(game.quest.stage | 0, 0, 4);
  game.quest.progress = Math.max(0, game.quest.progress | 0);
  game.stats = { ...defaultSave().stats, ...(save.stats || {}) };
  game.timeOfDay = save.timeOfDay ?? 0.36;
  game.won = !!save.won;
  game.golemDead = !!save.golemDead;
  game.shardState = { show: game.golemDead, taken: !!save.shardTaken };
  game.beaconLit = !!save.beaconLit;
  // a carried shard counts toward the finale even if taken before stage 4
  if (game.quest.stage === 4 && game.shardState.taken && !game.quest.done) game.quest.progress = 1;
  ents.horse.mounted = false;
  game.player.mounted = false;
  ents.horse.x = ents.horse.home.x; ents.horse.y = ents.horse.home.y;
  ents.horse.vx = 0; ents.horse.vy = 0;
  if (game.golemDead) { ents.golem.dead = true; ents.golem.respawn = 99999; }
  for (const b of world.bushes) { b.berries = 3; b.timer = 0; }
  for (const c of world.coins) { c.taken = false; c.timer = 0; }
  for (const s of world.scales) { s.taken = false; s.timer = 0; }
  game.cam.x = game.player.x; game.cam.y = game.player.y;
}

function startNewGame() {
  audio.ensure();
  clearSave();
  // reset dynamic world bits
  for (const e of ents.enemies) { e.dead = false; e.hp = e.maxHp; e.x = e.spawnX; e.y = e.spawnY; e.state = 'idle'; }
  // remove any boss-summoned imps from a previous run
  for (let i = ents.enemies.length - 1; i >= 0; i--) if (ents.enemies[i].spawned) ents.enemies.splice(i, 1);
  game.golemSpawnedImps = false;
  const d = defaultSave();
  applySave(d);
  game.player = freshPlayer(null);
  game.timeOfDay = 0.36;
  game.won = false; game.golemDead = false; game.beaconLit = false;
  game.shardState = { show: false, taken: false };
  ents.golem.dead = false; ents.golem.hp = ents.golem.maxHp; ents.golem.x = ents.golem.home.x; ents.golem.y = ents.golem.home.y; ents.golem.state = 'idle';
  game.fireballs.length = 0; game.particles.length = 0;
  screen = 'play';
  hud.hideDialog(); dialogNpc = null;
  hud.showScreen(null);
  hud.toast('Welcome to Aldermere. Speak with Elder Marrow by the fountain.', 'good');
  announce('Playing. Talk to Elder Marrow by the fountain.');
  persist();
}
function startFromSave(save) {
  audio.ensure();
  applySave(save);
  screen = 'play';
  hud.hideDialog(); dialogNpc = null;
  hud.showScreen(null);
  hud.toast('Welcome back to Aldermere.', 'good');
  announce('Playing.');
}

function quitToTitle() {
  persist();
  closeDialog();
  helpOpen = false; inventoryOpen = false;
  screen = 'title';
  hud.showScreen('title-screen');
  refreshTitle();
}
function refreshTitle() {
  const s = readSave();
  hud.setContinueEnabled(!!s);
  if (s) {
    const q = s.quest?.done ? 'completed' : (QUESTS[s.quest?.stage]?.title || '—');
    hud.setTitleSave(`Saved journey — ${q} · Level ${s.player.level} · ${Math.round(s.stats.playtime / 60)} min played`);
  } else hud.setTitleSave('');
}

function togglePause() {
  if (screen === 'play') {
    if (hud.dialogOpen()) { closeDialog(); return; }
    screen = 'paused';
    hud.setPauseStats(statsLine());
    hud.showScreen('pause-screen');
    announce('Paused.');
  } else if (screen === 'paused') resumeGame();
}
function resumeGame() {
  if (screen !== 'paused') return;
  screen = 'play';
  helpOpen = false; inventoryOpen = false;
  hud.showScreen(null);
  announce('Playing.');
}
function setHelp(open) {
  if (open) {
    helpFrom = screen;
    helpOpen = true;
    hud.showScreen('help-screen');
  } else {
    helpOpen = false;
    if (screen === 'title') hud.showScreen('title-screen');
    else if (screen === 'paused') hud.showScreen('pause-screen');
    else hud.showScreen(null);
  }
}
function setInventory(open) {
  if (screen !== 'play') return;
  inventoryOpen = open;
  if (open) {
    const p = game.player;
    hud.setInventoryHtml(
      `<div>◉ Coins — <b>${p.coins}</b></div>` +
      `<div>● Glowberries — <b>${p.berries}</b> <span style="color:#9db38e">(press 1, heals ${ITEM.berryHeal})</span></div>` +
      `<div>⬟ Potions — <b>${p.potions}</b> <span style="color:#9db38e">(press 2, heals ${ITEM.potionHeal})</span></div>` +
      `<div>⚔ Sword — <b>${['Willow Wand', 'Iron Sword', 'Starsteel Blade', 'Dragonscale Edge'][p.sword]}</b> <span style="color:#9db38e">(damage ${SWORD_DAMAGE[p.sword]})</span></div>` +
      `<div>» Boots — <b>${BOOTS_NAMES[p.boots]}</b></div>` +
      `<div>★ Level <b>${p.level}</b> · XP <b>${p.xp}</b> · Foes felled <b>${game.stats.kills}</b></div>` +
      `<div style="color:#9db38e;font-size:13px">Bram's market stall (east village) sells potions and upgrades.</div>`);
    hud.showScreen('inventory-screen');
  } else hud.showScreen(null);
}
function toggleMute() {
  const m = !audio.isMuted();
  audio.setMuted(m);
  hud.toast(m ? 'Sound off (M)' : 'Sound on');
}
function announce(m) { hud.announce(m); }
function statsLine() {
  const s = game.stats, p = game.player;
  const mins = Math.floor(s.playtime / 60), secs = Math.floor(s.playtime % 60);
  return `Level ${p.level} · ${s.kills} foes felled · ${s.coinsFound} coins found · ${mins}m ${secs}s in the valley`;
}

// ---------------- particles ----------------
function burst(x, y, color, n = 10, speed = 130, life = 0.55, size = 4, shape = 'dot') {
  for (let i = 0; i < n; i++) {
    if (game.particles.length >= PARTICLE_CAP) game.particles.shift();
    const a = rng() * Math.PI * 2, sp = speed * (0.3 + rng() * 0.7);
    game.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
      life: life * (0.6 + rng() * 0.7), maxLife: life,
      color, size, shape,
    });
  }
}
function ring(x, y, color = '#ffd23e') {
  if (game.particles.length >= PARTICLE_CAP) game.particles.shift();
  game.particles.push({ x, y, vx: 0, vy: 0, life: 0.5, maxLife: 0.5, color, size: 34, shape: 'ring' });
}
function stepParticles(dt) {
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.life -= dt;
    if (p.life <= 0) { game.particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 160 * dt; p.vx *= 0.985; p.vy *= 0.99;
  }
}

// ---------------- player ----------------
function gainXp(n) {
  const p = game.player;
  p.xp += n;
  let need = 50 + p.level * 40;
  while (p.xp >= need) {
    p.xp -= need; p.level++;
    p.maxHp += 10; p.hp = Math.min(p.maxHp, p.hp + 35);
    need = 50 + p.level * 40;
    ring(p.x, p.y, '#ffd23e');
    burst(p.x, p.y - 20, '#ffd23e', 22, 170, 0.8, 4);
    hud.toast(`Level up! You are now level ${p.level}. (+10 max HP)`, 'good');
    audio.level();
  }
  if (need !== 50 + p.level * 40) { /* xp display handled by HUD */ }
}
function hurtPlayer(dmg, fromAngle = 0, knock = 260) {
  const p = game.player;
  if (p.invuln > 0 || screen !== 'play') return false;
  p.hp -= dmg;
  p.invuln = PLAYER.hurtInvuln;
  p.vx += Math.cos(fromAngle) * knock;
  p.vy += Math.sin(fromAngle) * knock;
  game.shake = Math.min(9, game.shake + 5);
  hud.flashDamage();
  audio.hurt();
  burst(p.x, p.y - 10, '#ff8a7a', 10, 150, 0.45, 4);
  if (p.hp <= 0) die();
  return true;
}
function die() {
  const p = game.player;
  p.hp = 0;
  game.stats.deaths++;
  const lost = Math.floor(p.coins * 0.15);
  p.coins -= lost;
  screen = 'dead';
  closeDialog();
  hud.setDeathText(`The valley got the better of you this time. You wake by the fountain, ${lost} coins lighter, but alive.`);
  hud.showScreen('death-screen');
  burst(p.x, p.y, '#9db38e', 26, 190, 0.9, 5);
  persist();
  announce('You fainted. Wake at the fountain.');
}
function respawn() {
  const p = game.player;
  p.x = PLACES.fountain.x; p.y = PLACES.fountain.y + 150;
  p.vx = 0; p.vy = 0; p.hp = p.maxHp; p.stamina = 100; p.invuln = 1.5;
  if (p.mounted) { p.mounted = false; ents.horse.mounted = false; }
  game.fireballs.length = 0;
  screen = 'play';
  hud.showScreen(null);
  announce('You wake refreshed by the fountain.');
  persist();
}
function useBerry() {
  const p = game.player;
  if (screen !== 'play' || p.berries <= 0 || p.hp >= p.maxHp) { if (p.berries <= 0) hud.toast('No glowberries. Pick them from glowing bushes.'); return; }
  p.berries--; p.hp = Math.min(p.maxHp, p.hp + ITEM.berryHeal);
  audio.eat(); burst(p.x, p.y - 16, '#bfe9ff', 12, 90, 0.5, 4);
  hud.toast(`Glowberry eaten (+${ITEM.berryHeal} HP)`);
}
function usePotion() {
  const p = game.player;
  if (screen !== 'play' || p.potions <= 0 || p.hp >= p.maxHp) { if (p.potions <= 0) hud.toast('No potions. Bram at the market sells them.'); return; }
  p.potions--; p.hp = Math.min(p.maxHp, p.hp + ITEM.potionHeal);
  audio.eat(); ring(p.x, p.y, '#ffab91');
  burst(p.x, p.y - 16, '#ffab91', 14, 100, 0.55, 4);
  hud.toast(`Potion drunk (+${ITEM.potionHeal} HP)`, 'good');
}

function tryAttack() {
  const p = game.player;
  if (p.attackCd > 0 || screen !== 'play' || inventoryOpen || helpOpen || hud.dialogOpen()) return;
  if (p.stamina < PLAYER.attackStamina * 0.5) {
    if (game.time - lastWindedToast > 2.5) { lastWindedToast = game.time; hud.toast('Too winded to swing — catch your breath!'); }
    return;
  }
  p.attackCd = PLAYER.attackCooldown;
  p.swing = 0.22;
  p.stamina = Math.max(0, p.stamina - PLAYER.attackStamina);
  p.staminaWait = PLAYER.staminaDelay;
  audio.swing();
  const dmg = SWORD_DAMAGE[p.sword];
  let hitAny = false;
  for (const e of ents.enemies) {
    if (e.dead) continue;
    const dx = e.x - p.x, dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > PLAYER.attackRange + e.r) continue;
    let diff = Math.abs(((Math.atan2(dy, dx) - p.angle) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    if (diff > PLAYER.attackArc) continue;
    hitAny = true;
    e.hp -= dmg;
    e.hurtFlash = 1;
    e.state = 'chase';
    const kb = e.boss ? 40 : 230;
    e.vx += Math.cos(p.angle) * kb; e.vy += Math.sin(p.angle) * kb;
    e.x += Math.cos(p.angle) * 6; e.y += Math.sin(p.angle) * 6;
    burst(e.x, e.y - 8, e.kind === 'imp' ? '#ffb35e' : '#aef2ae', 9, 160, 0.45, 4, 'spark');
    audio.hit();
    if (e.hp <= 0) killEnemy(e);
  }
  if (!hitAny) { /* whiff sound already played */ }
}
function killEnemy(e) {
  const p = game.player;
  e.dead = true;
  e.respawn = e.boss ? 99999 : 26;
  const coinGain = Math.round((e.coins[0] + rng() * (e.coins[1] - e.coins[0])));
  p.coins += coinGain;
  game.stats.kills++;
  game.stats.coinsFound += coinGain;
  gainXp(e.xp);
  burst(e.x, e.y, '#ffe9a3', e.boss ? 46 : 18, e.boss ? 260 : 180, 0.8, 5);
  ring(e.x, e.y, '#ffd23e');
  hud.toast(`${cap(e.kind)} felled! +${coinGain} coins`, e.boss ? 'good' : '');

  if (e.kind === 'imp' && game.quest.stage === 3 && !game.quest.done) {
    game.quest.progress = Math.min(4, game.quest.progress + 1);
    if (game.quest.progress >= 4) {
      game.quest.stage = 4; game.quest.progress = game.shardState.taken ? 1 : 0;
      p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20);
      p.coins += 80;
      hud.toast('Quest complete: Embers in the Wastes! +80 coins, Star Heart Charm (+20 max HP).', 'good');
      audio.quest();
    } else {
      hud.toast(`Ember Imp driven off (${game.quest.progress} / 4)`);
    }
  }
  if (e.boss) {
    game.golemDead = true;
    game.shardState.show = true;
    game.shake = 10;
    audio.slam(); audio.quest();
    hud.toast('The Ember Golem crumbles! Take the Star Shard at the shrine (E).', 'good');
    ring(PLACES.shrine.x, PLACES.shrine.y, '#bfe9ff');
    burst(PLACES.shrine.x, PLACES.shrine.y - 60, '#bfe9ff', 30, 220, 1, 5);
  }
  persist();
}
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function toggleMount() {
  const p = game.player, h = ents.horse;
  if (p.mounted) {
    p.mounted = false; h.mounted = false;
    hud.toast('You slide down from Bramble.');
  } else {
    if (Math.hypot(h.x - p.x, h.y - p.y) > 78) { hud.toast('Bramble is too far. Whistle? Press R near the horse — he trots to you when you walk far.'); return; }
    p.mounted = true; h.mounted = true;
    p.x = h.x; p.y = h.y - 8;
    hud.toast('Riding Bramble! Fast, and it spares your stamina. R to dismount.', 'good');
    audio.pickup();
  }
}

// ---------------- interactions & dialog ----------------
function nearestInteract() {
  const p = game.player;
  let best = null, bestD = 1e9;
  const consider = (obj, d, max) => { if (d < max && d < bestD) { best = obj; bestD = d; } };
  for (const n of ents.npcs) consider({ type: 'npc', npc: n, x: n.x, y: n.y }, Math.hypot(n.x - p.x, n.y - p.y), 62);
  if (!p.mounted) consider({ type: 'horse', x: ents.horse.x, y: ents.horse.y }, Math.hypot(ents.horse.x - p.x, ents.horse.y - p.y), 72);
  for (const b of world.bushes) {
    if (b.berries <= 0) continue;
    consider({ type: 'bush', bush: b, x: b.x, y: b.y }, Math.hypot(b.x - p.x, b.y - p.y), 48);
  }
  if (game.shardState.show && !game.shardState.taken)
    consider({ type: 'shard', x: PLACES.shrine.x, y: PLACES.shrine.y }, Math.hypot(PLACES.shrine.x - p.x, PLACES.shrine.y - p.y), 85);
  if (!game.beaconLit)
    consider({ type: 'beacon', x: PLACES.peaks.x, y: PLACES.peaks.y }, Math.hypot(PLACES.peaks.x - p.x, PLACES.peaks.y - p.y), 82);
  return best;
}
function promptFor(t) {
  if (!t) return null;
  const key = document.body.classList.contains('touch') ? '✦' : '<b>E</b>';
  if (t.type === 'npc') return `${key} Talk to ${t.npc.name}`;
  if (t.type === 'bush') return `${key} Gather glowberries`;
  if (t.type === 'horse') return game.player.mounted ? `${key} Dismount Bramble` : `${key} Mount Bramble`;
  if (t.type === 'beacon') return `${key} Light the Sunspire Beacon`;
  if (t.type === 'shard') return `${key} Take the Star Shard`;
  return null;
}
function doInteract() {
  const t = game.interactTarget;
  if (!t) return;
  if (t.type === 'npc') { talkTo(t.npc); return; }
  if (t.type === 'bush') { pickBush(t.bush); return; }
  if (t.type === 'horse') { toggleMount(); return; }
  if (t.type === 'beacon') { lightBeacon(); return; }
  if (t.type === 'shard') { takeShard(); return; }
}
function pickBush(b) {
  const p = game.player;
  const n = b.berries;
  b.berries = 0; b.timer = 28;
  p.berries += n;
  game.stats.berriesPicked += n;
  gainXp(n * 3);
  audio.pickup();
  burst(b.x, b.y - 16, '#bfe9ff', 14, 120, 0.6, 4);
  if (game.quest.stage === 1 && !game.quest.done) {
    game.quest.progress = Math.min(6, game.quest.progress + n);
    hud.toast(`+${n} Glowberries (${game.quest.progress} / 6) — return to Elder Marrow.`, 'good');
    if (game.quest.progress >= 6) audio.quest();
  } else {
    hud.toast(`+${n} Glowberries — press 1 to eat one (+${ITEM.berryHeal} HP)`);
  }
  persist();
}
function lightBeacon() {
  const p = game.player;
  game.beaconLit = true;
  p.coins += 40;
  gainXp(30);
  audio.quest();
  ring(PLACES.peaks.x, PLACES.peaks.y, '#ffb35e');
  burst(PLACES.peaks.x, PLACES.peaks.y - 60, '#ffb35e', 26, 200, 0.9, 5);
  burst(PLACES.peaks.x, PLACES.peaks.y - 40, '#ffd23e', 16, 140, 0.8, 4);
  hud.toast('The Sunspire Beacon blazes! (+40 coins) All the valley can see its light.', 'good');
  announce('Sunspire Beacon lit.');
  persist();
  game.interactTarget = null;
}
function takeShard() {
  const p = game.player;
  game.shardState.taken = true;
  if (game.quest.stage === 4) game.quest.progress = 1;
  audio.quest();
  ring(PLACES.shrine.x, PLACES.shrine.y, '#bfe9ff');
  burst(p.x, p.y - 30, '#bfe9ff', 36, 240, 1, 5);
  burst(p.x, p.y - 30, '#ffd23e', 20, 180, 1, 5);
  hud.toast('You take the Star Shard! Carry it home to Elder Marrow (west).', 'good');
  announce('Star Shard taken. Return to Elder Marrow.');
  persist();
  game.interactTarget = null;
}

function advanceQuest(toStage, successText) {
  game.quest.stage = toStage;
  // Exploration before the quest began still counts: berries/scales already
  // carried, and a Star Shard already taken, satisfy their chapters.
  if (toStage === 1) game.quest.progress = Math.min(6, game.player.berries || 0);
  else if (toStage === 2) game.quest.progress = Math.min(3, game.player.scales || 0);
  else if (toStage === 4 && game.shardState.taken) game.quest.progress = 1;
  else game.quest.progress = 0;
  hud.toast(successText, 'good');
  audio.quest();
  persist();
}
function closeDialog() {
  hud.hideDialog();
  dialogNpc = null;
}
const leaveOpt = { type: 'advance', label: 'Farewell ▸', onPick: () => closeDialog() };

function talkTo(npc) {
  dialogNpc = npc;
  audio.ensure(); audio.talk();
  const q = game.quest;
  const opt = (label, onPick, type = 'advance', disabled = false) =>
    ({ type, label, disabled, onPick });
  let text = '', options = [];

  if (npc.id === 'elder') {
    if (q.done) {
      text = 'The Star Shard rests in the fountain again, and Aldermere breathes easy. You did that, traveller. The valley is yours to wander.';
      options = [leaveOpt];
    } else if (q.stage === 0) {
      text = QUESTS[0].intro + ' I am too old to climb — but you are not. First, the village fever bites, and my poultice needs glowberries. Will you help us?';
      options = [opt('“I’ll help, Elder.” ▸', () => {
        advanceQuest(1, 'New quest: Glowberry Remedy — gather 6 glowberries.');
        closeDialog();
      }), leaveOpt];
    } else if (q.stage === 1) {
      if (q.progress >= 6) {
        text = 'Ah, the glowberries! Warm and bright-odoured, just so. The fever will break by morning. Take these coins — and speak with Fisher Pip at the pier about the lake’s strange cold.';
        options = [opt('Give the glowberries ▸', () => {
          game.player.coins += 40; game.player.berries += 3;
          advanceQuest(2, 'Quest complete: Glowberry Remedy! +40 coins, +3 berries. Next: Fisher Pip at Shimmer Lake.');
          closeDialog();
        }), leaveOpt];
      } else {
        text = `The fever spreads by the hour. Glowberry bushes glow softly at dusk — the meadow and the Pinewood edge are full of them. You have ${q.progress} of 6. Press E at a bush to gather.`;
        options = [leaveOpt];
      }
    } else if (q.stage === 2) {
      text = 'Pip at the pier awaits your silver scales. Mind the marsh reeds south of the farm — the shore glints with them at dawn.';
      options = [leaveOpt];
    } else if (q.stage === 3) {
      text = `Ember Imps raid the eastern road — ${q.progress} of 4 driven off. Their fireballs burn, so keep swinging and keep moving. The wastes lie east, past the flower fields.`;
      options = [leaveOpt];
    } else if (q.stage === 4) {
      if (q.progress > 0 || game.shardState.taken) {
        text = 'That light… that is the fallen star itself, warm as a hearth in your hands. You climbed through fire and faced the golem for us. Let an old man finish this.';
        options = [opt('Give Elder Marrow the Star Shard ✦', () => {
          q.done = true; game.won = true;
          const p = game.player;
          p.coins += 150;
          if (p.sword < 3) p.sword++;
          closeDialog();
          winGame();
        }), leaveOpt];
      } else {
        text = 'The Shrine of the Fallen Star lies below Mount CINDER in the wastes, guarded by the Ember Golem. Strike true, traveller — and mind the fire pools. The whole valley holds its breath.';
        options = [leaveOpt];
      }
    }
  } else if (npc.id === 'pip') {
    if (q.stage === 2 && !q.done) {
      if (q.progress >= 3 || (game.player.scales || 0) >= 3) {
        text = 'Look at that shine! Silver scales, three of them, mint-fresh off the shore. The lake thanks you — here, a strong potion and good coins for your trouble.';
        options = [opt('Give the silver scales ▸', () => {
          game.player.coins += 60; game.player.potions += 1;
          game.player.scales = Math.max(0, (game.player.scales || 0) - 3);
          advanceQuest(3, 'Quest complete: Silver Scales! +60 coins, +1 potion. Next: Ember Imps in the wastes.');
          closeDialog();
        }), leaveOpt];
      } else {
        text = `Silver scales wash up along the shore and glint in the marsh shallows. Fetch me ${3 - q.progress} more — walk over the glinting ones. Mind the deep water, it drags at your legs.`;
        options = [leaveOpt];
      }
    } else if (q.stage < 2) {
      text = 'Evening bites, fish don’t. The lake went cold the night the star fell — scales silver, water strange. Elder Marrow by the fountain knows more than I do.';
      options = [leaveOpt];
    } else {
      text = 'The scales you brought sing a little when the moon’s up. Whatever you’re hunting in the wastes, watch the lava pools — they’ll cook your boots clean off.';
      options = [leaveOpt];
    }
  } else if (npc.id === 'bram') {
    const p = game.player;
    const swordCost = [0, 80, 150, 240][p.sword + 1];
    const bootsCost = [0, 90, 170][p.boots + 1];
    text = `Welcome to Bram’s stall, traveller! Potions, better blades, swifter boots — honest prices. You carry ${p.coins} coins.`;
    options = [
      opt(`Buy potion — ${ITEM.potionPrice}c`, () => { if (p.coins >= ITEM.potionPrice) { p.coins -= ITEM.potionPrice; p.potions++; audio.coin(); hud.toast('Potion bought. Press 2 to drink it.', 'good'); } talkTo(npc); persist(); }, 'shop', p.coins < ITEM.potionPrice),
      ...(p.sword < 3 ? [opt(`Sharpen sword → ${['Iron Sword', 'Starsteel Blade', 'Dragonscale Edge'][p.sword]} — ${swordCost}c`, () => { if (p.coins >= swordCost) { p.coins -= swordCost; p.sword++; audio.level(); hud.toast('Sword upgraded! Damage up.', 'good'); } talkTo(npc); persist(); }, 'shop', p.coins < swordCost)] : []),
      ...(p.boots < 2 ? [opt(`Boots → ${BOOTS_NAMES[p.boots + 1]} — ${bootsCost}c`, () => { if (p.coins >= bootsCost) { p.coins -= bootsCost; p.boots++; audio.pickup(); hud.toast('New boots! You move faster.', 'good'); } talkTo(npc); persist(); }, 'shop', p.coins < bootsCost)] : []),
      opt(`Sell 3 berries — +12c`, () => { if (p.berries >= 3) { p.berries -= 3; p.coins += 12; audio.coin(); } talkTo(npc); persist(); }, 'shop', p.berries < 3),
      leaveOpt,
    ];
    // E should leave, not re-trigger the first shop button
    hud.showDialog({ name: npc.name, color: npc.color, text, options, hint: 'Click an offer, or press E to leave' });
    return;
  } else if (npc.id === 'sela') {
    if (q.stage === 1 && q.progress < 6) {
      text = `Glowberries? The bushes just west of the garden — and all along the Pinewood edge — have them. They glow brighter as dusk falls. I’ll mark your nose if you come back empty.`;
    } else if (q.stage === 1) {
      text = 'Those glowberries will do the Elder a world of good. Take them straight to him by the fountain.';
    } else {
      text = 'Mind you eat before big fights. A glowberry now — press 1 — keeps the wolves off your heels. The garden apples keep me honest.';
    }
    options = [leaveOpt];
  } else if (npc.id === 'miller') {
    text = q.done
      ? 'My grandad swore the star would come home one day. Ha! Knew he was right all along.'
      : 'Wheat’s fine, miller’s fine, but the nights since the fall? Something’s pacing the pinewood. Wolves, bold as thieves after dark. Keep to the lamps, traveller.';
    options = [leaveOpt];
  } else { // Wren the kid
    text = rng() > 0.5
      ? 'I saw a star fall like a firework! Did you see? Did you touch it?? Bramble the horse won’t stop staring east…'
      : 'Race you to the pier! …Okay, you win. You always win. You’re the fastest in Aldermere.';
    options = [leaveOpt];
  }

  hud.showDialog({ name: npc.name, color: npc.color, text, options });
}

function winGame() {
  const p = game.player;
  screen = 'win';
  const mins = Math.floor(game.stats.playtime / 60), secs = Math.floor(game.stats.playtime % 60);
  hud.setWinStats(`✦ Journeys end · Level ${p.level} · ${game.stats.kills} foes felled · ${game.stats.coinsFound} coins found · ${game.stats.deaths} falls · ${mins}m ${secs}s ✦`);
  hud.showScreen('win-screen');
  audio.quest(); setTimeout(() => audio.level(), 350);
  for (let i = 0; i < 5; i++)
    burst(p.x + (rng() - 0.5) * 220, p.y - 60 + (rng() - 0.5) * 120, ['#ffd23e', '#bfe9ff', '#ffab91', '#aef2ae'][i % 4], 26, 240, 1.2, 5);
  ring(p.x, p.y, '#ffd23e'); ring(p.x, p.y, '#bfe9ff');
  hud.toast('✦ The Star Shard is home. Aldermere is whole again! ✦', 'good');
  announce('Victory! The fallen star is restored.');
  persist();
}

/** Gold marker / tracker / minimap target: the nearest useful thing right now. */
function dynamicQuestTarget(g) {
  const q = g.quest;
  if (!q || q.done) return null;
  const p = g.player;
  const npcPos = (id) => { const n = npcById(g.ents.npcs, id); return n ? { x: n.x, y: n.y } : PLACES.fountain; };
  const nearest = (items, x, y) => {
    let best = null, bestD = Infinity;
    for (const it of items) {
      const d = dist2(x, y, it.x, it.y);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  };
  switch (q.stage) {
    case 0: return npcPos('elder');
    case 1: {
      if (q.progress >= 6) return npcPos('elder');
      const b = nearest(g.world.bushes.filter((bb) => bb.berries > 0), p.x, p.y);
      return b || PLACES.garden;
    }
    case 2: {
      if (q.progress >= 3 || (p.scales || 0) >= 3) return npcPos('pip');
      const s = nearest(g.world.scales.filter((ss) => !ss.taken), p.x, p.y);
      return s || PLACES.pier;
    }
    case 3: {
      const imp = nearest(g.ents.enemies.filter((e) => e.kind === 'imp' && !e.dead), p.x, p.y);
      return imp || PLACES.wastes;
    }
    case 4: {
      if (q.progress > 0 || g.shardState.taken) return npcPos('elder');
      return g.ents.golem && !g.ents.golem.dead ? { x: g.ents.golem.x, y: g.ents.golem.y } : PLACES.shrine;
    }
    default: return questTarget(q);
  }
}

// ---------------- update ----------------
function updatePlayer(dt) {
  const p = game.player;
  const move = input.movement();
  const onRoad = distToRoad(p.x, p.y) < 22;
  const inWater = isWater(p.x, p.y);
  const deep = inWater && isDeepWater(p.x, p.y);
  const moving = Math.hypot(move.x, move.y) > 0.05;

  p.sprinting = false;
  let speed = PLAYER.walkSpeed * (1 + p.boots * 0.09);
  if (onRoad) speed *= 1.14;
  if (inWater) speed *= deep ? 0.42 : 0.72;
  if (p.mounted) speed *= PLAYER.rideMult;
  else if (input.sprinting() && moving && !deep && p.stamina > 1) {
    p.sprinting = true;
    speed *= PLAYER.sprintSpeed / PLAYER.walkSpeed;
    p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    p.staminaWait = PLAYER.staminaDelay;
  }
  if (deep && moving) {
    p.stamina = Math.max(0, p.stamina - 9 * dt);
    p.staminaWait = PLAYER.staminaDelay;
    splashTimer -= dt;
    if (splashTimer <= 0) { splashTimer = 0.34; audio.splash(); burst(p.x, p.y + 6, '#9fd0ff', 6, 70, 0.4, 3.4); }
  } else if (!moving) {
    p.staminaWait -= dt;
    if (p.staminaWait <= 0) p.stamina = Math.min(100, p.stamina + PLAYER.staminaRegen * dt);
  }

  // move.x/y already carry magnitude (keyboard is normalised, the touch stick
  // is proportional), so multiply by speed exactly once.
  const tx = move.x * speed;
  const ty = move.y * speed;
  // smooth acceleration with momentum & knockback decay
  const k = 1 - Math.exp(-PLAYER.friction * dt * 0.55);
  p.vx += (tx - p.vx) * k;
  p.vy += (ty - p.vy) * k;
  p.x += p.vx * dt; p.y += p.vy * dt;
  const fixed = world.collideCircle(p.x, p.y, p.radius);
  p.x = fixed.x; p.y = fixed.y;
  const spd = Math.hypot(p.vx, p.vy);
  if (spd > 14) p.phase += dt * (7 + spd * 0.03);
  audio.step(spd > 40 && !inWater);

  // facing: mouse aim when available, else movement direction
  const mouse = input.mouse();
  if (mouse.seen && !document.body.classList.contains('touch')) {
    const wx = game.cam.x - renderer.viewport().w / 2 + mouse.x;
    const wy = game.cam.y - renderer.viewport().h / 2 + mouse.y;
    p.angle = angleLerp(p.angle, angleTo(p.x, p.y, wx, wy), Math.min(1, dt * 14));
  } else if (moving) {
    p.angle = angleLerp(p.angle, Math.atan2(move.y, move.x), Math.min(1, dt * 10));
  }

  if (p.invuln > 0) p.invuln -= dt;
  if (p.attackCd > 0) p.attackCd -= dt;
  if (p.swing > 0) p.swing -= dt;
  if (mouse.down || input.attackHeld()) tryAttack();

  // lava hazard
  if (world.inLava(p.x, p.y)) {
    lavaTimer -= dt;
    burst(p.x, p.y + 4, '#ff8c2e', 2, 90, 0.4, 4);
    if (lavaTimer <= 0) {
      lavaTimer = 0.55;
      const wasInvuln = p.invuln > 0;
      p.invuln = 0;
      if (hurtPlayer(14, -Math.PI / 2, 140)) hud.toast('The lava burns! Get out!', 'bad');
      if (wasInvuln) p.invuln = Math.max(p.invuln, 0.1);
    }
  } else lavaTimer = 0;

  // walk-over pickups
  for (const c of world.coins) {
    if (c.taken) continue;
    if (Math.hypot(c.x - p.x, c.y - p.y) < 26) {
      c.taken = true; c.timer = 50;
      p.coins += c.value; game.stats.coinsFound += c.value;
      audio.coin();
      burst(c.x, c.y - 8, '#ffd23e', 8, 110, 0.45, 3.6);
    }
  }
  for (const s of world.scales) {
    if (s.taken) continue;
    if (Math.hypot(s.x - p.x, s.y - p.y) < 30) {
      s.taken = true; s.timer = 32;
      game.stats.scalesPicked++;
      p.scales = (p.scales || 0) + 1; // carried even before Pip's quest starts
      gainXp(10);
      audio.pickup();
      burst(s.x, s.y - 10, '#cfe8ff', 12, 120, 0.55, 4);
      if (game.quest.stage === 2 && !game.quest.done) {
        game.quest.progress = Math.min(3, p.scales);
        hud.toast(`Silver scale! (${game.quest.progress} / 3) — bring them to Fisher Pip.`, 'good');
        if (game.quest.progress >= 3) audio.quest();
      } else {
        hud.toast('Silver scale found — Fisher Pip at the pier pays well for these.');
      }
      persist();
    }
  }
  // hero-of-the-valley zingers for touching the golem are in killEnemy

  game.interactTarget = p.mounted && Math.hypot(ents.horse.x - p.x, ents.horse.y - p.y) < 4 ? { type: 'horse', x: p.x, y: p.y } : nearestInteract();
  hud.prompt(hud.dialogOpen() ? null : promptFor(game.interactTarget));
}

function updateWorldAmbient(dt, { freezeEnemies = false } = {}) {
  const p = game.player;
  const night = isNight(game.timeOfDay);
  for (const n of ents.npcs) {
    if (dialogNpc === n && hud.dialogOpen()) {
      // whoever you're talking to stands still and faces you
      n.vx = 0; n.vy = 0;
      n.angle = angleLerp(n.angle, angleTo(n.x, n.y, p.x, p.y), Math.min(1, dt * 8));
      continue;
    }
    ents.stepNpc(n, dt);
  }
  for (const a of ents.wildlife) ents.stepWildlife(a, dt, p, night);
  ents.stepHorse(dt, p, !p.mounted);
  if (!freezeEnemies) {
    for (const e of ents.enemies) {
      ents.stepEnemy(e, dt, p, night, game.fireballs,
        (enemy, dmg) => hurtPlayer(dmg, angleTo(enemy.x, enemy.y, p.x, p.y), enemy.boss ? 420 : 300),
        (golem) => {
          ring(golem.slamX, golem.slamY, '#ffb35e');
          burst(golem.slamX, golem.slamY, '#a98f74', 22, 220, 0.6, 5);
          audio.slam(); game.shake = Math.min(10, game.shake + 5);
          if (Math.hypot(p.x - golem.slamX, p.y - golem.slamY) < 86 && !golem.dead)
            hurtPlayer(24, angleTo(golem.x, golem.y, p.x, p.y), 460);
          if (!game.golemSpawnedImps && golem.hp < golem.maxHp * 0.5 && !golem.dead) {
            game.golemSpawnedImps = true;
            const i1 = ents.spawnImp(PLACES.shrine.x - 110, PLACES.shrine.y + 30); i1.spawned = true;
            const i2 = ents.spawnImp(PLACES.shrine.x + 110, PLACES.shrine.y + 30); i2.spawned = true;
            hud.toast('The golem calls its imps!', 'bad');
          }
        });
    }
  }
  // fireballs
  if (!freezeEnemies) {
    for (let i = game.fireballs.length - 1; i >= 0; i--) {
      const f = game.fireballs[i];
      f.x += f.vx * dt; f.y += f.vy * dt; f.life -= dt;
      if (rng() < 0.5 && game.particles.length < PARTICLE_CAP)
        game.particles.push({ x: f.x, y: f.y, vx: -f.vx * 0.08, vy: -30, life: 0.3, maxLife: 0.3, color: '#ff9a3e', size: 3.4, shape: 'dot' });
      let dead = f.life <= 0;
      if (!dead && Math.hypot(f.x - p.x, f.y - p.y) < 24) {
        hurtPlayer(f.dmg, Math.atan2(f.vy, f.vx), 240);
        dead = true;
      }
      if (!dead && (isWater(f.x, f.y) || world.inLava(f.x, f.y))) dead = true;
      if (dead) { burst(f.x, f.y, '#ff8c2e', 7, 120, 0.35, 4); game.fireballs.splice(i, 1); }
    }
  }
  // respawning pickups
  for (const b of world.bushes) if (b.berries === 0) { b.timer -= dt; if (b.timer <= 0) b.berries = 3; }
  for (const c of world.coins) if (c.taken) { c.timer -= dt; if (c.timer <= 0) c.taken = false; }
  for (const s of world.scales) if (s.taken) { s.timer -= dt; if (s.timer <= 0) s.taken = false; }
  stepParticles(dt);

  // ambient emitters: volcano embers, wind leaves, sprint dust
  ambientTimer -= dt;
  if (ambientTimer <= 0) {
    ambientTimer = game.weather === 'wind' ? 0.06 : 0.22;
    const nearVolcano = dist2(p.x, p.y, PLACES.volcano.x, PLACES.volcano.y) < 700 * 700;
    if (nearVolcano && game.particles.length < PARTICLE_CAP) {
      const a = rng() * Math.PI * 2, r = rng() * 380;
      game.particles.push({
        x: PLACES.volcano.x + Math.cos(a) * r, y: PLACES.volcano.y + Math.sin(a) * r * 0.7,
        vx: 20 + rng() * 30, vy: -34 - rng() * 40, life: 1.4, maxLife: 1.4,
        color: rng() > 0.5 ? '#ff9a3e' : '#ffd23e', size: 3, shape: 'dot',
      });
    }
    if ((game.weather === 'wind' || game.weather === 'rain') && game.particles.length < PARTICLE_CAP) {
      game.particles.push({
        x: p.x + (rng() - 0.5) * 900, y: p.y + (rng() - 0.5) * 620,
        vx: 90 + rng() * 90, vy: 24 + rng() * 30, life: 1.8, maxLife: 1.8,
        color: game.weather === 'rain' ? '#9fd0ff' : '#a9bd6a', size: 3, shape: 'dot',
      });
    }
  }
  dustTimer -= dt;
  if (dustTimer <= 0 && Math.hypot(p.vx, p.vy) > 200 && !p.mounted) {
    dustTimer = 0.09;
    if (game.particles.length < PARTICLE_CAP)
      game.particles.push({ x: p.x - p.vx * 0.06, y: p.y + 10, vx: -p.vx * 0.1, vy: -16, life: 0.4, maxLife: 0.4, color: 'rgba(200,190,150,0.8)', size: 3.4, shape: 'dot' });
  }
}

function updateWeather(dt) {
  game.weatherTimer -= dt;
  if (game.weatherTimer > 0) return;
  game.weatherTimer = 42 + rng() * 55;
  const roll = rng();
  const next = roll < 0.45 ? 'clear' : roll < 0.68 ? 'cloudy' : roll < 0.87 ? 'rain' : 'wind';
  if (next === game.weather) { game.weatherTimer = 25; return; }
  game.weather = next;
  audio.setRain(next === 'rain');
  if (next === 'rain') hud.toast('Rain sweeps over the valley…');
  else if (next === 'wind') hud.toast('A gusting wind rolls through the trees.');
  else if (next === 'clear') hud.toast('The sky clears over Aldermere.');
}

function updatePlay(dt) {
  game.stats.playtime += dt;
  game.timeOfDay = (game.timeOfDay + dt / DAY_LENGTH) % 1;
  updateWeather(dt);
  if (hud.dialogOpen()) {
    updateWorldAmbient(dt, { freezeEnemies: true });
    return;
  }
  updatePlayer(dt);
  updateWorldAmbient(dt);
  // camera follows with a gentle look-ahead toward facing
  const look = 42;
  const tx = game.player.x + Math.cos(game.player.angle) * look * 0.4;
  const ty = game.player.y + Math.sin(game.player.angle) * look * 0.4;
  game.cam.x = lerp(game.cam.x, tx, 1 - Math.exp(-5 * dt));
  game.cam.y = lerp(game.cam.y, ty, 1 - Math.exp(-5 * dt));
  saveTimer -= dt;
  if (saveTimer <= 0) { saveTimer = 4; persist(); }
}
function updateTitle(dt) {
  game.timeOfDay = (game.timeOfDay + dt / DAY_LENGTH * 0.35) % 1;
  updateWorldAmbient(dt, { freezeEnemies: true });
  const t = game.time;
  game.cam.x = PLACES.fountain.x + Math.cos(t * 0.07) * 250;
  game.cam.y = PLACES.fountain.y + Math.sin(t * 0.07) * 190 + 60;
  game.player.phase += dt * 1.6;
}

// ---------------- actions ----------------
function handleActions() {
  const acts = input.take();
  if (!acts) return;
  if (helpOpen) {
    if (acts & (ACT.help | ACT.pause)) setHelp(false);
    return;
  }
  if (inventoryOpen) {
    if (acts & (ACT.inventory | ACT.pause)) setInventory(false);
    return;
  }
  if (acts & ACT.mute) toggleMute();

  if (screen === 'title') {
    if (acts & (ACT.confirm | ACT.attack | ACT.interact)) {
      const s = readSave();
      if (s) startFromSave(s); else startNewGame();
    }
    if (acts & ACT.help) setHelp(true);
    return;
  }
  if (screen === 'paused') {
    if (acts & ACT.pause) resumeGame();
    else if (acts & ACT.help) setHelp(true);
    return;
  }
  if (screen === 'dead') return;
  if (screen === 'win') {
    if (acts & (ACT.confirm | ACT.interact | ACT.pause)) { screen = 'play'; hud.showScreen(null); }
    return;
  }
  // screen === 'play'
  if (hud.dialogOpen()) {
    if (acts & ACT.pause) closeDialog();
    else if (acts & (ACT.interact | ACT.attack)) hud.advanceDialog();
    return;
  }
  if (acts & ACT.pause) { togglePause(); return; }
  if (acts & ACT.help) { setHelp(true); return; }
  if (acts & ACT.inventory) { setInventory(true); return; }
  if (acts & ACT.berry) useBerry();
  if (acts & ACT.potion) usePotion();
  if (acts & ACT.mount) {
    if (game.player.mounted) toggleMount();
    else if (game.interactTarget?.type === 'horse') toggleMount();
    else if (Math.hypot(ents.horse.x - game.player.x, ents.horse.y - game.player.y) > 78) toggleMount(); // will toast distance
  }
  if (acts & ACT.interact) doInteract();
  if (acts & ACT.attack) tryAttack();
}

// ---------------- main loop ----------------
let last = performance.now(), accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(MAX_FRAME, (now - last) / 1000);
  last = now;
  handleActions();

  const simulating = screen === 'play' && !helpOpen && !inventoryOpen;
  const titleSim = screen === 'title' && !helpOpen;
  if (simulating || titleSim) {
    accumulator += rawDt;
    let guard = 0;
    while (accumulator >= STEP && guard++ < 8) {
      game.time += STEP;
      if (screen === 'title') updateTitle(STEP);
      else updatePlay(STEP);
      accumulator -= STEP;
      if (screen !== 'play' && screen !== 'title') break;
    }
    if (accumulator > STEP * 8) accumulator = 0;
  } else {
    accumulator = 0;
    stepParticles(rawDt * 0.2);
  }

  game.shake = Math.max(0, game.shake - rawDt * 26);
  const qt = dynamicQuestTarget(game);
  game.questMarkObj = qt;
  renderer.draw({
    world, ents, player: game.player, cam: game.cam,
    time: game.time, timeOfDay: game.timeOfDay, weather: game.weather,
    particles: game.particles, fireballs: game.fireballs,
    questMark: game.quest.done ? null : qt,
    shardState: game.shardState, beaconLit: game.beaconLit,
    interactTarget: hud.dialogOpen() ? null : game.interactTarget,
    shake: game.shake,
  }, Math.min(rawDt, 0.05));
  if (screen === 'play' || screen === 'paused') {
    hud.update(game);
    hud.drawMinimap(game);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'play') persist();
    if (screen === 'play' && !helpOpen && !inventoryOpen && !hud.dialogOpen()) togglePause();
  }
});
window.addEventListener('pointerdown', () => audio.ensure(), { passive: true });
window.addEventListener('keydown', () => audio.ensure());
if (window.matchMedia?.('(pointer: coarse)').matches) document.body.classList.add('touch');
window.addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });

// ---------------- shot staging ----------------
if (shotName) {
  stageShot(shotName, game, { hud, renderer, applySave, freshPlayer });
  game.questMarkObj = dynamicQuestTarget(game); // so staged HUD/minimap match live play
  hud.update(game); hud.drawMinimap(game);
  refreshTitle();
  const drawOnce = () => renderer.draw({
    world, ents, player: game.player, cam: game.cam,
    time: game.time, timeOfDay: game.timeOfDay, weather: game.weather,
    particles: game.particles, fireballs: game.fireballs,
    questMark: game.quest.done ? null : dynamicQuestTarget(game),
    shardState: game.shardState, beaconLit: game.beaconLit, interactTarget: game.interactTarget, shake: 0,
  }, 0.016);
  try { drawOnce(); drawOnce(); } catch (err) {
    window.__shotError = String(err && err.stack || err);
    document.getElementById('status').textContent = 'SHOT ERROR ' + window.__shotError;
    console.error(err);
  }
  requestAnimationFrame(() => {
    try { drawOnce(); } catch (err) { window.__shotError = String(err && err.stack || err); }
    window.__shotReady = true;
  });
} else {
  refreshTitle();
  hud.showScreen('title-screen');
  announce('Aldermere: Starfall. Press Enter or click New Journey.');
  requestAnimationFrame(frame);
}

// Screenshot staging for ?shot=cover|village|road|lake|shrine&seed=N.
// Each scene teleports the player, sets the clock/weather/quest stage and
// arranges nearby creatures so the frame is a real moment of the game:
// the title over the village, a sword fight on the wastes road, dusk at
// the pier with Fisher Pip, and the golem guarding the fallen star.
import { PLACES } from './config.js';
import { QUESTS } from './quests.js';

function setTime(game, tod, weather) {
  game.timeOfDay = tod;
  game.weather = weather || 'clear';
  game.weatherTimer = 9999;
}
function placePlayer(game, x, y, angle) {
  const p = game.player;
  p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.angle = angle; p.phase = 2.2; p.swing = 0;
  game.cam.x = x; game.cam.y = y;
}

export function stageShot(name, game, { hud }) {
  const p = game.player;
  p.hp = p.maxHp = 100;
  p.coins = 64; p.berries = 3; p.potions = 2; p.sword = 1; p.level = 3; p.xp = 25;
  game.quest = { stage: 0, progress: 0, done: false, talkedPip: false };
  game.shardState = { show: false, taken: false };
  game.golemDead = false;
  // clear combat clutter from previous arrangements
  for (const e of game.ents.enemies) { e.dead = false; e.hp = e.maxHp; e.state = 'idle'; }
  const golem = game.ents.golem;
  golem.dead = false; golem.hp = golem.maxHp; golem.state = 'idle';
  golem.x = golem.home.x; golem.y = golem.home.y;

  if (name === 'cover' || name === 'start') {
    // Title over a golden-morning village: player by the fountain, horse
    // nearby, villagers about, the square and houses in frame.
    setTime(game, 0.375, 'clear');
    // player up-frame where the title box does not cover him, facing the fountain
    placePlayer(game, 900, 970, Math.PI / 2);
    p.phase = 3.4;
    game.cam.x = 1020; game.cam.y = 1210;
    game.ents.horse.x = 1310; game.ents.horse.y = 1470; game.ents.horse.angle = -0.6;
    const elder = game.ents.npcs.find((n) => n.id === 'elder');
    elder.x = 1060; elder.y = 1170; elder.angle = -2.4;
    const wren = game.ents.npcs.find((n) => n.id === 'kid');
    wren.x = 860; wren.y = 1180;
    const miller = game.ents.npcs.find((n) => n.id === 'miller');
    miller.x = 610; miller.y = 1210;
    hud.showScreen('title-screen');
  } else if (name === 'village') {
    // In-game village moment: market, fountain, talking to Bram.
    setTime(game, 0.46, 'clear');
    placePlayer(game, 1195, 1315, -0.9);
    game.cam.x = 1030; game.cam.y = 1225;
    const bram = game.ents.npcs.find((n) => n.id === 'bram');
    bram.x = 1262; bram.y = 1252; bram.angle = 2.6;
    game.quest = { stage: 2, progress: 1, done: false, talkedPip: true };
    hud.showScreen(null);
    hud.update(game); hud.drawMinimap(game);
    hud.prompt('<b>E</b> Talk to Bram the Merchant');
  } else if (name === 'road') {
    // Combat on the eastern road: mid-swing at an Ember Imp, wastes ahead.
    setTime(game, 0.42, 'wind');
    placePlayer(game, 2300, 1075, 0.3);
    p.swing = 0.13;
    p.stamina = 72;
    game.cam.x = 2400; game.cam.y = 1015;
    // golem waits on the shrine's south rim, fully in frame beside the fight
    golem.x = PLACES.shrine.x; golem.y = PLACES.shrine.y + 45; golem.angle = Math.PI / 2;
    game.quest = { stage: 3, progress: 2, done: false, talkedPip: true };
    const imps = game.ents.enemies.filter((e) => e.kind === 'imp');
    if (imps[0]) { imps[0].x = 2390; imps[0].y = 1105; imps[0].angle = Math.PI + 0.4; imps[0].hp = 20; imps[0].hurtFlash = 0.7; imps[0].state = 'chase'; }
    if (imps[1]) { imps[1].x = 2540; imps[1].y = 980; imps[1].angle = -2.6; imps[1].state = 'chase'; }
    if (imps[2]) { imps[2].x = 2495; imps[2].y = 1225; imps[2].angle = 2.9; }
    game.fireballs = [{ x: 2470, y: 1045, vx: -180, vy: 60, life: 2, dmg: 12 }];
    // a puff of hit sparks sells the swing
    game.particles = [];
    for (let i = 0; i < 12; i++) {
      game.particles.push({
        x: 2385 + Math.sin(i * 2.1) * 22, y: 1092 + Math.cos(i * 1.7) * 16,
        vx: Math.sin(i * 2.1) * 90, vy: Math.cos(i * 1.7) * 80 - 40,
        life: 0.5, maxLife: 0.5, color: '#ffb35e', size: 4, shape: 'spark',
      });
    }
    hud.showScreen(null);
    hud.update(game); hud.drawMinimap(game);
  } else if (name === 'lake') {
    // Dusk at Shimmer Lake: Pip on the pier, ducks, reeds, golden sky tint.
    setTime(game, 0.775, 'clear');
    placePlayer(game, 958, 1762, Math.PI + 0.2);
    game.cam.x = 920; game.cam.y = 1640; // tighter: shore fills the top, less empty water
    game.quest = { stage: 2, progress: 2, done: false, talkedPip: true };
    const pip = game.ents.npcs.find((n) => n.id === 'pip');
    pip.x = 912; pip.y = 1748; pip.angle = 0.3;
    const ducks = game.ents.wildlife.filter((a) => a.kind === 'duck');
    ducks.forEach((d, i) => { d.x = 760 + i * 160; d.y = 1900 + (i % 3) * 70; d.angle = 0.5 + i * 0.4; });
    hud.showScreen(null);
    hud.update(game); hud.drawMinimap(game);
    hud.prompt('<b>E</b> Talk to Fisher Pip');
  } else if (name === 'shrine') {
    // The Ember Golem guards the Fallen Star at its shrine.
    setTime(game, 0.34, 'clear');
    placePlayer(game, 2765, 930, -Math.PI / 2);
    p.swing = 0.1;
    game.cam.x = 2765; game.cam.y = 800;
    game.quest = { stage: 4, progress: 0, done: false, talkedPip: true };
    golem.x = PLACES.shrine.x; golem.y = PLACES.shrine.y - 70;
    golem.hp = Math.round(golem.maxHp * 0.62);
    golem.state = 'chase'; golem.angle = Math.PI / 2;
    game.shardState = { show: true, taken: false };
    const imps = game.ents.enemies.filter((e) => e.kind === 'imp');
    if (imps[3]) { imps[3].x = 2660; imps[3].y = 860; imps[3].angle = 0.7; }
    if (imps[4]) { imps[4].x = 2870; imps[4].y = 870; imps[4].angle = 2.4; }
    hud.showScreen(null);
    hud.update(game); hud.drawMinimap(game);
  } else {
    // default = cover
    return stageShot('cover', game, { hud });
  }
  void QUESTS;
}

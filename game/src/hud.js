// DOM HUD: health/stamina bars, quest tracker, minimap, dialog box,
// toasts, inventory chips and the title/pause/help/death/win screens.
// main owns the game state; this module only paints it into the page and
// forwards button clicks through the handlers it was given.
import { PLACES, SWORD_NAMES } from './config.js';
import { questTarget, QUESTS } from './quests.js';
import { biomeAt } from './worldgen.js';
import { clamp } from './random.js';

const ZONE_NAMES = [
  [PLACES.village, 'Aldermere Village'], [PLACES.lake, 'Shimmer Lake'], [PLACES.pinewood, 'Pinewood'],
  [PLACES.peaks, 'Sunspire Peaks'], [PLACES.volcano, 'Mount CINDER'], [PLACES.wastes, 'Ember Wastes'],
  [PLACES.shrine, 'Fallen Star Shrine'], [PLACES.flowers, 'Starfall Flower Fields'], [PLACES.farm, 'Sunfield Farm'],
];
export function zoneNameAt(x, y) {
  let best = null, bestD = 1e18;
  for (const [p, name] of ZONE_NAMES) {
    const d = (x - p.x) ** 2 + (y - p.y) ** 2;
    if (d < bestD) { bestD = d; best = name; }
  }
  const biomeName = { water: 'Shimmer Lake', shore: 'Shimmer Shore', marsh: 'Lake Marsh', peaks: 'Sunspire Peaks', volcano: 'Mount CINDER', wastes: 'Ember Wastes', pinewood: 'Pinewood', meadow: 'Verdant Meadow' }[biomeAt(x, y)];
  return bestD < 520 * 520 ? best : (biomeName || 'Verdant Meadow');
}

export function clockLabel(t) {
  const h = t * 24;
  if (h < 5) return '☾ Deep Night';
  if (h < 7.5) return '☀ Dawn';
  if (h < 11.5) return '☀ Morning';
  if (h < 14.5) return '☀ Midday';
  if (h < 17.5) return '☀ Afternoon';
  if (h < 19.5) return '☀ Dusk';
  return '☾ Night';
}

export function createHud(handlers) {
  const $ = (id) => document.getElementById(id);
  const els = {
    hud: $('hud'), hpFill: $('hp-fill'), stFill: $('st-fill'), hpText: $('hp-text'), xpText: $('xp-text'),
    level: $('level-badge'), sword: $('sword-name'), questTitle: $('quest-title'), questObj: $('quest-objective'),
    questDist: $('quest-dist'), clock: $('clock'), weather: $('weather-label'), zone: $('zone-label'),
    coins: $('chip-coins'), berries: $('chip-berries'), potions: $('chip-potions'), speed: $('chip-speed'),
    prompt: $('prompt'), bossbar: $('bossbar'), bossFill: $('boss-fill'),
    dialog: $('dialog'), dlgPortrait: $('dialog-portrait'), dlgName: $('dialog-name'), dlgText: $('dialog-text'),
    dlgOptions: $('dialog-options'), dlgHint: $('dialog-hint'),
    minimap: $('minimap').getContext('2d'),
    damage: $('damage-flash'),
  };
  const mm = $('minimap');
  mm.width = 340; mm.height = 240;

  let toastTimer = null;
  function toast(text, kind = '') {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => el.remove(), 3800);
    void toastTimer;
  }
  function announce(text) { $('status').textContent = text; }

  function showScreen(id) {
    for (const s of ['title-screen', 'pause-screen', 'help-screen', 'inventory-screen', 'death-screen', 'win-screen'])
      $(s).classList.toggle('hidden', s !== id);
    els.hud.classList.toggle('hidden', id === 'title-screen');
  }
  function hudVisible(v) { els.hud.classList.toggle('hidden', !v); }

  function update(game) {
    const p = game.player;
    els.hpFill.style.width = (clamp(p.hp / p.maxHp, 0, 1) * 100) + '%';
    els.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    els.stFill.style.width = (clamp(p.stamina / 100, 0, 1) * 100) + '%';
    els.xpText.textContent = `XP ${p.xp}`;
    els.level.textContent = 'Lv ' + p.level;
    els.sword.textContent = SWORD_NAMES[p.sword] || 'Sword';
    els.coins.textContent = p.coins;
    els.berries.textContent = p.berries;
    els.potions.textContent = p.potions;
    els.speed.textContent = p.mounted ? 'Riding' : (p.sprinting ? 'Sprinting' : 'Walk');
    els.clock.textContent = clockLabel(game.timeOfDay);
    els.weather.textContent = { clear: 'Clear skies', cloudy: 'Cloudy', rain: 'Rain', wind: 'Windy' }[game.weather] || game.weather;
    els.zone.textContent = zoneNameAt(p.x, p.y);

    const qs = game.quest;
    if (qs.done) {
      els.questTitle.textContent = 'The valley is at peace';
      els.questObj.textContent = 'Free roam — Aldermere is yours. Thank you for playing!';
      els.questDist.textContent = '';
    } else {
      const q = QUESTS[qs.stage];
      els.questTitle.textContent = q.title;
      els.questObj.textContent = q.objective(qs);
      const t = game.questMarkObj || questTarget(qs);
      if (t) {
        const d = Math.round(Math.hypot(t.x - p.x, t.y - p.y) / 10);
        els.questDist.textContent = d < 6 ? 'You are here ✦' : `${d} paces ${compass(p.x, p.y, t.x, t.y)}`;
      }
    }
    const golem = game.ents.golem;
    const bossAlive = golem && !golem.dead && golem.hp < golem.maxHp && Math.hypot(golem.x - p.x, golem.y - p.y) < 520;
    els.bossbar.classList.toggle('hidden', !bossAlive);
    if (bossAlive) els.bossFill.style.width = (clamp(golem.hp / golem.maxHp, 0, 1) * 100) + '%';
  }

  function compass(x0, y0, x1, y1) {
    const dirs = ['→ east', '↘ south-east', '↓ south', '↙ south-west', '← west', '↖ north-west', '↑ north', '↗ north-east'];
    let a = Math.atan2(y1 - y0, x1 - x0);
    if (a < 0) a += Math.PI * 2;
    return dirs[Math.round(a / (Math.PI / 4)) % 8];
  }

  function drawMinimap(game) {
    const c = els.minimap, p = game.player;
    c.drawImage(game.world.minimap, 0, 0);
    const sx = 340 / 3400, sy = 240 / 2400;
    const px = (x) => x * sx, py = (y) => y * sy;
    // quest star
    const t = game.questMarkObj || questTarget(game.quest);
    if (t) {
      c.fillStyle = '#ffd23e';
      c.save(); c.translate(px(t.x), py(t.y)); c.rotate(Math.PI / 4);
      c.fillRect(-4.5, -4.5, 9, 9); c.restore();
      c.strokeStyle = 'rgba(255,210,62,0.8)'; c.lineWidth = 1.4;
      c.beginPath(); c.arc(px(t.x), py(t.y), 8 + Math.sin(game.time * 4) * 1.5, 0, Math.PI * 2); c.stroke();
    }
    // villagers
    for (const n of game.ents.npcs) {
      c.fillStyle = n.color;
      c.beginPath(); c.arc(px(n.x), py(n.y), 3, 0, Math.PI * 2); c.fill();
    }
    // boss
    const golem = game.ents.golem;
    if (golem && !golem.dead) {
      c.fillStyle = '#ff7a26';
      c.beginPath(); c.arc(px(golem.x), py(golem.y), 4.5, 0, Math.PI * 2); c.fill();
    }
    // horse
    if (!game.ents.horse.mounted) {
      c.fillStyle = '#d8a05a';
      c.beginPath(); c.arc(px(game.ents.horse.x), py(game.ents.horse.y), 3, 0, Math.PI * 2); c.fill();
    }
    // player arrow
    c.save(); c.translate(px(p.x), py(p.y)); c.rotate(p.angle);
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(7, 0); c.lineTo(-4, -4.4); c.lineTo(-4, 4.4); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1; c.stroke();
    c.restore();
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.font = '700 11px system-ui'; c.textAlign = 'center';
    c.fillText('N', 170, 13);
  }

  function prompt(text) {
    if (!text) { els.prompt.classList.add('hidden'); return; }
    els.prompt.innerHTML = text;
    els.prompt.classList.remove('hidden');
  }

  function flashDamage() {
    els.damage.classList.add('on');
    setTimeout(() => els.damage.classList.remove('on'), 90);
  }

  let dialogChoice = null;
  function showDialog({ name, color, text, options = [], hint = 'E to continue · Esc to step away' }) {
    els.dlgName.textContent = name;
    els.dlgPortrait.textContent = name.replace(/^(Elder|Fisher|Bram the|Old|Sela|Wren)/, '').trim().charAt(0) || name.charAt(0);
    els.dlgPortrait.style.background = color || '#7a4fa3';
    els.dlgText.textContent = text;
    els.dlgHint.textContent = hint;
    els.dlgOptions.innerHTML = '';
    dialogChoice = null;
    options.forEach((opt, i) => {
      if ((opt.type === 'continue' || opt.type === 'advance') && !dialogChoice) {
        dialogChoice = opt;
        const b = document.createElement('button');
        b.className = 'dialog-opt'; b.textContent = opt.label || 'Continue ▸';
        b.addEventListener('click', () => handlers.onDialogChoice(opt));
        els.dlgOptions.appendChild(b);
      } else if (opt.type === 'shop') {
        const b = document.createElement('button');
        b.className = 'dialog-opt';
        b.textContent = opt.label;
        b.disabled = !!opt.disabled;
        b.addEventListener('click', () => handlers.onDialogChoice(opt));
        els.dlgOptions.appendChild(b);
      } else {
        const b = document.createElement('button');
        b.className = 'dialog-opt'; b.textContent = opt.label || '…';
        b.addEventListener('click', () => handlers.onDialogChoice(opt));
        els.dlgOptions.appendChild(b);
      }
    });
    els.dialog.classList.remove('hidden');
  }
  function hideDialog() { els.dialog.classList.add('hidden'); dialogChoice = null; }
  function dialogOpen() { return !els.dialog.classList.contains('hidden'); }
  function advanceDialog() { if (dialogChoice) handlers.onDialogChoice(dialogChoice); }

  function setInventoryHtml(html) { $('inventory-body').innerHTML = html; }
  function setPauseStats(text) { $('pause-stats').textContent = text; }
  function setTitleSave(text) { $('title-save-info').textContent = text; }
  function setDeathText(text) { $('death-text').textContent = text; }
  function setWinStats(text) { $('win-stats').textContent = text; }
  function setContinueEnabled(v) { $('btn-continue').style.display = v ? '' : 'none'; }

  // wiring
  $('btn-new').addEventListener('click', () => handlers.onNewGame());
  $('btn-continue').addEventListener('click', () => handlers.onContinue());
  $('btn-title-help').addEventListener('click', () => handlers.onHelpToggle(true));
  $('btn-resume').addEventListener('click', () => handlers.onResume());
  $('btn-pause-help').addEventListener('click', () => handlers.onHelpToggle(true));
  $('btn-quit-title').addEventListener('click', () => handlers.onQuitToTitle());
  $('btn-help-close').addEventListener('click', () => handlers.onHelpToggle(false));
  $('btn-inventory-close').addEventListener('click', () => handlers.onInventoryToggle(false));
  $('btn-respawn').addEventListener('click', () => handlers.onRespawn());
  $('btn-continue-explore').addEventListener('click', () => handlers.onContinueExplore());
  $('btn-win-title').addEventListener('click', () => handlers.onQuitToTitle());
  $('btn-sound').addEventListener('click', () => handlers.onToggleSound());
  $('btn-pause').addEventListener('click', () => handlers.onPauseToggle());
  $('btn-help').addEventListener('click', () => handlers.onHelpToggle(true));
  $('chip-berry').addEventListener('click', () => handlers.onUseBerry());
  $('chip-potion').addEventListener('click', () => handlers.onUsePotion());

  return {
    update, drawMinimap, prompt, toast, announce, showScreen, hudVisible,
    showDialog, hideDialog, dialogOpen, advanceDialog,
    flashDamage, setInventoryHtml, setPauseStats, setTitleSave, setDeathText, setWinStats, setContinueEnabled,
  };
}

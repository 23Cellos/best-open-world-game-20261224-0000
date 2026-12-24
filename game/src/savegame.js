// localStorage save/load for Aldermere. One slot: position, health,
// inventory, quest progress and play statistics. Autosaved by main every
// few seconds while playing; a corrupt or old save falls back to null.
import { SAVE_KEY } from './config.js';
import { makeQuestState } from './quests.js';

export function defaultSave() {
  return {
    version: 1,
    player: { x: 950, y: 1375, hp: 100, maxHp: 100, coins: 12, berries: 2, potions: 1, sword: 0, boots: 0, level: 1, xp: 0, scales: 0 },
    quest: makeQuestState(),
    stats: { kills: 0, deaths: 0, playtime: 0, berriesPicked: 0, scalesPicked: 0, coinsFound: 0 },
    timeOfDay: 0.36,
    won: false,
    shardTaken: false,
    golemDead: false,
    beaconLit: false,
  };
}

export function writeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); return true; }
  catch { return false; }
}

export function readSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1 || !parsed.player) return null;
    const base = defaultSave();
    return {
      ...base, ...parsed,
      player: { ...base.player, ...parsed.player },
      quest: { ...base.quest, ...(parsed.quest || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
    };
  } catch { return null; }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* private window */ }
}

export function hasSave() { return readSave() !== null; }

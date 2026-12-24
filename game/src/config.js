// Every tuning number, colour and place name for Aldermere: Starfall, in one place.
// The world is a fixed 3400x2400 units; the camera follows the player over it.

export const WORLD = { w: 3400, h: 2400 };
export const DAY_LENGTH = 300;          // seconds for one full day-night cycle
export const STEP = 1 / 60;             // fixed simulation step
export const SAVE_KEY = 'aldermere-starfall.save.v1';

export const PLAYER = {
  radius: 15,
  walkSpeed: 235,
  sprintSpeed: 348,
  rideMult: 1.85,
  accel: 1800,
  friction: 9,
  attackRange: 66,
  attackArc: 1.25,      // radians of swing
  attackCooldown: 0.38,
  attackStamina: 13,
  hurtInvuln: 0.9,
  staminaDrain: 26,     // per second while sprinting
  staminaRegen: 17,     // per second while resting
  staminaDelay: 0.7,    // seconds after exertion before regen starts
};

export const SWORD_DAMAGE = [12, 20, 30, 42];
export const SWORD_NAMES = ['Willow Wand', 'Iron Sword', 'Starsteel Blade', 'Dragonscale Edge'];
export const BOOTS_NAMES = ['Bare Feet', 'Trail Boots', 'Swiftsoles'];

export const ITEM = {
  berryHeal: 18,
  potionHeal: 45,
  potionPrice: 25,
};

export const PARTICLE_CAP = 340;
export const FRAMES_VISIBLE_PAD = 90;

// Landmark places, shared by world generation, quests, the minimap and signs.
export const PLACES = {
  village:   { x: 950,  y: 1200, r: 420, name: 'Aldermere Village' },
  fountain:  { x: 950,  y: 1180, r: 44,  name: 'Village Fountain' },
  elderHouse:{ x: 1120, y: 980,  r: 90,  name: "Elder Marrow's House" },
  market:    { x: 1280, y: 1210, r: 90,  name: 'Market Stall' },
  garden:    { x: 640,  y: 1090, r: 120, name: "Sela's Garden" },
  stable:    { x: 620,  y: 1420, r: 100, name: 'Stables' },
  farm:      { x: 1420, y: 1520, r: 240, name: 'Sunfield Farm' },
  lake:      { x: 900,  y: 1980, r: 430, name: 'Shimmer Lake' },
  pier:      { x: 900,  y: 1660, r: 80,  name: 'Fisher Pip’s Pier' },
  pinewood:  { x: 650,  y: 500,  r: 430, name: 'Pinewood' },
  peaks:     { x: 1820, y: 330,  r: 420, name: 'Sunspire Peaks' },
  shrine:    { x: 2760, y: 790,  r: 130, name: 'Shrine of the Fallen Star' },
  volcano:   { x: 3000, y: 430,  r: 330, name: 'Mount CINDER' },
  wastes:    { x: 2850, y: 1300, r: 520, name: 'Ember Wastes' },
  flowers:   { x: 2250, y: 1750, r: 330, name: 'Starfall Flower Fields' },
};

export const PALETTE = {
  grass: '#7cb75a', grassDry: '#a9bd6a', pine: '#4d7c4f', marsh: '#6d9a68',
  sand: '#dec98d', water: '#4f9fd8', waterDeep: '#2f6fb4',
  ash: '#8a7f78', ashDark: '#6b615b', lava: '#ff7a26', rock: '#8d8d94',
  snow: '#f4f7fa', road: '#c9a876', roadInner: '#dbc08c',
  wood: '#8a5a33', roofRed: '#b8503c', roofBlue: '#4d6f9e', roofGold: '#c9912f',
  plaza: '#b9ac93',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const DISPLAY_FONT = 'Georgia, "Times New Roman", serif';

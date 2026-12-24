// The Starfall quest chain: five linked chapters with objectives that point
// at real places and people in the world. Quest state lives in the save
// object owned by main; this module only describes the chain and judges
// progress from the world state each frame.
import { PLACES } from './config.js';

export const QUESTS = [
  {
    id: 'elder', title: 'A Star Over Aldermere',
    objective: () => 'Speak with Elder Marrow by the fountain',
    target: () => PLACES.fountain,
    intro: 'Last night a star fell on Mount CINDER, and the valley has felt wrong since. The Ember Wastes stir, the lake runs cold.',
  },
  {
    id: 'berries', title: 'Glowberry Remedy', need: 6,
    objective: (q) => q.progress >= 6
      ? 'Return to Elder Marrow with the glowberries'
      : `Gather glowberries from berry bushes (${q.progress} / 6)`,
    target: () => PLACES.garden,
    intro: 'Elder Marrow needs a glowberry poultice for the fever that sweeps the village. Berry bushes glow at dusk around the meadow and Pinewood edge. Press E at a bush to pick.',
  },
  {
    id: 'scales', title: 'Silver Scales of Shimmer Lake', need: 3,
    objective: (q) => q.progress >= 3
      ? 'Bring the silver scales to Fisher Pip at the pier'
      : `Collect silver scales on the lake shore & marsh (${q.progress} / 3)`,
    target: () => PLACES.pier,
    intro: 'Fisher Pip, at the pier on Shimmer Lake, pays well for silver scales that glint along the shore. She will trade a strong potion for three.',
  },
  {
    id: 'imps', title: 'Embers in the Wastes', need: 4,
    objective: (q) => `Drive off Ember Imps in the Ember Wastes (${q.progress} / 4)`,
    target: () => PLACES.wastes,
    intro: 'Ember Imps spill from Mount CINDER and raid the eastern road. Drive off four of them — mind their fireballs. Click or press Space to swing your sword.',
  },
  {
    id: 'shard', title: 'The Fallen Star', need: 1,
    objective: (q) => q.progress > 0
      ? 'Carry the Star Shard back to Elder Marrow'
      : 'Climb to the Shrine of the Fallen Star and face the Ember Golem',
    target: (q) => q.progress > 0 ? PLACES.fountain : PLACES.shrine,
    intro: 'An Ember Golem guards the fallen Star Shard at the shrine below Mount CINDER. Defeat it, take the shard, and bring it home to Elder Marrow.',
  },
];

export function makeQuestState() {
  return { stage: 0, progress: 0, done: false, talkedPip: false };
}

/** Objective marker position for the tracker, minimap and compass arrow. */
export function questTarget(qs) {
  if (!qs || qs.done) return null;
  const q = QUESTS[qs.stage];
  return q ? q.target(qs) : null;
}

export function questComplete(qs) { return !!qs && qs.done; }

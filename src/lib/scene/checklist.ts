import { furniture as furnitureOptions, choiceLabel } from '../../data/positions';
import { careInfo, kitFor } from './live';
import type { Scene } from './model';
import { activityOf, type RuleContext } from './rules';

// The Top's checklist for a scene (Michael, Dec 2): every item the design needs,
// gathered from it, to tick off while setting up. Gear picked for a step shows
// by name; an activity with no gear picked shows what it calls for; furniture
// comes from each section's setup; then the safety kit, and the things from the
// bottom's aftercare plan that someone has to bring.

export interface ChecklistItem {
  /** Stable across edits, so ticks stay put. */
  id: string;
  label: string;
  /** What it's for, in a few words. */
  detail?: string;
}

export interface ChecklistGroup {
  id: 'gear' | 'implements' | 'furniture' | 'safety' | 'aftercare';
  title: string;
  items: ChecklistItem[];
}

/** What an activity calls for when no gear is picked for it. Activities that need nothing aren't here. */
export const implementFor: Record<string, string> = {
  blindfold: 'Blindfold',
  'collar-lead': 'Collar and lead',
  'soft-cuffs': 'Soft cuffs',
  'metal-cuffs': 'Metal cuffs and their key',
  gag: 'Gag',
  mummification: 'Plastic wrap',
  sleepsack: 'Sleepsack or bodybag',
  'spreader-bar': 'Spreader bar',
  hood: 'Hood',
  rope: 'Rope',
  'rope-harness': 'Rope',
  'rope-arms-back': 'Rope',
  'partial-suspension': 'Suspension rope and rigging',
  'full-suspension': 'Suspension rope and rigging',
  'knife-play': 'Knife',
  sharps: 'Sharps and a sharps container',
  'sensory-deprivation': 'Blindfold or earplugs',
  clamps: 'Clamps or clothespins',
  cupping: 'Suction cups',
  'erotic-massage': 'Massage oil',
  wax: 'Body-safe candles and a lighter',
  ice: 'Ice',
  heat: 'Warm stones',
  'fire-play': 'Fire play wands and fuel',
  'fire-cupping': 'Fire cupping set',
  electricity: 'TENS or EMS unit and pads',
  'violet-wand': 'Violet wand',
  'gloved-hand': 'Gloves',
  paddle: 'Paddle',
  flogger: 'Flogger',
  cane: 'Cane',
  whip: 'Whip',
  'toys-genitals': 'Toys',
  'toys-mouth': 'Toys',
  'toys-vagina': 'Toys and lube',
  'toys-anus': 'Toys and lube',
  'fingers-vagina': 'Gloves and lube',
  'fingers-anus': 'Gloves and lube',
  'penis-strap-mouth': 'Barriers',
  'penis-strap-vagina': 'Barriers and lube',
  'penis-strap-anus': 'Barriers and lube',
  chastity: 'Chastity device and its key'
};

/** Bondage activities that are a piece of furniture. */
const furnitureFor: Record<string, string> = {
  cross: 'cross',
  bench: 'bench',
  'sex-swing': 'swing'
};

/** Aftercare extras that are things to have ready, not things to do. */
const aftercareThings = ['Water', 'Salty snack', 'Sweet snack', 'Blanket', 'Comfort item', 'Snuggly clothes'];

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** Everything the scene needs, grouped. Empty groups are left out. Pure, for tests. */
export function checklistFor(scene: Scene, ctx: RuleContext): ChecklistGroup[] {
  const steps = scene.phases.flatMap((p) => p.beats.flatMap((b) => b.steps));
  const label = (id: string | null) => (id ? (activityOf(ctx, id)?.label ?? null) : null);

  // Gear picked for a step, or for the whole scene.
  const gear = new Map<string, Set<string>>();
  for (const s of steps) {
    if (!s.gearId) continue;
    const uses = gear.get(s.gearId) ?? new Set<string>();
    const l = label(s.activityId);
    if (l) uses.add(l);
    gear.set(s.gearId, uses);
  }
  if (scene.useSpecificGear) for (const g of scene.gearIds) if (!gear.has(g)) gear.set(g, new Set());
  const gearItems: ChecklistItem[] = [...gear].map(([id, uses]) => ({
    id: `gear:${id}`,
    label: ctx.gear.find((g) => g.id === id)?.name || 'Gear from their collection',
    detail: uses.size ? `For ${[...uses].join(', ')}` : undefined
  }));

  // An activity with no gear picked anywhere in the scene: what it calls for.
  const withGear = new Set(steps.filter((s) => s.gearId).map((s) => s.activityId));
  const implement = new Map<string, Set<string>>();
  for (const s of steps) {
    if (!s.activityId || withGear.has(s.activityId)) continue;
    const thing = implementFor[s.activityId];
    if (!thing) continue;
    const uses = implement.get(thing) ?? new Set<string>();
    const l = label(s.activityId);
    if (l) uses.add(l);
    implement.set(thing, uses);
  }
  const implementItems: ChecklistItem[] = [...implement].map(([thing, uses]) => ({
    id: `implement:${key(thing)}`,
    label: thing,
    detail: uses.size ? `For ${[...uses].join(', ')}` : undefined
  }));

  // Furniture: each section's setup, and bondage that is a piece of furniture.
  const furniture = new Map<string, string>();
  for (const p of scene.phases) {
    const f = p.setup?.furniture;
    const l = choiceLabel(furnitureOptions, f);
    if (f && l) furniture.set(f, l);
  }
  for (const s of steps) {
    const f = s.activityId ? furnitureFor[s.activityId] : undefined;
    const l = choiceLabel(furnitureOptions, f);
    if (f && l) furniture.set(f, l);
  }
  const furnitureItems: ChecklistItem[] = [...furniture].map(([id, l]) => ({ id: `furniture:${key(id)}`, label: l }));

  const taken = new Set([...implementItems, ...gearItems].map((i) => i.label.toLowerCase()));
  const safetyItems: ChecklistItem[] = kitFor(scene, ctx)
    .filter((k) => !taken.has(k.toLowerCase()))
    .map((k) => ({ id: `safety:${key(k)}`, label: k }));
  for (const i of safetyItems) taken.add(i.label.toLowerCase());

  const asked = ctx.intake ? careInfo(ctx.intake).aftercare : [];
  const aftercareItems: ChecklistItem[] = aftercareThings
    .filter((t) => asked.includes(t) && !taken.has(t.toLowerCase()))
    .map((t) => ({ id: `aftercare:${key(t)}`, label: t }));

  const groups: ChecklistGroup[] = [
    { id: 'gear', title: 'Gear', items: gearItems },
    { id: 'implements', title: 'Implements', items: implementItems },
    { id: 'furniture', title: 'Furniture', items: furnitureItems },
    { id: 'safety', title: 'Safety kit', items: safetyItems },
    { id: 'aftercare', title: 'For aftercare', items: aftercareItems }
  ];
  return groups.filter((g) => g.items.length > 0);
}

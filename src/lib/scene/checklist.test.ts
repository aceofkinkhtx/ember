import { describe, expect, it } from 'vitest';
import { emptyTopSetup } from '../../content/topSetup';
import { emptyIntake } from '../intake';
import { checklistFor } from './checklist';
import { newBeat, newStep, type Scene } from './model';
import type { RuleContext } from './rules';

// The Top's checklist (Michael, Dec 2).

function setup() {
  const intake = emptyIntake();
  intake.aftercare = { extras: ['Blanket', 'Water', 'Cuddling', 'Sweet snack'] } as unknown as typeof intake.aftercare;
  const ctx: RuleContext = { intake, top: emptyTopSetup(), optedOutGear: [], gear: [{ id: 'g1', name: 'Suede flogger', feel: [], types: [] } as unknown as RuleContext['gear'][number]] };
  const scene = {
    role: 'top',
    useSpecificGear: false,
    gearIds: [],
    overrides: [],
    phases: [
      { id: 'a', type: 'arrival', setup: { position: 'kneeling', furniture: 'floor' }, beats: [newBeat({ steps: [newStep({ activityId: 'soft-cuffs' }), newStep({ activityId: 'blindfold' })] })] },
      {
        id: 'p',
        type: 'peak',
        setup: { position: 'standing', furniture: 'cross' },
        beats: [newBeat({ steps: [newStep({ activityId: 'flogger', gearId: 'g1' }), newStep({ activityId: 'flogger' }), newStep({ activityId: 'cane' }), newStep({ activityId: 'cuddling' })] })]
      },
      { id: 'c', type: 'aftercare', beats: [newBeat({ steps: [newStep({ activityId: 'bench' })] })] }
    ]
  } as unknown as Scene;
  return { ctx, scene };
}

describe("the Top's checklist", () => {
  it('lists picked gear by name, and what other activities call for', () => {
    const { ctx, scene } = setup();
    const groups = Object.fromEntries(checklistFor(scene, ctx).map((g) => [g.id, g.items]));
    expect(groups.gear).toEqual([{ id: 'gear:g1', label: 'Suede flogger', detail: 'For Floggers' }]);
    // The flogger has gear picked, so it isn't listed again; cuddling needs nothing.
    expect(groups.implements.map((i: { label: string }) => i.label)).toEqual(['Soft cuffs', 'Blindfold', 'Cane']);
  });

  it('gathers furniture from each section and from bondage furniture, once each', () => {
    const { ctx, scene } = setup();
    const furniture = checklistFor(scene, ctx).find((g) => g.id === 'furniture')!.items.map((i) => i.label);
    expect(furniture).toEqual(['Floor or mat', 'St. Andrew’s cross', 'Spanking bench']);
  });

  it('adds the safety kit, and only the aftercare things to bring, without repeats', () => {
    const { ctx, scene } = setup();
    const groups = checklistFor(scene, ctx);
    const safety = groups.find((g) => g.id === 'safety')!.items.map((i) => i.label);
    expect(safety).toContain('Safety shears');
    expect(safety).toContain('Water');
    // Water is already in the safety kit; cuddling isn't a thing to bring.
    expect(groups.find((g) => g.id === 'aftercare')!.items.map((i) => i.label)).toEqual(['Sweet snack', 'Blanket']);
  });

  it('leaves out empty groups, and keeps item ids steady across edits', () => {
    const { ctx, scene } = setup();
    const before = checklistFor(scene, ctx).flatMap((g) => g.items.map((i) => i.id));
    const moved = { ...scene, phases: [...scene.phases].reverse() };
    const after = checklistFor(moved, ctx).flatMap((g) => g.items.map((i) => i.id));
    expect([...after].sort()).toEqual([...before].sort());
    const bare = { ...scene, phases: [] } as Scene;
    expect(checklistFor(bare, { ...ctx, intake: null }).map((g) => g.id)).toEqual(['safety']);
  });
});

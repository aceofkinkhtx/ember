import { describe, expect, it } from 'vitest';
import { pickMoment, SHORT_PICKS } from './afterScene';
import { snapshotForBottom } from './history';
import type { ConsentSnapshot, LiveState } from './scene/live';
import type { Scene } from './scene/model';
import { planToSend } from './scene/vibe';
import { hasNewGear, pickOf } from './toys';

// Nov 29: the short debrief, the new gear badge, and what of the scene's
// record goes to the bottom.

const snapshot: ConsentSnapshot = {
  lockedAt: '2026-11-28T20:00:00Z',
  intakeVersion: 3,
  top: { capacity: 2, kit: ['Water'], space: [] },
  bottom: null,
  aloud: ['Signals said back to each other: green, yellow, red.'],
  maybes: [{ activityId: 'wax', label: 'Wax play', choice: 'maybe', answer: 'yes' }],
  removed: [],
  care: { signals: null, overwhelm: [], aftercare: ['Blanket'], emergency: null, limits: { hard: ['Gags'], soft: [] }, body: '' }
};

const live = { snapshot, startedAt: '2026-11-28T20:00:00Z', log: [{ at: '2026-11-28T20:10:00Z', kind: 'note', text: 'Private to the Top' }] } as unknown as LiveState;
const scene = { overrides: [{ activityId: 'cane', kind: 'edge', confirmedAt: '2026-11-27T10:00:00Z' }], live } as unknown as Scene;

describe('the short debrief', () => {
  it('keeps up to 3 in each list, and a moment in only one of them', () => {
    let l = { favorites: [] as string[], least: [] as string[] };
    for (const id of ['a', 'b', 'c', 'd']) l = pickMoment(l, 'favorites', id);
    expect(l.favorites).toEqual(['a', 'b', 'c']);
    expect(SHORT_PICKS).toBe(3);
    l = pickMoment(l, 'least', 'a');
    expect(l).toEqual({ favorites: ['b', 'c'], least: ['a'] });
    l = pickMoment(l, 'least', 'a');
    expect(l.least).toEqual([]);
  });
});

describe('the new gear badge', () => {
  it('shows for gear added since you last looked, or if you never have', () => {
    expect(hasNewGear(['2026-11-28T10:00:00Z'], undefined)).toBe(true);
    expect(hasNewGear(['2026-11-28T10:00:00Z'], '2026-11-28T11:00:00Z')).toBe(false);
    expect(hasNewGear(['2026-11-28T10:00:00Z', '2026-11-29T09:00:00Z'], '2026-11-28T11:00:00Z')).toBe(true);
    expect(hasNewGear([], undefined)).toBe(false);
  });
});

describe('hearts and "Not for me" on gear', () => {
  it('reads only your own pick, and "Not for me" wins if both somehow exist', () => {
    const hearts = [{ toyId: 't1', setBy: 'me' }, { toyId: 't2', setBy: 'them' }, { toyId: 't3', setBy: 'me' }];
    const outs = [{ toyId: 't3', setBy: 'me' }, { toyId: 't4', setBy: 'them' }];
    expect(pickOf('t1', 'me', hearts, outs)).toBe('heart');
    expect(pickOf('t2', 'me', hearts, outs)).toBeNull();
    expect(pickOf('t3', 'me', hearts, outs)).toBe('no');
    expect(pickOf('t4', 'me', hearts, outs)).toBeNull();
  });
});

describe("the bottom's copy of the record", () => {
  it("gets the consent snapshot with dated overrides, but not the Top's own check", () => {
    const shared = snapshotForBottom(scene, (id) => (id === 'cane' ? 'Caning' : id))!;
    expect(shared).not.toHaveProperty('top');
    expect(shared.maybes[0].answer).toBe('yes');
    expect(shared.overrides).toEqual([{ activityId: 'cane', kind: 'edge', confirmedAt: '2026-11-27T10:00:00Z', label: 'Caning' }]);
  });

  it("never sends the live record with the design", () => {
    const full = { ...scene, phases: [], picks: [], kept: {}, gearIds: [], notes: '' } as unknown as Scene;
    expect(JSON.stringify(planToSend(full, true, true))).not.toContain('Private to the Top');
  });
});

describe("a Peer's copy of a design", () => {
  it("keeps the shape and activities, and drops the partner, notes, gear, dates and records", async () => {
    const { designForPeer } = await import('./scenes');
    const s = {
      ...scene,
      title: 'Scene with Wren',
      connectionId: 'c1',
      partnerId: 'u1',
      partnerName: 'Wren',
      date: '2026-12-01',
      startTime: '20:00',
      location: 'Home',
      notes: 'Wren likes it slow',
      gearIds: ['g1'],
      kept: { x: { reason: 'r', at: 'now' } },
      share: { id: 'v1', sharedAt: 'now' },
      phases: [{ id: 'p', type: 'arrival', beats: [{ id: 'b', title: 'Settle', minutes: 5, steps: [{ id: 's', activityId: 'cuddling', do: 'Hold close', notes: 'private', gearId: 'g1' }] }] }]
    } as unknown as Scene;
    const copy = designForPeer(s, 'River');
    const text = JSON.stringify(copy);
    for (const gone of ['Wren', 'Home', 'private', 'g1', 'Private to the Top', '2026-12-01']) expect(text).not.toContain(gone);
    expect(copy.title).toBe('A design from River');
    expect(copy.phases[0].beats[0].steps[0]).toMatchObject({ activityId: 'cuddling', do: 'Hold close' });
    expect(copy.peerShare).toEqual({ from: 'River' });
  });
});

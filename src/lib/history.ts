import type { StoredKeys } from './account';
import type { ConsentSnapshot } from './scene/live';
import type { Override, Scene } from './scene/model';
import { listScenes } from './scenes';
import { listSharedVibes } from './vibes';

// A connection's scene history (Michael, Nov 29): every scene you two ran,
// newest first. Each one opens the scene, notes, the consent snapshot and
// every check-in that was shared.

export interface HistoryEntry {
  vibeId: string;
  title: string;
  startedAt: string;
  endedAt: string | null;
  amTop: boolean;
}

/** The Top's scenes with this person that started, and the ones they ran with you. */
export async function sceneHistory(keys: StoredKeys, otherId: string): Promise<HistoryEntry[]> {
  const [scenes, vibes] = await Promise.all([listScenes(keys).catch(() => []), listSharedVibes(keys).catch(() => [])]);
  const mine: HistoryEntry[] = scenes
    .filter((s) => s.partnerId === otherId && s.share && s.live)
    .map((s) => ({ vibeId: s.share!.id, title: s.title || 'Untitled scene', startedAt: s.live!.startedAt, endedAt: s.live!.endedAt, amTop: true }));
  const theirs: HistoryEntry[] = vibes
    .filter((v) => v.ownerId === otherId && v.live?.startedAt)
    .map((v) => ({ vibeId: v.id, title: v.plan?.title || v.vibe.title || 'Your scene', startedAt: v.live!.startedAt, endedAt: v.live!.endedAt, amTop: false }));
  return [...mine, ...theirs].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/**
 * The consent snapshot as the bottom gets it after the scene: what was agreed
 * and their own answers and care details. The Top's own check (capacity, kit,
 * space) stays with the Top. Overrides come with their dates, as the spec asks.
 */
export type SharedSnapshot = Omit<ConsentSnapshot, 'top'> & { overrides: (Override & { label: string })[] };

export function snapshotForBottom(scene: Scene, label: (activityId: string) => string): SharedSnapshot | null {
  const snap = scene.live?.snapshot;
  if (!snap) return null;
  const { top: _top, ...rest } = snap;
  void _top;
  return { ...rest, overrides: scene.overrides.map((o) => ({ ...o, label: label(o.activityId) })) };
}

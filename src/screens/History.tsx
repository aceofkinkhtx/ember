import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { bottomDebrief, bottomReplies, topDebrief, topReactions } from '../content/afterScene';
import { momentName } from '../content/phases';
import { allTopActivities } from '../content/topSetup';
import { activities as catalog } from '../data/activities';
import { cardFor, listConnections, type Connection } from '../lib/account';
import { FOLLOWUP_DAY_LIST } from '../content/checkins';
import { find, listNotes, saveNote, scenePeople, type BottomDebrief, type FollowUp, type Note, type PostNote, type TopDebrief } from '../lib/afterScene';
import { sceneHistory, snapshotForBottom, type HistoryEntry, type SharedSnapshot } from '../lib/history';
import type { LiveState } from '../lib/scene/live';
import type { Scene } from '../lib/scene/model';
import { listScenes } from '../lib/scenes';
import { listSharedVibes, type SharedVibe } from '../lib/vibes';
import { useAccount } from '../state/account';
import { useSettings } from '../state/settings';
import { displayName } from './Connections';

// Scene history (Michael, Nov 29). On a connection's page, every scene you two
// ran; each opens the scene, notes, the consent snapshot and every check-in
// that was shared. What stays private stays private: you see your own notes in
// full, and only the shared part of theirs.

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** The list on a connection's page. */
export function SceneHistory({ connection }: { connection: Connection }) {
  const { keys } = useAccount();
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  useEffect(() => {
    if (!keys) return;
    sceneHistory(keys, connection.otherId)
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [keys, connection.otherId]);
  return (
    <section className="card stack" style={{ gap: 8 }} aria-label="History">
      <div className="eyebrow">History</div>
      {entries === null ? (
        <p className="note" style={{ margin: 0 }}>
          Loading...
        </p>
      ) : entries.length === 0 ? (
        <p className="note" style={{ margin: 0 }}>
          No scenes together yet. After your first, it shows up here with its check-ins and consent snapshot.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
          {entries.map((e) => (
            <li key={e.vibeId}>
              <Link to={`/history/${e.vibeId}`} className="person" style={{ color: 'inherit', textDecoration: 'none' }}>
                <div>
                  <div className="person-name">{e.title}</div>
                  <div className="note">
                    {when(e.startedAt)}
                    {e.endedAt ? '' : ', not finished in the app'}
                  </div>
                </div>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Loaded = {
  amTop: boolean;
  partnerId: string;
  connection: Connection | null;
  notes: Note[];
  scene: Scene | null;
  vibe: SharedVibe | null;
};

/** One scene's record. */
export function HistoryPage() {
  const { vibeId = '' } = useParams();
  const { keys } = useAccount();
  const { settings } = useSettings();
  const [state, setState] = useState<Loaded | null | undefined>(undefined);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!keys) return;
    (async () => {
      const people = await scenePeople(keys, vibeId);
      if (!people) return setState(null);
      const [notes, conns, scene, vibe] = await Promise.all([
        listNotes(keys, vibeId).catch(() => []),
        listConnections(keys, cardFor(settings.identity)).catch(() => []),
        people.amTop ? listScenes(keys).then((all) => all.find((s) => s.share?.id === vibeId) ?? null) : Promise.resolve(null),
        people.amTop ? Promise.resolve(null) : listSharedVibes(keys).then((all) => all.find((v) => v.id === vibeId) ?? null)
      ]);
      setState({ ...people, connection: conns.find((c) => c.otherId === people.partnerId) ?? null, notes, scene, vibe });
    })().catch(() => setState(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, vibeId, tick]);

  const offerings = settings.top.offerings;
  // The Top's own names for activities: from their offerings, or the list they shared after the scene.
  const sharedActs = (state ? (find(state.notes, state.partnerId, 'post')?.shared?.activities as { id: string; label: string }[] | undefined) : undefined) ?? [];
  const label = useMemo(() => {
    const all = [...allTopActivities(offerings), ...sharedActs];
    return (id: string | null) => (id ? (all.find((a) => a.id === id)?.label ?? catalog.find((a) => a.id === id)?.label ?? 'An activity') : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerings, sharedActs.length]);

  const back = state?.connection ? `/connections/${state.connection.id}` : '/connections';
  const shell = (body: React.ReactNode, title = 'Scene history') => (
    <main className="screen">
      <Link to={back} className="btn btn-quiet" style={{ alignSelf: 'flex-start' }}>
        ‹ Back
      </Link>
      <h1>{title}</h1>
      {body}
    </main>
  );
  if (state === undefined) return shell(<p className="note">Loading...</p>);
  if (state === null || !keys) return shell(<p className="card">This scene isn't shared between you two anymore.</p>);

  const name = state.connection ? displayName(state.connection) : state.amTop ? 'them' : 'your Top';
  const me = keys.userId;
  const design = state.amTop ? state.scene : state.vibe?.plan ?? null;
  const live = state.scene?.live;
  const started = live?.startedAt ?? state.vibe?.live?.startedAt;
  const title = design?.title || state.vibe?.vibe.title || 'Your scene';

  // The bottom gets the snapshot inside the Top's check-in right after.
  const theirPost = find(state.notes, state.partnerId, 'post');
  const sharedSnap = (theirPost?.shared?.snapshot as SharedSnapshot | undefined) ?? null;
  const myPost = find<PostNote & { snapshotShared?: boolean }>(state.notes, me, 'post');

  async function shareSnapshot() {
    if (!keys || !state || !state.scene || !myPost?.mine) return;
    const scene = state.scene;
    const acts = [...new Set(scene.phases.flatMap((p) => p.beats.flatMap((b) => b.steps.map((s) => s.activityId))).filter((x): x is string => Boolean(x)))];
    await saveNote(keys, vibeId, state.partnerId, 'post', 0, { ...myPost.mine, snapshotShared: true }, {
      activities: acts.map((id) => ({ id, label: label(id) })),
      snapshot: snapshotForBottom(scene, label)
    });
    setTick((t) => t + 1);
  }

  return shell(
    <>
      <p className="note" style={{ margin: 0 }}>
        With {name}
        {started ? `, ${when(started)}` : ''}.
      </p>

      <section className="card stack" style={{ gap: 8 }} aria-label="The scene">
        <div className="eyebrow">The scene</div>
        {design ? (
          <SceneOutline scene={design} label={label} />
        ) : (
          <p className="note" style={{ margin: 0 }}>
            {name} hasn't sent you the design. You have the SceneVibe on <Link to={`/vibes/${vibeId}`}>its page</Link>, and {name} can send the real design from their after-scene screen.
          </p>
        )}
      </section>

      <Notes amTop={state.amTop} scene={design} live={live} name={name} />

      <section className="card stack" style={{ gap: 8 }} aria-label="Consent snapshot">
        <div className="eyebrow">Consent snapshot</div>
        {state.amTop ? (
          live ? (
            <>
              <Snapshot snap={snapshotForBottom(state.scene!, label)!} />
              <p className="note" style={{ margin: 0 }}>
                Your own part: capacity {live.snapshot.top.capacity} of 5. Only you see this line.
              </p>
              {myPost?.mine && !myPost.mine.snapshotShared && (
                <button type="button" className="btn btn-outline" style={{ alignSelf: 'flex-start' }} onClick={() => void shareSnapshot()}>
                  Share the snapshot with {name}
                </button>
              )}
              {myPost?.mine?.snapshotShared && <p className="note" style={{ margin: 0 }}>{name} has this snapshot too.</p>}
            </>
          ) : (
            <p className="note" style={{ margin: 0 }}>
              No snapshot was locked for this scene.
            </p>
          )
        ) : sharedSnap ? (
          <Snapshot snap={sharedSnap} />
        ) : (
          <p className="note" style={{ margin: 0 }}>
            It's on {name}'s phone. It comes to you with their check-in right after the scene, or when they share it from here.
          </p>
        )}
      </section>

      <CheckIns notes={state.notes} me={me} partnerId={state.partnerId} amTop={state.amTop} name={name} label={label} discreet={settings.discreet} />
    </>,
    title
  );
}

function SceneOutline({ scene, label }: { scene: Scene; label: (id: string | null) => string }) {
  return (
    <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }}>
      {scene.phases.map((p) => (
        <li key={p.id}>
          <strong>{momentName(p.type)}</strong>
          <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
            {p.beats.map((b) => (
              <li key={b.id}>
                {b.title || 'A moment'}, {b.minutes} min
                {b.steps.some((s) => s.do || s.activityId) && (
                  <span className="note" style={{ display: 'block' }}>
                    {b.steps
                      .map((s) => s.do || label(s.activityId))
                      .filter(Boolean)
                      .join('; ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

const logLabels: Record<string, string> = {
  yellow: 'Yellow',
  highlight: 'Highlight',
  note: 'Note',
  red: 'Red',
  circulation: 'Circulation check',
  'their-yellow': 'Their yellow',
  'their-red': 'Their red'
};

/** Scene notes and the log. The Top's are theirs alone; the bottom sees notes only if the Top sent them with the design. */
function Notes({ amTop, scene, live, name }: { amTop: boolean; scene: Scene | null; live?: LiveState; name: string }) {
  const stepNotes = scene ? scene.phases.flatMap((p) => p.beats.flatMap((b) => b.steps.map((s) => s.notes.trim()).filter(Boolean))) : [];
  const general = scene?.notes.trim() ?? '';
  const log = amTop ? (live?.log ?? []) : [];
  if (!general && !stepNotes.length && !log.length)
    return (
      <section className="card stack" style={{ gap: 6 }} aria-label="Notes">
        <div className="eyebrow">Notes</div>
        <p className="note" style={{ margin: 0 }}>
          {amTop ? 'No notes for this scene.' : `No notes. ${name}'s scene notes stay with them unless they send them with the design.`}
        </p>
      </section>
    );
  return (
    <section className="card stack" style={{ gap: 6 }} aria-label="Notes">
      <div className="eyebrow">Notes</div>
      {amTop && <p className="note" style={{ margin: 0 }}>Only you see these, unless you send them with the design.</p>}
      {general && <p style={{ margin: 0 }}>{general}</p>}
      {stepNotes.map((n, i) => (
        <p key={i} style={{ margin: 0 }}>
          {n}
        </p>
      ))}
      {log.length > 0 && (
        <>
          <div className="field-label">What you logged</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {log.map((l, i) => (
              <li key={i}>
                {new Date(l.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} {logLabels[l.kind] ?? l.kind}
                {l.text ? `: ${l.text}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const answerWord = (a: string | null) => (a === 'yes' ? 'yes' : a === 'no' ? 'no, taken out' : a === 'talk' ? 'talked it through' : 'not answered');
const overrideWord: Record<string, string> = { no: 'a no, allowed for this scene', edge: 'edge play, negotiated', negotiated: 'negotiated for this scene' };

function Snapshot({ snap }: { snap: SharedSnapshot }) {
  const b = snap.bottom;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <p style={{ margin: 0 }}>
        Locked {new Date(snap.lockedAt).toLocaleString()}
        {snap.intakeVersion ? `, from intake #${snap.intakeVersion}` : ''}.
      </p>
      {snap.aloud.length > 0 && (
        <>
          <div className="field-label">Said aloud</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {snap.aloud.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </>
      )}
      {snap.maybes.length > 0 && <p style={{ margin: 0 }}>Maybes: {snap.maybes.map((m) => `${m.label} (${answerWord(m.answer)})`).join(', ')}.</p>}
      {snap.removed.length > 0 && <p style={{ margin: 0 }}>Taken out: {snap.removed.join(', ')}.</p>}
      {snap.overrides.length > 0 && (
        <p style={{ margin: 0 }}>
          Agreed outside the usual yeses: {snap.overrides.map((o) => `${o.label} (${overrideWord[o.kind] ?? o.kind}, ${when(o.confirmedAt)})`).join(', ')}.
        </p>
      )}
      {snap.care.limits.hard.length > 0 && <p style={{ margin: 0 }}>No: {snap.care.limits.hard.join(', ')}.</p>}
      {snap.care.limits.soft.length > 0 && <p style={{ margin: 0 }}>Maybe: {snap.care.limits.soft.join(', ')}.</p>}
      {snap.care.aftercare.length > 0 && <p style={{ margin: 0 }}>Aftercare: {snap.care.aftercare.join(', ')}.</p>}
      {b && (
        <p style={{ margin: 0 }}>
          Pre-scene check: feeling {b.feeling} of 5, excitement {b.excitement} of 5, body {b.body} of 5, emotions {b.emotion} of 5
          {b.readiness.length ? `. Present: ${b.readiness.join(', ')}` : ''}.
        </p>
      )}
    </div>
  );
}

/** Every check-in: yours in full, and the part of theirs they shared. */
function CheckIns({
  notes,
  me,
  partnerId,
  amTop,
  name,
  label,
  discreet
}: {
  notes: Note[];
  me: string;
  partnerId: string;
  amTop: boolean;
  name: string;
  label: (id: string | null) => string;
  discreet: boolean;
}) {
  const side = (who: string, mineToo: boolean, isTop: boolean) => {
    const get = (n?: Note) => (n ? ((mineToo ? n.mine : n.shared) as Record<string, unknown> | null) : null);
    const post = get(find(notes, who, 'post')) as Partial<PostNote> | null;
    const debrief = get(find(notes, who, 'debrief'));
    const follows = FOLLOWUP_DAY_LIST.map((d) => ({ d, f: get(find(notes, who, 'followup', d)) as Partial<FollowUp> | null }));
    const lines: React.ReactNode[] = [];
    if (post?.feeling)
      lines.push(
        <p key="post" style={{ margin: 0 }}>
          Right after: feeling {post.feeling} of 5{post.attentiveness ? `, ${isTop ? 'their responsiveness' : 'attentiveness'} ${post.attentiveness} of 5` : ''}
          {post.overall ? `, overall ${post.overall} of 5` : ''}.
        </p>
      );
    if (debrief) lines.push(<Debrief key="debrief" d={debrief} isTop={isTop} label={label} discreet={discreet} />);
    for (const { d, f } of follows) {
      if (!f) continue;
      const bits = [
        f.feeling ? `feeling ${f.feeling} of 5` : '',
        f.changed === true ? `something changed${f.changedNote ? `: ${f.changedNote}` : ''}` : f.changed === false ? 'nothing changed' : '',
        f.notes ? `notes: ${f.notes}` : ''
      ].filter(Boolean);
      if (bits.length)
        lines.push(
          <p key={`f${d}`} style={{ margin: 0 }}>
            Day {d}: {bits.join('; ')}.
          </p>
        );
    }
    return lines;
  };
  const mine = side(me, true, amTop);
  const theirs = side(partnerId, false, !amTop);
  return (
    <>
      <section className="card stack" style={{ gap: 6 }} aria-label="Your check-ins">
        <div className="eyebrow">Your check-ins</div>
        {mine.length ? mine : <p className="note" style={{ margin: 0 }}>None saved yet.</p>}
      </section>
      <section className="card stack" style={{ gap: 6 }} aria-label={`${name}'s check-ins`}>
        <div className="eyebrow">What {name} shared</div>
        {theirs.length ? theirs : <p className="note" style={{ margin: 0 }}>Nothing shared yet.</p>}
      </section>
    </>
  );
}

function Debrief({ d, isTop, label, discreet }: { d: Record<string, unknown>; isTop: boolean; label: (id: string | null) => string; discreet: boolean }) {
  if (isTop) {
    const t = d as Partial<TopDebrief>;
    const qs = topDebrief(discreet);
    const scores = Object.entries(t.scores ?? {})
      .filter(([, v]) => v)
      .map(([id, v]) => `${qs.find((q) => q.id === id)?.prompt ?? id} ${v} of 5`);
    return (
      <div className="stack" style={{ gap: 4 }}>
        <div className="field-label">Debrief</div>
        {scores.map((s) => (
          <p key={s} style={{ margin: 0 }}>
            {s}
          </p>
        ))}
        {Object.entries(t.notes ?? {})
          .filter(([, v]) => v)
          .map(([id, v]) => (
            <p key={id} style={{ margin: 0 }}>
              {qs.find((q) => q.id === id)?.prompt ?? 'Note'}: {v}
            </p>
          ))}
        {Object.entries(t.reactions ?? {}).map(([id, r]) => (
          <p key={id} style={{ margin: 0 }}>
            {label(id)}: {topReactions.find((x) => x.id === r)?.label}
          </p>
        ))}
        {t.observations && <p style={{ margin: 0 }}>Noticed: {t.observations}</p>}
      </div>
    );
  }
  const b = d as Partial<BottomDebrief>;
  if (b.short)
    return (
      <div className="stack" style={{ gap: 4 }}>
        <div className="field-label">Debrief</div>
        {b.short.favorites.length > 0 && <p style={{ margin: 0 }}>Favorite moments: {b.short.favorites.map(label).join(', ')}.</p>}
        {b.short.least.length > 0 && <p style={{ margin: 0 }}>Least favorite: {b.short.least.map(label).join(', ')}.</p>}
        {b.short.notes && <p style={{ margin: 0 }}>Notes: {b.short.notes}</p>}
      </div>
    );
  const qs = bottomDebrief(discreet);
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="field-label">Debrief</div>
      {Object.entries(b.scores ?? {})
        .filter(([, v]) => v)
        .map(([id, v]) => (
          <p key={id} style={{ margin: 0 }}>
            {qs.find((q) => q.id === id)?.prompt ?? id} {v} of 5
          </p>
        ))}
      {Object.entries(b.replies ?? {}).map(([id, r]) => (
        <p key={id} style={{ margin: 0 }}>
          {label(id)}: {bottomReplies.find((x) => x.id === r)?.label}
        </p>
      ))}
      {b.differed && <p style={{ margin: 0 }}>What was different: {b.differed}</p>}
      {b.keep && <p style={{ margin: 0 }}>What to keep: {b.keep}</p>}
    </div>
  );
}

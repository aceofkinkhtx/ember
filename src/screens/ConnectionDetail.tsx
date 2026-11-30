import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { RolePicker } from '../components/RolePicker';
import { IntakeSummary } from '../components/intake/IntakeSummary';
import { SharePanel } from '../components/intake/SharePanel';
import { ConnectionToys } from '../components/toys/ConnectionToys';
import { readSharedProfile, type SharedProfile } from '../lib/intake';
import { unreadCounts } from '../lib/messages';
import { peopleWithNewGear, theyShareToys } from '../lib/toys';
import { SceneHistory } from './History';
import { PeerDesigns } from '../components/scene/PeerDesigns';
import { listNegotiations, liveItems, type Negotiation } from '../lib/negotiations';
import { AccountError, cardFor, listConnections, rolesFit, setConnectionStatus, setMyRole, type Connection, type Role } from '../lib/account';
import { useAccount } from '../state/account';
import { useSettings } from '../state/settings';
import { connectionSummary, displayName } from './Connections';

// C3 (Top) and BC2 (bottom): one connection. Scenes, history and progress
// fill in here as later milestones land.

const comingSections = [
  { title: 'Progress', body: 'How your play has grown over time: new yeses, softened limits and favorite moments.' }
];

export function ConnectionDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { keys, status } = useAccount();
  const [connection, setConnection] = useState<Connection | null | undefined>(undefined);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [theirProfile, setTheirProfile] = useState<SharedProfile | null | undefined>(undefined);

  useEffect(() => {
    if (!keys || !connection) return;
    readSharedProfile(keys, connection.otherId)
      .then(setTheirProfile)
      .catch(() => setTheirProfile(null));
  }, [keys, connection?.otherId]);

  useEffect(() => {
    if (!keys) return;
    listConnections(keys, cardFor(settings.identity))
      .then((all) => setConnection(all.find((c) => c.id === id && c.status !== 'ended') ?? null))
      .catch(() => setConnection(null));
    // Loaded once per visit; the card text is refreshed by the account provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, id]);

  async function changeRole(role: Role) {
    if (!connection) return;
    setError('');
    if (!rolesFit(connection.theirRole, role)) {
      setError("Those roles don't fit together. One of you needs to Top or S/switch, and the other to bottom or S/switch.");
      return;
    }
    const before = connection;
    setConnection({ ...connection, myRole: role });
    try {
      await setMyRole(before, role);
    } catch (err) {
      setConnection(before);
      setError(err instanceof AccountError ? err.message : "That didn't work. Please try again.");
    }
  }

  async function change(next: Connection['status']) {
    if (!connection) return;
    setBusy(true);
    setError('');
    try {
      await setConnectionStatus(connection.id, next);
      if (next === 'ended') navigate('/connections', { replace: true });
      else setConnection({ ...connection, status: next, pausedByMe: next === 'paused' });
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'That didn\'t work. Please try again.');
    } finally {
      setBusy(false);
      setConfirmEnd(false);
    }
  }

  if (status === 'signed-out' || connection === null) {
    return (
      <main className="screen">
        <Link to="/connections" className="btn btn-quiet" style={{ alignSelf: 'flex-start' }}>
          ‹ Back
        </Link>
        <p className="card">This connection isn't available.</p>
      </main>
    );
  }

  if (!connection) {
    return (
      <main className="screen">
        <p className="note">Loading...</p>
      </main>
    );
  }

  const name = displayName(connection);
  const paused = connection.status === 'paused';
  // Peers (Nov 29): messages, gear and designs only. No roles, profiles, proposals or history.
  const peer = connection.kind === 'peer';

  return (
    <main className="screen">
      <Link to="/connections" className="btn btn-quiet" style={{ alignSelf: 'flex-start' }}>
        ‹ Back
      </Link>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <Avatar ownerId={connection.otherId} photo={connection.them?.photo} name={name} size={64} />
        <div>
          <h1 style={{ marginBottom: 4 }}>{name}</h1>
          <p className="note" style={{ margin: 0 }}>{connectionSummary(connection, settings.discreet)}</p>
          {paused && <span className="chip">Paused</span>}
        </div>
      </div>

      <MessagesLink connection={connection} name={name} />
      <GearLink connection={connection} name={name} />

      {peer && (
        <section className="card stack" style={{ gap: 6 }} aria-label="Peer">
          <div className="eyebrow">Peer</div>
          <p className="note" style={{ margin: 0 }}>
            You and {name} share messages, gear and designs. Profiles and scenes stay with scene partners.
          </p>
        </section>
      )}

      {peer && <PeerDesigns connection={connection} name={name} />}

      {!peer && <section className="card stack" aria-label="Roles">
        <RolePicker label={`Your role with ${name}`} value={connection.myRole} onChange={changeRole} discreet={settings.discreet} />
        <p className="note">
          Each of you chooses your own role. With a S/switch, whoever designs a scene picks the role they design it as.
        </p>
      </section>}

      {!peer && connection.theirRole !== 'top' && (
        <section className="stack" aria-labelledby="their-profile">
          <h2 id="their-profile" className="eyebrow">
            {name}'s profile
          </h2>
          {theirProfile === undefined ? (
            <p className="note">Loading...</p>
          ) : theirProfile ? (
            <>
              <p className="note">
                Intake #{theirProfile.version}
                {theirProfile.full ? '' : ', essentials only'}
              </p>
              <IntakeSummary intake={theirProfile.intake} full={theirProfile.full} />
            </>
          ) : (
            <p className="card">{name} hasn't shared a profile with you yet.</p>
          )}
        </section>
      )}

      {!peer && connection.myRole !== 'top' && (
        <section className="card stack" aria-label="Your sharing">
          <div className="eyebrow">Your profile</div>
          <SharePanel only={connection.otherId} />
        </section>
      )}

      {!peer && connection.status === 'active' && <Proposals connection={connection} name={name} />}
      <ConnectionToys connection={connection} name={name} />
      {!peer && <SceneHistory connection={connection} />}

      {!peer && comingSections.map((s) => (
        <section key={s.title} className="card">
          <div className="eyebrow">{s.title}</div>
          <p className="note">{s.body}</p>
        </section>
      ))}

      <section className="card stack" aria-label="Manage this connection">
        <div className="eyebrow">Manage</div>
        {paused && !connection.pausedByMe ? (
          <p className="note">{name} paused this connection. Only they can resume it.</p>
        ) : (
          <>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => change(paused ? 'active' : 'paused')}>
              {paused ? 'Resume connection' : 'Pause connection'}
            </button>
            <p className="note">
              {paused
                ? 'Only you can resume it.'
                : 'Pausing gives you space. Everything stays as it is, no new scenes can be planned, and only you can resume.'}
            </p>
          </>
        )}
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setConfirmEnd(true)}>
          End connection
        </button>
        {error && <p className="note error" role="alert">{error}</p>}
      </section>

      {confirmEnd && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="end-title">
          <div className="sheet">
            <h2 id="end-title">End your connection with {name}?</h2>
            <p>
              This ends it for both of you. Anything either of you shared stops being visible right away, and it leaves both
              your Connections lists. To connect again, one of you sends a new invite.
            </p>
            <p className="note">Ember doesn't notify {name}. They'll see the connection is gone the next time they look.</p>
            <button type="button" className="btn btn-danger btn-block" disabled={busy} onClick={() => change('ended')}>
              End connection
            </button>
            <button type="button" className="btn btn-secondary btn-block" onClick={() => setConfirmEnd(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

/** C3/BC2: the Messages button, with how many are unread. First on the page (Michael, Nov 26). */
function MessagesLink({ connection, name }: { connection: Connection; name: string }) {
  const { keys } = useAccount();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (keys) void unreadCounts(keys).then((c) => setUnread(c[connection.id] ?? 0));
  }, [keys, connection.id]);
  if (connection.status === 'ended') return null;
  return (
    <section className="stack" style={{ gap: 6 }} aria-label="Messages">
      <Link to={`/connections/${connection.id}/messages`} className="btn btn-primary btn-block">
        Message {name}
        {unread ? ` (${unread} new)` : ''}
      </Link>
      <p className="note" style={{ margin: 0, textAlign: 'center' }}>
        Locked on your phones. Ember can't read them.
      </p>
    </section>
  );
}

/** Their gear, when they share it, with "New gear" if they added some since you last looked (Michael, Nov 29). */
function GearLink({ connection, name }: { connection: Connection; name: string }) {
  const { keys } = useAccount();
  const [shared, setShared] = useState(false);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!keys) return;
    void theyShareToys(keys, connection.otherId).then(setShared);
    void peopleWithNewGear([connection.otherId]).then((s) => setFresh(s.has(connection.otherId)));
  }, [keys, connection.otherId]);
  if (!shared) return null;
  return (
    <Link to={`/connections/${connection.id}/gear`} className="btn btn-outline btn-block">
      See {name}'s gear
      {fresh ? <span className="chip" style={{ marginLeft: 8 }}>New gear</span> : null}
    </Link>
  );
}

/** Scene proposals with this person (Michael, Nov 16): start one, or open one in progress. */
function Proposals({ connection, name }: { connection: Connection; name: string }) {
  const { keys } = useAccount();
  const [list, setList] = useState<Negotiation[] | null>(null);
  useEffect(() => {
    if (!keys) return;
    listNegotiations(keys, connection.id)
      .then(setList)
      .catch(() => setList([]));
  }, [keys, connection.id]);
  const me = keys?.userId;
  return (
    <section className="card stack" aria-label="Scene requests">
      <div className="eyebrow">Scene requests</div>
      <p className="setting-desc" style={{ margin: 0 }}>
        Say what you'd like to do, feel or experience this time. {name} keeps, removes or adds, and once you both agree, the Top designs from it.
      </p>
      {(list ?? []).map((n) => {
        const mine = n.turnId === me;
        const text = n.status === 'agreed' ? 'Agreed' : mine ? 'Your turn' : `Waiting for ${name}`;
        return (
          <Link key={n.id} to={`/negotiations/${n.id}`} className="person" style={{ textDecoration: 'none', color: 'inherit', minHeight: 'var(--touch)' }}>
            <span>
              <strong>{n.body.when || 'A scene'}</strong>
              <span className="note"> · {liveItems(n.body).length} items</span>
            </span>
            {mine ? <strong>{text}</strong> : <span className="note">{text}</span>}
          </Link>
        );
      })}
      <Link to={`/connections/${connection.id}/propose`} className="btn btn-outline" style={{ alignSelf: 'flex-start' }}>
        Request a scene
      </Link>
    </section>
  );
}

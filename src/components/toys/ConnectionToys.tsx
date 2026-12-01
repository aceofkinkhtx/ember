import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountError, type Connection } from '../../lib/account';
import {
  listHearts,
  listMyToys,
  listOptOuts,
  listToyShares,
  loadToyRing,
  markGearSeen,
  pickOf,
  readTheirToys,
  setHeart,
  setOptOut,
  setToyShare,
  theyShareToys,
  type GearPick,
  type Heart,
  type OptOut,
  type Toy,
  type ToyKeyGen
} from '../../lib/toys';
import { useAccount } from '../../state/account';
import { SettingSwitch } from '../Switch';
import { ToyGrid } from './ToyCard';

// Gear on a connection's page: share your collection with this person, see
// what they hearted or marked "Not for me" in it, and look at theirs when you
// ask ("Show their gear"), never up front. Their gear also has its own page,
// open any time it's shared (Michael, Nov 29): theirsOnly.
//
// Browsing a scene partner's gear, you heart what you love or mark it "Not for
// me" (Michael, Dec 1). The owner sees both. The owner can't keep their own
// gear out of scenes with one person any more: the person browsing decides.

export function ConnectionToys({ connection, name, theirsOnly = false }: { connection: Connection; name: string; theirsOnly?: boolean }) {
  const { keys } = useAccount();
  const [sharing, setSharing] = useState<boolean | null>(null);
  const [mine, setMine] = useState<Toy[]>([]);
  /** "Not for me" marks on this connection: each toy, and who set it. */
  const [outs, setOuts] = useState<OptOut[]>([]);
  const [hearts, setHearts] = useState<Heart[]>([]);
  const [theyShare, setTheyShare] = useState(false);
  const [theirs, setTheirs] = useState<{ toys: Toy[]; gens: ToyKeyGen[] } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const myGens = useMemo(() => loadToyRing()?.gens ?? [], [mine]);

  useEffect(() => {
    if (!keys) return;
    Promise.all([listToyShares(keys), listMyToys(keys), listOptOuts(), listHearts(), theyShareToys(keys, connection.otherId)])
      .then(([shares, toys, outs, hearts, shared]) => {
        setSharing(shares.includes(connection.otherId));
        setMine(toys);
        setOuts(outs.filter((o) => o.connectionId === connection.id));
        setHearts(hearts.filter((h) => h.connectionId === connection.id));
        setTheyShare(shared);
        if (theirsOnly && shared) void showTheirs();
      })
      .catch(() => setSharing(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, connection.id, connection.otherId]);

  async function share(on: boolean) {
    if (!keys) return;
    setBusy(true);
    setError('');
    try {
      await setToyShare(keys, connection.otherId, on);
      setSharing(on);
    } catch (err) {
      setError(err instanceof AccountError ? err.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function showTheirs() {
    if (!keys) return;
    setError('');
    setTheirs(undefined);
    try {
      const got = await readTheirToys(keys, connection.otherId);
      setTheirs(got);
      if (got) markGearSeen(connection.otherId);
    } catch {
      setTheirs(null);
      setError("Ember couldn't load their gear. Please try again.");
    }
  }

  /** Sets your pick on one of their toys. A heart and "Not for me" never sit together. */
  async function pick(toy: Toy, next: GearPick) {
    if (!keys) return;
    const me = keys.userId;
    const now = pickOf(toy.id, me, hearts, outs);
    if (now === next) return;
    setError('');
    try {
      if (now === 'heart') await setHeart(connection.id, toy.id, false);
      if (now === 'no') await setOptOut(connection.id, toy.id, false);
      if (next === 'heart') await setHeart(connection.id, toy.id, true);
      if (next === 'no') await setOptOut(connection.id, toy.id, true);
      const mark = { connectionId: connection.id, toyId: toy.id, setBy: me };
      setHearts((h) => [...h.filter((x) => !(x.toyId === toy.id && x.setBy === me)), ...(next === 'heart' ? [mark] : [])]);
      setOuts((o) => [...o.filter((x) => !(x.toyId === toy.id && x.setBy === me)), ...(next === 'no' ? [mark] : [])]);
    } catch (err) {
      setError(err instanceof AccountError ? err.message : "That didn't work. Please try again.");
    }
  }

  if (sharing === null) return null;
  // Peers never share scenes, so hearts and "Not for me" don't apply (Nov 29).
  const peer = connection.kind === 'peer';
  const lovedByThem = mine.filter((t) => hearts.some((h) => h.toyId === t.id && h.setBy === connection.otherId));
  const refusedByThem = mine.filter((t) => outs.some((o) => o.toyId === t.id && o.setBy === connection.otherId));

  return (
    <section className="card stack" aria-label="Gear">
      {!theirsOnly && <div className="eyebrow">Gear</div>}
      {theirsOnly ? null : mine.length ? (
        <div aria-busy={busy}>
          <SettingSwitch
            label={`Share my gear with ${name}`}
            description={
              sharing
                ? peer
                  ? 'They can look through your collection any time.'
                  : `They can look through your collection any time, and heart what they love or mark it "Not for me".`
                : 'Off. Your collection stays private to you.'
            }
            checked={sharing}
            onChange={(on) => void share(on)}
          />
        </div>
      ) : (
        <p className="note" style={{ margin: 0 }}>
          You haven't added any gear. <Link to="/toys/new">Add one</Link> to share it with {name}.
        </p>
      )}

      {!theirsOnly && !peer && (lovedByThem.length > 0 || refusedByThem.length > 0) && (
        <div className="stack" style={{ gap: 8 }} aria-label={`What ${name} thinks of your gear`}>
          <div className="field-label" style={{ fontSize: 16 }}>
            What {name} thinks of your gear
          </div>
          {lovedByThem.length > 0 && (
            <>
              <div className="note" style={{ margin: 0 }}>
                ♥ {name} loves
              </div>
              <ToyGrid toys={lovedByThem} gens={myGens} />
            </>
          )}
          {refusedByThem.length > 0 && (
            <>
              <div className="note" style={{ margin: 0 }}>
                ✕ Not for {name}. These stay out of your scenes together, and only {name} can change that.
              </div>
              <ToyGrid toys={refusedByThem} gens={myGens} />
            </>
          )}
        </div>
      )}
      {!theirsOnly && !peer && sharing && mine.length > 0 && lovedByThem.length === 0 && refusedByThem.length === 0 && (
        <p className="note" style={{ margin: 0 }}>
          {name} hasn't hearted anything or marked anything "Not for me" yet.
        </p>
      )}

      {theyShare ? (
        theirs === undefined ? (
          theirsOnly ? (
            <p className="note">Loading...</p>
          ) : (
            <button type="button" className="btn btn-outline" style={{ alignSelf: 'flex-start' }} onClick={() => void showTheirs()}>
              Show their gear
            </button>
          )
        ) : theirs && theirs.toys.length ? (
          <>
            <div className="field-label" style={{ fontSize: 16 }}>
              {name}'s gear
            </div>
            {!peer && (
              <p className="note" style={{ margin: 0 }}>
                Heart what you love. Mark "Not for me" on anything you never want used with you: it stays out of every scene with {name} until you change it here. {name} sees both.
              </p>
            )}
            <ToyGrid
              toys={theirs.toys}
              gens={theirs.gens}
              below={
                peer
                  ? undefined
                  : (t) => {
                      const now = keys ? pickOf(t.id, keys.userId, hearts, outs) : null;
                      return (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                          <button
                            type="button"
                            className="chip"
                            aria-pressed={now === 'heart'}
                            aria-label={now === 'heart' ? `${t.name}: hearted. Tap to take the heart off` : `Heart ${t.name}`}
                            onClick={() => void pick(t, now === 'heart' ? null : 'heart')}
                          >
                            {now === 'heart' ? '♥' : '♡'}
                          </button>
                          <button
                            type="button"
                            className="chip"
                            aria-pressed={now === 'no'}
                            aria-label={now === 'no' ? `${t.name}: Not for me. Tap to allow it again` : `Mark ${t.name} Not for me`}
                            onClick={() => void pick(t, now === 'no' ? null : 'no')}
                          >
                            ✕ Not for me
                          </button>
                        </div>
                      );
                    }
              }
            />
          </>
        ) : (
          <p className="note" style={{ margin: 0 }}>
            {name} hasn't added any gear yet.
          </p>
        )
      ) : (
        <p className="note" style={{ margin: 0 }}>
          {name} hasn't shared their gear with you.
        </p>
      )}
      {error && (
        <p className="note error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

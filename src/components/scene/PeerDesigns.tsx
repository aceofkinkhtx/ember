import { useEffect, useState } from 'react';
import { AccountError, type Connection } from '../../lib/account';
import type { Scene } from '../../lib/scene/model';
import { listScenes, sendDesignToPeer } from '../../lib/scenes';
import { useAccount } from '../../state/account';
import { useSettings } from '../../state/settings';

// Sending a Peer a copy of one of your designs (Michael, Nov 29). They get the
// shape and the activities for their own library; nothing about your partner,
// your notes, gear or dates goes with it.

export function PeerDesigns({ connection, name }: { connection: Connection; name: string }) {
  const { keys } = useAccount();
  const { settings } = useSettings();
  const [designs, setDesigns] = useState<Scene[] | null>(null);
  const [choice, setChoice] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!keys) return;
    listScenes(keys)
      .then((all) => setDesigns(all.filter((s) => s.phases.length > 0).sort((a, b) => a.title.localeCompare(b.title))))
      .catch(() => setDesigns([]));
  }, [keys]);
  if (connection.status !== 'active') return null;

  async function send() {
    const scene = designs?.find((d) => d.id === choice);
    if (!scene) return;
    setState('busy');
    setError('');
    try {
      await sendDesignToPeer(scene, connection.otherId, settings.identity.name);
      setState('sent');
    } catch (err) {
      setError(err instanceof AccountError ? err.message : "Ember couldn't send this. Please try again.");
      setState('idle');
    }
  }

  return (
    <section className="card stack" style={{ gap: 8 }} aria-label="Designs">
      <div className="eyebrow">Designs</div>
      <p className="note" style={{ margin: 0 }}>
        Send {name} a copy of a design for their library. Your partner's details, your notes, gear and dates stay with you.
      </p>
      {designs === null ? (
        <p className="note" style={{ margin: 0 }}>
          Loading...
        </p>
      ) : designs.length === 0 ? (
        <p className="note" style={{ margin: 0 }}>
          You don't have any designs yet.
        </p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">Which design</span>
            <select
              className="input"
              value={choice}
              onChange={(e) => {
                setChoice(e.target.value);
                setState('idle');
              }}
            >
              <option value="">Choose one</option>
              {designs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title || 'Untitled design'}
                </option>
              ))}
            </select>
          </label>
          {state === 'sent' ? (
            <p className="note" style={{ margin: 0 }}>
              Sent to {name}.
            </p>
          ) : (
            <button type="button" className="btn btn-outline" style={{ alignSelf: 'flex-start' }} disabled={!choice || state === 'busy'} onClick={() => void send()}>
              Send a copy to {name}
            </button>
          )}
        </>
      )}
      {error && (
        <p className="note error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ConnectionToys } from '../components/toys/ConnectionToys';
import { cardFor, listConnections, type Connection } from '../lib/account';
import { useAccount } from '../state/account';
import { useSettings } from '../state/settings';
import { displayName } from './Connections';

// A connection's shared gear, on its own page, open any time (Michael, Nov 29).

export function TheirGearPage() {
  const { id = '' } = useParams();
  const { keys } = useAccount();
  const { settings } = useSettings();
  const [connection, setConnection] = useState<Connection | null | undefined>(undefined);
  useEffect(() => {
    if (!keys) return;
    listConnections(keys, cardFor(settings.identity))
      .then((all) => setConnection(all.find((c) => c.id === id && c.status !== 'ended') ?? null))
      .catch(() => setConnection(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, id]);
  const name = connection ? displayName(connection) : '';
  return (
    <main className="screen">
      <Link to={`/connections/${id}`} className="btn btn-quiet" style={{ alignSelf: 'flex-start' }}>
        ‹ Back
      </Link>
      {connection === undefined ? (
        <p className="note">Loading...</p>
      ) : connection === null ? (
        <p className="card">This connection isn't available.</p>
      ) : (
        <>
          <h1>{name}'s gear</h1>
          <ConnectionToys connection={connection} name={name} theirsOnly />
        </>
      )}
    </main>
  );
}

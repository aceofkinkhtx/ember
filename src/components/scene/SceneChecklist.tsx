import { useState } from 'react';
import { checklistFor } from '../../lib/scene/checklist';
import type { Scene } from '../../lib/scene/model';
import type { RuleContext } from '../../lib/scene/rules';

// The Top's checklist on a scene (Michael, Dec 2): every implement, piece of
// gear and furniture the design needs, plus the safety kit and what the
// bottom's aftercare plan asks for. It follows the design as it changes; ticks
// are saved with the scene and stay private to the Top.

export function SceneChecklist({ scene, ctx, onToggle }: { scene: Scene; ctx: RuleContext; onToggle: (packed: string[]) => void }) {
  const [open, setOpen] = useState(true);
  const groups = checklistFor(scene, ctx);
  const all = groups.flatMap((g) => g.items.map((i) => i.id));
  const packed = (scene.packed ?? []).filter((id) => all.includes(id));
  if (!all.length) return null;

  const toggle = (id: string) => onToggle(packed.includes(id) ? packed.filter((x) => x !== id) : [...packed, id]);

  return (
    <section className="card stack" style={{ gap: 10 }} aria-label="Checklist">
      <button
        type="button"
        className="person"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ all: 'unset', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <span className="field-label" style={{ fontSize: 16 }}>
          Checklist
        </span>
        <span className="note">
          {packed.length} of {all.length} ready {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <>
          <p className="note" style={{ margin: 0 }}>
            Everything this scene needs, from the design. It updates as you change the scene. Only you see your ticks.
          </p>
          {groups.map((g) => (
            <div key={g.id} className="stack" style={{ gap: 6 }}>
              <div className="eyebrow">{g.title}</div>
              {g.items.map((item) => {
                const done = packed.includes(item.id);
                return (
                  <label key={item.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                    <input type="checkbox" checked={done} onChange={() => toggle(item.id)} style={{ width: 22, height: 22, marginTop: 2, flex: '0 0 auto' }} />
                    <span>
                      <span style={{ textDecoration: done ? 'line-through' : undefined, opacity: done ? 0.6 : 1 }}>{item.label}</span>
                      {item.detail && (
                        <span className="note" style={{ display: 'block' }}>
                          {item.detail}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          ))}
          {packed.length > 0 && (
            <button type="button" className="btn btn-quiet" style={{ alignSelf: 'flex-start' }} onClick={() => onToggle([])}>
              Clear the ticks
            </button>
          )}
        </>
      )}
    </section>
  );
}

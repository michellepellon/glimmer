import { useState, type FormEvent } from 'react';
import type { AdminData, Location, Office } from '../shared/model.js';

type Props = {
  data: AdminData;
  busy: boolean;
  // Saves in order, reloads, then shows the notice. Stops at the first failure.
  save: (notice: string, ...changes: [path: string, method: 'PUT' | 'DELETE', body: object][]) => void;
};

const titles = { site: 'Sites', market: 'Markets', region: 'Regions', shared: 'Shared Services' };
const above = { site: 'market', market: 'region' } as const;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const date = (day: string) => new Date(day).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

function Options({ locations, kind }: { locations: Location[]; kind: Location['kind'] }) {
  const items = locations.filter(l => l.kind === kind);
  return items.length > 0 && <optgroup label={titles[kind]}>
    {items.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
  </optgroup>;
}

function Parent({ locations, kind, value }: { locations: Location[]; kind: 'site' | 'market'; value: string | null }) {
  const label = kind === 'site' ? 'Market' : 'Region';
  return <label>{label}<select name="parent" defaultValue={value ?? ''}>
    <option value="">No {label} yet</option>
    {locations.filter(l => l.kind === above[kind]).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
  </select></label>;
}

function Destination({ data, busy, save, name, location }: Props & { name: string; location: string | null }) {
  const [id] = useState(() => crypto.randomUUID()); // Stable, so trying again cannot add a second Site.
  const match = data.locations.find(l => l.kind === 'site' && same(l.name, name));
  const [to, setTo] = useState(location ?? match?.id ?? 'new');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const place = (target: string | null): [string, 'PUT', object] => ['office', 'PUT', { name, location: target }];
    if (to === 'new') save('Office placed in a new Site.',
      ['location', 'PUT', { id, kind: 'site', name: form.get('name'), parent: form.get('parent') || null }], place(id));
    else save(to ? 'Office placed.' : 'Office is no longer placed.', place(to || null));
  }

  return <form onSubmit={submit}>
    <label>Belongs to<select value={to} onChange={e => setTo(e.target.value)}>
      {location && <option value="">Not placed</option>}
      <option value="new">New Site…</option>
      <Options locations={data.locations} kind="shared"/>
      <Options locations={data.locations} kind="site"/>
    </select></label>
    {to === 'new' && <>
      <label>Site name<input name="name" required maxLength={128} defaultValue={name.trim()}/></label>
      <Parent locations={data.locations} kind="site" value={null}/>
    </>}
    <button className="primary" aria-disabled={busy}>Save office</button>
  </form>;
}

function Details({ data, busy, save, kind, current }: Props & { kind: 'site' | 'market' | 'region'; current?: Location }) {
  const [id] = useState(() => current?.id ?? crypto.randomUUID());
  const label = titles[kind].slice(0, -1);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save(label + (current ? ' saved.' : ' added.'),
      ['location', 'PUT', { id, kind, name: form.get('name'), parent: form.get('parent') || null }]);
  }

  return <form onSubmit={submit}>
    <label>{label + ' name'}<input name="name" required maxLength={128} defaultValue={current?.name}/></label>
    {kind !== 'region' && <Parent locations={data.locations} kind={kind} value={current?.parent ?? null}/>}
    {current && kind === 'market' && <small>The Region applies to every Site in this Market.</small>}
    <button className="primary" aria-disabled={busy}>{(current ? 'Save ' : 'Add ') + label}</button>
  </form>;
}

function Editor(props: Props) {
  const { locations } = props.data;
  const [chosen, choose] = useState('market');
  const current = locations.find(l => l.id === chosen);
  const kind = (current?.kind ?? chosen) as 'site' | 'market' | 'region';

  return <div>
    <h3>Names and groups</h3>
    <label>Add or change<select value={chosen} onChange={e => choose(e.target.value)}>
      <option value="market">New Market…</option>
      <option value="region">New Region…</option>
      <Options locations={locations} kind="site"/>
      <Options locations={locations} kind="market"/>
      <Options locations={locations} kind="region"/>
    </select></label>
    {/* The count changes after an addition, so the next one starts blank with its own ID. */}
    <Details {...props} key={chosen + locations.length} kind={kind} current={current}/>
  </div>;
}

export function Locations(props: Props) {
  const { data } = props;
  const [chosen, choose] = useState('');
  const byId = new Map(data.locations.map(l => [l.id, l]));
  const staff = new Map<string, number>();
  for (const { office } of data.employees) if (office) staff.set(office, (staff.get(office) ?? 0) + 1);
  const people = (name: string) => { const n = staff.get(name) ?? 0; return n + (n === 1 ? ' person' : ' people'); };
  const unplaced = data.offices.filter(o => !o.location);
  const placed = data.offices.filter(o => o.location);
  // Placing the chosen office changes its key, which moves on to the next unplaced one.
  const key = (o: Office) => o.name + '\n' + o.location;
  const office = data.offices.find(o => key(o) === chosen) ?? unplaced[0] ?? placed[0];
  const rows = data.locations.filter(l => l.kind === 'site' || l.kind === 'shared');

  return <section className="panel locations" aria-labelledby="sites-title">
    <div><h2 id="sites-title">Sites</h2>
      <small>Entra sends the office where each person works. Connect every office to a Site or to Shared Services.</small></div>
    <div className="editors">
      <div>
        <h3>Offices {unplaced.length > 0 && <span className="tag">{unplaced.length} to place</span>}</h3>
        {office ? <>
          <label>Office from Entra<select value={key(office)} onChange={e => choose(e.target.value)}>
            {[['Not placed yet', unplaced] as const, ['Placed', placed] as const].map(([label, list]) =>
              list.length > 0 && <optgroup key={label} label={label}>
                {list.map(o => <option key={o.name} value={key(o)}>{o.name} ({people(o.name)})</option>)}
              </optgroup>)}
          </select></label>
          <Destination {...props} key={key(office)} name={office.name} location={office.location}/>
        </> : <p className="muted">Offices appear here after Entra sends the first people.</p>}
      </div>
      <Editor {...props}/>
    </div>
    <div className="table" role="region" aria-label="All Sites" tabIndex={0}>
      <table>
        <thead><tr><th scope="col">Site</th><th scope="col">Offices</th><th scope="col">Market</th><th scope="col">Region</th></tr></thead>
        <tbody>
          {unplaced.map(o => <tr key={'office ' + o.name}>
            <th scope="row"><span className="tag">Not placed</span></th><td>{o.name} ({people(o.name)})</td><td>–</td><td>–</td>
          </tr>)}
          {rows.map(site => {
            const market = byId.get(site.parent ?? '');
            return <tr key={site.id}>
              <th scope="row">{site.name}</th>
              <td>{placed.filter(o => o.location === site.id).map(o => <div key={o.name}>{o.name} ({people(o.name)})</div>)}</td>
              <td>{market?.name ?? '–'}</td><td>{byId.get(market?.parent ?? '')?.name ?? '–'}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </section>;
}

export function Grants({ data, busy, save, person, today }: Props & { person: AdminData['employees'][number]; today: string }) {
  const byId = new Map(data.locations.map(l => [l.id, l]));
  const home = byId.get(data.offices.find(o => o.name === person.office)?.location ?? '');
  const mine = data.grants.filter(g => g.employee === person.id);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save('Access saved.', ['grant', 'PUT', { employee: person.id, location: form.get('location'), until: form.get('until') || null }]);
  }

  return <form className="grants" onSubmit={submit}>
    <h3>Locations</h3>
    <small>{home ? `${home.kind === 'shared' ? 'Works in' : 'Home Site:'} ${home.name}`
      : person.office ? `No Site yet. Place the office “${person.office}” first.` : 'No office from Entra yet.'}</small>
    {mine.length > 0 && <ul>{mine.map(g => {
      const { name, kind } = byId.get(g.location)!;
      return <li key={g.location}>
        <span><strong>{name}</strong> {titles[kind].slice(0, -1)}
          {g.until && <small>{g.until < today ? 'Ended ' : 'Until '}{date(g.until)}</small>}</span>
        <button type="button" className="link" aria-label={'Remove access to ' + name} aria-disabled={busy}
          onClick={() => save('Access removed.', ['grant', 'DELETE', { employee: person.id, location: g.location }])}>Remove</button>
      </li>;
    })}</ul>}
    <div className="grid sm:grid-cols-2 gap-3">
      <label>Give access to<select name="location" required defaultValue="">
        <option value="" disabled>Choose a location</option>
        <Options locations={data.locations} kind="region"/>
        <Options locations={data.locations} kind="market"/>
        <Options locations={data.locations} kind="site"/>
      </select></label>
      <label>Last day (optional)<input type="date" name="until" min={today}/></label>
    </div>
    <button className="secondary" aria-disabled={busy}>Give access</button>
  </form>;
}

import { useEffect, useState, type FormEvent } from 'react';
import { Download } from 'lucide-react';
import { request, response } from './api.js';
import type { AdminData } from '../shared/model.js';
import { Grants, Locations } from './locations.js';

export function Admin({ today, refresh }: { today: string; refresh: () => Promise<void> }) {
  const [data, setData] = useState<AdminData>();
  const [selected, select] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() { setData(await request<AdminData>('/admin')); }
  useEffect(() => { load().catch(e => setError(e.message)); }, []);

  async function run(action: () => Promise<string>) {
    if (busy) return;
    setNotice(''); setError(''); setBusy(true);
    try { setNotice(await action()); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  function save(event: FormEvent<HTMLFormElement>, path: 'settings' | 'employee' | 'company') {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = path === 'company' ? {
      companyName: String(form.get('companyName')).trim(),
    } : path === 'settings' ? {
      values: String(form.get('values')).split('\n').map(v => v.trim()).filter(Boolean),
      employeePoints: Number(form.get('employeePoints')),
      managerPoints: Number(form.get('managerPoints')),
    } : {
      id: form.get('id'), birthday: form.get('birthday') || null,
      hired: form.get('hired') || null, manager: form.has('manager'),
    };
    void run(async () => {
      await request('/admin/' + path, 'PUT', body);
      await Promise.all([load(), refresh()]);
      return { company: 'Company name saved.', settings: 'Settings saved.', employee: 'Employee saved.' }[path];
    });
  }

  const change: Parameters<typeof Locations>[0]['save'] = (notice, ...changes) => void run(async () => {
    try { for (const [path, method, body] of changes) await request('/admin/' + path, method, body); }
    finally { await load(); }
    return notice;
  });

  function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const range = 'from=' + form.get('from') + '&to=' + form.get('to');
    void run(async () => {
      const result = await response('/admin/export?' + range);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await result.blob());
      link.download = `glimmer-${form.get('from')}-${form.get('to')}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      return 'Points CSV prepared.';
    });
  }

  const person = data?.employees.find(p => p.id === selected) ?? data?.employees[0];
  return <section>
    <h1 className="mb-5">Admin</h1>
    {notice && <p className="notice" role="status">{notice}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {data && <div className="admin-grid">
      <form className="panel wide company" onSubmit={e => save(e, 'company')}>
        <div>
          <h2><label htmlFor="company-name">Company name</label></h2>
          <small id="company-hint">Shown on work anniversaries in Team celebrations.</small>
        </div>
        <input id="company-name" name="companyName" aria-describedby="company-hint"
          key={data.companyName} defaultValue={data.companyName} maxLength={80}
          autoComplete="organization" placeholder="Enter company name" required/>
        <button className="primary" aria-disabled={busy}>Save name</button>
      </form>
      <form className="panel" onSubmit={e => save(e, 'settings')}>
        <h2>Recognition settings</h2>
        <label>Company values (one per line)
          <textarea required name="values" rows={5} defaultValue={data.values.join('\n')}/>
        </label>
        <h3>Monthly points to give</h3>
        <div className="grid grid-cols-2 gap-3">
          <label>Employee<input required type="number" name="employeePoints" min={0} max={1000000} defaultValue={data.employeePoints}/></label>
          <label>Manager<input required type="number" name="managerPoints" min={0} max={1000000} defaultValue={data.managerPoints}/></label>
        </div>
        <button className="primary" aria-disabled={busy}>Save settings</button>
      </form>
      {person && <div className="panel"><form className="fields" onSubmit={e => save(e, 'employee')}>
        <h2>Employees ({data.employees.length})</h2>
        <label>Employee<select name="id" value={person.id} onChange={e => select(e.target.value)}>
          {data.employees.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <div key={person.id} className="grid gap-4">
          <label className="flex items-center gap-2"><input type="checkbox" name="manager" defaultChecked={person.manager}/> Manager allowance</label>
          <div className="grid sm:grid-cols-2 gap-3">
            <label>Birthday (MM-DD)<input name="birthday" defaultValue={person.birthday ?? ''} placeholder="MM-DD" maxLength={5}
              pattern="\d\d-\d\d" title="Use MM-DD, for example 07-10."/></label>
            <label>Start date<input type="date" name="hired" defaultValue={person.hired ?? ''}/></label>
          </div>
          <small>Dates add celebrations to the team calendar. Leave blank to skip.</small>
        </div>
        <button className="primary" aria-disabled={busy}>Save employee</button>
      </form>
        <Grants key={person.id + data.grants.length} data={data} busy={busy} save={change} person={person} today={today}/>
      </div>}
      <Locations data={data} busy={busy} save={change}/>
      <form className="panel wide export" onSubmit={download}>
        <div><h2>Export points</h2><small>One row per recognition. Both dates included, in UTC.</small></div>
        <label>From<input required type="date" name="from" defaultValue={today.slice(0, 8) + '01'}/></label>
        <label>Through<input required type="date" name="to" defaultValue={today}/></label>
        <button className="primary" aria-disabled={busy}><Download size={17}/> Download CSV</button>
      </form>
    </div>}
  </section>;
}

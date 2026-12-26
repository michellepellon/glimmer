import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Cake, CalendarDays, ChevronDown, Coins, HandHeart, LayoutList, PartyPopper, Plus, Settings, Star } from 'lucide-react';
import mark from '../../brand/glimmer-icon.svg';
import logo from '../../brand/glimmer.svg';
import type { Dashboard, Entry } from '../shared/model.js';
import { initialize, request } from './api.js';
import { Admin } from './admin.js';
import { celebrationLabel } from './celebration.js';
import { avatar } from './teammates.js';
import { Composer } from './composer.js';
import './styles.css';
import './composer.css';

const tabs = { Recognition: LayoutList, 'My Recognition': HandHeart, Admin: Settings };
type Page = keyof typeof tabs;
const number = (n: number) => n.toLocaleString('en-US');
const remaining = (d: Dashboard) => Math.max(0, d.allowance - d.given);
const shortDate = (date: string) => new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function when(date: string) {
  const mins = Math.floor((Date.now() - Date.parse(date)) / 60000);
  return mins < 1 ? 'Just now' : mins < 60 ? mins + ' min ago' : mins < 1440 ? Math.floor(mins / 60) + 'h ago' : shortDate(date);
}

function Posts({ data, entries, empty }: { data: Dashboard; entries: Entry[]; empty: string }) {
  const people = new Map(data.people.map(p => [p.id, p.name]));
  if (!entries.length) return <p className="panel muted">{empty}</p>;
  return entries.map(post => {
    const sender = people.get(post.sender) ?? 'Former employee';
    const recipient = people.get(post.recipient) ?? 'Former employee';
    return <article className="panel post" key={post.id}>
      <div className="flex items-start gap-3">
        {avatar(sender)}
        <div className="grow">
          <strong>{sender}</strong> <span className="muted">recognized</span> <strong>{recipient}</strong>
          <time dateTime={post.createdAt} title={new Date(post.createdAt).toLocaleString()}>{when(post.createdAt)}</time>
        </div>
        {post.points > 0 && <span className="points"><Coins size={15}/>+{number(post.points)} pts</span>}
      </div>
      <div className="post-body">
        <p>{post.message}</p>
        <span className="tag"><Star size={13}/>{post.value}</span>
      </div>
    </article>;
  });
}

function Balance({ data, open }: { data: Dashboard; open?: () => void }) {
  const left = remaining(data);
  return <section className="panel balance">
    <div className="between">
      <span className="flex gap-2 items-center"><Coins size={19}/> Points received</span>
      {open && <button aria-label="View My Recognition" onClick={open}><ArrowRight size={20}/></button>}
    </div>
    <div className="total">{number(data.received)} <span>all time</span></div>
    <div className="meter"><div style={{ width: 100 * left / (data.allowance || 1) + '%' }}/></div>
    <div className="between text-sm"><span>Available to give this month</span><b>{number(left)} / {number(data.allowance)}</b></div>
  </section>;
}

function Milestones({ data }: { data: Dashboard }) {
  const [all, expand] = useState(false);
  const { milestones, today, companyName } = data;
  const count = Math.max(4, milestones.filter(m => m.date === today).length);
  return <section className="panel events">
    <h2 className="flex gap-2 items-center"><CalendarDays size={20}/> Team celebrations</h2>
    {!milestones.length && <p className="muted mt-4">No upcoming celebrations.</p>}
    {milestones.slice(0, all ? undefined : count).map(e =>
      <div className="event" key={e.id + ':' + e.years}>
        <span className={e.years ? 'tone2' : 'tone3'}>{e.years ? <PartyPopper/> : <Cake/>}</span>
        <div className="grow"><strong>{e.name}</strong>
          <small>{celebrationLabel(e.years, companyName)}</small>
        </div>
        <small>{e.date === today ? 'Today' : shortDate(e.date)}</small>
      </div>)}
    {milestones.length > count && <button className="link" onClick={() => expand(!all)}>{all ? 'Show less' : 'View all celebrations'}</button>}
  </section>;
}

function App() {
  const [page, setPage] = useState<Page>('Recognition');
  const [demo, setDemo] = useState(false);
  const [data, setData] = useState<Dashboard>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [compose, show] = useState(false);
  const [value, filter] = useState('');
  const [direction, setDirection] = useState('Received');
  async function refresh() {
    try {
      const next = await request<Dashboard>('/dashboard');
      setData(next);
      setError('');
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => {
    initialize().then(mode => { setDemo(mode); return refresh(); })
      .catch(() => setError('Open the app in Microsoft Teams or check the server connection.'));
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => setNotice(''), [page]);
  if (!data) return <main className="panel m-8 text-center">{error || 'Opening Glimmer…'}
    {error && <button className="link ml-3" onClick={() => location.reload()}>Retry</button>}</main>;

  const visible = (Object.keys(tabs) as Page[]).filter(p => p !== 'Admin' || data.me.admin);
  const options = new Set([...data.values, ...data.feed.map(e => e.value)]);
  return <>
    <header><div className="shell topbar">
      <button className="brand" onClick={() => setPage('Recognition')}><img src={logo} alt="Glimmer"/></button>
      <nav>{visible.map(p => {
        const Icon = tabs[p];
        return <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => setPage(p)}><Icon size={18}/>{p}</button>;
      })}</nav>
      <div className="profile">{demo && <small>Demo</small>}{avatar(data.me.name)}<strong>{data.me.name}</strong></div>
    </div></header>
    <main className="shell">
      {error && <p role="alert">{error}</p>}
      <div role="status">{notice}</div>
      {page === 'Recognition' && <div className="layout">
        <section>
          <div className="hero">
            <h1>Who made a difference?</h1>
            <button className="primary" onClick={() => { setNotice(''); show(true); }}><Plus size={18}/>Recognize a teammate</button>
            <img src={mark} alt=""/>
          </div>
          <div className="between toolbar"><h2>Recent recognition</h2>
            <div className="filter"><select aria-label="Filter by company value" value={value} onChange={e => filter(e.target.value)}>
              <option value="">All company values</option>
              {Array.from(options).map(v => <option key={v}>{v}</option>)}
            </select><ChevronDown size={15}/></div>
          </div>
          <Posts data={data} entries={data.feed.filter(p => !value || p.value === value)} empty={value ? 'No recent recognition for this value.' : 'Be the first to recognize a teammate.'}/>
        </section>
        <aside><Balance data={data} open={() => setPage('My Recognition')}/><Milestones data={data}/></aside>
      </div>}
      {page === 'My Recognition' && <div className="layout">
        <section><h1>My Recognition</h1>
          <div className="flex gap-2 my-5">{['Received', 'Given'].map(d =>
            <button key={d} aria-pressed={direction === d} className={direction === d ? 'primary' : 'secondary'} onClick={() => setDirection(d)}>{d}</button>)}</div>
          <Posts data={data} entries={data.history.filter(p => (direction === 'Received' ? p.recipient : p.sender) === data.me.id)} empty="No recognition here yet."/>
        </section>
        <aside><Balance data={data}/><div className="panel"><HandHeart/><h2 className="my-2">Giving points</h2>
          <p className="muted">Your giving allowance resets on the first of every month at midnight UTC. You can always thank someone without giving points.</p>
        </div></aside>
      </div>}
      {page === 'Admin' && data.me.admin && <Admin demo={demo} today={data.today} refresh={refresh}/>}
    </main>
    {compose && <Composer data={data} available={remaining(data)} close={() => show(false)} sent={() => { show(false); setNotice('Recognition sent.'); filter(''); void refresh(); }}/>}
  </>;
}

createRoot(document.getElementById('root')!).render(<App/>);

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, Coins, Compass, Eye, Heart, Lightbulb, Send, Star, Users, X } from 'lucide-react';
import mark from '../../brand/glimmer-icon.svg';
import type { Dashboard } from '../shared/model.js';
import { request } from './api.js';
import { TeammatePicker } from './teammates.js';
import { RecognitionMessage } from './recognition-message.js';
import { parsePoints } from './points.js';

const icons = new Map([
  ['teamwork', Users], ['ownership', Compass], ['customer care', Heart], ['curiosity', Lightbulb],
]);
const number = (n: number) => n.toLocaleString('en-US');

type PointsProps = {
  available: number;
  amount: string | null;
  onChange: (amount: string | null) => void;
};

function Points({ available, amount, onChange }: PointsProps) {
  const section = useRef<HTMLDivElement>(null);
  const expanded = amount !== null;
  const points = parsePoints(amount, available);
  const left = available - (points ?? 0);

  useEffect(() => {
    if (expanded) section.current?.scrollIntoView({ block: 'nearest' });
  }, [expanded]);

  return <div ref={section} className="composer-points">
    <button className="disclosure" type="button" aria-expanded={expanded}
      disabled={!available && !expanded} onClick={() => onChange(expanded ? null : '')}>
      <span><Coins size={17}/>{expanded ? 'Remove points' : 'Add points'}{!expanded && <small>(optional)</small>}</span>
      <span className="remaining">{number(available)} available <ChevronDown size={16}/></span>
    </button>
    {expanded && <>
      <div className="amounts">
        {[5, 10, 25, 50].map(p => <button key={p} type="button" disabled={p > available}
          aria-pressed={points === p} onClick={() => onChange(String(p))}>+{p}</button>)}
        <input name="points" aria-label="Custom points" inputMode="numeric" placeholder="Custom"
          value={amount} onChange={e => onChange(e.target.value)}
          aria-invalid={points === null} aria-describedby="points-hint"/>
      </div>
      {points === null
        ? <p id="points-hint" role="alert">Enter a whole number from 0 to {number(available)}.</p>
        : <small id="points-hint" aria-live="polite">{number(left)} {left === 1 ? 'point' : 'points'} left to give this month</small>}
    </>}
  </div>;
}

type ComposerProps = {
  data: Dashboard;
  available: number;
  close: () => void;
  sent: () => void;
};

export function Composer({ data, available, close, sent }: ComposerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const note = useRef<HTMLTextAreaElement>(null);
  const [id] = useState(() => crypto.randomUUID());
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState('');
  const [value, setValue] = useState('');
  const [amount, setAmount] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The directory, values and balance may refresh while a draft is open.
  const person = useMemo(() => chosen && chosen !== data.me.id
    ? data.people.find(p => p.id === chosen) : undefined, [chosen, data.people, data.me.id]);
  const validValue = data.values.includes(value);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    if (!matchMedia('(pointer: coarse)').matches) {
      modal.querySelector<HTMLInputElement>('[role=combobox]')?.focus({ preventScroll: true });
    }
    return () => modal.close();
  }, []);

  function selectPerson(id: string) {
    setChosen(id);
    if (id) note.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const points = parsePoints(amount, available);
    if (!person || !message.trim() || !validValue || points === null) {
      setTried(true);
      const form = event.currentTarget;
      requestAnimationFrame(() => {
        const field = form.querySelector<HTMLElement>('[aria-invalid=true]');
        field?.focus();
        field?.scrollIntoView({ block: 'nearest' });
      });
      return;
    }
    // The fields become inert while sending. Keep focus in the dialog.
    (event.nativeEvent as SubmitEvent).submitter?.focus();
    setBusy(true);
    try {
      await request('/applause', 'POST', { id, recipient: person.id, message: message.trim(), value, points });
      sent();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return <dialog className="composer" ref={dialog} aria-labelledby="recognize-title"
    aria-describedby="recognize-visibility" onCancel={e => busy ? e.preventDefault() : close()}>
    <header>
      <img src={mark} alt=""/>
      <div>
        <h2 id="recognize-title">Recognize a teammate</h2>
        <p id="recognize-visibility"><Eye size={15}/>Visible to everyone {data.companyName
          ? 'at ' + data.companyName : 'in your organization'}</p>
      </div>
      <button type="button" className="close" aria-label="Close" disabled={busy} onClick={close}><X size={21}/></button>
    </header>
    <form onSubmit={submit} noValidate>
      <div className="composer-fields" inert={busy}>
        <TeammatePicker people={data.people} self={data.me.id} chosen={chosen}
          onSelect={selectPerson} invalid={tried && !person}/>
        <RecognitionMessage ref={note} firstName={person?.name.trim().split(/\s+/)[0]}
          message={message} onChange={setMessage} invalid={tried && !message.trim()}/>
        <fieldset>
          <legend>Which value did they show?</legend>
          <div className="value-options">
            {data.values.map(v => {
              const Icon = v === value ? Check : icons.get(v.toLowerCase()) ?? Star;
              return <label key={v} className="value-chip">
                <input type="radio" name="value" className="sr-only" required value={v}
                  checked={v === value} onChange={() => setValue(v)} aria-invalid={tried && !validValue}
                  aria-describedby={tried && !validValue ? 'value-error' : undefined}/>
                <Icon size={16}/>{v}
              </label>;
            })}
          </div>
          {tried && !validValue && <p id="value-error" role="alert">Choose one company value.</p>}
        </fieldset>
        <Points available={available} amount={amount} onChange={setAmount}/>
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        <button className="primary" type="submit" aria-disabled={busy}>
          <Send size={17}/>{busy ? 'Sending recognition…' : 'Send recognition'}
        </button>
      </footer>
    </form>
  </dialog>;
}

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { Person } from '../shared/model.js';

export function avatar(name: string) {
  const initials = name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('');
  return <span className={'avatar tone' + name.charCodeAt(0) % 5} aria-hidden>{initials}</span>;
}

const batch = 24;
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// Prepare search keys once per directory refresh, not once per keystroke.
export function indexTeammates(people: Person[], self: string) {
  const counts = new Map<string, number>();
  const teammates = people.filter(p => p.id !== self).map(p => {
    const key = normalize(p.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return { ...p, key };
  });
  return teammates.map(p => {
    const suffix = counts.get(p.key) === 1 ? '' : ' · ' + p.id.slice(-6);
    return { ...p, label: p.name + suffix, key: p.key + suffix.toLowerCase() };
  });
}

export function searchTeammates(people: ReturnType<typeof indexTeammates>, query: string) {
  const text = normalize(query);
  if (!text) return people;
  const words = text.split(/\s+/);
  return people.filter(p => words.every(word => p.key.includes(word)));
}

type PickerProps = {
  people: Person[];
  self: string;
  chosen: string;
  onSelect: (id: string) => void;
  invalid: boolean;
};

export function TeammatePicker({ people, self, chosen, onSelect, invalid }: PickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [limit, setLimit] = useState(batch);
  const directory = useMemo(() => indexTeammates(people, self), [people, self]);
  const matches = useMemo(() => searchTeammates(directory, query), [directory, query]);
  const selected = useMemo(() => chosen ? directory.find(p => p.id === chosen) : undefined,
    [directory, chosen]);

  useLayoutEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function search(text: string) {
    if (chosen) onSelect('');
    setQuery(text);
    setActive(text.trim() ? 0 : -1);
    setLimit(batch);
    setOpen(true);
    if (list.current) list.current.scrollTop = 0;
  }

  function choose(person: Person) {
    onSelect(person.id);
    setQuery('');
    setOpen(false);
    setActive(-1);
    setLimit(batch);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const next = active + (event.key === 'ArrowDown' ? 1 : -1);
      setActive(Math.min(matches.length - 1, Math.max(0, next)));
      if (next >= limit) setLimit(limit + batch);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (matches[active]) choose(matches[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return <div className="teammate">
    <label htmlFor={id}>Who are you recognizing?</label>
    <div className="teammate-input">
      {selected ? avatar(selected.name) : <Search size={18} aria-hidden/>}
      <input id={id} ref={input} role="combobox" required autoComplete="off" spellCheck={false}
        placeholder="Search by first or last name"
        aria-invalid={invalid} aria-describedby={invalid ? id + '-error' : undefined}
        value={selected?.label ?? query} aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? id + '-list' : undefined}
        aria-activedescendant={open && matches[active] ? id + '-' + active : undefined}
        onChange={e => search(e.target.value)} onKeyDown={onKeyDown}
        onFocus={e => { if (selected) e.currentTarget.select(); }} onBlur={() => setOpen(false)}
        onClick={e => { setOpen(true); if (selected) e.currentTarget.select(); }}/>
      {selected || query ? <button type="button" aria-label="Clear teammate"
        onMouseDown={e => e.preventDefault()} onClick={() => { search(''); input.current?.focus(); }}>
        <X size={17}/>
      </button> : <ChevronDown size={17} aria-hidden/>}
    </div>
    {invalid && <p id={id + '-error'} role="alert">Choose a teammate from the list.</p>}
    <span className="sr-only" aria-live="polite">{open && (matches.length === 1
      ? '1 teammate found' : matches.length + ' teammates found')}</span>
    {open && <div className="teammate-popup" onMouseDown={e => e.preventDefault()}>
      <ul id={id + '-list'} ref={list} role="listbox" aria-label="Teammates"
        onScroll={({ currentTarget: el }) => {
          if (limit < matches.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 60)
            setLimit(limit + batch);
        }}>
        {matches.slice(0, limit).map((person, index) =>
          <li key={person.id} id={id + '-' + index} role="option" aria-selected={person.id === chosen}
            aria-posinset={index + 1} aria-setsize={matches.length} className={index === active ? 'active' : ''}
            onMouseMove={() => setActive(index)} onClick={() => choose(person)}>
            {avatar(person.name)}<span>{person.label}</span>{person.id === chosen && <Check size={17}/>}
          </li>)}
      </ul>
      {!matches.length && <p>{directory.length ? 'No matches. Try another name.' : 'No teammates available.'}</p>}
    </div>}
  </div>;
}

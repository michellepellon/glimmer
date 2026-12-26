import { useState, type Ref } from 'react';
import { writingLevel } from './writing-tips.js';

const hints = [
  '',
  'What’s one specific thing they did?',
  'Who did it help, and how?',
  'You shared what they did and why it mattered.',
];
const preference = 'glimmer.hideWritingTips';

type MessageProps = {
  ref: Ref<HTMLTextAreaElement>;
  firstName?: string;
  message: string;
  onChange: (text: string) => void;
  invalid: boolean;
};

export function RecognitionMessage({ ref, firstName, message, onChange, invalid }: MessageProps) {
  const [visible, setVisible] = useState(() => {
    try { return localStorage.getItem(preference) !== 'true'; }
    catch { return true; }
  });
  const level = visible ? writingLevel(message) : 0;

  function toggleTips() {
    setVisible(!visible);
    try { localStorage.setItem(preference, String(visible)); }
    catch { /* The toggle still works when browser storage is unavailable. */ }
  }

  return <div>
    <div className="between">
      <label htmlFor="message">{firstName ? 'How did ' + firstName + ' make a difference?' : 'What made a difference?'}</label>
      {message.length > 400 && <small>{message.length}/500</small>}
    </div>
    <textarea ref={ref} id="message" name="message" required maxLength={500}
      placeholder="Thanks for walking me through my first handoff. I felt ready to handle the next one."
      value={message} onChange={e => onChange(e.target.value)} aria-invalid={invalid}
      aria-describedby={invalid ? 'message-error' : level ? 'writing-hint' : undefined}/>
    {invalid && <p role="alert" id="message-error">Add a short message.</p>}
    {message.trim() && <div className="writing-tips">
      {visible && <>
        <span className="tip-meter" role="meter" aria-label="Recognition detail"
          aria-valuenow={level} aria-valuemin={0} aria-valuemax={3} data-level={level}>
          {[1, 2, 3].map(step => <span key={step} className={level >= step ? 'filled' : ''}/>)}
        </span>
        <span id="writing-hint" aria-live="polite">{hints[level]}</span>
      </>}
      <button type="button" aria-expanded={visible} onClick={toggleTips}>
        {visible ? 'Hide tips' : 'Show writing tips'}
      </button>
    </div>}
  </div>;
}

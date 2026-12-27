'use client';

import { useId } from 'react';

/**
 * What we ask before the first message to somebody who never wrote. Asked in the new chat window and in a chat in which
 * they have not written yet. Apart from the window, which loads a large list of countries.
 */

export type FirstPurpose = 'ASKED_US' | 'FIRST_MESSAGE';

const ANSWERS: { value: FirstPurpose; title: string; text: string }[] = [
  { value: 'ASKED_US', title: 'Yes, they asked us to', text: 'The message says so. Choose this only if it is true.' },
  {
    value: 'FIRST_MESSAGE',
    title: 'No, or I am not sure',
    text: 'The message says who you are and what it is about. It costs more, as advertising.',
  },
];

interface AskedProps {
  /** Their first name. Null when it is not known. */
  who: string | null;
  /** 'OTHER' and null: neither of the two is chosen. */
  answer: FirstPurpose | 'OTHER' | null;
  /** They pressed Send without an answer. */
  isMissing: boolean;
  onAnswer: (answer: FirstPurpose) => void;
  /** What follows from the answer. */
  children?: React.ReactNode;
}

/** "Did Hannah ask you to write here?" It decides which message fits. The keyboard gets to it by `data-field="how"`. */
export function AskedQuestion({ who, answer, isMissing, onAnswer, children }: AskedProps): JSX.Element {
  const id = useId();
  const isChosen = ANSWERS.some((a) => a.value === answer);
  return (
    <fieldset>
      <legend>
        Did <span dir="auto">{who ?? 'they'}</span> ask you to write here?
      </legend>
      <div className="how">
        {ANSWERS.map(({ value, title, text }, i) => (
          <label key={value}>
            <input
              type="radio"
              name={id}
              data-field={(isChosen ? answer === value : i === 0) ? 'how' : undefined}
              checked={answer === value}
              aria-describedby={`${id}-${value}`}
              onChange={() => onAnswer(value)}
            />
            <span>
              <b>{title}</b>
              <span id={`${id}-${value}`} className="soft">
                {text}
              </span>
            </span>
          </label>
        ))}
      </div>
      {isMissing && (
        <p className="help" data-bad role="status">
          Answer this first.
        </p>
      )}
      {children}
    </fieldset>
  );
}

interface AgreedProps {
  company: string;
  /** Nobody else is in the workspace, so a name says nothing. */
  isAlone: boolean;
  /** They asked us to write, so no example is needed. */
  hasAsked: boolean;
  checked: boolean;
  /** They pressed Send without the tick. */
  isMissing: boolean;
  onChange: (checked: boolean) => void;
}

/** Nobody is written to before somebody says this. The server refuses without it. The keyboard gets to it by `data-field="agreed"`. */
export function AgreedBox({ company, isAlone, hasAsked, checked, isMissing, onChange }: AgreedProps): JSX.Element {
  const id = useId();
  return (
    <label className="agree" data-bad={isMissing || undefined}>
      <input type="checkbox" data-field="agreed" checked={checked} aria-describedby={id} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <b>They agreed to get WhatsApp messages from {company}</b>
        <span id={id}>
          {!hasAsked && <span>For example on a form or at a fair, even if they did not ask for this message.</span>}
          <span>
            {isMissing
              ? 'Tick this only if it is true. Without it you can’t write first.'
              : `WhatsApp requires this. We note ${isAlone ? '' : 'your name and '}the time.`}
          </span>
        </span>
      </span>
    </label>
  );
}

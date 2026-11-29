import { useState, type ReactNode } from 'react';

// Step sub-section dropdown (cg-accordion): bordered card, icon + title + description in the head, an
// optional amber count pill, and a ▸ arrow that rotates open. Native
// <details> keeps it keyboard- and screen-reader-friendly for free.
export function Accordion({ title, desc, summary, icon, count, defaultOpen, defer, children }: {
  title: string;
  desc?: string;
  // The Setup page's one-line state ("TorBox · TMDB key added"): each part is
  // its own text node so the setup copy map can translate it.
  summary?: string[];
  icon?: string;
  count?: string;
  defaultOpen?: boolean;
  // Mount the body only after the section is opened once (then keep it), so a
  // closed section's bundle and work never load with the page. State typed
  // after opening survives closing it again.
  defer?: boolean;
  children: ReactNode;
}) {
  const [opened, setOpened] = useState(defaultOpen === true);
  const showBody = !defer || opened;
  return (
    <details
      className="cg-accordion"
      open={defaultOpen ? true : undefined}
      onToggle={(event) => { if ((event.currentTarget as HTMLDetailsElement).open) setOpened(true); }}
    >
      <summary className="cg-accordion-head">
        {icon && <span className="cg-section-icon" aria-hidden="true">{icon}</span>}
        <div>
          <strong>{title}</strong>
          {summary && summary.length > 0
            ? <small className="cg-accordion-summary">{summary.map((part, index) => <span key={index}>{part}</span>)}</small>
            : desc && <small>{desc}</small>}
        </div>
        {count && <span className="cg-accordion-count">{count}</span>}
      </summary>
      <div className="cg-accordion-body">{showBody ? children : null}</div>
    </details>
  );
}

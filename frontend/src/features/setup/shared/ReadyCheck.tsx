// The one "you are ready" tick used by every tier's finish screen. Quick Look
// had the animated version (pop + drawn stroke); Settle In and Move In showed a
// static mark, so the same check is rendered here for all three.
export function ReadyCheck({ small = false }: { small?: boolean }) {
  return (
    <span className={`mr-check${small ? ' is-sm' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5 10 17.5 19 7" />
      </svg>
    </span>
  );
}

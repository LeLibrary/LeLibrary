import { setupCopy } from '@/features/setup/shared/setup-copy';

// How long extra sources get to answer, per setup. Balanced (absent) is the
// operator default; the choice only ever shortens the server budget.
export const TIMEOUT_PRESETS = [
  { id: 'fast', ms: 3000 as number | undefined },
  { id: 'balanced', ms: undefined },
  { id: 'thorough', ms: 10000 as number | undefined },
] as const;

function presetLabel(id: string): string {
  if (id === 'fast') return setupCopy('Fast 3s', 'Fast 3s');
  if (id === 'thorough') return setupCopy('Thorough 10s', 'Thorough 10s');
  return setupCopy('Balanced', 'Balanced');
}

export function TimeoutPresetSection({ value, onChange, earlyReturnOnOwned = false, onEarlyReturnOnOwned }: {
  value: number | undefined;
  onChange: (next: number | undefined) => void;
  earlyReturnOnOwned?: boolean;
  onEarlyReturnOnOwned?: (next: boolean) => void;
}) {
  return (
    <>
      <div className="custom-addon-add">
        <div>
          <strong>{setupCopy('Search time limit', 'Search time limit')}</strong>
          <small>{setupCopy(
            'Extra sources get this long to answer before the list shows what arrived. Your owned copy always shows first.',
            'Extra sources get this long to answer before the list shows what arrived. Your owned copy always shows first.',
          )}</small>
        </div>
        <span className="custom-addon-row" role="group" aria-label={setupCopy('Search time limit', 'Search time limit')}>
          {TIMEOUT_PRESETS.map((preset) => {
            const on = (value ?? 6000) === (preset.ms ?? 6000);
            return (
              <button
                key={preset.id} type="button" className={`stream-addon-toggle${on ? ' enabled' : ''}`} aria-pressed={on}
                onClick={() => onChange(preset.ms)}
              >
                {presetLabel(preset.id)}
              </button>
            );
          })}
        </span>
      </div>
      {onEarlyReturnOnOwned && (
        <label className="custom-addon-add timeout-early-return">
          <span className="timeout-early-return-row">
            <input
              type="checkbox" checked={earlyReturnOnOwned}
              onChange={(event) => onEarlyReturnOnOwned(event.target.checked)}
            />
            <span>
              <strong>{setupCopy('Return as soon as your cloud copy is ready', 'Return as soon as your cloud copy is ready')}</strong>
              <small>{setupCopy(
                'Built for autoplay. The list goes out the moment your owned copy is found, with only the extra sources that answered by then, so you may see fewer of them. Slow sites can never delay your cloud copy.',
                'Built for autoplay. The list goes out the moment your owned copy is found, with only the extra sources that answered by then, so you may see fewer of them. Slow sites can never delay your cloud copy.',
              )}</small>
            </span>
          </span>
        </label>
      )}
    </>
  );
}

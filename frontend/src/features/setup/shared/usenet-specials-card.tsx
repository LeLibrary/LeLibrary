import { Accordion } from '@/features/setup/shared/Accordion';
import { nuvioUsenetSpecials } from '@/features/setup/shared/collection-doc';
import { setupCopy } from '@/features/setup/shared/setup-copy';

// The Specials collection only exists on Move In, because only Move In builds
// and pushes Nuvio collections. Quick Look and Settle In show what the mode
// includes and point to the tier that can actually add it to Nuvio.
const SPECIALS_FOLDERS = nuvioUsenetSpecials('').folders.map((folder) => folder.title);

export function UsenetSpecialsCard({ tier, edit = false }: { tier: 'quick' | 'partial'; edit?: boolean }) {
  const why = edit
    ? setupCopy(
      'This setup was created without Move In, so it has no Specials collection. Collections are chosen when a setup is created; create a Move In setup to get them.',
      'This setup was created without Move In, so it has no Specials collection. Collections are chosen when a setup is created; create a Move In setup to get them.',
    )
    : tier === 'quick'
      ? setupCopy(
        'Quick Look does not publish collections. Open Move In to build the Specials collection and push it to Nuvio.',
        'Quick Look does not publish collections. Open Move In to build the Specials collection and push it to Nuvio.',
      )
      : setupCopy(
        'Settle In does not publish collections. Open Move In to build the Specials collection and push it to Nuvio.',
        'Settle In does not publish collections. Open Move In to build the Specials collection and push it to Nuvio.',
      );
  return (
    <Accordion
      title={setupCopy('LeLibrary Specials', 'LeLibrary Specials')}
      icon="✨"
      summary={[
        edit
          ? setupCopy('Not in this setup', 'Not in this setup')
          : setupCopy('7 folders, built in Move In', '7 folders, built in Move In'),
      ]}
      defaultOpen
    >
      <p className="setup-hint">
        {setupCopy(
          'This mode includes the LeLibrary Specials collection: New Releases, Top Rated, Genres, By Decade, World Cinema, Family Friendly and Favourites.',
          'This mode includes the LeLibrary Specials collection: New Releases, Top Rated, Genres, By Decade, World Cinema, Family Friendly and Favourites.',
        )}
      </p>
      <div className="usenet-specials-folders">
        {SPECIALS_FOLDERS.map((folder) => <span key={folder}>{folder}</span>)}
      </div>
      <p className="setup-hint">{why}</p>
      {!edit && (
        <a className="setup-secondary usenet-specials-open" href="/configure/full">
          {setupCopy('Open Move In', 'Open Move In')}
        </a>
      )}
    </Accordion>
  );
}

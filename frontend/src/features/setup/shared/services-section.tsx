import { useEffect, useState, type CSSProperties } from 'react';
import { apiClient } from '@/api/client';
import { KeyInput } from '@/features/setup/shared/sections';
import { Modal } from '@/features/setup/shared/Modal';
import { setupCopy } from '@/features/setup/shared/setup-copy';
import { checkWebdav, webdavErrorMessage } from '@/features/setup/shared/webdav-card';
import { checkDavService, davServiceFields, davServiceFieldsFor, davServiceRemoval, type DavServiceKind, type FieldSet } from '@/features/setup/shared/dav-service-card';
import { NUVIO_USENET_MIN_VERSION, type SetupKeysDraft } from '@/features/setup/shared/config-contract';

// The Services section: one tile per service, a modal for its details.
// Clicking a tile opens the form; a configured service shows "Added" (new
// value in this draft) or "Saved" (held by the server) and its form opens with
// what is known, with an explicit eye for secrets. Removing a service clears
// its stored fields on Save (the page stages it) or immediately on a create
// page, where nothing is stored yet.

type KeyFieldDef = {
  field: keyof SetupKeysDraft;
  label: string;
  hint: string;
  verifyEndpoint?: string;
  docsUrl?: string;
  placeholder?: string;
};

type ServiceKind = 'debrid' | 'usenet' | 'both' | 'library' | 'streams';
type ServiceDef = {
  id: string;
  name: string;
  blurb: string;
  kind: ServiceKind;
  logo: string;
  brand: string;
  key?: KeyFieldDef;
  dav?: DavServiceKind;
  webdav?: boolean;
  // Signup link. Kept apart from the key page: "Get key" goes to the field a
  // person needs, "Create an account" is the referral.
  referral?: string;
  // A source mode rather than a credential: Nuvio's built-in Usenet.
  sourceMode?: 'nuvio-usenet';
};

const SERVICES: ServiceDef[] = [
  { id: 'torbox', name: 'TorBox', blurb: 'Torrents and Usenet', kind: 'both', logo: '/provider-logos/torbox.png', brand: '48, 164, 144', key: { field: 'torboxApiKey', label: 'TorBox API key', hint: 'From your TorBox settings page.', verifyEndpoint: '/api/verify/torbox', docsUrl: 'https://torbox.app/settings', placeholder: 'tb-xxxxxxxxxxxxxxxxxxxxxxxx' }, referral: 'https://torbox.app/subscription?referral=686a47bf-27ca-4587-b465-119de1ab639e' },
  { id: 'realdebrid', name: 'Real-Debrid', blurb: 'Torrents', kind: 'debrid', logo: '/provider-logos/realdebrid.svg', brand: '159, 211, 238', key: { field: 'rdApiKey', label: 'Real-Debrid API key', hint: 'From your Real-Debrid account page.', verifyEndpoint: '/api/verify/realdebrid', docsUrl: 'https://real-debrid.com/apitoken', placeholder: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' } },
  { id: 'alldebrid', name: 'AllDebrid', blurb: 'Torrents', kind: 'debrid', logo: '/provider-logos/alldebrid.png', brand: '224, 86, 138', key: { field: 'adApiKey', label: 'AllDebrid API key', hint: 'From your AllDebrid account.', verifyEndpoint: '/api/verify/alldebrid', docsUrl: 'https://alldebrid.com/apikeys', placeholder: 'Your AllDebrid API key' } },
  { id: 'premiumize', name: 'Premiumize', blurb: 'Torrents and Usenet', kind: 'both', logo: '/provider-logos/premiumize.svg', brand: '238, 90, 61', key: { field: 'pmApiKey', label: 'Premiumize API key', hint: 'From your Premiumize account page.', verifyEndpoint: '/api/verify/premiumize', docsUrl: 'https://www.premiumize.me/account', placeholder: 'Your Premiumize API key' } },
  { id: 'debridlink', name: 'Debrid-Link', blurb: 'Torrents and links', kind: 'debrid', logo: '/provider-logos/debridlink.svg', brand: '0, 80, 109', key: { field: 'dlApiKey', label: 'Debrid-Link API key', hint: 'From your Debrid-Link account: open debrid-link.com/webapp/apikey and copy your private API key.', verifyEndpoint: '/api/verify/debridlink', docsUrl: 'https://debrid-link.com/webapp/apikey', placeholder: 'Your Debrid-Link API key' }, referral: 'https://debrid-link.com/id/bQvFn' },
  { id: 'offcloud', name: 'Offcloud', blurb: 'Torrents and hosters', kind: 'debrid', logo: '/provider-logos/offcloud.svg', brand: '0, 154, 255', key: { field: 'ocApiKey', label: 'Offcloud API key', hint: 'From your Offcloud account settings.', verifyEndpoint: '/api/verify/offcloud', docsUrl: 'https://offcloud.com/#/account', placeholder: 'Your Offcloud API key' } },
  { id: 'altmount', name: 'AltMount', blurb: 'Usenet streaming server', kind: 'usenet', logo: '/provider-logos/altmount.png', brand: '110, 231, 183', dav: 'altmount' },
  { id: 'nzbdav', name: 'NZBDav', blurb: 'Usenet streaming server', kind: 'usenet', logo: '/provider-logos/nzbdav.svg', brand: '251, 191, 36', dav: 'nzbdav' },
  { id: 'stremthru', name: 'StremThru Newz', blurb: 'Usenet streaming server', kind: 'usenet', logo: '/provider-logos/stremthru-newz.png', brand: '167, 139, 250', dav: 'stremthru' },
  { id: 'webdav', name: 'WebDAV', blurb: 'Your own NAS or rclone share', kind: 'library', logo: '/provider-logos/webdav.svg', brand: '148, 163, 184', webdav: true },
  { id: 'nuvio-usenet', name: 'Nuvio Builtin Usenet', blurb: 'Catalogues and metadata only', kind: 'streams', logo: '/nuvio.png', brand: '139, 92, 246', sourceMode: 'nuvio-usenet' },
];

const KIND_LABEL: Record<ServiceKind, string> = {
  debrid: 'Debrid',
  usenet: 'Usenet',
  both: 'Debrid + Usenet',
  library: 'Library',
  streams: 'Streams',
};

// Brand tint for a service: the tile, the modal header and the key focus ring
// use the same sampled colour as its logo.
function brandStyle(brand: string): CSSProperties {
  const rgb = brand.split(',').map((part) => Number(part.trim()));
  const [red = 0, green = 0, blue = 0] = rgb;
  const lum = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  // The sheet is dark: a deep logo blue (Debrid-Link) disappears as text, so
  // lift dark brands toward white for accents while the soft tint stays low.
  const ink = lum < 0.42 ? rgb.map((channel) => Math.round(channel + (255 - channel) * 0.55)) : rgb;
  const inkRgb = ink.join(', ');
  return {
    '--service-brand': `rgb(${brand})`,
    '--service-brand-ink': `rgb(${inkRgb})`,
    '--service-brand-soft': `rgba(${inkRgb}, 0.14)`,
    '--service-brand-line': `rgba(${inkRgb}, 0.5)`,
  } as CSSProperties;
}

const WEBDAV_FIELDS = { url: 'webdavUrl', user: 'webdavUser', password: 'webdavPassword' } as const;

function serviceFields(def: ServiceDef): (keyof SetupKeysDraft)[] {
  if (def.sourceMode) return [];
  if (def.key) return [def.key.field];
  if (def.dav) return Object.values(davServiceFieldsFor(def.dav));
  if (def.webdav) return Object.values(WEBDAV_FIELDS);
  return [];
}

function serviceStatus(def: ServiceDef, keys: SetupKeysDraft, savedServices: readonly string[], nuvioUsenet = false): 'added' | 'saved' | 'off' {
  if (def.sourceMode) return nuvioUsenet ? 'added' : 'off';
  if (def.key) {
    if ((keys[def.key.field] ?? '').trim()) return 'added';
    return savedServices.includes(def.key.field) ? 'saved' : 'off';
  }
  // A WebDAV service is usable with its address and share login. The
  // SABnzbd API key is optional (it is for the tool's own stream search), so
  // it must not keep a working library looking unconfigured.
  const fields = serviceFields(def).filter((field) => field !== 'altmountApiKey' && field !== 'nzbdavApiKey');
  if (fields.length && fields.every((field) => String(keys[field] ?? '').trim())) return 'added';
  if (fields.length && fields.every((field) => savedServices.includes(field))) return 'saved';
  return 'off';
}

function DavForm({ def, keys, onChange, savedServices, onRemove, onRemoved, revealSaved }: {
  def: ServiceDef;
  keys: SetupKeysDraft;
  onChange: (next: SetupKeysDraft) => void;
  savedServices: readonly string[];
  onRemove?: ((field: keyof SetupKeysDraft) => void) | undefined;
  onRemoved?: (() => void) | undefined;
  revealSaved?: ((field: keyof SetupKeysDraft) => Promise<string | null>) | undefined;
}) {
  const isWebdav = def.webdav === true;
  const kind = def.dav;
  const names: FieldSet = isWebdav ? { ...WEBDAV_FIELDS } : davServiceFieldsFor(kind as DavServiceKind);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const value = (field: keyof SetupKeysDraft) => String(keys[field] ?? '');
  const has = (field: keyof SetupKeysDraft) => savedServices.includes(field) && !value(field);
  const set = (field: keyof SetupKeysDraft, next: string) => {
    setResult(null);
    onChange({ ...keys, [field]: next });
  };
  const revealProps = (field: keyof SetupKeysDraft) => ({
    ...(has(field) ? { saved: true } : {}),
    ...(revealSaved && has(field) ? { onReveal: () => revealSaved(field) } : {}),
  });
  const check = async () => {
    setChecking(true);
    if (isWebdav) {
      const reply = await checkWebdav({ webdavUrl: value(names.url), webdavUser: value(WEBDAV_FIELDS.user), webdavPassword: value(WEBDAV_FIELDS.password) }, (path, body) => apiClient.post(path, body));
      setResult(reply);
    } else {
      const values = davServiceFields(kind as DavServiceKind, keys);
      setResult(await checkDavService(kind as DavServiceKind, values, (path, body) => apiClient.post(path, body)));
    }
    setChecking(false);
  };
  const remove = () => {
    if (isWebdav) {
      const next = { ...keys };
      for (const field of Object.values(WEBDAV_FIELDS)) delete next[field];
      for (const field of Object.values(WEBDAV_FIELDS)) if (savedServices.includes(field)) onRemove?.(field);
      onChange(next);
    } else {
      const { next, clear } = davServiceRemoval(kind as DavServiceKind, keys, savedServices);
      for (const field of clear) onRemove?.(field as keyof SetupKeysDraft);
      onChange(next);
    }
    onRemoved?.();
  };
  return (
    <>
      <p className="setup-hint service-modal-note">{isWebdav
        ? setupCopy('Add a NAS, rclone, Nextcloud or Synology WebDAV share. Its videos are matched and shown like your debrid library.', 'Add a NAS, rclone, Nextcloud or Synology WebDAV share. Its videos are matched and shown like your debrid library.')
        : setupCopy('These files play through this LeLibrary server. Keep the tool on your network if you prefer; no public address is needed.', 'These files play through this LeLibrary server. Keep the tool on your network if you prefer; no public address is needed.')}</p>
      <label className="setup-field">
        <span>Server address</span>
        <input
          type="url" inputMode="url" autoComplete="off" spellCheck={false}
          data-field={String(names.url)}
          placeholder={has(names.url) ? 'Saved (hidden). Type a new address to change it.' : 'http://192.168.1.10:8080/'}
          value={value(names.url)} onChange={(e) => set(names.url, e.target.value)}
        />
      </label>
      {names.apiKey && (
        <KeyInput
          label={kind === 'altmount' ? setupCopy('AltMount API key', 'AltMount API key') : setupCopy('NZBDav API key', 'NZBDav API key')}
          hint={kind === 'altmount'
            ? setupCopy('Optional. Used for AltMount’s own stream search; the library works without it.', 'Optional. Used for AltMount’s own stream search; the library works without it.')
            : setupCopy('Optional. Used for NZBDav’s own stream search; the library works without it.', 'Optional. Used for NZBDav’s own stream search; the library works without it.')}
          value={value(names.apiKey)}
          onChange={(next) => set(names.apiKey as keyof SetupKeysDraft, next)}
          {...revealProps(names.apiKey)}
        />
      )}
      {names.auth && (
        <KeyInput
          label={setupCopy('StremThru auth token', 'StremThru auth token')}
          hint={setupCopy('The auth token from your StremThru setup.', 'The auth token from your StremThru setup.')}
          required
          value={value(names.auth)}
          onChange={(next) => set(names.auth as keyof SetupKeysDraft, next)}
          {...revealProps(names.auth)}
        />
      )}
      {names.user && (
        <label className="setup-field">
          <span>Username</span>
          <input
            type="text" autoComplete="off" spellCheck={false}
            data-field={String(names.user)}
            placeholder={has(names.user) ? 'Saved (hidden)' : ''}
            value={value(names.user)} onChange={(e) => set(names.user as keyof SetupKeysDraft, e.target.value)}
          />
        </label>
      )}
      {names.password && (
        <KeyInput
          label="Password"
          hint="" required
          value={value(names.password)}
          onChange={(next) => set(names.password as keyof SetupKeysDraft, next)}
          {...revealProps(names.password)}
        />
      )}
      <div className="webdav-check">
        <button type="button" className="setup-secondary" onClick={() => void check()} disabled={checking}>
          {checking ? 'Checking…' : 'Check connection'}
        </button>
        {result && <p className={result.ok ? 'setup-note is-ok' : 'setup-note is-error'} role="status">{result.message}</p>}
      </div>
      {confirming ? (
        <div className="service-modal-remove-confirm">
          <span>Remove this service from the setup?</span>
          <button type="button" className="setup-secondary is-danger" onClick={remove}>Remove</button>
          <button type="button" className="setup-secondary" onClick={() => setConfirming(false)}>Keep it</button>
        </div>
      ) : (serviceStatus(def, keys, savedServices) !== 'off') && (
        <button type="button" className="setup-secondary is-danger" onClick={() => setConfirming(true)}>Remove this service</button>
      )}
    </>
  );
}

function NuvioUsenetForm({ enabled, onChange }: { enabled: boolean; onChange: (next: boolean) => void }) {
  return (
    <>
      <p className="setup-hint service-modal-note">
        {setupCopy('Use Nuvio’s built-in Usenet source for this setup. LeLibrary provides the catalogues and metadata; Nuvio searches your indexers and streams from your NNTP providers on your device.', 'Use Nuvio’s built-in Usenet source for this setup. LeLibrary provides the catalogues and metadata; Nuvio searches your indexers and streams from your NNTP providers on your device.')}
      </p>
      <p className="setup-hint service-modal-note">
        {setupCopy('This switch is LeLibrary’s mode for this setup. It does not turn Usenet on or off in your Nuvio account.', 'This switch is LeLibrary’s mode for this setup. It does not turn Usenet on or off in your Nuvio account.')}
      </p>
      <div className="nuvio-usenet-version">
        <span>{setupCopy('Requires Nuvio version', 'Requires Nuvio version')}</span>
        <strong>{NUVIO_USENET_MIN_VERSION}{setupCopy(' or newer', ' or newer')}</strong>
      </div>
      <label className="switch-row">
        <span>
          <strong>{setupCopy('Use Nuvio Builtin Usenet', 'Use Nuvio Builtin Usenet')}</strong>
          <small>{setupCopy('No My Movies or My Shows. Discovery rows and Favourites only; Move In can save the Specials collection.', 'No My Movies or My Shows. Discovery rows and Favourites only; Move In can save the Specials collection.')}</small>
        </span>
        <input type="checkbox" checked={enabled} onChange={(event) => onChange(event.target.checked)} />
        <i aria-hidden="true" />
      </label>
      <p className="cf-disclosure">
        {setupCopy('Turn it on in Nuvio under Settings → Integrations → Usenet streaming, then add your NNTP provider and Newznab indexer there. Those credentials stay on your device and are never sent to LeLibrary. Indexers and providers see your device’s IP address. LeLibrary never proxies the video.', 'Turn it on in Nuvio under Settings → Integrations → Usenet streaming, then add your NNTP provider and Newznab indexer there. Those credentials stay on your device and are never sent to LeLibrary. Indexers and providers see your device’s IP address. LeLibrary never proxies the video.')}
      </p>
      <p className="cf-disclosure">
        {setupCopy('LeLibrary cannot see whether Usenet is already on in Nuvio, or how many indexers and NNTP providers you have. Nuvio keeps those settings on each device, encrypted, and never syncs them to your account.', 'LeLibrary cannot see whether Usenet is already on in Nuvio, or how many indexers and NNTP providers you have. Nuvio keeps those settings on each device, encrypted, and never syncs them to your account.')}
      </p>
      <p className="setup-hint">
        {setupCopy('Nuvio will search its built-in indexers from the tt IDs in these catalogues. If you also have a LeLibrary library, leave this off and use the normal provider setup.', 'Nuvio will search its built-in indexers from the tt IDs in these catalogues. If you also have a LeLibrary library, leave this off and use the normal provider setup.')}
      </p>
      <p className="setup-hint">
        {setupCopy('Nuvio only. Stremio has no built-in Usenet source.', 'Nuvio only. Stremio has no built-in Usenet source.')}
      </p>
    </>
  );
}

export function ServicesSection({ values, onChange, onRemove, savedServices = [], revealSaved, nuvioUsenet = false, onNuvioUsenet }: {
  values: SetupKeysDraft;
  onChange: (next: SetupKeysDraft) => void;
  onRemove?: ((field: keyof SetupKeysDraft) => void) | undefined;
  savedServices?: readonly string[] | undefined;
  revealSaved?: ((field: keyof SetupKeysDraft) => Promise<string | null>) | undefined;
  nuvioUsenet?: boolean | undefined;
  onNuvioUsenet?: ((next: boolean) => void) | undefined;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<Partial<Record<keyof SetupKeysDraft, string>>>({});
  const [confirming, setConfirming] = useState(false);
  const def = SERVICES.find((service) => service.id === openId) ?? null;
  const keyDef = def?.key ?? null;
  const visible = SERVICES;
  const saved = (field: keyof SetupKeysDraft) => savedServices.includes(field);

  // Addresses and usernames are not secrets of the same order as a key, and
  // the modal reads badly with blank fields on an edit page. Fetch them when
  // the owner explicitly opens the service; keys and passwords stay behind the
  // eye.
  useEffect(() => {
    if (!def || !revealSaved) return;
    const names = def.dav ? davServiceFieldsFor(def.dav) : def.webdav ? WEBDAV_FIELDS : null;
    if (!names) return;
    let cancelled = false;
    for (const field of [names.url, names.user].filter(Boolean) as (keyof SetupKeysDraft)[]) {
      if (!saved(field) || String(values[field] ?? '').trim()) continue;
      void revealSaved(field).then((text) => {
        if (!cancelled && text) setPrefill((prev) => ({ ...prev, [field]: text }));
      }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [def, revealSaved, savedServices]);

  function close() {
    setOpenId(null);
    setPrefill({});
    setConfirming(false);
  }

  function removeKey(defToRemove: ServiceDef) {
    const field = defToRemove.key?.field;
    if (!field) return;
    const next = { ...values };
    delete next[field];
    onChange(next);
    if (saved(field)) onRemove?.(field);
    close();
  }

  const fieldValue = (field: keyof SetupKeysDraft) => String(values[field] ?? '') || prefill[field] || '';
  const fieldSaved = (field: keyof SetupKeysDraft) => saved(field) && !String(values[field] ?? '').trim();

  return (
    <>
      <div className="service-tiles">
        {visible.map((service) => {
          const status = serviceStatus(service, values, savedServices, nuvioUsenet);
          return (
            <button
              type="button"
              key={service.id}
              className={`service-tile${status === 'added' ? ' is-added' : status === 'saved' ? ' is-saved' : ''}`}
              data-service={service.id}
              data-status={status}
              style={brandStyle(service.brand)}
              onClick={() => setOpenId(service.id)}
              aria-label={`${service.name}${service.sourceMode ? (status === 'added' ? ' - on' : ' - off') : status === 'added' ? ' - added' : status === 'saved' ? ' - saved' : ''}`}
            >
              <img src={service.logo} alt="" />
              <span className="service-tile-text">
                <strong>
                  {service.name}
                  <span className={`service-kind is-${service.kind}`}>{setupCopy(KIND_LABEL[service.kind], KIND_LABEL[service.kind])}</span>
                </strong>
                <small>{service.blurb}</small>
              </span>
              <span className={`service-pill is-${status}`}>
                {service.sourceMode
                  ? (status === 'added' ? 'On' : 'Off')
                  : status === 'added' ? 'Added' : status === 'saved' ? 'Saved' : 'Add'}
              </span>
            </button>
          );
        })}
      </div>

      <Modal
        open={def !== null}
        title={def ? def.name : ''}
        {...(def ? { subtitle: def.blurb, icon: def.logo, style: brandStyle(def.brand) } : {})}
        onClose={close}
      >
        {def && (
          <div className="service-modal-body">
            {def.sourceMode === 'nuvio-usenet' ? (
              <NuvioUsenetForm
                enabled={nuvioUsenet}
                onChange={(next) => onNuvioUsenet?.(next)}
              />
            ) : keyDef ? (
              <>
                <KeyInput
                  label={keyDef.label}
                  hint={keyDef.hint}
                  {...(keyDef.placeholder ? { placeholder: keyDef.placeholder } : {})}
                  {...(keyDef.docsUrl ? { docsUrl: keyDef.docsUrl } : {})}
                  {...(keyDef.verifyEndpoint ? { verifyEndpoint: keyDef.verifyEndpoint } : {})}
                  value={fieldValue(keyDef.field)}
                  saved={fieldSaved(keyDef.field)}
                  {...(revealSaved && fieldSaved(keyDef.field) ? { onReveal: () => revealSaved(keyDef.field) } : {})}
                  onChange={(next) => onChange({ ...values, [keyDef.field]: next })}
                />
                {confirming ? (
                  <div className="service-modal-remove-confirm">
                    <span>Remove this service from the setup?</span>
                    <button type="button" className="setup-secondary is-danger" onClick={() => removeKey(def)}>Remove</button>
                    <button type="button" className="setup-secondary" onClick={() => setConfirming(false)}>Keep it</button>
                  </div>
                ) : serviceStatus(def, values, savedServices) !== 'off' && (
                  <button type="button" className="setup-secondary is-danger" onClick={() => setConfirming(true)}>Remove this service</button>
                )}
              </>
            ) : (
              <DavForm
                def={def} keys={{ ...values, ...prefill }} onChange={onChange}
                savedServices={savedServices} onRemove={onRemove} onRemoved={close} revealSaved={revealSaved}
              />
            )}
            {def.referral && (
              <div className="service-modal-referral">
                <span>{setupCopy('New to {{service}}?', 'New to {{service}}?', { service: def.name })}</span>
                <a href={def.referral} target="_blank" rel="noopener">
                  {setupCopy('Create an account', 'Create an account')} <span aria-hidden="true">→</span>
                </a>
              </div>
            )}
            <div className="app-modal-actions service-modal-actions">
              <button type="button" className="setup-primary" onClick={close}>Done</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

import { useEffect, useState } from 'react';
import { searchOptionsForConfig, searchSummaryParts } from '@/features/setup/shared/search-options';
import { SearchOptionsSection } from '@/features/setup/shared/SearchOptionsSection';
import { useNuvioCreatePrefill } from '@/features/setup/nuvio/prefill';
import { Link } from 'react-router-dom';
import { Accordion } from '@/features/setup/shared/Accordion';
import { UsenetSpecialsCard } from '@/features/setup/shared/usenet-specials-card';
import { useRestoreToast } from '@/features/setup/shared/Toast';
import { CreatingSetup } from '@/features/setup/shared/CreatingSetup';
import { PublishPanel } from '@/features/setup/shared/PublishPanel';
import { ConfirmModal } from '@/features/setup/shared/Modal';
import { useWizardStep } from '@/features/setup/shared/WizardStepper';
import { ApiKeysAccordion, IntegrationsAccordion, useSetupConnections } from '@/features/setup/shared/ApiKeysSection';
import { WatchHistorySection, historyAvailabilityFrom, historyRowsOn } from '@/features/setup/shared/WatchHistorySection';
import { watchHistoryForConfig } from '@/features/setup/shared/watch-history';
import { BadgePackStrip, StreamStylePicker, usePresetPicker } from '@/features/setup/shared/tier/TierPickers';
import { INSTALL_FORM_ID, TierInstall } from '@/features/setup/shared/tier/TierInstall';
import { useTierPreview } from '@/features/setup/shared/tier/TierPreview';
import { TierStep } from '@/features/setup/shared/tier/TierChrome';
import { ShellSidebar, TierShell } from '@/features/setup/shared/tier/TierShell';
import { HomeLayoutSheet } from '@/features/setup/shared/tier/HomeLayoutSheet';
import { turnstileReady } from '@/features/setup/shared/turnstile';
import { optionalChecks, posterFacts, preferenceFacts, requiredChecks, setupCompletion, stepBlocker } from '@/features/setup/shared/tier/shell-model';
import {
  homeLayoutCount, homeLayoutItemsInOrder, homeLayoutRows, moveHomeOrder, reconcileHomeOrder,
} from '@/features/setup/shared/home-layout';
import '@/features/setup/shared/tier/tier.css';
import { badgeForSnapshot, snapshotToPartialDraft, useEditSnapshot, type EditMode } from '@/features/setup/shared/edit-mode';
import { EMPTY_FILTER_SETS, FilterSets, type FilterSetsDraft } from '@/features/setup/full/FilterSets';
import { EMPTY_MEDIA_SETS, FilterMediaSets, mediaSetsSummary, type MediaSetsDraft } from '@/features/setup/partial/FilterMediaSets';
import { DEFAULT_BADGE_PACK, BADGE_PACKS } from '@/features/setup/shared/BadgePackPicker';
import {
  EMPTY_METADATA_EXTRAS,
  MetadataExtras,
  type MetadataExtrasDraft,
} from '@/features/setup/full/MetadataExtras';
import { cleanWatchlistDraft, type WatchlistDraftMap } from '@/features/setup/resolver/api';
import { HomeRowsSection } from '@/features/setup/full/HomeRowsSection';
import { useCustomAddonActions, type CustomAddonRef } from '@/features/setup/shared/custom-addons';
import { useIndexerBoxActions, type IndexerBoxRef } from '@/features/setup/shared/indexer-boxes';
import { PreferredGroupsSection } from '@/features/setup/full/PreferredGroupsSection';
import { MARKETPLACE_SOURCES, StreamMarketplaceModal } from '@/features/setup/full/StreamMarketplace';
import { TimeoutPresetSection } from '@/features/setup/full/TimeoutPresetSection';
import { ContentFiltersSection } from '@/features/setup/shared/ContentFiltersSection';
import { LazyFavouritesSection } from '@/features/setup/shared/LazyFavouritesSection';
import { contentFilterSummaryParts } from '@/features/setup/shared/content-filters';
import { EMPTY_LIBRARY_ROWS, withLibraryRowNames, type LibraryRowsDraft } from '@/features/setup/shared/library-rows';
import {
  EMPTY_FORMATTING,
  FormattingSection,
  type FormattingDraft,
} from '@/features/setup/shared/FormattingSection';
import { EMPTY_POSTERS, PostersSection, type PostersDraft } from '@/features/setup/shared/PostersSection';
import { useCreateSetup } from '@/features/setup/shared/useCreateSetup';
import { clearPartialDraft, loadPartialDraft, savePartialDraft, type PartialDraft } from '@/features/setup/partial/partial-draft';
import { hubPrefix, NUVIO_USENET_HOME_SOURCES, ownedFranchiseOn, type HomeRowDoc } from '@/features/setup/shared/collection-doc';
import {
  POSTER_PROVIDERS,
  STREAM_PRESETS,
  cleanKeys,
  providerSelection,
  providerSelectionWithSaved,
  pruneConfig,
  type CustomStreamRow,
  type SetupKeysDraft,
} from '@/features/setup/shared/config-contract';
import { CustomStreamsSection } from '@/features/setup/full/CustomStreamsSection';
import { NuvioPlaybackSection } from '@/features/setup/shared/NuvioPlaybackSection';
import {
  EMPTY_NUVIO_PLAYBACK,
  cleanNuvioPlayback,
  nuvioPlaybackForConfig,
  type NuvioPlaybackDraft,
} from '@/features/setup/shared/nuvio-playback';
import { NuvioUnreleasedSection } from '@/features/setup/shared/NuvioUnreleasedSection';
import {
  DEFAULT_NUVIO_HIDE_UNRELEASED,
  nuvioHideUnreleasedForConfig,
  type NuvioHideUnreleased,
} from '@/features/setup/shared/nuvio-library';
import { DestinationStep, connectionUser } from '@/features/setup/full/DestinationStep';
import { NUVIO_HOME_ORDER_HINT, usePlatformPush } from '@/features/setup/shared/usePlatformPush';
import { toast } from '@/features/setup/shared/Toast';
import type { PlatformConnection } from '@/features/setup/full/platform-login';
import { same } from '@/features/setup/shared/same';
import { useUserLists } from '@/features/setup/shared/user-lists';

// Settle In builds on the library-first Quick Look with Home rows, playback
// controls and artwork. External sources and list providers remain optional.
// There is deliberately no Collections studio; collections are built in Move In.
export const PARTIAL_SECTIONS = [
  { id: 'connect', title: 'Connect', icon: '📍' },
  { id: 'setup', title: 'Setup', icon: '⚙️' },
  { id: 'home-rows', title: 'Home rows', icon: '🏠' },
  { id: 'password', title: 'Protect', icon: '🔒' },
] as const;

export const PARTIAL_SECTION_IDS = PARTIAL_SECTIONS.map((section) => section.id);

const INITIAL_KEYS: SetupKeysDraft = {};

// Mirrors Quick Look: anything entered that creation hasn't consumed yet.
// The draft persists every keystroke (refresh-safe until creation or reset
// wipes it); the sidebar banner says so while this is true.
export function isPartialDirty(state: {
  name: string;
  keys: SetupKeysDraft;
  formatting: FormattingDraft;
  posters: PostersDraft;
  homeRows: HomeRowDoc[];
  filterSets: FilterSetsDraft;
  mediaSets: MediaSetsDraft;
  meta: MetadataExtrasDraft;
  badgePack: string;
  customBadgeUrl: string;
  watchlist: WatchlistDraftMap;
  addons?: string[];
  customStreams?: CustomStreamRow[];
}): boolean {
  if (state.name.trim() !== '') return true;
  if (Object.keys(cleanKeys(state.keys)).length > 0) return true;
  if (state.homeRows.length > 0) return true;
  if ((state.addons ?? []).length > 0 || (state.customStreams ?? []).length > 0) return true;
  if (Object.keys(state.watchlist ?? {}).length > 0) return true;
  if (state.customBadgeUrl.trim() !== '') return true;
  return (
    !same(state.formatting, EMPTY_FORMATTING) ||
    !same(state.posters, EMPTY_POSTERS) ||
    !same(state.filterSets, EMPTY_FILTER_SETS) ||
    !same(state.mediaSets, EMPTY_MEDIA_SETS) ||
    !same(state.meta, EMPTY_METADATA_EXTRAS) ||
    state.badgePack !== DEFAULT_BADGE_PACK
  );
}

function parseGb(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

// A draft is stored on mount (pristine included) and Partial keeps it in
// localStorage, so "a draft exists" is not "the user typed something". Judge a
// restore by the same rule that drives the banner.
export function partialDraftHasContent(draft: PartialDraft): boolean {
  return isPartialDirty(draft);
}

// One page, two modes: create (draft kept in this browser, ends in Create) and
// edit (seeded from the saved setup at /{uuid}, ends in Save and publish).
// `previewOpen` starts with the Preview open (tests only).
export function PartialSetupPage({ edit, previewOpen }: { edit?: EditMode; previewOpen?: boolean } = {}) {
  const [restored] = useState<PartialDraft | null>(() => (edit ? snapshotToPartialDraft(edit.initial) : loadPartialDraft()));
  const [name, setName] = useState(restored?.name ?? '');
  const [keys, setKeys] = useState<SetupKeysDraft>(restored?.keys ?? INITIAL_KEYS);
  const [formatting, setFormatting] = useState<FormattingDraft>(restored?.formatting ?? EMPTY_FORMATTING);
  const [posters, setPosters] = useState<PostersDraft>(restored?.posters ?? EMPTY_POSTERS);
  const [homeRows, setHomeRows] = useState<HomeRowDoc[]>(restored?.homeRows ?? []);
  // The person's own Home order (doc ids). Empty = collections lead, then the
  // Home rows, which is how every setup started.
  const [homeOrder, setHomeOrder] = useState<string[]>(edit?.initial.homeOrder ?? []);
  const [filterSets, setFilterSets] = useState(restored?.filterSets ?? EMPTY_FILTER_SETS);
  const [mediaSets, setMediaSets] = useState(restored?.mediaSets ?? EMPTY_MEDIA_SETS);
  const [meta, setMeta] = useState<MetadataExtrasDraft>(restored?.meta ? { ...EMPTY_METADATA_EXTRAS, ...restored.meta } : EMPTY_METADATA_EXTRAS);
  const [badgePack, setBadgePack] = useState(restored?.badgePack ?? DEFAULT_BADGE_PACK);
  const [customBadgeUrl, setCustomBadgeUrl] = useState(restored?.customBadgeUrl ?? '');
  const [watchlist, setWatchlist] = useState<WatchlistDraftMap>(restored?.watchlist ?? {});
  // "Your lists" (v6) for the Home rows and folder pickers: the services this
  // setup has (draft connects, typed MDBList key, saved connections) and
  // where its MDBList lists come from.
  const connections = useSetupConnections(edit, watchlist, setWatchlist);
  const [addons, setAddons] = useState<string[]>(restored?.addons ?? []);
  const [customStreams, setCustomStreams] = useState<CustomStreamRow[]>(restored?.customStreams ?? []);
  // Nuvio player choices. Off by default: an untouched setup leaves whatever
  // the user already has in Nuvio alone.
  const [nuvioPlayback, setNuvioPlayback] = useState<NuvioPlaybackDraft>(
    restored?.nuvioPlayback ? cleanNuvioPlayback(restored.nuvioPlayback) : EMPTY_NUVIO_PLAYBACK,
  );
  const [nuvioHideUnreleased, setNuvioHideUnreleased] = useState<NuvioHideUnreleased>(
    restored?.nuvioHideUnreleased ?? DEFAULT_NUVIO_HIDE_UNRELEASED,
  );
  const [libraryRows, setLibraryRows] = useState<LibraryRowsDraft>(restored?.libraryRows ?? EMPTY_LIBRARY_ROWS);
  const [customAddons, setCustomAddons] = useState<CustomAddonRef[]>(restored?.customAddons ?? []);
  const customAddonActions = useCustomAddonActions({
    custom: customAddons, setCustom: setCustomAddons, setKeys, addons, setAddons,
    onRemoveKey: edit?.onRemoveKey,
  });
  const [customIndexers, setCustomIndexers] = useState<IndexerBoxRef[]>(restored?.customIndexers ?? []);
  const indexerBoxActions = useIndexerBoxActions({
    custom: customIndexers, setCustom: setCustomIndexers, setKeys, addons, setAddons,
    onRemoveKey: edit?.onRemoveKey,
  });
  const [externalTimeoutMs, setExternalTimeoutMs] = useState<number | undefined>(restored?.externalTimeoutMs);
  const [earlyReturnOnOwned, setEarlyReturnOnOwned] = useState(restored?.earlyReturnOnOwned === true);
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [preferredGroups, setPreferredGroups] = useState<string[]>(restored?.preferredGroups ?? []);
  const [maxPerResolution, setMaxPerResolution] = useState<Record<string, number>>(restored?.maxPerResolution ?? {});
  const [streamsTab, setStreamsTab] = useState<'sources' | 'accounts' | 'rules'>('sources');
  const streamNames = addons.slice(0, 4).map((id) => MARKETPLACE_SOURCES.find((source) => source.id === id)?.name ?? id);
  const timeoutLabel = externalTimeoutMs === 3000 ? 'Fast 3s' : externalTimeoutMs === 10000 ? 'Thorough 10s' : 'Balanced';
  const capsText = Object.entries(maxPerResolution)
    .filter(([, n]) => Number(n) > 0)
    .map(([key, n]) => `${n} in ${key === '4k' ? '4K' : key}`)
    .join(' · ') || 'Unlimited';
  const streamCountText = `${addons.length + customAddons.length + customIndexers.length} sources on`;
  const cloudLabel = 'Your cloud copy';
  const settingsLabel = 'Stream settings';
  const timeLabel = 'Search time limit';
  const capsLabel = 'Max per resolution';
  const groupsLabel = 'Preferred groups';
  const openStreamRules = () => { setStreamsTab('rules'); setMarketplaceOpen(true); };
  const streamRules = (
    <>
      <TimeoutPresetSection
        value={externalTimeoutMs} onChange={setExternalTimeoutMs}
        earlyReturnOnOwned={earlyReturnOnOwned} onEarlyReturnOnOwned={setEarlyReturnOnOwned}
      />
      <PreferredGroupsSection groups={preferredGroups} onGroups={setPreferredGroups} caps={maxPerResolution} onCaps={setMaxPerResolution} />
    </>
  );
  // Where this setup is watched, and the login the end-of-flow push uses.
  // Settle In has no Destination step, so the player is chosen on the publish
  // desk; it still has to survive a refresh like every other choice.
  const [platform, setPlatform] = useState<'nuvio' | 'stremio'>(restored?.platform ?? 'nuvio');
  const [connection, setConnection] = useState<PlatformConnection | null>(restored?.pushConn ?? null);
  // Watch history (v6): the sources this setup has, for the card and the
  // Continue Watching / Up Next shelves.
  const historyAvailable = historyAvailabilityFrom({
    nuvioLogin: Boolean(connection?.platform === 'nuvio' && platform === 'nuvio' && connection.nuvioToken)
      || Boolean(edit && edit.pushTarget === 'Nuvio' && edit.savedAccount),
    simkl: connections.connected('simkl'),
    simklReconnect: connections.status?.simkl?.reconnect === true,
    anilist: connections.connected('anilist'),
    mdblist: Boolean((keys.mdblistKey ?? '').trim()) || Boolean(edit?.savedServices.includes('mdblistKey')),
  });
  const userLists = useUserLists({
    savedSetup: edit ? { uuid: edit.uuid, editToken: edit.editToken } : null,
    status: connections.status,
    savedServices: edit?.savedServices ?? [],
    watchlistDraft: watchlist,
    mdblistKey: keys.mdblistKey ?? '',
    tmdbKey: keys.tmdbApiKey ?? '',
    history: historyRowsOn(meta.watchHistory, historyAvailable),
  });
  // Settings the Nuvio profile already has are filled in after sign-in.
  useNuvioCreatePrefill({
    enabled: !edit, platform, connection: connection, onConnection: setConnection,
    playback: nuvioPlayback, setPlayback: setNuvioPlayback,
    unreleased: nuvioHideUnreleased, setUnreleased: setNuvioHideUnreleased,
  });
  const [confirmReset, setConfirmReset] = useState(false);
  // The Home layout sheet (the shell's Arrange home).
  const [layoutOpen, setLayoutOpen] = useState(false);
  const wizard = useWizardStep(PARTIAL_SECTIONS.length);
  // Stay on the page after creation so the publish panel can offer the install
  // link, destination sign-in and optional Home-row push.
  const creation = useCreateSetup('partial', { navigateToSetup: false, loader: true });
  // The push at the end of the flow: seal the login made here, then install.
  const platformName = platform === 'nuvio' ? 'Nuvio' : 'Stremio';
  const push = usePlatformPush({
    uuid: creation.result?.uuid ?? null,
    editToken: creation.result?.editToken ?? null,
    password: creation.password,
    platform,
    connection,
    onPushed: () => toast(`Pushed to ${platformName}`),
    onError: (message) => toast(message, 'error'),
  });
  const pickPreset = usePresetPicker(formatting, setFormatting);

  useEffect(() => {
    if (edit) return;
    savePartialDraft({
      name, keys, formatting, posters, homeRows,
      filterSets, mediaSets,
      meta, badgePack, customBadgeUrl, watchlist,
      addons, customStreams, nuvioPlayback, nuvioHideUnreleased, libraryRows, customAddons, customIndexers, externalTimeoutMs, earlyReturnOnOwned, preferredGroups, maxPerResolution, platform, pushConn: connection,
    });
  }, [edit, name, keys, formatting, posters, homeRows, filterSets, mediaSets, meta, badgePack, customBadgeUrl, watchlist, addons, customStreams, nuvioPlayback, nuvioHideUnreleased, libraryRows, customAddons, customIndexers, externalTimeoutMs, earlyReturnOnOwned, preferredGroups, maxPerResolution, platform, connection]);

  useRestoreToast(!edit && restored !== null && partialDraftHasContent(restored));

  const seed = edit?.initial;
  useEditSnapshot(edit, seed ? {
    ...seed, name, keys, platform, connection, posters, formatting,
    badgePack: badgeForSnapshot(seed, badgePack, customBadgeUrl, (id) => BADGE_PACKS.find((entry) => entry.id === id)?.url ?? ''),
    meta, filterSets, mediaSets, homeRows, homeOrder, addons, customStreams, nuvioPlayback, nuvioHideUnreleased, libraryRows, customAddons, customIndexers, externalTimeoutMs, earlyReturnOnOwned, preferredGroups, maxPerResolution,
  } : (null as never));

  // Revealing a saved key fills this page's own field (the eye on an empty
  // saved field), exactly like typing it would.
  const revealEdit = async (field: keyof SetupKeysDraft): Promise<string | null> => {
    if (!edit) return null;
    const value = await edit.revealSaved(field);
    if (value) setKeys((prev) => ({ ...prev, [field]: value }));
    return value;
  };

  function reset() {
    setName('');
    setKeys(INITIAL_KEYS);
    setFormatting(EMPTY_FORMATTING);
    setPosters(EMPTY_POSTERS);
    setHomeRows([]);
    setFilterSets(EMPTY_FILTER_SETS);
    setMediaSets(EMPTY_MEDIA_SETS);
    setMeta(EMPTY_METADATA_EXTRAS);
    setBadgePack(DEFAULT_BADGE_PACK);
    setCustomBadgeUrl('');
    setWatchlist({});
    setAddons([]);
    setCustomStreams([]);
    setNuvioPlayback(EMPTY_NUVIO_PLAYBACK);
    setNuvioHideUnreleased(DEFAULT_NUVIO_HIDE_UNRELEASED);
    setLibraryRows(EMPTY_LIBRARY_ROWS);
    setCustomAddons([]);
    setCustomIndexers([]);
    setExternalTimeoutMs(undefined);
    setEarlyReturnOnOwned(false);
    setPreferredGroups([]);
    setMaxPerResolution({});
    setConnection(null);
    setConfirmReset(false);
    clearPartialDraft();
    wizard.go(0);
  }

  // One draft builder for submit and row previews so previews can never
  // drift from what creation saves.
  function buildDraft() {
    const watchlistKeys = cleanWatchlistDraft(watchlist);
    const badgeUrl = badgePack === 'custom' ? customBadgeUrl : '';
    const playback = nuvioPlaybackForConfig(nuvioPlayback);
    const hideUnreleased = nuvioHideUnreleasedForConfig(nuvioHideUnreleased);
    return {
      config: withLibraryRowNames(libraryRows, pruneConfig({
        provider: providerSelection(keys),
        // Remember the chosen player (chosen on the publish desk): the manifest
        // resolver prefers this over the client's user agent, exactly as the
        // full flow does.
        wizardPlatform: platform,
        streamPreset: formatting.preset,
        streamNameTemplate: formatting.nameTemplate,
        streamDescTemplate: formatting.descTemplate,
        ...(homeOrder.length ? { homeOrder: [...homeOrder] } : {}),
        posterProvider: posters.provider,
        customPosterTemplate: posters.customTemplate,
        nuvioBadgePack: badgePack,
        nuvioBadgeUrl: badgeUrl,
        ...(playback ? { nuvioPlayback: playback } : {}),
        ...(hideUnreleased === null ? {} : { nuvioHideUnreleased: hideUnreleased }),
        collectionHomeRows: homeRows,
        catalogFranchises: ownedFranchiseOn(homeRows),
        watchlistHomeManaged: true,
        streamAddons: addons,
        customAddons,
        customIndexers,
        ...(externalTimeoutMs ? { externalTimeoutMs } : {}),
        ...(earlyReturnOnOwned ? { earlyReturnOnOwned: true } : {}),
        ...(preferredGroups.length > 0 ? { preferredGroups } : {}),
        ...(Object.keys(maxPerResolution).length > 0 ? { maxPerResolution } : {}),
        customStreams,
        lang: meta.lang,
        sortBy: meta.sortBy,
        libraryIdMode: meta.mainMetadata || meta.nuvioUsenet ? 'tt' : 'torbox',
        ...(meta.nuvioUsenet ? {
          nuvioUsenet: true,
          libraryCatalogs: [...NUVIO_USENET_HOME_SOURCES],
        } : {}),
        hideAnime: meta.hideAnime,
        hideAdultContent: meta.hideAdult,
        excludeCategories: meta.excludeCategories,
        torboxSources: meta.torboxSources,
        searchScope: meta.searchScope,
        searchOptions: searchOptionsForConfig(meta.searchOptions) ?? undefined,
        watchHistory: watchHistoryForConfig(meta.watchHistory) ?? undefined,
        streamNotices: meta.nuvioUsenet ? 'off' : (meta.notices ? 'on' : 'off'),
        streamNoticeTypes: meta.noticeTypes,
        filterResolutions: filterSets.resolutions,
        filterResOrder: filterSets.resolutionOrder,
        filterQualities: filterSets.qualities,
        filterSources: filterSets.sources,
        filterCodecs: mediaSets.codecs,
        filterHdr: mediaSets.hdr,
        filterAudio: mediaSets.audio,
        filterExcludeAudioLanguages: mediaSets.excludeAudioLanguages ?? [],
        ...(parseGb(filterSets.minSizeGb) > 0 ? { filterMinSize: parseGb(filterSets.minSizeGb) } : {}),
        ...(parseGb(filterSets.maxSizeGb) > 0 ? { filterMaxSize: parseGb(filterSets.maxSizeGb) } : {}),
        ...(filterSets.cachedOnly ? { filterCachedOnly: true } : {}),
        ...(filterSets.cachedOnlyStrict ? { filterCachedStrict: true } : {}),
      })),
      keys: Object.keys(watchlistKeys).length > 0
        ? { ...cleanKeys(keys), watchlist: watchlistKeys }
        : cleanKeys(keys),
    };
  }

  // The Preview reads the same draft creation saves (its config, never its keys).
  const preview = useTierPreview(edit, {
    tier: 'partial', platform, config: () => buildDraft().config, keys, formatting,
    connected: [...(['simkl', 'anilist'] as const).filter((provider) => connections.linked(provider)), ...(historyAvailable.nuvio ? ['nuvio'] : [])],
    badgePack: { pack: badgePack, url: badgePack === 'custom' ? customBadgeUrl : '' }, posterStyle: posters.provider, name,
  }, previewOpen);

  function submit() {
    const draft = buildDraft();
    void creation.create(
      { name, config: draft.config, keys: draft.keys, connection: connection?.platform === platform ? connection : null },
    ).then((ok) => { if (ok) clearPartialDraft(); });
  }

  if (creation.creating) {
    return (
      <section className="setup">
        <CreatingSetup leaving={creation.creating === 'leaving'} name={name} />
      </section>
    );
  }
  /* The end of a Settle In setup: the Ready page (shared publish panel). The player login
     is step 1 now; the desk only offers it again when that step was skipped,
     since without it a Settle In setup could never push its Home order. */
  if (creation.result) {
    const platformName = platform === 'nuvio' ? 'Nuvio' : 'Stremio';
    const activeConn = connection && connection.platform === platform ? connection : null;
    const created = creation.result;
    return (
      <section className="setup">
        <div className="created-done">
        <PublishPanel
          installToken={created.installToken}
          uuid={created.uuid}
          tierLabel="Settle In"
          name={name}
          platform={platform}
          counts={{
            homeRows: homeRows.filter((row) => row.enabled !== false).length,
            lang: meta.lang,
          }}
          deskTitle={activeConn ? `Push to ${platformName}` : 'Choose where you watch'}
          deskBody={activeConn ? undefined : (
            <div id="settle-in-destination">
              <DestinationStep
              profileName={name}
                platform={platform}
                onPlatform={setPlatform}
                connection={connection}
                onConnection={setConnection}
              />
            </div>
          )}
          account={activeConn ? { user: connectionUser(activeConn), onChange: () => setConnection(null) } : null}
          action={{
            // Everything was saved at creation; this only pushes.
            label: push.busy ?? (push.pushed ? `Push to ${platformName} again` : `Push to ${platformName}`),
            busy: push.busy !== null,
            disabled: !activeConn || !push.editToken,
            onClick: () => void push.push(),
            ...(!activeConn
              ? { hint: `Choose Stremio or Nuvio and sign in above to push your Home rows. The install link below works either way.` }
              : push.libraryPending
                ? { hint: 'Pushed. Your library folders are still being prepared and will appear on their own - nothing else to do.' }
                : push.pushed ? { hint: platform === 'nuvio' ? `Pushed. ${NUVIO_HOME_ORDER_HINT}` : 'Pushed. Your saved setup can be pushed again any time.' } : {}),
          }}
          replaceOthers={activeConn ? { value: push.replaceOthers, onChange: push.setReplaceOthers } : null}
          regenerate={{
            editToken: push.editToken,
            onRotated: creation.replaceInstallToken,
            repush: activeConn ? { label: `Push to ${platformName} again`, onClick: () => void push.push() } : null,
          }}
          footer={(
            <>
              <Link className="setup-secondary" to={`/${created.uuid}`}>Open your setup</Link>
              <Link className="setup-primary" to="/">Finish</Link>
            </>
          )}
        />
        </div>
      </section>
    );
  }

  const presetLabel = STREAM_PRESETS.find((preset) => preset.id === formatting.preset)?.name ?? formatting.preset;
  const artworkLabel = POSTER_PROVIDERS.find((p) => p.id === posters.provider)?.name ?? 'TMDB default';
  const badgeLabel = BADGE_PACKS.find((entry) => entry.id === badgePack)?.name ?? badgePack;
  // The shell's sidebar and footer, from this page's own state.
  const keyState = { keys, savedServices: edit?.savedServices, nuvioUsenet: meta.nuvioUsenet };
  const required = requiredChecks(keyState);
  const optional = optionalChecks('partial', keyState, (['simkl', 'anilist', 'trakt'] as const).filter((provider) => connections.linked(provider)));
  const lastStep = wizard.step === PARTIAL_SECTIONS.length - 1;
  const blocked = stepBlocker(keyState, {
    editing: Boolean(edit), lastStep, result: false,
    password: { value: creation.password, confirmation: creation.confirmation },
    checkReady: turnstileReady(creation.turnstile),
  });
  const arrange = { count: homeLayoutCount([], homeRows, platform), onOpen: () => setLayoutOpen(true) };

  return (
    <section className="setup qs qs-tier ts-page">
      <TierShell
        tierLabel="Settle In" name={name} editing={Boolean(edit)}
        steps={PARTIAL_SECTIONS.map((section) => ({ id: section.id, label: edit && section.id === 'password' ? 'Save' : section.title }))}
        active={wizard.step} onStep={wizard.go}
        onPreview={preview.openPreview}
        arrange={arrange}
        sidebar={(
          <ShellSidebar
            status={edit ? (edit.dirty ? 'unsaved' : 'saved') : 'draft'}
            onPreview={preview.openPreview}
            completion={setupCompletion(required, optional)} required={required} optional={optional}
            arrange={arrange}
            catalog={[{ label: 'Home rows', value: String(homeLayoutRows(homeRows, platform).length) }]}
            posters={posterFacts(artworkLabel, presetLabel, badgeLabel)}
            preferences={preferenceFacts({ lang: meta.lang, hideAnime: meta.hideAnime, hideAdult: meta.hideAdult, excludeCategories: meta.excludeCategories, nuvioUsenet: meta.nuvioUsenet })}
          />
        )}
        footer={{
          reset: edit
            ? { label: 'Clear my edits', onClick: edit.onClearEdits, disabled: !edit.dirty }
            : { label: 'Start over', onClick: () => setConfirmReset(true) },
          finish: edit
            ? { label: edit.saving ? 'Saving…' : edit.dirty ? 'Save changes' : 'Everything is saved', disabled: !edit.dirty || edit.locked, busy: edit.saving, onClick: edit.onSave }
            : { label: creation.busy ? 'Creating…' : 'Create my setup', busy: creation.busy, form: INSTALL_FORM_ID },
          blocked,
          save: edit && !edit.locked && edit.dirty
            ? { onSave: edit.onSave, onSaveAndPush: edit.onSaveAndPush, pushTarget: edit.pushTarget, busy: edit.saving || edit.pushing }
            : null,
        }}
      >
        <TierStep id="connect" title="Connect" hidden={wizard.step !== 0} lede="Where this setup gets installed. Sign in now and your Home rows can be pushed straight to your player at the end.">
          <DestinationStep
            profileName={name}
            platform={platform} onPlatform={setPlatform}
            connection={connection} onConnection={setConnection}
            {...(edit ? { savedAccount: edit.savedAccount, onSavedProfile: edit.onSavedProfile } : {})}
          />
          <label className="setup-field qs-name">
            <span>Setup name <small className="setup-hint" style={{ display: 'inline' }}>· optional</small></span>
            <input
              type="text" autoComplete="off" placeholder="e.g. Living room"
              value={name} onChange={(event) => setName(event.target.value)}
            />
          </label>
        </TierStep>
        <TierStep id="setup" title="Setup" hidden={wizard.step !== 1} lede="Everything about your library in one place. Open a section to change it; each one shows where it stands.">
          <div className="qs-accordions qs-setup-page">
            <ApiKeysAccordion keys={keys} onKeys={setKeys} edit={edit} revealSaved={revealEdit} nuvioUsenet={meta.nuvioUsenet} onNuvioUsenet={(next) => setMeta({ ...meta, nuvioUsenet: next })} />
            {meta.nuvioUsenet && <UsenetSpecialsCard tier="partial" edit={Boolean(edit)} />}
            <IntegrationsAccordion edit={edit} connections={connections} />
            <WatchHistorySection
              value={meta.watchHistory} onChange={(watchHistory) => setMeta({ ...meta, watchHistory })}
              available={historyAvailable} simklLegacy={connections.status?.simkl?.legacy === true}
            />
            <Accordion title="Content filters" icon="🎛️" summary={contentFilterSummaryParts(meta)}>
              <ContentFiltersSection draft={meta} onChange={setMeta} />
            </Accordion>
            <Accordion title="Favourites" icon="⭐" desc="Your own picks from your library." defer>
              <LazyFavouritesSection uuid={edit?.uuid ?? null} editToken={edit?.editToken ?? null} locked={edit?.locked === true} />
            </Accordion>
            <Accordion title="Streams" icon="🎚️" summary={[streamCountText]}>
              <div className="sm-dash">
                <div className="sm-chain">
                  <span className="sm-chain-pill is-cloud">☁ {cloudLabel}</span>
                  {streamNames.map((name, index) => (<span className="sm-chain-pill" key={`${name}-${index}`}>{name}</span>))}
                  {addons.length > 4 && <span className="sm-chain-pill is-more">{`+${addons.length - 4} more`}</span>}
                </div>
                <div className="sm-tiles">
                  <button type="button" onClick={openStreamRules}><small>{timeLabel}</small><strong>{timeoutLabel}</strong></button>
                  <button type="button" onClick={openStreamRules}><small>{capsLabel}</small><strong>{capsText}</strong></button>
                  <button type="button" onClick={openStreamRules}><small>{groupsLabel}</small><strong>{`${preferredGroups.length} groups`}</strong></button>
                </div>
                <button type="button" className="setup-primary" onClick={() => { setStreamsTab('sources'); setMarketplaceOpen(true); }}>
                  {settingsLabel}
                </button>
              </div>
            </Accordion>
            <Accordion title="Custom streams" icon="🔗" desc="A direct link for one title or episode."
              summary={[customStreams.length > 0 ? `${customStreams.length} links` : 'No links yet']}>
              <CustomStreamsSection rows={customStreams} onChange={setCustomStreams} tmdbKey={keys.tmdbApiKey ?? ''} />
            </Accordion>
            <StreamMarketplaceModal
              open={marketplaceOpen} onClose={() => setMarketplaceOpen(false)}
              selected={addons} onChange={setAddons}
              boxes={customIndexers} onAddBox={indexerBoxActions.add} onRemoveBox={indexerBoxActions.remove}
              easynews={{
                user: keys.easynewsUser ?? '',
                onSave: (user, pass) => setKeys((prev) => ({ ...prev, easynewsUser: user, ...(pass ? { easynewsPass: pass } : {}) })),
              }}
              custom={customAddons} onAddCustom={customAddonActions.add} onRemoveCustom={customAddonActions.remove}
              onBoxOptionProp={(id, patch) => setCustomIndexers((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))}
              rules={streamRules} initialTab={streamsTab}
            />
            <Accordion title="Search" icon="🔎" summary={searchSummaryParts(meta.searchScope, meta.searchOptions)}>
              <SearchOptionsSection
                scope={meta.searchScope} onScope={(searchScope) => setMeta({ ...meta, searchScope })}
                value={meta.searchOptions} onChange={(searchOptions) => setMeta({ ...meta, searchOptions })}
                hideAnime={meta.hideAnime}
              />
            </Accordion>
            <Accordion title="Posters" icon="🖼️" summary={[artworkLabel]}>
              <PostersSection draft={posters} keys={keys} onDraft={setPosters} onKeys={setKeys} savedServices={edit?.savedServices} />
            </Accordion>
            <Accordion title="Formatting" icon="🎨" summary={[presetLabel, BADGE_PACKS.find((entry) => entry.id === badgePack)?.name ?? badgePack]}>
              <h3 className="qs-sub"><strong>Stream filters</strong><span>Resolutions, qualities, files and cached state</span></h3>
              <FilterSets draft={filterSets} onChange={setFilterSets} advancedSummary={mediaSetsSummary(mediaSets)} advanced={<FilterMediaSets draft={mediaSets} onChange={setMediaSets} />} />
              <h3 className="qs-sub"><strong>Badge packs</strong><span>Nuvio</span></h3>
              <BadgePackStrip
                pack={badgePack} customUrl={customBadgeUrl}
                onChange={({ pack, url }) => { setBadgePack(pack); if (pack === 'custom') setCustomBadgeUrl(url); }}
              />
              <h3 className="qs-sub"><strong>Stream display style</strong><span>Stremio and Nuvio</span></h3>
              <StreamStylePicker draft={formatting} onPick={pickPreset}>
                <FormattingSection draft={formatting} onChange={setFormatting} templatesOnly />
              </StreamStylePicker>
            </Accordion>
            <Accordion title="Preferences" icon="🧭" desc="Language, order, notices and Nuvio playback.">
              <MetadataExtras draft={meta} onChange={setMeta} />
              {platform === 'nuvio' && (
                <>
                  <h3 className="qs-sub"><strong>Nuvio playback</strong><span>Auto stream selection and next episode</span></h3>
                  <NuvioPlaybackSection value={nuvioPlayback} onChange={setNuvioPlayback} current={edit?.nuvioCurrent} />
                  <h3 className="qs-sub"><strong>Nuvio library</strong><span>Unreleased titles</span></h3>
                  <NuvioUnreleasedSection value={nuvioHideUnreleased} onChange={setNuvioHideUnreleased} current={edit?.nuvioCurrent} />
                </>
              )}
            </Accordion>
          </div>
        </TierStep>
        <TierStep id="home-rows" title="Home rows" hidden={wizard.step !== 2} lede="Choose the library and discovery rows on your home screen.">
          <HomeRowsSection
            rows={homeRows} onChange={setHomeRows} platform={platform}
            prefix={hubPrefix(providerSelectionWithSaved(keys, edit?.savedServices ?? []))}
            lang={meta.lang}
            hasMdblistKey={Boolean((keys.mdblistKey ?? '').trim()) || Boolean(edit?.savedServices.includes('mdblistKey'))}
            userLists={userLists}
          />
        </TierStep>
        {edit ? (
          <TierStep id="password" title="Save and publish" hidden={wizard.step !== 3} lede="Nothing changes until you save. Your install link stays the same.">
            {edit.renderFinish({})}
          </TierStep>
        ) : (
        <TierStep id="password" title="Protect your setup" hidden={wizard.step !== 3} lede="Lock it with a password. It only protects editing; watching never asks for it.">
          <TierInstall
            password={creation.password} confirmation={creation.confirmation} error={creation.error}
            onPassword={creation.setPassword} onConfirmation={creation.setConfirmation}
            onSubmit={submit} turnstile={creation.turnstile} active={lastStep}
          />
        </TierStep>
        )}
      </TierShell>
      <HomeLayoutSheet
        open={layoutOpen} onClose={() => setLayoutOpen(false)}
        items={homeLayoutItemsInOrder([], homeRows, platform, reconcileHomeOrder(homeOrder, [], homeRows, platform))}
        onMove={(from, to) => setHomeOrder((order) => moveHomeOrder(reconcileHomeOrder(order, [], homeRows, platform), from, to))}
      />
      {preview.modal}
      <ConfirmModal
        open={confirmReset}
        title="Start over?"
        body="This clears everything you typed on this page. Saved setups are untouched."
        confirmLabel="Clear it"
        danger
        onConfirm={reset}
        onCancel={() => setConfirmReset(false)}
      />
    </section>
  );
}

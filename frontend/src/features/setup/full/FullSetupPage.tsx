import { useEffect, useState } from 'react';
import { searchOptionsForConfig, searchSummaryParts } from '@/features/setup/shared/search-options';
import { SearchOptionsSection } from '@/features/setup/shared/SearchOptionsSection';
import { useNuvioCreatePrefill } from '@/features/setup/nuvio/prefill';
import { Accordion } from '@/features/setup/shared/Accordion';
import { ConfirmModal } from '@/features/setup/shared/Modal';
import { useWizardStep } from '@/features/setup/shared/WizardStepper';
import { RdCatalogSelect } from '@/features/setup/shared/sections';
import { ApiKeysAccordion, IntegrationsAccordion, useSetupConnections } from '@/features/setup/shared/ApiKeysSection';
import { WatchHistorySection, historyAvailabilityFrom, historyRowsOn } from '@/features/setup/shared/WatchHistorySection';
import { watchHistoryForConfig } from '@/features/setup/shared/watch-history';
import { BadgePackStrip, StreamStylePicker, usePresetPicker } from '@/features/setup/shared/tier/TierPickers';
import { useTierPreview } from '@/features/setup/shared/tier/TierPreview';
import { TierStep } from '@/features/setup/shared/tier/TierChrome';
import { INSTALL_FORM_ID } from '@/features/setup/shared/tier/TierInstall';
import { ShellSidebar, TierShell } from '@/features/setup/shared/tier/TierShell';
import { HomeLayoutSheet } from '@/features/setup/shared/tier/HomeLayoutSheet';
import { turnstileReady } from '@/features/setup/shared/turnstile';
import { optionalChecks, posterFacts, preferenceFacts, requiredChecks, setupCompletion, stepBlocker } from '@/features/setup/shared/tier/shell-model';
import {
  homeLayoutCollections, homeLayoutCount, homeLayoutItemsInOrder, homeLayoutRows, moveHomeOrder, reconcileHomeOrder,
} from '@/features/setup/shared/home-layout';
import '@/features/setup/shared/tier/tier.css';
import { badgeForSnapshot, snapshotToFullDraft, useEditSnapshot, type EditMode } from '@/features/setup/shared/edit-mode';
import { EMPTY_METADATA_EXTRAS, MetadataExtras, type MetadataExtrasDraft } from '@/features/setup/full/MetadataExtras';
import { NUVIO_USENET_HOME_SOURCES, nuvioUsenetSpecials } from '@/features/setup/shared/collection-doc';
import { EMPTY_FILTER_SETS, FilterSets, type FilterSetsDraft } from '@/features/setup/full/FilterSets';
import { EMPTY_MEDIA_SETS, FilterMediaSets, mediaSetsSummary, type MediaSetsDraft } from '@/features/setup/partial/FilterMediaSets';
import { CustomStreamsSection } from '@/features/setup/full/CustomStreamsSection';
import { cleanWatchlistDraft, type WatchlistDraftMap } from '@/features/setup/resolver/api';
import { BADGE_PACKS, DEFAULT_BADGE_PACK } from '@/features/setup/shared/BadgePackPicker';
import { toast } from '@/features/setup/shared/Toast';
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
import { folderSourceCount, hubPrefix, normalizeHomeOrder, ownedFranchiseMarker, ownedFranchiseOn as franchiseRowsOn, OWNED_DEFAULT_TITLE, type CollectionDoc, type HomeRowDoc } from '@/features/setup/shared/collection-doc';
import { CollectionStudio } from '@/features/setup/full/collections/CollectionStudio';
import { COLLECTION_PRESETS, applyCollectionPreset, isPresetSupported } from '@/features/setup/shared/collection-presets';
import { DestinationStep } from '@/features/setup/full/DestinationStep';
import { ReviewStep } from '@/features/setup/full/ReviewStep';
import { CreatingSetup } from '@/features/setup/shared/CreatingSetup';
import { ensureFreshNuvio, nuvioTokenExpired, type PlatformConnection } from '@/features/setup/full/platform-login';
import {
  EMPTY_FORMATTING,
  FormattingSection,
  type FormattingDraft,
} from '@/features/setup/shared/FormattingSection';
import { EMPTY_POSTERS, PostersSection, type PostersDraft } from '@/features/setup/shared/PostersSection';
import { useCreateSetup } from '@/features/setup/shared/useCreateSetup';
import { clearFullDraft, loadFullDraft, saveFullDraft, type FullDraft } from '@/features/setup/full/full-draft';
import { useRestoreToast } from '@/features/setup/shared/Toast';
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
import {
  POSTER_PROVIDERS,
  PROVIDER_KEY_FIELDS,
  STREAM_PRESETS,
  cleanKeys,
  providerSelection,
  providerSelectionWithSaved,
  pruneConfig,
  type CustomStreamRow,
  type SetupKeysDraft,
} from '@/features/setup/shared/config-contract';
import { same } from '@/features/setup/shared/same';
import { useUserLists } from '@/features/setup/shared/user-lists';

// Move In: the 8-step Collections spine (Docs/plans/v5.5-move-in-scoping.md).
// Stages 2-6 fill in the destination connection, provider skins, collections
// studio, home-row builder, badge packs and review. The rail stays fixed.
export const FULL_SECTIONS = [
  { id: 'connect', title: 'Connect', icon: '📍' },
  { id: 'setup', title: 'Setup', icon: '⚙️' },
  { id: 'home', title: 'Home', icon: '🏠' },
  { id: 'collections', title: 'Collections', icon: '🗂️' },
  { id: 'review', title: 'Protect', icon: '🔒' },
] as const;

export const FULL_SECTION_IDS = FULL_SECTIONS.map((section) => section.id);

type PlatformId = 'nuvio' | 'stremio';

const INITIAL_KEYS: SetupKeysDraft = {};

// Mirrors the other tiers: anything entered that creation hasn't consumed
// yet. The draft persists every keystroke (refresh-safe until creation or
// reset wipes it); the sidebar banner says so while this is true.
export function isFullDirty(state: {
  platform: string;
  rdCatalog: string;
  name: string;
  keys: SetupKeysDraft;
  formatting: FormattingDraft;
  posters: PostersDraft;
  homeRows: HomeRowDoc[];
  badgePack: string;
  customBadgeUrl: string;
  collections: CollectionDoc[];
  packs: string[];
  meta: MetadataExtrasDraft;
  filterSets: FilterSetsDraft;
  mediaSets?: MediaSetsDraft;
  addons: string[];
  customStreams: CustomStreamRow[];
  watchlist: WatchlistDraftMap;
}): boolean {
  if (state.platform !== 'nuvio' || state.rdCatalog !== 'merge') return true;
  if (state.name.trim() !== '') return true;
  if (Object.keys(cleanKeys(state.keys)).length > 0) return true;
  if (state.homeRows.length > 0 || state.collections.length > 0 || state.packs.length > 0) return true;
  if (state.addons.length > 0 || state.customStreams.length > 0) return true;
  if (Object.keys(state.watchlist ?? {}).length > 0) return true;
  if (state.customBadgeUrl.trim() !== '') return true;
  return (
    !same(state.formatting, EMPTY_FORMATTING) ||
    !same(state.posters, EMPTY_POSTERS) ||
    !same(state.meta, EMPTY_METADATA_EXTRAS) ||
    !same(state.filterSets, EMPTY_FILTER_SETS) ||
    !same(state.mediaSets ?? EMPTY_MEDIA_SETS, EMPTY_MEDIA_SETS) ||
    state.badgePack !== DEFAULT_BADGE_PACK
  );
}

// A draft is stored on mount (pristine included) and Move In keeps it in
// localStorage, so "a draft exists" is not "the user typed something". Judge a
// restore by the same rule that drives the banner.
export function fullDraftHasContent(draft: FullDraft): boolean {
  return isFullDirty(draft);
}

// Nuvio built-in Usenet mode always carries the LeLibrary Specials collection,
// so it is a visible, editable card in the Collections studio and gets pushed
// with the rest. One copy only: toggling the mode twice never duplicates it.
const USENET_SPECIALS_ID = 'collection-lelibrary-specials';

export function withUsenetSpecials(list: CollectionDoc[], on: boolean): CollectionDoc[] {
  if (!on || list.some((collection) => collection.id === USENET_SPECIALS_ID)) return list;
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return [...list, nuvioUsenetSpecials(origin)];
}

// One page, two modes: create (draft kept in this browser, ends in Review) and
// edit (seeded from the saved setup at /{uuid}, ends in Save and publish).
// `previewOpen` starts with the Preview open (tests only).
export function FullSetupPage({ edit, previewOpen }: { edit?: EditMode; previewOpen?: boolean } = {}) {
  const [restored] = useState<FullDraft | null>(() => (edit ? snapshotToFullDraft(edit.initial) : loadFullDraft()));
  const [platform, setPlatform] = useState<PlatformId>(restored?.platform ?? 'nuvio');
  const [pushConn, setPushConn] = useState<PlatformConnection | null>(restored?.pushConn ?? null);
  // A Nuvio login restored from a draft or a saved setup is often past
  // its short expiry. Renew it with its refresh token so the public collection
  // browser and profile list get a working session instead of "JWT expired".
  useEffect(() => {
    if (pushConn?.platform !== 'nuvio' || !pushConn.nuvioRefresh || !nuvioTokenExpired(pushConn.nuvioToken)) return;
    let cancelled = false;
    ensureFreshNuvio(pushConn).then((next) => { if (!cancelled) setPushConn(next); }).catch(() => { /* Step 1 shows the reconnect prompt */ });
    return () => { cancelled = true; };
    // Keyed on the token, not the connection, so the refreshed connection this
    // sets cannot re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushConn?.nuvioToken]);
  const [rdCatalog, setRdCatalog] = useState(restored?.rdCatalog ?? 'merge');
  const [name, setName] = useState(restored?.name ?? '');
  const [keys, setKeys] = useState<SetupKeysDraft>(restored?.keys ?? INITIAL_KEYS);
  const [formatting, setFormatting] = useState<FormattingDraft>(restored?.formatting ?? EMPTY_FORMATTING);
  const [posters, setPosters] = useState<PostersDraft>(restored?.posters ?? EMPTY_POSTERS);
  const [homeRows, setHomeRows] = useState<HomeRowDoc[]>(restored?.homeRows ?? []);
  // The person's own Home order (doc ids). Empty = collections lead, then the
  // Home rows, which is how every setup started.
  const [homeOrder, setHomeOrder] = useState<string[]>(edit?.initial.homeOrder ?? []);
  const [badgePack, setBadgePack] = useState(restored?.badgePack ?? DEFAULT_BADGE_PACK);
  // The typed custom URL lives apart from pack URLs: picking "Choose your
  // own" always opens a blank field, never the last pack's URL.
  const [customBadgeUrl, setCustomBadgeUrl] = useState(restored?.customBadgeUrl ?? '');
  const badgeUrl = badgePack === 'custom' ? customBadgeUrl : '';
  const [collections, setCollections] = useState<CollectionDoc[]>(
    () => withUsenetSpecials(restored?.collections ?? [], restored?.meta?.nuvioUsenet === true),
  );
  const [packs, setPacks] = useState<string[]>(restored?.packs ?? []);
  const [meta, setMeta] = useState<MetadataExtrasDraft>(restored?.meta ? { ...EMPTY_METADATA_EXTRAS, ...restored.meta } : EMPTY_METADATA_EXTRAS);
  const [filterSets, setFilterSets] = useState(restored?.filterSets ?? EMPTY_FILTER_SETS);
  const [mediaSets, setMediaSets] = useState<MediaSetsDraft>(restored?.mediaSets ?? EMPTY_MEDIA_SETS);
  const [addons, setAddons] = useState<string[]>(restored?.addons ?? []);
  const [customStreams, setCustomStreams] = useState<CustomStreamRow[]>(restored?.customStreams ?? []);
  // Opt-in Nuvio player choices; absent/off leaves the user's Nuvio alone.
  const [nuvioPlayback, setNuvioPlayback] = useState<NuvioPlaybackDraft>(
    restored?.nuvioPlayback ? cleanNuvioPlayback(restored.nuvioPlayback) : EMPTY_NUVIO_PLAYBACK,
  );
  const [nuvioHideUnreleased, setNuvioHideUnreleased] = useState<NuvioHideUnreleased>(
    restored?.nuvioHideUnreleased ?? DEFAULT_NUVIO_HIDE_UNRELEASED,
  );
  // Settings the Nuvio profile already has are filled in after sign-in.
  useNuvioCreatePrefill({
    enabled: !edit, platform, connection: pushConn, onConnection: setPushConn,
    playback: nuvioPlayback, setPlayback: setNuvioPlayback,
    unreleased: nuvioHideUnreleased, setUnreleased: setNuvioHideUnreleased,
  });
  const [libraryRows, setLibraryRows] = useState<LibraryRowsDraft>(restored?.libraryRows ?? EMPTY_LIBRARY_ROWS);
  const [customAddons, setCustomAddons] = useState<CustomAddonRef[]>(restored?.customAddons ?? []);
  const customAddonActions = useCustomAddonActions({
    custom: customAddons, setCustom: setCustomAddons, setKeys, addons, setAddons,
    onRemoveKey: edit?.onRemoveKey,
  });
  const [externalTimeoutMs, setExternalTimeoutMs] = useState<number | undefined>(restored?.externalTimeoutMs);
  const [earlyReturnOnOwned, setEarlyReturnOnOwned] = useState(restored?.earlyReturnOnOwned === true);
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [customIndexers, setCustomIndexers] = useState<IndexerBoxRef[]>(restored?.customIndexers ?? []);
  const [preferredGroups, setPreferredGroups] = useState<string[]>(restored?.preferredGroups ?? []);
  const [maxPerResolution, setMaxPerResolution] = useState<Record<string, number>>(restored?.maxPerResolution ?? {});
  const [streamsTab, setStreamsTab] = useState<'sources' | 'accounts' | 'rules'>('sources');
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);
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
  const indexerBoxActions = useIndexerBoxActions({
    custom: customIndexers, setCustom: setCustomIndexers, setKeys, addons, setAddons,
    onRemoveKey: edit?.onRemoveKey,
  });
  const [watchlist, setWatchlist] = useState<WatchlistDraftMap>(restored?.watchlist ?? {});
  // "Your lists" (v6) for the Home rows and folder pickers: the services this
  // setup has (draft connects, typed MDBList key, saved connections) and
  // where its MDBList lists come from.
  const connections = useSetupConnections(edit, watchlist, setWatchlist);
  // Watch history (v6): the sources this setup has, for the card and the
  // Continue Watching / Up Next shelves.
  const historyAvailable = historyAvailabilityFrom({
    nuvioLogin: Boolean(pushConn?.platform === 'nuvio' && platform === 'nuvio' && pushConn.nuvioToken)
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
  const [confirmReset, setConfirmReset] = useState(false);
  // The Home layout sheet (the shell's Arrange home).
  const [layoutOpen, setLayoutOpen] = useState(false);
  const wizard = useWizardStep(FULL_SECTIONS.length);
  // Stay on the page after creation: the review step turns into the push
  // desk (seal + push + watchlists) once the UUID + password exist.
  const creation = useCreateSetup('full', { navigateToSetup: false, loader: true });
  const pickPreset = usePresetPicker(formatting, setFormatting);

  useEffect(() => {
    if (edit) return;
    saveFullDraft({
      platform, rdCatalog, name, keys, formatting, posters, homeRows,
      badgePack, customBadgeUrl, collections, packs, meta, filterSets, mediaSets,
      addons, customStreams, nuvioPlayback, nuvioHideUnreleased, libraryRows, customAddons, customIndexers, externalTimeoutMs, earlyReturnOnOwned, preferredGroups, maxPerResolution, watchlist, pushConn,
    });
  }, [edit, platform, rdCatalog, name, keys, formatting, posters, homeRows, badgePack, customBadgeUrl, collections, packs, meta, filterSets, mediaSets, addons, customStreams, nuvioPlayback, nuvioHideUnreleased, libraryRows, customAddons, customIndexers, externalTimeoutMs, earlyReturnOnOwned, preferredGroups, maxPerResolution, watchlist, pushConn]);

  useRestoreToast(!edit && restored !== null && fullDraftHasContent(restored));

  const seed = edit?.initial;
  useEditSnapshot(edit, seed ? {
    ...seed, name, keys, platform, rdCatalog, connection: pushConn, posters, formatting,
    badgePack: badgeForSnapshot(seed, badgePack, customBadgeUrl, (id) => BADGE_PACKS.find((entry) => entry.id === id)?.url ?? ''),
    meta, filterSets, mediaSets, homeRows, homeOrder, collections, packs, addons, customStreams, nuvioPlayback, nuvioHideUnreleased, libraryRows, customAddons, customIndexers, externalTimeoutMs, earlyReturnOnOwned, preferredGroups, maxPerResolution,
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
    setPlatform('nuvio');
    setRdCatalog('merge');
    setName('');
    setKeys(INITIAL_KEYS);
    setFormatting(EMPTY_FORMATTING);
    setPosters(EMPTY_POSTERS);
    setBadgePack(DEFAULT_BADGE_PACK);
    setCustomBadgeUrl('');
    setHomeRows([]);
    setCollections([]);
    setPacks([]);
    setMeta(EMPTY_METADATA_EXTRAS);
    setFilterSets(EMPTY_FILTER_SETS);
    setMediaSets(EMPTY_MEDIA_SETS);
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
    setWatchlist({});
    setPushConn(null);
    setConfirmReset(false);
    clearFullDraft();
    wizard.go(0);
  }

  // One draft builder for submit and preview so the preview can never drift
  // from what creation saves. Pre-creation watchlist connects ride in the
  // keys envelope and seal at creation like every other secret.
  function buildDraft() {
    const watchlistKeys = cleanWatchlistDraft(watchlist);
    const playback = nuvioPlaybackForConfig(nuvioPlayback);
    const hideUnreleased = nuvioHideUnreleasedForConfig(nuvioHideUnreleased);
    return {
      config: withLibraryRowNames(libraryRows, pruneConfig({
        provider: providerSelection(keys),
        wizardPlatform: platform,
        rdCatalog,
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
        collections: withUsenetSpecials(collections, meta.nuvioUsenet),
        nuvioCollectionPacks: packs,
        collectionHomeRows: homeRows,
        catalogFranchises: franchiseRowsOn(homeRows),
        watchlistHomeManaged: true,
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
        streamAddons: addons,
        customAddons,
        customIndexers,
        ...(externalTimeoutMs ? { externalTimeoutMs } : {}),
        ...(earlyReturnOnOwned ? { earlyReturnOnOwned: true } : {}),
        ...(preferredGroups.length > 0 ? { preferredGroups } : {}),
        ...(Object.keys(maxPerResolution).length > 0 ? { maxPerResolution } : {}),
        customStreams,
      })),
      keys: Object.keys(watchlistKeys).length > 0
        ? { ...cleanKeys(keys), watchlist: watchlistKeys }
        : cleanKeys(keys),
    };
  }

  // The Preview reads the same draft creation saves (its config, never its keys).
  const preview = useTierPreview(edit, {
    tier: 'full', platform, config: () => buildDraft().config, keys, formatting,
    connected: [...(['simkl', 'anilist'] as const).filter((provider) => connections.linked(provider)), ...(historyAvailable.nuvio ? ['nuvio'] : [])],
    badgePack: { pack: badgePack, url: badgeUrl }, posterStyle: posters.provider, name,
  }, previewOpen);

  function submit() {
    const draft = buildDraft();
    void creation.create(
      { name, config: draft.config, keys: draft.keys, connection: pushConn?.platform === platform ? pushConn : null },
    ).then((ok) => { if (ok) clearFullDraft(); });
  }

  function parseGb(value: string): number {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  function importPublicCollections(cols: CollectionDoc[]) {
    setCollections((prev) => {
      const known = new Set(prev.map((collection) => collection.id));
      return [...prev, ...cols.filter((collection) => !known.has(collection.id))];
    });
  }

  const providerPrefix = hubPrefix(providerSelectionWithSaved(keys, edit?.savedServices ?? []));
  // The Hub and Movie Collections are built from the debrid library, so they
  // lock when no provider key is present (typed now, or saved on the server
  // and never revealed back to this page).
  const hasDebridKey = PROVIDER_KEY_FIELDS.some(({ field }) => String(keys[field] ?? '').trim() !== '')
    || Boolean(edit?.savedServices.some((saved) => PROVIDER_KEY_FIELDS.some(({ field }) => String(field) === saved)));
  const ownedMarker = homeRows.find((row) => row._nativeFranchiseCollection === true) ?? null;
  const ownedFranchiseOn = ownedMarker !== null;

  function toggleOwnedFranchise(on: boolean, slot?: number) {
    if (on) {
      if (!providerPrefix) {
        toast('Connect a debrid provider to build owned movie collections', 'error');
        return;
      }
      if (!ownedFranchiseOn) {
        // A new Movie Collections card goes after the collections already there,
        // unless the caller names its place (LeLibrary Special: under the Hub).
        setHomeRows(normalizeHomeOrder([...homeRows, ownedFranchiseMarker(homeRows.length, slot ?? collections.length)], platform));
      }
    } else {
      setHomeRows(normalizeHomeOrder(homeRows.filter((row) => row._nativeFranchiseCollection !== true), platform));
    }
  }

  // Movie Collections on the Collections page (Nuvio): its slot and name live
  // on the marker row.
  function updateOwnedFranchise(patch: { slot?: number | null; title?: string }) {
    setHomeRows((rows) => rows.map((row) => {
      if (row._nativeFranchiseCollection !== true) return row;
      const next: HomeRowDoc = { ...row };
      if (patch.slot !== undefined) {
        if (patch.slot === null) delete next.collectionSlot;
        else next.collectionSlot = patch.slot;
      }
      if (patch.title !== undefined) {
        // Empty = Nuvio's own name for it; anything typed renames it.
        const title = patch.title.slice(0, 80);
        next.title = title.trim() ? title : OWNED_DEFAULT_TITLE;
        next.customTitle = Boolean(title.trim());
      }
      return next;
    }));
  }
  const presetLabel = STREAM_PRESETS.find((preset) => preset.id === formatting.preset)?.name ?? formatting.preset;
  const artworkLabel = POSTER_PROVIDERS.find((p) => p.id === posters.provider)?.name ?? 'TMDB default';

  const badgeLabel = BADGE_PACKS.find((entry) => entry.id === badgePack)?.name ?? badgePack;
  const folderCount = collections.reduce((total, collection) => total + (collection.folders || []).length, 0);
  const sourceCount = collections.reduce((total, collection) => total + (collection.folders || []).reduce((sum, folder) => sum + folderSourceCount(folder), 0), 0);
  // The shell's sidebar and footer, from this page's own state.
  const keyState = { keys, savedServices: edit?.savedServices, nuvioUsenet: meta.nuvioUsenet };
  const required = requiredChecks(keyState);
  const optional = optionalChecks('full', keyState, (['simkl', 'anilist', 'trakt'] as const).filter((provider) => connections.linked(provider)));
  const lastStep = wizard.step === FULL_SECTIONS.length - 1;
  const blocked = stepBlocker(keyState, {
    editing: Boolean(edit), lastStep, result: Boolean(creation.result),
    password: { value: creation.password, confirmation: creation.confirmation },
    checkReady: turnstileReady(creation.turnstile),
  });
  const arrange = { count: homeLayoutCount(collections, homeRows, platform), onOpen: () => setLayoutOpen(true) };

  // One list on Nuvio: the sheet hands back the whole order and the setup
  // keeps it, so a Home row can sit above a collection.
  const layoutOrder = reconcileHomeOrder(homeOrder, collections, homeRows, platform);
  function moveLayoutItem(from: number, to: number) {
    setHomeOrder(moveHomeOrder(layoutOrder, from, to));
  }

  return (
    <section className="setup qs qs-tier ts-page">
      <TierShell
        tierLabel="Move In" name={name} editing={Boolean(edit)}
        steps={FULL_SECTIONS.map((section) => ({ id: section.id, label: edit && section.id === 'review' ? 'Save' : section.title }))}
        active={wizard.step} onStep={wizard.go}
        onPreview={preview.openPreview}
        arrange={arrange}
        done={Boolean(creation.result)}
        sidebar={(
          <ShellSidebar
            status={edit ? (edit.dirty ? 'unsaved' : 'saved') : 'draft'}
            onPreview={preview.openPreview}
            completion={setupCompletion(required, optional)} required={required} optional={optional}
            arrange={arrange}
            catalog={[
              { label: 'Home rows', value: String(homeLayoutRows(homeRows, platform).length) },
              { label: 'Collections', value: String(homeLayoutCollections(collections, homeRows, platform).length) },
              { label: 'Folders', value: String(folderCount) },
              { label: 'Sources', value: String(sourceCount) },
            ]}
            posters={posterFacts(artworkLabel, presetLabel, badgeLabel)}
            preferences={preferenceFacts({ lang: meta.lang, hideAnime: meta.hideAnime, hideAdult: meta.hideAdult, excludeCategories: meta.excludeCategories })}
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
        <TierStep id="connect" title="Connect" hidden={wizard.step !== 0} lede="Where this setup gets installed.">
          <DestinationStep
            profileName={name}
            platform={platform} onPlatform={setPlatform}
            connection={pushConn} onConnection={setPushConn}
            {...(edit ? { savedAccount: edit.savedAccount, onSavedProfile: edit.onSavedProfile } : {})}
          />
          <label className="setup-field qs-name">
            <span>Setup name</span>
            <input
              type="text" autoComplete="off" placeholder="e.g. Living room"
              value={name} onChange={(event) => setName(event.target.value)}
            />
          </label>
        </TierStep>
        <TierStep id="setup" title="Setup" hidden={wizard.step !== 1} lede="Everything about your library in one place. Open a section to change it; each one shows where it stands.">
          <div className="qs-accordions qs-setup-page">
            <ApiKeysAccordion keys={keys} onKeys={setKeys} edit={edit} revealSaved={revealEdit} nuvioUsenet={meta.nuvioUsenet} onNuvioUsenet={(next) => {
              setMeta({ ...meta, nuvioUsenet: next });
              setCollections((prev) => withUsenetSpecials(prev, next));
            }}>
              <div className="qs-catalogs"><RdCatalogSelect value={rdCatalog} onChange={setRdCatalog} /></div>
            </ApiKeysAccordion>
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
                  {streamNames.map((name, index) => (
                    <span className="sm-chain-pill" key={`${name}-${index}`}>{name}</span>
                  ))}
                  {addons.length + customAddons.length + customIndexers.length > 4 && (
                    <span className="sm-chain-pill is-more">{`+${addons.length + customAddons.length + customIndexers.length - 4} more`}</span>
                  )}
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
        <TierStep id="home" title="Home" hidden={wizard.step !== 2} lede="The rows on your home screen.">
          <HomeRowsSection
            rows={homeRows} onChange={setHomeRows} platform={platform} prefix={providerPrefix}
            lang={meta.lang} ownedInCollections
            hasMdblistKey={Boolean((keys.mdblistKey ?? '').trim()) || Boolean(edit?.savedServices.includes('mdblistKey'))}
            userLists={userLists}
          />
        </TierStep>
        <TierStep id="collections" title="Collections" hidden={wizard.step !== 3} lede="Folders with artwork, Quick Packs and the Nuvio public browser.">
          <CollectionStudio
            collections={collections} onChange={setCollections} providerPrefix={providerPrefix}
            platform={platform} packs={packs} onPacks={setPacks}
            ownedOn={ownedFranchiseOn} onToggleOwned={toggleOwnedFranchise}
            owned={platform === 'nuvio' && ownedMarker ? { slot: ownedMarker.collectionSlot ?? null, title: ownedMarker.customTitle ? ownedMarker.title : '' } : null}
            onOwned={updateOwnedFranchise}
            lang={meta.lang}
            hideAnime={meta.hideAnime === true}
            hasMdblistKey={Boolean((keys.mdblistKey ?? '').trim()) || Boolean(edit?.savedServices.includes('mdblistKey'))}
            hasDebridKey={hasDebridKey}
            presets={isPresetSupported(platform) ? COLLECTION_PRESETS : []}
            onAddPreset={isPresetSupported(platform) ? (preset) => {
              setCollections((rows) => applyCollectionPreset(preset, rows));
              setOpenCollectionId(`collection-preset-${preset.id}`);
            } : undefined}
            defaultOpenId={openCollectionId}
            userLists={userLists}
            nuvioToken={pushConn?.platform === 'nuvio' ? pushConn.nuvioToken ?? null : null}
            {...(edit && edit.savedAccount && edit.editToken ? { savedSetup: { uuid: edit.uuid, editToken: edit.editToken } } : {})}
          />
        </TierStep>
        {edit ? (
          <TierStep id="review" title="Save and publish" hidden={wizard.step !== 4} lede="Nothing changes until you save. Your install link stays the same.">
            {edit.renderFinish({})}
          </TierStep>
        ) : (
        <TierStep id="review" title="Protect your setup" hidden={wizard.step !== 4} lede="This password only guards changes. Watching never asks for it.">
          <ReviewStep
            password={creation.password} confirmation={creation.confirmation} error={creation.error}
            onPassword={creation.setPassword} onConfirmation={creation.setConfirmation}
            onSubmit={submit} created={creation.result}
            turnstile={creation.turnstile} active={lastStep}
            name={name}
            platform={platform} pushConn={pushConn}
            onPlatform={setPlatform} onPushConn={setPushConn}
            counts={{
              homeRows: homeRows.filter((row) => row.enabled !== false).length,
              collections: collections.length,
              folders: folderCount,
              lang: meta.lang,
            }}
            collections={collections} onImportCollections={importPublicCollections}
          />
        </TierStep>
        )}
      </TierShell>
      <HomeLayoutSheet
        open={layoutOpen} onClose={() => setLayoutOpen(false)}
        items={homeLayoutItemsInOrder(collections, homeRows, platform, layoutOrder)}
        onMove={moveLayoutItem}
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

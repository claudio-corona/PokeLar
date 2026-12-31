import {visiblePoll} from './services/visiblePoll';
import {AudioProvider} from './components/audio/RegiaAudio';
import {SilphLiveObserver,useSilphLivePlayer} from './components/locations/react/SilphLive';
import { usePlayerSync } from './components/battle/battleModel';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { screenLoadFailure } from './components/ScreenLoadFailure';
import { AccessGateScreen } from './components/AccessGateScreen';
import { DexTouchScreen } from './components/touchscreen/DexTouchScreen';
import { TopNav } from './components/TopNav';
import { PokelarChassis } from './components/PokelarChassis';
import { SlotManager } from './components/SlotManager';
import { SynergiesView } from './components/SynergiesView';
import { SilphDatasheetModal } from './components/SilphDatasheetModal';
import { DiceSimulatorModal } from './components/DiceSimulatorModal';
import { hasSecretBlackModule } from './utils/pokemonHelpers';
import type { BorsaItem, CloudTrainerBundle, PokedexEntry, PokemonMember, PokelarConfig, TrainerStatus } from './types/pokelar';
import {
  AuthUser, AuthGateState, initAuth, googleSignIn, logout, getInitialAssignedTrainerBundle, getBackendSessionToken, refreshSessionMe, getCampaignClient, getCampaignMembership
} from './services/googleAuth';
import type { MasterEncyclopediasData } from './services/masterCatalog';
import {
  fetchMasterBootstrapFromCloudDb, fetchMyTrainerFromCloudDb, syncMyTrainerToCloudDb,
  upsertMyPokedexEntryInDb, logDexScanInDb, invalidateCloudMasterCache
} from './services/cloudDbClient';
import { pokelarAudio } from './utils/audio';
import { mapModuleIdToScreenApp, resetModuleRolls } from './utils/moduleRollStore';
import { useMobilePlatform } from './hooks/useMobilePlatform';
import { MobileSlotsView } from './components/MobileSlotsView';
import { AppNavTab, MobileBottomNav, MobileMoreView } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/PWAInstallButton';

const PlayerLocationWorkspace = lazy(() => import('./components/locations/react/PlayerLocationWorkspace')
  .then(module => ({ default: module.PlayerLocationWorkspace })).catch(screenLoadFailure));
const MasterAdminModal = lazy(() => import('./components/MasterAdminModal')
  .then(module => ({ default: module.MasterAdminModal })).catch(screenLoadFailure));

export default function App({onOpenAdmin,onChangeCampaign}:{onOpenAdmin?:()=>void;onChangeCampaign?:()=>void}={}) {
  const { isFramelessMobile } = useMobilePlatform();

  const [activeTab, setActiveTab] = useState<AppNavTab>('interface');
  const [synergyCatalogReturn, setSynergyCatalogReturn] = useState<AppNavTab>('interface');
  const openSynergyCatalog = () => {
    setSynergyCatalogReturn(activeTab);
    setActiveTab('synergies');
  };

  useEffect(() => {
    if (!isFramelessMobile && activeTab === 'more') {
      setActiveTab('interface');
    }
  }, [isFramelessMobile, activeTab]);

  const [authGate, setAuthGate] = useState<AuthGateState | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [slot1, setSlot1] = useState<string | null>(null);
  const [slot2, setSlot2] = useState<string | null>(null);
  const [slot3, setSlot3] = useState<string | null>(null);
  // Synchronous mirror of the installed slots: several onSetSlot calls within the same
  // action (e.g. "eject all") must compose, but React state is still stale mid-burst.
  const slotsIntent = useRef<[string | null, string | null, string | null]>([null, null, null]);
  const slotsSyncTimer = useRef<number | undefined>(undefined);
  const [pokemonSquad, setPokemonSquad] = useState<PokemonMember[]>([]);
  const [species, setSpecies] = useState<PokedexEntry[]>([]);
  const [pokedexUpdates, setPokedexUpdates] = useState<CloudTrainerBundle['pokedexUpdates']>([]);
  const [pokelarConfig, setPokelarConfig] = useState<PokelarConfig>();
  const [inventorySnapshot, setInventorySnapshot] = useState<{items: BorsaItem[]; token?: string}>({items: []});
  const borsaItems = inventorySnapshot.items;
  const [trainerStatus, setTrainerStatus] = useState<TrainerStatus | null>(null);
  const [masterEncyclopedias, setMasterEncyclopedias] = useState<MasterEncyclopediasData | null>(null);
  const [masterModalOpen, setMasterModalOpen] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const inventorySave = useRef(Promise.resolve());
  const inventoryRevision = useRef(0);
  const teamVersion=useRef<number|undefined>(undefined);
  const pokedexEntries = useMemo(() => species.map((entry) => {
    const update = pokedexUpdates.find((item) => item.speciesId && entry.speciesId
      ? item.speciesId === entry.speciesId
      : item.dexNumber === entry.dexNumber);
    return update ? { ...entry, seen: update.seen, caught: update.caught, notes: update.notes } : entry;
  }), [species, pokedexUpdates]);
  const isMaster = user?.role === 'master';
  const itemCatalog = masterEncyclopedias?.items ?? [];
  const membership=getCampaignMembership();
  const campaignClient=membership?getCampaignClient():undefined;

  const clearCachedPlayerSession = () => {
    teamVersion.current=undefined;
    setPokemonSquad([]);
    setSpecies([]);
    setPokedexUpdates([]);
    setSlot1(null);
    setSlot2(null);
    setSlot3(null);
    slotsIntent.current=[null,null,null];
    if(slotsSyncTimer.current!==undefined){clearTimeout(slotsSyncTimer.current);slotsSyncTimer.current=undefined;}
    ++inventoryRevision.current;
    setInventorySnapshot({items: []});
    setTrainerStatus(null);
    setPokelarConfig(undefined);
    setMasterEncyclopedias(null);
    setMasterModalOpen(false);
    setDataError(null);
    invalidateCloudMasterCache();
    resetModuleRolls();
  };

  const applyCloudTrainerBundle = (bundle: CloudTrainerBundle | null) => {
    teamVersion.current=bundle?.teamVersion;
    setPokemonSquad(bundle?.members ?? []);
    setTrainerStatus(bundle?.trainerStatus ?? null);
    setInventorySnapshot({items: bundle?.borsaItems ?? [], token: bundle?.inventorySnapshotToken});
    setPokedexUpdates(bundle?.pokedexUpdates ?? []);
    setPokelarConfig(bundle?.pokelarConfig ?? undefined);
    const slots = bundle?.pokelarConfig?.installedSlots;
    setSlot1(slots?.[0] || null);
    setSlot2(slots?.[1] || null);
    setSlot3(slots?.[2] || null);
    slotsIntent.current=[slots?.[0] || null, slots?.[1] || null, slots?.[2] || null];
  };

  useEffect(()=>{
    if(import.meta.env?.VITE_CF_SYNC!=='1'||membership?.role!=='trainer'||!campaignClient)return;
    let active=true;
    const stop=visiblePoll(async()=>{
      await inventorySave.current;
      if(!active)return;
      const revision=inventoryRevision.current;
      try{
        const result=await campaignClient.scoped<{items:BorsaItem[];token:string;teamVersion:number}>('/api/trainers/me/inventory');
        if(!active||revision!==inventoryRevision.current)return;
        if(result.teamVersion!==teamVersion.current){
          invalidateCloudMasterCache();
          await refreshTrainer();
          return;
        }
        setInventorySnapshot(current=>current.token===result.token?current:{items:result.items,token:result.token});
      }catch{ /* Keep the last snapshot on connection loss. Writes verify the token. */ }
    },180000,180000,'inventory');
    return ()=>{active=false;stop();};
  },[membership?.campaignId,membership?.trainerId,membership?.revision,membership?.role]);

  const refreshTrainer = async () => {
    const session = getBackendSessionToken();
    const revision = ++inventoryRevision.current;
    try {
      const bundle = await fetchMyTrainerFromCloudDb();
      if (!session || session !== getBackendSessionToken() || revision !== inventoryRevision.current) return;
      applyCloudTrainerBundle(bundle);
      const trainerId = bundle?.trainerId ?? null;
      setUser((current) => current && (current.trainerId ?? null) !== trainerId ? { ...current, trainerId } : current);
    } catch (error) {
      if (session === getBackendSessionToken() && revision === inventoryRevision.current) {
        setInventorySnapshot(current => ({items: current.items}));
        setDataError(String(error));
      }
    }
  };

  const handleRefreshMasterEncyclopedias = async (forceRefresh = false) => {
    const session = getBackendSessionToken();
    if (!session) return;
    const bootstrap = await fetchMasterBootstrapFromCloudDb(forceRefresh);
    if (session !== getBackendSessionToken()) return;
    if (!bootstrap) {
      setDataError('Cataloghi della campagna non disponibili.');
      return;
    }
    setDataError(null);
    const { encyclopedias } = bootstrap;
    setSpecies(encyclopedias.species.map((entry) => ({
      speciesId: entry.id, dexNumber: entry.dexNumber, name: entry.catalogName ?? entry.name,
      types: entry.types.join(' / '), seen: false, caught: false, gen: entry.gen
    })));
    setMasterEncyclopedias({
      ...encyclopedias,
      warehouse: encyclopedias.warehouse.map((item) => ({ ...item, imageUrl: item.imageUrl ?? undefined, cost: item.cost ?? undefined })),
      mensa: encyclopedias.mensa.map((item) => ({ ...item, imageUrl: item.imageUrl ?? undefined, cost: item.cost ?? undefined, scorta: item.scorta ?? undefined })),
      movePropertyNotes: encyclopedias.movePropertyNotes.map((entry) => ({ label: entry.label, comment: entry.comment ?? '' })),
      source: 'cloudways_db',
      lastUpdated: encyclopedias.lastUpdated ?? '',
      tabsConnected: { warehouse: true, mensa: true, items: true, moves: true, abilities: true }
    });
  };

  useEffect(() => initAuth(
    (currentUser) => {
      setAuthGate(null);
      setUser(currentUser);
      const initialBundle = getInitialAssignedTrainerBundle();
      if (initialBundle) applyCloudTrainerBundle(initialBundle);
      else if (currentUser.trainerId) void refreshTrainer();
      else applyCloudTrainerBundle(null);
    },
    (gate) => {
      setAuthGate(gate);
      setUser(null);
      clearCachedPlayerSession();
    }
  ), []);

  useEffect(() => {
    if (user) void handleRefreshMasterEncyclopedias();
  }, [user]);

  const handleSignIn = async (forceSelect = false) => {
    try {
      pokelarAudio.playClick();
      const result = await googleSignIn(forceSelect);
      setAuthGate(result.gate);
    } catch (error) {
      setDataError(String(error));
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    clearCachedPlayerSession();
  };

  // Audio mute state
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Dice simulation modal state
  const [diceModalOpen, setDiceModalOpen] = useState<boolean>(false);
  const [diceTargetModule, setDiceTargetModule] = useState<string | null>(null);
  const [diceInitialCount, setDiceInitialCount] = useState<number>(4);
  const [diceCustomTitle, setDiceCustomTitle] = useState<string | null>(null);
  const [diceAutoRoll, setDiceAutoRoll] = useState<boolean>(false);
  const [targetScreenApp, setTargetScreenApp] = useState<string | null>(null);

  const handleToggleMute = () => {
    const newState = pokelarAudio.toggleMute();
    setIsMuted(newState);
  };

  const handleSetSlot = (slotNum: 1 | 2 | 3, moduleId: string | null) => {
    if (pokelarConfig && moduleId && (moduleId === 'NERO'
      ? !hasSecretBlackModule(pokelarConfig, borsaItems)
      : !pokelarConfig.installableModuleIds.includes(moduleId))) return;
    // Compose from the synchronous intent mirror, not React state: a single action
    // (e.g. "eject all") calls this three times in one tick while state is still stale.
    const [cur1, cur2, cur3] = slotsIntent.current;
    let next1 = cur1;
    let next2 = cur2;
    let next3 = cur3;
    if (moduleId) {
      // Ensure a module cannot be installed in more than one slot simultaneously
      if (slotNum !== 1 && next1 === moduleId) next1 = null;
      if (slotNum !== 2 && next2 === moduleId) next2 = null;
      if (slotNum !== 3 && next3 === moduleId) next3 = null;
    }
    if (slotNum === 1) next1 = moduleId;
    if (slotNum === 2) next2 = moduleId;
    if (slotNum === 3) next3 = moduleId;

    slotsIntent.current=[next1,next2,next3];
    setSlot1(next1);
    setSlot2(next2);
    setSlot3(next3);

    if (getBackendSessionToken() && user?.trainerId) {
      // Coalesce a burst into one sync: concurrent slot writes collide on the roster
      // revision (ROSTER_STALE) and only the last would survive.
      if(slotsSyncTimer.current!==undefined)clearTimeout(slotsSyncTimer.current);
      slotsSyncTimer.current=window.setTimeout(()=>{
        slotsSyncTimer.current=undefined;
        const [s1,s2,s3]=slotsIntent.current;
        syncMyTrainerToCloudDb({
          installedSlots: [s1,s2,s3]
        }).catch((error) => setDataError(String(error)));
      },0);
    }
  };

  const handleBorsaItemsChange = (items: BorsaItem[], alreadySaved = false, trainerId = trainerStatus?.id,
      expectedToken = inventorySnapshot.token) => {
    const session = getBackendSessionToken();
    if (!session) return Promise.reject(new Error('Accedi per modificare la Borsa.'));
    // Capture the token from the snapshot that produced this edit, never from a later ref.
    // Server operations may return rows without a token; refresh rather than pairing them with an old token.
    const save = inventorySave.current.then(async () => {
      if (session !== getBackendSessionToken()) throw new Error('Sessione cambiata.');
      if (!alreadySaved) {
        if (trainerId == null || !expectedToken) {
          await refreshTrainer();
          throw new Error('Aggiorna la Borsa prima di modificarla.');
        }
        try {
          await syncMyTrainerToCloudDb({borsaItems: items, expectedTrainerId: trainerId, expectedInventoryToken: expectedToken});
        } catch (error) {
          // No automatic resubmission: the user must review the new state.
          if (session === getBackendSessionToken()) {
            setInventorySnapshot(current => ({items: current.items}));
            await refreshTrainer();
          }
          throw error;
        }
      }
      if (session !== getBackendSessionToken()) throw new Error('Sessione cambiata.');
      setInventorySnapshot(current => ({items: current.items}));
      await refreshTrainer();
    });
    inventorySave.current = save.catch((error) => {if (session === getBackendSessionToken()) setDataError(String(error));});
    return save;
  };

  const handleLaunchTest = (moduleId: string) => {
    const ownsBlack = hasSecretBlackModule(pokelarConfig, borsaItems);
    if (moduleId === 'NERO') {
      if (!ownsBlack) return;
    } else if (pokelarConfig?.installableModuleIds &&
      !['ARCHIVE', 'COM', 'ACCESS', 'STATUS', 'INTERFACE', 'BORSA', 'BAG'].includes(moduleId)) {
      if (!pokelarConfig.installableModuleIds.includes(moduleId)) {
        return;
      }
    }
    pokelarAudio.playClick();
    setDiceCustomTitle(null);
    setDiceInitialCount(4);
    setDiceAutoRoll(false);
    setDiceTargetModule(moduleId);
    setDiceModalOpen(true);
  };

  // Launch simulated dice roll for moves (Accuracy & Damage) and skills
  const handleLaunchCustomDice = (actionName: string, diceCount: number, moduleId?: string) => {
    pokelarAudio.playDiceRoll();
    setDiceCustomTitle(actionName);
    setDiceInitialCount(diceCount);
    setDiceTargetModule(moduleId || slot1 || 'DEX');
    setDiceAutoRoll(true);
    setDiceModalOpen(true);
  };

  const applyPokedexResult = async (session: string | null, result: {
    trainerId: number | null;
    entry: CloudTrainerBundle['pokedexUpdates'][number] | null;
  }) => {
    if (!session || session !== getBackendSessionToken() || !result.entry) return;
    const { entry } = result;
    if (trainerStatus?.id !== result.trainerId) {
      await refreshTrainer();
      return;
    }
    setPokedexUpdates((previous) => [
      ...previous.filter((row) => row.speciesId !== entry.speciesId), entry,
    ]);
  };

  const updatePokedex = async (entry: PokedexEntry, field: 'seen' | 'caught', value: boolean) => {
    const session = getBackendSessionToken();
    await applyPokedexResult(session, await upsertMyPokedexEntryInDb({
      speciesId: entry.speciesId, dexNumber: entry.dexNumber, name: entry.name, field, value,
    }));
    pokelarAudio.playSuccessChirp();
  };

  const recordDexScan = async () => {
    const session = getBackendSessionToken();
    const result = await logDexScanInDb();
    await applyPokedexResult(session, result);
    return result;
  };

  const activePokemonCount = pokemonSquad.filter((p) => {
    const name = (p.name || p.nickname || '').trim();
    const species = (p.species || '').trim();
    return (
      name !== '' &&
      !['____', 'VUOTO', 'NONE', '-', ''].includes(name.toUpperCase()) &&
      species !== '' &&
      !['____', 'VUOTO', 'NONE', '-', '#', ''].includes(species.toUpperCase())
    );
  }).length;

  const playerSync = usePlayerSync(user?.trainerId ?? undefined);
  const battle = playerSync?.battle ?? null;
  const tactical = Boolean(battle && !(battle.status === 'paused' && battle.state.allowNormal));
  const explorerFixed=activeTab==='locations'&&!tactical;
  const silphLive=useSilphLivePlayer(membership?.role==='trainer'?campaignClient:undefined,
    (membership?.campaignId??'')+':'+(membership?.trainerId??''),explorerFixed,playerSync);

  useEffect(() => {
    if (tactical) {
      setActiveTab('interface');
      setTargetScreenApp(null);
    } else if (user?.trainerId) void refreshTrainer();
  }, [tactical]);

  const installedCount = [slot1, slot2, slot3].filter(Boolean).length;

  const openDefaultDiceModal = () => {
    const isAllowed = (modId: string | null) => {
      if (!modId) return false;
      if (modId === 'NERO') return hasSecretBlackModule(pokelarConfig, borsaItems);
      if (!pokelarConfig?.installableModuleIds) {
        return true;
      }
      return pokelarConfig.installableModuleIds.includes(modId);
    };
    const fallback = pokelarConfig ? pokelarConfig.installableModuleIds[0] || 'BORSA' : 'DEX';
    const target =
      (isAllowed(slot1) ? slot1 : null) ||
      (isAllowed(slot2) ? slot2 : null) ||
      (isAllowed(slot3) ? slot3 : null) ||
      fallback;
    setDiceTargetModule(target);
    setDiceModalOpen(true);
  };

  if (authGate && !user) return <AccessGateScreen
    user={user} authGate={authGate} authError={dataError} isLoading={false}
    onSignIn={handleSignIn} onRecheckPending={() => handleSignIn()} onSignOut={handleSignOut}
  />;

  const locationSwitch = membership?.role==='trainer'&&(silphLive.status?.ready||silphLive.following)&&<nav aria-label="Vista Luoghi" className="flex shrink-0 gap-1">
                <button type="button" aria-pressed={!silphLive.following} className={'silph-tasto-menu '+(!silphLive.following?'silph-tasto-menu-attivo':'')} onClick={()=>silphLive.select(false)}>La mia posizione</button>
                <button type="button" aria-pressed={silphLive.following} className={'silph-tasto-menu '+(silphLive.following?'silph-tasto-menu-attivo':'')} onClick={()=>silphLive.select(true)}>Segui sessione {silphLive.status?.active&&<span className="text-emerald-300">●</span>}</button>
              </nav>;
  return (
    <AudioProvider client={campaignClient} key={[membership?.campaignId,membership?.role,membership?.trainerId].join(':')} readOnly={membership?.status==='archived'}>
    <div
      className={`${explorerFixed?'h-dvh min-h-0 overflow-hidden overscroll-none [&>header]:shrink-0':'min-h-dvh'} text-slate-100 flex flex-col font-sans selection:bg-cyan-500 selection:text-slate-950 ${
        tactical || isFramelessMobile ? 'bg-slate-950' : 'bg-[#3a427d]'
      }`}
    >
      {!tactical ? <TopNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        onOpenDiceModal={openDefaultDiceModal}
        installedCount={installedCount}
        pokemonCount={activePokemonCount}
        user={user}

        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onOpenMasterConsole={() => setMasterModalOpen(true)}
        onOpenAdmin={onOpenAdmin}
        onChangeCampaign={onChangeCampaign}
        isMaster={isMaster}
        trainerName={trainerStatus?.name}
        trnrCode={trainerStatus?.trnrCode}
        onRefreshData={refreshTrainer}
        isFramelessMobile={isFramelessMobile}
      /> : isMaster && <button type="button" className="self-end p-3 font-mono text-sm text-cyan-200" onClick={() => setMasterModalOpen(true)}>Console Master</button>}

      {silphLive.pending&&!explorerFixed&&<div className="fixed bottom-20 right-2 z-40 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-2 rounded-lg border border-emerald-500/40 bg-slate-950 px-3 py-2 text-xs text-emerald-200 sm:bottom-4" role="status">
        <span>SILPH LIVE · Il Master sta mostrando {silphLive.status?.locationName}</span>
        {!tactical&&<button type="button" className="silph-tasto-menu" onClick={()=>{silphLive.select(true);setActiveTab('locations');}}>Segui sessione</button>}
      </div>}
      {dataError && <div role="alert" className="bg-rose-950 text-rose-200 p-3">{dataError}</div>}

      {/* Main View Area */}
      <main
        className={
          tactical ? 'min-w-0 flex-1 w-full bg-slate-950 px-3 py-3 sm:px-5 pb-24 md:pb-5'
            : activeTab === 'locations'
              ? 'min-h-0 min-w-0 flex flex-1 flex-col w-full overflow-hidden overscroll-none bg-slate-950'
              : isFramelessMobile
            ? activeTab === 'interface'
              ? 'flex-1 w-full flex flex-col bg-slate-950 pb-20'
              : 'flex-1 w-full max-w-2xl mx-auto px-3.5 py-4 pb-24 bg-slate-950'
            : 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 bg-[#3a427d]'
        }
      >
        {/* Back button when viewing sub-pages from Mobile Menu */}
        {!tactical && isFramelessMobile &&
          (activeTab === 'datasheet') && (
            <div className="mb-3">
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setActiveTab('more');
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>← Torna al Menu</span>
              </button>
            </div>
          )}

        {/* VIEW 1: Front Touch Interface (and Desktop Back Chassis when !isFramelessMobile) */}
        {(tactical || activeTab === 'interface' || (!isFramelessMobile && activeTab === 'chassis')) && (
          <PokelarChassis
            key={tactical ? battle?.id : 'normal'}
            battle={tactical ? battle ?? undefined : undefined}
            frameless={isFramelessMobile}
            activeSide={!tactical && activeTab === 'chassis' ? 'back' : 'front'}
            onSwitchSide={(side) => { if (!tactical) setActiveTab(side === 'back' ? 'chassis' : 'interface'); }}
            slot1={slot1}
            slot2={slot2}
            slot3={slot3}
            onSetSlot={handleSetSlot}
            onLaunchTest={handleLaunchTest}
            onOpenSynergies={openSynergyCatalog}
            onOpenCatalog={() => setActiveTab('modules')}
            pokemonSquad={pokemonSquad}

            onLaunchCustomDice={handleLaunchCustomDice}
            pokedexEntries={pokedexEntries}
            onUpdatePokedex={updatePokedex}
            onRecordDexScan={recordDexScan}
            user={user}

            onOpenMasterConfig={() => setMasterModalOpen(true)}
            onSignIn={handleSignIn}
            targetScreenApp={targetScreenApp}
            onResetTargetScreenApp={() => setTargetScreenApp(null)}
            pokelarConfig={pokelarConfig}
            onRefreshTrainer={refreshTrainer}
            borsaItems={borsaItems}
            campaignClient={campaignClient}
            membership={membership??undefined}
            itemCatalog={itemCatalog}
            masterEncyclopediaItems={masterEncyclopedias?.items}
            masterMoves={masterEncyclopedias?.moves}
            masterNatures={masterEncyclopedias?.natures}
            masterMovePropertyNotes={masterEncyclopedias?.movePropertyNotes}
            masterAbilities={masterEncyclopedias?.abilities}
            onRefreshMasterEncyclopedias={() => handleRefreshMasterEncyclopedias(true)}
            onRefreshBorsa={refreshTrainer}
            onBorsaItemsChange={handleBorsaItemsChange}
            trainerStatus={trainerStatus}
            onRefreshTrainerStatus={refreshTrainer}

            onUpdatePokemonVitals={(pokemonId, patch) => {
              setPokemonSquad((prev) =>
                prev.map((p) => (p.id === pokemonId ? { ...p, ...patch } : p))
              );
            }}
            onPokemonTransferred={(pokemonId) => {
              setPokemonSquad((prev) => prev.filter((p) => p.id !== pokemonId));
            }}
          />
        )}

        {/* VIEW 2 (Android / Mobile Only): Clean Frameless 3-Slot Manager without back chassis */}
        {!tactical && isFramelessMobile && activeTab === 'chassis' && (
          <MobileSlotsView
            slot1={slot1}
            slot2={slot2}
            slot3={slot3}
            onSetSlot={handleSetSlot}
            onOpenModuleOnScreen={(moduleId) => {
              setTargetScreenApp(mapModuleIdToScreenApp(moduleId));
              setActiveTab('interface');
            }}
            onOpenSynergies={openSynergyCatalog}
            onOpenCatalog={() => setActiveTab('modules')}
            pokelarConfig={pokelarConfig}
            borsaItems={borsaItems}


          />
        )}

        {/* VIEW: Mobile More Hub (Android / Mobile Only) */}
        {!tactical && isFramelessMobile && activeTab === 'more' && (
          <MobileMoreView
            setActiveTab={setActiveTab}
            onOpenDiceModal={openDefaultDiceModal}
            onOpenMasterConsole={() => setMasterModalOpen(true)}
            onOpenAdmin={onOpenAdmin}
            onChangeCampaign={onChangeCampaign}
            isMaster={isMaster}
            user={user}

            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        )}

        {/* VIEW 3: Module Catalogue & Slot Configurator */}
        {!tactical && activeTab === 'modules' && (
          <div className="space-y-3"><button type="button" className="silph-tasto-menu" onClick={() => setActiveTab('chassis')}>← Retro 3 Slot</button><SlotManager
            slot1={slot1}
            slot2={slot2}
            slot3={slot3}
            onSetSlot={handleSetSlot}
            onLaunchTest={handleLaunchTest}
            onOpenSynergies={openSynergyCatalog}
            pokelarConfig={pokelarConfig}
            onOpenTouchScreen={(moduleId) => {
              setTargetScreenApp(mapModuleIdToScreenApp(moduleId));
              setActiveTab('interface');
            }}
          /></div>
        )}

        {/* VIEW 4: Combined Effects & Synergy Matrix */}
        {!tactical && activeTab === 'synergies' && (
          <SynergiesView onGoToSlots={() => setActiveTab(synergyCatalogReturn)} />
        )}

        {!tactical && activeTab === 'locations' && (
          campaignClient
            ? <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-slate-950">
              {membership?.role==='trainer'&&silphLive.following?<><div className="p-2">{locationSwitch}</div><SilphLiveObserver client={campaignClient} active={!!silphLive.status?.active}/></>:<Suspense fallback={<div role="status" className="p-3 text-cyan-300">Caricamento Luoghi…</div>}><PlayerLocationWorkspace viewSwitch={locationSwitch} fixedLayout client={campaignClient} onDexRecorded={refreshTrainer}/></Suspense>}</div>
            : <p className="text-sm text-slate-300">Accedi per aprire Luoghi.</p>
        )}

        {!tactical && activeTab === 'pokedex' && (
          <DexTouchScreen mode="pokedex" pokedexEntries={pokedexEntries} onUpdatePokedex={user?.trainerId ? updatePokedex : undefined} hasTrainer={Boolean(user?.trainerId)} onRefreshTrainer={refreshTrainer} onBack={() => setActiveTab('interface')} />
        )}

        {/* VIEW 6: Technical Datasheet (Hardware, Mosse & Abilità) */}
        {!tactical && activeTab === 'datasheet' && (
          <SilphDatasheetModal
            key="technical-datasheet"
            canAddItems={membership?.role!=='trainer'}
            viewMode="datasheet"
            initialTab="hardware"
            onClose={() => setActiveTab(isFramelessMobile ? 'more' : 'interface')}
            itemCatalog={itemCatalog}

            masterEncyclopedias={masterEncyclopedias}
            onRefreshMasterEncyclopedias={() => handleRefreshMasterEncyclopedias(true)}
            borsaItems={borsaItems}
            onBorsaItemsChange={handleBorsaItemsChange}
          />
        )}
      </main>

      {/* D6 Dice Simulator Modal */}
      <DiceSimulatorModal
        pokemon={pokemonSquad} trainerWill={trainerStatus?.willCurrent} onVitalsChanged={refreshTrainer}
        isOpen={diceModalOpen}
        onClose={() => {
          setDiceModalOpen(false);
          setDiceAutoRoll(false);
          setDiceCustomTitle(null);
        }}
        initialModuleId={diceTargetModule}
        slot1={slot1}
        slot2={slot2}
        slot3={slot3}
        initialDiceCount={diceInitialCount}
        customActionTitle={diceCustomTitle}
        autoRoll={diceAutoRoll}


        pokelarConfig={pokelarConfig}
        borsaItems={borsaItems}
        onReturnToModuleScreen={(modId) => {
          setDiceModalOpen(false);
          setActiveTab('interface');
          setTargetScreenApp(mapModuleIdToScreenApp(modId));
        }}
      />

      {isMaster && masterModalOpen && <Suspense fallback={
        <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/90 font-mono text-cyan-300">Caricamento Console Master…</div>
      }><MasterAdminModal
        accountScope={getBackendSessionToken() ?? user!.uid}
        isOpen={masterModalOpen}
        onClose={() => setMasterModalOpen(false)}
        onEncyclopediasUpdated={() => handleRefreshMasterEncyclopedias(true)}
        onAccountChanged={async () => { await refreshSessionMe(); }}
        onCampaignChanged={refreshTrainer}
      /></Suspense>}

      {/* Offline Connectivity Toast */}
      <OfflineIndicator hasBottomNav={isFramelessMobile} />

      {/* Mobile Fixed Bottom Navigation Bar (Android / Smartphone) vs Desktop Footer */}
      {!tactical && (isFramelessMobile ? (
        <MobileBottomNav
          inFlow={explorerFixed}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          installedCount={installedCount}
          pokemonCount={activePokemonCount}
        />
      ) : !explorerFixed && (
        <footer className="border-t border-slate-900 bg-slate-950/80 py-4 px-4 sm:px-8 text-center text-xs text-slate-400 font-mono">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div>
              <span>PokéLar 3.0 · SILPH Corporation</span>
            </div>
            <div className="flex items-center gap-3 text-slate-400">
              <span>Database PokéLar</span>
              <span aria-hidden="true">·</span>
              <span>Regola D6: 4, 5, 6 = Successo</span>
              <span aria-hidden="true">·</span>
              <span>3 Slot Hardware Attivi</span>
            </div>
          </div>
        </footer>
      ))}
    </div>
    </AudioProvider>
  );
}

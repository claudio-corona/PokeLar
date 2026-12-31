import {visiblePoll} from '../services/visiblePoll';
import {DeviceHeaderProvider,DeviceHeaderControls,DeviceHeaderButton} from './DeviceHeader';
import {ProtectedImage} from './ProtectedImage';
import type {BoundCampaignClient,Membership} from '../services/campaignSession';
import { MegaSheetRequirements } from './MegaRequirements';
import { MoveLegend } from './MoveLegend';
import { PokeballIcon } from './PokeballIcon';
import { TrainerCampaignConditions } from './CampaignTime';
import { PokemonCardStats } from './PokemonCardStats';
import { SilphTransferChoice, SilphTransferDialog } from './SilphTransferDialog';
import { AbilityDetails, pokemonAbilityDetails } from './AbilityDetails';
import type { Battle } from './battle/battleModel';
import { apiRequest } from '../services/apiClient';
import { silphDialogSurface, silphOverlay, silphRadioAction, silphTransferSummary } from './silphTheme';
import { ProgressionPanel } from './ProgressionPanel';
import { PlayerSynergies, synergyActionClass, usePlayerSynergies } from './PlayerSynergies';
import { synergyAction } from '../services/synergyClient';
import { canonicalSkill } from '../data/pokeroleSkills';
import { lazy, Suspense, useState, useEffect, useRef, useCallback, useId } from 'react';
import { ModuleInfo, INSTALLABLE_MODULES, SECRET_BLACK_MODULE, getModuleByIdWithSecret } from '../data/modulesData';
import { findPokemonNature } from '../services/pokeroleEngine';
import type { PokemonMember, PokemonNatureEntry, PokedexEntry, PokelarConfig, BorsaItem, ItemCatalogEntry, TrainerStatus } from '../types/pokelar';
import { getPokemonSpriteUrl, hasSecretBlackModule } from '../utils/pokemonHelpers';
import {
  ItalianItemEntry,
  ItalianMoveEntry,
  ItalianAbilityEntry,
  POKEMON_TYPE_CONFIG,
  POKEROLE_MOVE_PROPERTY_GLOSSARY,
  findMatchingMoveInEncyclopedia,
  translatePokemonTypeToItalian,
  translateMoveCategoryToItalian,
  translatePokeroleFormulaToItalian,
  translateTypeListToItalian,
  splitMoveProperties,
  normalizeMoveProperty,
  explainPokeroleMoveDicePool
} from '../data/encyclopediaData';
import {
  MovePropertyNoteEntry
} from '../services/masterCatalog';
import { SilphLogo } from './SilphLogo';
import { 
  Clock,
  Wifi, 
  BatteryMedium, 
  MapPin, 
  ShieldAlert, 
  Radio, 
  Activity, 
  ScanLine, 
  Plus, 
  Minus,
  X, 
  RotateCw, 
  Dices, 
  Info, 
  ChevronRight, 
  FileSpreadsheet, 
  Maximize2, 
  Minimize2,
  Wrench,
  HeartPulse,
  Camera,
  Ghost,
  Disc,
  Compass,
  Footprints,
  Eye,
  Check,
  Lock,
  CheckCircle2,
  FolderArchive,
  Power,
  Backpack,
  Image as ImageIcon,
  User,
  ArrowLeft,
  RefreshCw,
  Upload,
  RotateCcw,
  LogIn,
  LogOut,
  ArrowRightLeft,
  Users,
  AlertCircle,
  Tag,
  MessageSquare, ChartNoAxesColumn, Swords, Shield, Sparkles, Package, TrendingUp, Layers
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { PokemonHeldShortcut, PokemonHeldSlot } from './HeldInventory';
import { saveModuleRoll, mapModuleIdToScreenApp } from '../utils/moduleRollStore';

import {
  adjustMyPokemonVitalInDb, fetchTrainerPeersFromDb, fetchPeerAvailableSlots,
  transferMyPokemonToTrainer, syncMyTrainerToCloudDb, uploadPlayerScreensaver, fetchComUnreadFromDb
} from '../services/cloudDbClient';
import { getBackendSessionToken } from '../services/googleAuth';
import type { ComUnreadCounts, PeerTrainerSummary } from '../types/pokelar';

import {screenLoadFailure} from './ScreenLoadFailure';

const ActivitiesWorkspace = lazy(() => import('./ActivitiesWorkspace').then(m => ({default:m.ActivitiesWorkspace})).catch(screenLoadFailure));
const BattlePlayer = lazy(() => import('./battle/BattlePlayer').then(m => ({default:m.BattlePlayer})).catch(screenLoadFailure));
const DexTouchScreen = lazy(() => import('./touchscreen/DexTouchScreen').then(m => ({default:m.DexTouchScreen})).catch(screenLoadFailure));
const MapRadarTouchScreen = lazy(() => import('./touchscreen/MapRadarTouchScreen').then(m => ({default:m.MapRadarTouchScreen})).catch(screenLoadFailure));
const ScanTraceTouchScreen = lazy(() => import('./touchscreen/ScanTraceTouchScreen').then(m => ({default:m.ScanTraceTouchScreen})).catch(screenLoadFailure));
const RepairTouchScreen = lazy(() => import('./touchscreen/RepairTouchScreen').then(m => ({default:m.RepairTouchScreen})).catch(screenLoadFailure));
const MedTouchScreen = lazy(() => import('./touchscreen/MedTouchScreen').then(m => ({default:m.MedTouchScreen})).catch(screenLoadFailure));
const CameraTouchScreen = lazy(() => import('./touchscreen/CameraTouchScreen').then(m => ({default:m.CameraTouchScreen})).catch(screenLoadFailure));
const SpettrosondaTouchScreen = lazy(() => import('./touchscreen/SpettrosondaTouchScreen').then(m => ({default:m.SpettrosondaTouchScreen})).catch(screenLoadFailure));
const ComTouchScreen = lazy(() => import('./touchscreen/ComTouchScreen').then(m => ({default:m.ComTouchScreen})).catch(screenLoadFailure));
const ArchiveTouchScreen = lazy(() => import('./touchscreen/ArchiveTouchScreen').then(m => ({default:m.ArchiveTouchScreen})).catch(screenLoadFailure));
const BorsaTouchScreen = lazy(() => import('./touchscreen/BorsaTouchScreen').then(m => ({default:m.BorsaTouchScreen})).catch(screenLoadFailure));
const StatusTouchScreen = lazy(() => import('./touchscreen/StatusTouchScreen').then(m => ({default:m.StatusTouchScreen})).catch(screenLoadFailure));
const RocketTouchScreen = lazy(() => import('./touchscreen/RocketTouchScreen').then(m => ({default:m.RocketTouchScreen})).catch(screenLoadFailure));
const loadingModule = <div role="status" className="p-3 text-xs font-mono text-cyan-300">Caricamento modulo…</div>;

type PokemonCardTab = 'stats' | 'moves' | 'abilities' | 'vitals' | 'held' | 'progression';

function isPorygonEvolution(pkmn: PokemonMember): boolean {
  const dexDigits = String(pkmn.dexNumber || '').replace(/[^0-9]/g, '').replace(/^0+/, '');
  if (dexDigits === '137' || dexDigits === '233' || dexDigits === '474') {
    return true;
  }
  const fields = [pkmn.species || '', pkmn.name || ''];
  return fields.some((val) => {
    const norm = val.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    return norm.includes('porygon');
  });
}

interface PokelarChassisProps {
  battle?: Battle;
  campaignClient?:BoundCampaignClient;
  membership?:Membership;
  onAddCatalogItem?:(item:ItalianItemEntry,quantity:number,section:BorsaItem['section'])=>Promise<void>;
  activeSide?: 'front' | 'back';
  onSwitchSide?: (side: 'front' | 'back') => void;
  slot1: string | null;
  slot2: string | null;
  slot3: string | null;
  onSetSlot: (slotNum: 1 | 2 | 3, moduleId: string | null) => void;
  onLaunchTest: (moduleId: string) => void;
  onOpenSynergies: () => void;
  onOpenCatalog?: () => void;
  pokemonSquad?: PokemonMember[];
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  pokedexEntries?: PokedexEntry[];
  onUpdatePokedex?: (entry: PokedexEntry, field: 'seen' | 'caught', value: boolean) => Promise<void>;
  onRecordDexScan?: typeof import('../services/cloudDbClient').logDexScanInDb;
  user?: any;

  onOpenMasterConfig?: () => void;
  onSignIn?: () => Promise<void>;
  targetScreenApp?: string | null;
  onResetTargetScreenApp?: () => void;
  pokelarConfig?: PokelarConfig;
  onRefreshTrainer?: () => Promise<void>;
  borsaItems?: BorsaItem[];
  itemCatalog?: ItemCatalogEntry[];
  masterEncyclopediaItems?: ItalianItemEntry[];
  masterMoves?: ItalianMoveEntry[];
  masterNatures?: PokemonNatureEntry[];
  masterMovePropertyNotes?: MovePropertyNoteEntry[];
  masterAbilities?: ItalianAbilityEntry[];
  onRefreshMasterEncyclopedias?: () => Promise<void> | void;
  onRefreshBorsa?: () => Promise<void>;
  onBorsaItemsChange?: (items: BorsaItem[], alreadySaved?: boolean, trainerId?: number, expectedToken?: string) => void | Promise<void>;
  trainerStatus?: TrainerStatus | null;
  onRefreshTrainerStatus?: () => Promise<void> | void;

  onUpdatePokemonVitals?: (pokemonId: string, patch: Partial<PokemonMember>) => void;
  onPokemonTransferred?: (pokemonId: string) => void;
  frameless?: boolean;
}

const TOUCH_SCREEN_EXPANDED_KEY = 'pokelar.touchScreenExpanded.v1';
let touchScreenExpandedFallback = false;

function readTouchScreenExpanded(): boolean {
  try {
    const saved = localStorage.getItem(TOUCH_SCREEN_EXPANDED_KEY);
    if (saved === '1') {
      touchScreenExpandedFallback = true;
      return true;
    }
    if (saved === '0') {
      touchScreenExpandedFallback = false;
      return false;
    }
  } catch {
    // Fallback to in-memory preference if storage is unavailable
  }
  return touchScreenExpandedFallback;
}

function writeTouchScreenExpanded(expanded: boolean): void {
  touchScreenExpandedFallback = expanded;
  try {
    localStorage.setItem(TOUCH_SCREEN_EXPANDED_KEY, expanded ? '1' : '0');
  } catch {
    // Keep in-memory preference across tab switches when storage is blocked
  }
}

export function PokelarChassis({
  battle,
  campaignClient,membership,onAddCatalogItem,
  activeSide = 'front',
  onSwitchSide,
  slot1,
  slot2,
  slot3,
  onSetSlot,
  onLaunchTest,
  onOpenSynergies,
  onOpenCatalog,
  pokemonSquad = [],
  onLaunchCustomDice,
  pokedexEntries = [],
  onUpdatePokedex,
  onRecordDexScan,
  user,

  onOpenMasterConfig,
  onSignIn,
  targetScreenApp,
  onResetTargetScreenApp,
  pokelarConfig,
  onRefreshTrainer,
  borsaItems = [],
  itemCatalog = [],
  masterEncyclopediaItems,
  masterMoves,
  masterNatures,
  masterMovePropertyNotes,
  masterAbilities,
  onRefreshMasterEncyclopedias,
  onRefreshBorsa,
  onBorsaItemsChange,
  trainerStatus,
  onRefreshTrainerStatus,

  onUpdatePokemonVitals,
  onPokemonTransferred,
  frameless = false
}: PokelarChassisProps) {
  // Device view mode: 'front' (Touch Display) or 'back' (The 3 slots from PokeLar.png)
  const [deviceSide, setDeviceSide] = useState<'front' | 'back'>(activeSide);
  const [showPokemonMoveLegend, setShowPokemonMoveLegend] = useState(false);
  // Fullscreen / screen-only enlarged mode to make reading and rolling comfortable
  const [isScreenExpanded, setIsScreenExpanded] = useState<boolean>(readTouchScreenExpanded);
  const toggleScreenExpanded = () => {
    setIsScreenExpanded((prev) => {
      const next = !prev;
      writeTouchScreenExpanded(next);
      return next;
    });
  };
  const effectiveSide = frameless || battle ? 'front' : deviceSide;
  const hideChassisChrome = frameless || isScreenExpanded;
  // Screen power state: turned on/off via side button or power trigger
  const [isScreenOff, setIsScreenOff] = useState<boolean>(false);
  const batteryPercent=trainerStatus?.batteryPercent;
  const batteryColor=batteryPercent==null?'text-slate-400':batteryPercent<=15?'text-red-400':batteryPercent<=30?'text-yellow-400':'text-emerald-400';

  const [screensaverImage, setScreensaverImage] = useState('/screensaver.png');
  useEffect(() => { setScreensaverImage(trainerStatus?.screensaverUrl || '/screensaver.png'); }, [trainerStatus]);
  const [showScreensaverSettings, setShowScreensaverSettings] = useState<boolean>(false);
  const screensaverFileInputRef = useRef<HTMLInputElement>(null);

  // Live standby ticking clock (HH:MM:SS)
  const [standbyTimeStr, setStandbyTimeStr] = useState<string>('');
  useEffect(() => {
    if (!isScreenOff) return;
    const update = () => {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, '0');
      const m = String(now.getMinutes()).padStart(2, '0');
      const s = String(now.getSeconds()).padStart(2, '0');
      setStandbyTimeStr(`${h}:${m}:${s}`);
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [isScreenOff]);

  const handleSetScreensaverImage = async (image: string) => {
    try {
      await syncMyTrainerToCloudDb({ screensaverUrl: image });
      setScreensaverImage(image);
    } catch (error) { setPkmnTransferSuccess(String(error)); }
  };

  const handleCustomImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const asset = await uploadPlayerScreensaver(file);
      setScreensaverImage(asset.url);
      pokelarAudio.playSuccessChirp();
    } catch (error) {
      pokelarAudio.playFailBeep();
      setPkmnTransferSuccess(String(error));
    }
  };

  const handleToggleScreenPower = () => {
    if(batteryPercent===0)return;
    pokelarAudio.playClick();
    setIsScreenOff((prev) => !prev);
  };

  useEffect(() => {
    if (activeSide) {
      setDeviceSide(activeSide);
    }
  }, [activeSide]);

  const handleSwitchSide = (side: 'front' | 'back') => {
    if (battle) return;
    setDeviceSide(side);
    if (onSwitchSide) {
      onSwitchSide(side);
    }
  };

  // Internal screen app selected
  const [screenApp, setScreenApp] = useState<
    'home' | 'pokemon' | 'status' | 'com' | 'archive' | 'borsa' | 'map' | 'scan' | 'dex' | 'repair' | 'med' | 'camera' | 'spettrosonda' | 'rocket' | 'synergies' | 'activities'
  >('home');
  const [battleModule, setBattleModule] = useState<{screen: typeof screenApp; target?: string}>();
  const visibleScreen = !battle ? screenApp : battle.status === 'active' && battleModule?.screen === screenApp ? screenApp : undefined;

  const comTrainerId = trainerStatus?.trainerType === 'PNG' ? undefined : trainerStatus?.id;
  const [comUnread, setComUnread] = useState<{ trainerId: number; counts: ComUnreadCounts }>();
  const [comReadRevision, setComReadRevision] = useState(0);
  const onComMessagesRead = useCallback(() => setComReadRevision((revision) => revision + 1), []);
  const comUnreadCounts = comUnread && comUnread.trainerId === comTrainerId ? comUnread.counts : undefined;
  const comUnreadTotal = (comUnreadCounts?.base ?? 0) + (comUnreadCounts?.direct ?? 0);
  const checkCom = batteryPercent!==0&&effectiveSide === 'front' && !isScreenOff && (visibleScreen === 'home' || visibleScreen === 'com');

  useEffect(() => {
    if (!comTrainerId || !checkCom) return;
    let active = true;
    let fetching = false;
    const refreshUnread = async () => {
      if (fetching || document.visibilityState !== 'visible') return;
      fetching = true;
      try {
        const counts = await fetchComUnreadFromDb();
        if (active) setComUnread(old => old?.trainerId === comTrainerId && old.counts.base === counts.base &&
          old.counts.direct === counts.direct ? old : { trainerId: comTrainerId, counts });
      } catch {
        // Keep the last count until the connection is available again.
      } finally {
        fetching = false;
      }
    };
    const stop = visiblePoll(refreshUnread, 10000, 0, 'com');
    return () => {
      active = false;
      stop();
    };
  }, [comTrainerId, checkCom, comReadRevision]);


  // React to targetScreenApp changes from outside (e.g. from Dice Simulator or App navigation)
  useEffect(() => {
    if (targetScreenApp) {
      setScreenApp(targetScreenApp as any);
      setDeviceSide('front');
      if (onSwitchSide) onSwitchSide('front');
      if (onResetTargetScreenApp) onResetTargetScreenApp();
    }
  }, [targetScreenApp]);

  // Prova Modulo interactive prompt state
  const [promptModule, setPromptModule] = useState<{ id: string; name: string } | null>(null);
  const [promptDiceCount, setPromptDiceCount] = useState<number>(4);
  const [isPromptRolling, setIsPromptRolling] = useState<boolean>(false);

  const handleStartModuleTest = (modId: string, modName: string) => {
    pokelarAudio.playClick();
    setPromptModule({ id: modId, name: modName });
    setPromptDiceCount(4);
  };

  const handleExecuteChassisRoll = async () => {
    if (!promptModule) return;
    setIsPromptRolling(true);
    pokelarAudio.playDiceRoll();

    setTimeout(async () => {
      const results: number[] = [];
      let successes = 0;
      for (let i = 0; i < promptDiceCount; i++) {
        const val = Math.floor(Math.random() * 6) + 1;
        results.push(val);
        if (val >= 4) successes++;
      }

      // Save roll to centralized store so module screen immediately picks it up
      saveModuleRoll(promptModule.id, promptDiceCount, results, successes, undefined, `Prova Modulo ${promptModule.name}`);

      setIsPromptRolling(false);
      const modId = promptModule.id;
      setPromptModule(null);

      if (successes > 0) {
        pokelarAudio.playSuccessChirp(successes >= 4);
      } else {
        pokelarAudio.playFailBeep();
      }

      // Switch to Front side and open module touchscreen!
      setDeviceSide('front');
      if (onSwitchSide) onSwitchSide('front');
      const targetApp = mapModuleIdToScreenApp(modId);
      setScreenApp(targetApp);
    }, 600);
  };
  // Slot selection modal state
  const [editingSlot, setEditingSlot] = useState<1 | 2 | 3 | null>(null);
  // Selected tab for Pokémon card in view ('vitals' | 'moves' | 'stats' | 'abilities')
  const pokemonTabsId = useId();
  const [pokemonProgression, setPokemonProgression] = useState<Record<string, { megaForm?: number; revision: number }>>({});
  const [opposingDefense,setOpposingDefense] = useState<{ physical: string; special: string }>({physical:'',special:''});
  const [pokemonCardTab, setPokemonCardTab] = useState<Record<string, PokemonCardTab>>({});
  const [selectedSquadPokemonId, setSelectedSquadPokemonId] = useState<string | null>(null);
  // Track live inline dice roll results for moves
  const [lastInlineRoll, setLastInlineRoll] = useState<Record<string, { dice: number[]; successes: number; label: string }>>({});
  const savingVitals = useRef(new Set<number>());
  const [vitalsFeedback, setVitalsFeedback] = useState<Record<string, { type: 'saving' | 'ok' | 'err'; text: string }>>({});

  // Pokémon Transfer to another TRNR (ARCHIVE folders)
  const [transferPkmn, setTransferPkmn] = useState<PokemonMember | null>(null);
  const [pkmnTrnrTargets, setPkmnTrnrTargets] = useState<PeerTrainerSummary[]>([]);
  const [isLoadingPkmnTargets, setIsLoadingPkmnTargets] = useState(false);
  const [pkmnTargetsError, setPkmnTargetsError] = useState<string | null>(null);
  const [selectedPkmnTargetFolderId, setSelectedPkmnTargetFolderId] = useState<string>('');
  const [targetPkmnSlots, setTargetPkmnSlots] = useState<number[]>([]);
  const slotRequest = useRef(0);
  const [isLoadingTargetSlots, setIsLoadingTargetSlots] = useState(false);
  const [targetSlotsError, setTargetSlotsError] = useState<string | null>(null);
  const [selectedTargetSlotNum, setSelectedTargetSlotNum] = useState<number | ''>('');
  const [isTransferringPkmn, setIsTransferringPkmn] = useState(false);
  const [transferPkmnError, setTransferPkmnError] = useState<string | null>(null);
  const [pkmnTransferSuccess, setPkmnTransferSuccess] = useState<string | null>(null);

  // Time ticker for authentic 14:32 display
  const [timeStr, setTimeStr] = useState('14:32');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, '0');
      const m = String(now.getMinutes()).padStart(2, '0');
      setTimeStr(`${h}:${m}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 30000);
    return () => clearInterval(interval);
  }, []);

  const getModule = (id: string | null): ModuleInfo | undefined => getModuleByIdWithSecret(id);

  const mod1 = getModule(slot1);
  const mod2 = getModule(slot2);
  const mod3 = getModule(slot3);

  const installedModules = [mod1, mod2, mod3].filter(Boolean) as ModuleInfo[];
  const installedModuleIds = [slot1, slot2, slot3].filter(Boolean) as string[];

  // Dynamic menu voice availability according to user hardware slots specification:
  // - "Squadra Pokemon", "STATUS", "Borsa", "COM", "ARCHIVE"
  // - Hardware modules installed in the back are prioritized first in the menu
  // - "Mappa e Radar" solo per MAP, RADAR o SONAR
  // - "Scansione Ambientale" solo per SCAN e TRACE
  // - "Modulo DEX" a parte per DEX
  // - "Repair" e "Med" separati
  // - "Camera" e "Spettrosonda"
  const hasMapOrRadar = installedModuleIds.some((m) => m === 'MAP' || m === 'RADAR' || m === 'SONAR');
  const hasMap = installedModuleIds.includes('MAP');
  const hasRadar = installedModuleIds.includes('RADAR');
  const hasSonar = installedModuleIds.includes('SONAR');

  const hasScanOrTrace = installedModuleIds.some((m) => m === 'SCAN' || m === 'TRACE');
  const hasScan = installedModuleIds.includes('SCAN');
  const hasTrace = installedModuleIds.includes('TRACE');

  const hasDex = installedModuleIds.includes('DEX');
  const hasRepair = installedModuleIds.includes('REPAIR');
  const hasMed = installedModuleIds.includes('MED');
  const hasCamera = installedModuleIds.includes('CAMERA');
  const hasSpettrosonda = installedModuleIds.includes('SPETTROSONDA');

  // Secret "Modulo Nero": if found in BA3:BG11 or Borsa, it becomes installable in the 3 Back Slots.
  // Only when actually installed in one of the 3 Back Slots does "Modulo Rocket" appear in the menu!
  const ownsBlackModule = hasSecretBlackModule(pokelarConfig, borsaItems);
  const hasRocketModule = installedModuleIds.includes('NERO') && ownsBlackModule;

  const synergyTrainer = !battle && getBackendSessionToken() ? comTrainerId : undefined;
  const synergies = usePlayerSynergies(synergyTrainer, batteryPercent!==0&&effectiveSide === 'front' && !isScreenOff,
    installedModuleIds.join(','));
  const playerPairs = (synergies.data?.available ?? []).filter(pair => pair.modules.every(id => installedModuleIds.includes(id)));
  const [synergyFocus, setSynergyFocus] = useState<{ id?: string; back: typeof screenApp }>({ back:'home' });
  const openSynergy = (id?: string) => {
    pokelarAudio.playClick();
    setSynergyFocus({ id, back:screenApp });
    setScreenApp('synergies');
  };
  const screenModules: Partial<Record<typeof screenApp,string[]>> = {
    dex:['DEX'], map:['RADAR'], med:['MED'], scan:['SCAN','TRACE'], repair:['REPAIR'], camera:['CAMERA'],
  };
  const modulePairs = playerPairs.filter(pair => pair.modules.some(id => (screenModules[screenApp] ?? []).includes(id)));
  const detection = synergies.data?.detection;
  const threat = playerPairs.some(pair => pair.id === 'DEX+RADAR') && detection?.result?.fields.detection === 'threat'
    && !detection.acknowledged ? detection : undefined;
  const lastAlarm = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!threat || lastAlarm.current === threat.id || isScreenOff || effectiveSide !== 'front') return;
    lastAlarm.current = threat.id;
    try {
      const storageKey = `pokelar:synergy-alarm:${synergyTrainer}`;
      if (sessionStorage.getItem(storageKey) === String(threat.id)) return;
      sessionStorage.setItem(storageKey,String(threat.id));
    } catch { /* The in-memory guard also works when browser storage is unavailable. */ }
    pokelarAudio.playDangerSiren();
  }, [threat?.id, effectiveSide, isScreenOff, synergyTrainer]);

  // Auto return to home if active sub-app's required hardware module was detached
  useEffect(() => {
    if (screenApp === 'map' && !hasMapOrRadar) setScreenApp('home');
    if (screenApp === 'scan' && !hasScanOrTrace) setScreenApp('home');
    if (screenApp === 'dex' && !hasDex) setScreenApp('home');
    if (screenApp === 'repair' && !hasRepair) setScreenApp('home');
    if (screenApp === 'med' && !hasMed) setScreenApp('home');
    if (screenApp === 'camera' && !hasCamera) setScreenApp('home');
    if (screenApp === 'spettrosonda' && !hasSpettrosonda) setScreenApp('home');
    if (screenApp === 'rocket' && !hasRocketModule) setScreenApp('home');
  }, [slot1, slot2, slot3, screenApp, hasMapOrRadar, hasScanOrTrace, hasDex, hasRepair, hasMed, hasCamera, hasSpettrosonda, hasRocketModule]);

  // Filter active Pokémon squad members to never show empty or placeholder slots
  const activeSquad = (pokemonSquad || []).filter((pkmn) => {
    const name = (pkmn.name || pkmn.nickname || '').trim();
    const species = (pkmn.species || '').trim();
    return (
      name !== '' &&
      !['____', 'VUOTO', 'NONE', '-', ''].includes(name.toUpperCase()) &&
      species !== '' &&
      !['____', 'VUOTO', 'NONE', '-', '#', ''].includes(species.toUpperCase())
    );
  });

  const visibleSquadPokemonId = activeSquad.find(pkmn => pkmn.id === selectedSquadPokemonId)?.id ?? activeSquad[0]?.id ?? null;
  // Keep the selection valid when the squad changes (e.g. transfer to another trainer).
  useEffect(() => {
    if (selectedSquadPokemonId !== visibleSquadPokemonId) setSelectedSquadPokemonId(visibleSquadPokemonId);
  }, [selectedSquadPokemonId, visibleSquadPokemonId]);

  const [inPokelarIds, setInPokelarIds] = useState<string[]>([]);
  // Mirror sincronico dell'intent di hosting: azioni rapide di ingresso/uscita (o un
  // trasferimento che estrae il Pokémon) devono comporsi, mentre lo stato React si
  // aggiorna solo dopo la risposta del server — come per gli slot dello chassis.
  const inPokelarIntent = useRef<string[]>([]);
  const inPokelarSyncTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const ids = trainerStatus?.porygonInsideIds ?? [];
    inPokelarIntent.current = ids;
    setInPokelarIds(ids);
  }, [trainerStatus]);
  const hostedPorygons = activeSquad.filter((pokemon) => isPorygonEvolution(pokemon) && inPokelarIds.includes(pokemon.id));
  const saveHosted = (ids: string[]) => {
    inPokelarIntent.current = ids;
    setInPokelarIds(ids);
    // Coalesce a burst into one sync: concurrent roster writes collide on the
    // revision (ROSTER_STALE) and only the last would survive.
    if (inPokelarSyncTimer.current !== undefined) clearTimeout(inPokelarSyncTimer.current);
    inPokelarSyncTimer.current = window.setTimeout(() => {
      inPokelarSyncTimer.current = undefined;
      syncMyTrainerToCloudDb({ porygonInsideIds: inPokelarIntent.current })
        .catch((error) => { setPkmnTransferSuccess(String(error)); });
    }, 0);
  };
  const handleEnterPokelar = (pokemon: PokemonMember) => {
    pokelarAudio.playInsertModule();
    saveHosted([...new Set([...inPokelarIntent.current, pokemon.id])]);
  };
  const handleExitPokelar = (id: string) => {
    pokelarAudio.playEjectModule();
    saveHosted(inPokelarIntent.current.filter((current) => current !== id));
  };

  const savePokemonVital = async (pokemon: PokemonMember, field: 'hp' | 'will', delta: -1 | 1) => {
    const dbId = pokemon.dbId;
    if (!dbId || !getBackendSessionToken() || savingVitals.current.has(dbId)) return;
    pokelarAudio.playClick();
    savingVitals.current.add(dbId);
    setVitalsFeedback((current) => ({ ...current, [pokemon.id]: { type: 'saving', text: 'Salvataggio…' } }));
    try {
      const { hpCurrent, hpMax, willCurrent, willMax, healingOverride } = await adjustMyPokemonVitalInDb(dbId, field, delta);
      const isHp = field === 'hp';
      onUpdatePokemonVitals?.(pokemon.id, isHp
        ? { hpCurrent, hpMax, hpPercent: hpMax > 0 ? Math.round(hpCurrent / hpMax * 100) : 0 }
        : { willCurrent, willMax });
      const feedback = { type: 'ok' as const, text: healingOverride ?? (isHp
        ? `Salute aggiornata: ${hpCurrent}/${hpMax}` : `Volontà aggiornata: ${willCurrent}/${willMax}`) };
      setVitalsFeedback((current) => ({ ...current, [pokemon.id]: feedback }));
      window.setTimeout(() => setVitalsFeedback((current) => {
        if (current[pokemon.id] !== feedback) return current;
        const next = { ...current };
        delete next[pokemon.id];
        return next;
      }), 3000);
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Salvataggio dei parametri vitali non riuscito.';
      setVitalsFeedback((current) => ({ ...current, [pokemon.id]: { type: 'err', text } }));
      pokelarAudio.playFailBeep();
    } finally {
      savingVitals.current.delete(dbId);
    }
  };

  const selectTrainer = async (trainerId: string) => {
    const request = ++slotRequest.current;
    setSelectedPkmnTargetFolderId(trainerId);
    setSelectedTargetSlotNum('');
    setTargetPkmnSlots([]);
    setTargetSlotsError(null);
    setIsLoadingTargetSlots(Boolean(trainerId));
    if (!trainerId) return;
    try {
      const slots = await fetchPeerAvailableSlots(Number(trainerId));
      if (request !== slotRequest.current) return;
      setTargetPkmnSlots(slots);
      setSelectedTargetSlotNum(slots[0] ?? '');
    } catch (error) {
      if (request === slotRequest.current) setTargetSlotsError(String(error));
    } finally {
      if (request === slotRequest.current) setIsLoadingTargetSlots(false);
    }
  };

  const loadPokemonRecipients = async (preferred?: string) => {
    setIsLoadingPkmnTargets(true);
    setPkmnTargetsError(null);
    try {
      const peers = (await fetchTrainerPeersFromDb()).filter((trainer) => trainer.id !== trainerStatus?.id);
      setPkmnTrnrTargets(peers);
      const trainer = peers.find((peer) => String(peer.id) === preferred) ?? peers[0];
      await selectTrainer(trainer ? String(trainer.id) : '');
    } catch (error) { setPkmnTargetsError(String(error)); }
    finally { setIsLoadingPkmnTargets(false); }
  };

  const handleOpenTransferPokemonModal = (pokemon: PokemonMember) => {
    setTransferPkmn(pokemon);
    setTransferPkmnError(null);
    setPkmnTrnrTargets([]);
    void selectTrainer('');
    void loadPokemonRecipients();
  };

  const handleConfirmTransferPokemon = async () => {
    if (!transferPkmn?.dbId || !selectedPkmnTargetFolderId || !selectedTargetSlotNum) return;
    setIsTransferringPkmn(true);
    setTransferPkmnError(null);
    try {
      await transferMyPokemonToTrainer(transferPkmn.dbId, Number(selectedPkmnTargetFolderId), selectedTargetSlotNum);
      pokelarAudio.playSuccessChirp();
      if (inPokelarIntent.current.includes(transferPkmn.id)) handleExitPokelar(transferPkmn.id);
      onPokemonTransferred?.(transferPkmn.id);
      setPkmnTransferSuccess('Trasferimento Pokémon salvato.');
      setTransferPkmn(null);
    } catch (error) { setTransferPkmnError(String(error)); }
    finally { setIsTransferringPkmn(false); }
  };

  const battleBoard = battle && <div hidden={Boolean(visibleScreen)}>
    <Suspense fallback={loadingModule}><BattlePlayer battle={battle} suspended={Boolean(visibleScreen)} installed={installedModuleIds.map((id) => id === 'NERO' ? 'ROCKET' : id)
      .filter((id) => mapModuleIdToScreenApp(id) !== 'home')}
      onModule={(id, target) => {
        const screen = mapModuleIdToScreenApp(id);
        setBattleModule({ screen, target });
        setScreenApp(screen);
      }} /></Suspense>
  </div>;
  if(batteryPercent===0)return <>{battle&&<Suspense fallback={loadingModule}><BattlePlayer battle={battle} suspended={false} installed={[]} onModule={()=>{}}/></Suspense>}<section className="silph-container bg-black min-h-64 flex items-center justify-center" aria-label="PokéLar spento"><span className="text-xs text-slate-500">Batteria esaurita · 0%</span></section></>;
  return (<>
    {battleBoard}
    {(!battle || visibleScreen) && <div className={frameless ? "w-full flex-1 flex flex-col" : "w-full max-w-5xl mx-auto py-1 sm:py-4"}>
      {battle && <button type="button" onClick={() => { setBattleModule(undefined); setScreenApp('home'); }}
        className="mb-3 rounded-lg border border-cyan-500/40 bg-slate-900 px-3 py-2 font-mono text-sm text-cyan-200">← Torna al combattimento</button>}
      {/* Top action row: Enlarge/Minimize Screen toggle & Flip PokéLar (Desktop only) */}
      {!frameless && effectiveSide === 'back' && !battle && (
        <div className="grid grid-cols-2 gap-3 w-full max-w-[480px] mx-auto mb-4 px-1">
          <button type="button" className="w-full min-h-[40px] px-3 py-2 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-slate-100 rounded-lg border border-slate-700 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer" onClick={() => { pokelarAudio.playClick(); onOpenCatalog?.(); }}><Layers className="w-4 h-4 shrink-0 text-cyan-400" />Catalogo Moduli</button>
          <button type="button" className="w-full min-h-[40px] px-3 py-2 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-slate-100 rounded-lg border border-slate-700 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer" onClick={() => { pokelarAudio.playClick(); onOpenSynergies(); }}><Sparkles className="w-4 h-4 shrink-0 text-cyan-400" />Catalogo Sinergie</button>
        </div>
      )}
      {!frameless && effectiveSide === 'front' && (
        <div className="flex items-center justify-between mb-4 px-1">
          <div>
            {(
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  toggleScreenExpanded();
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all border shadow-sm ${
                  isScreenExpanded
                    ? 'bg-cyan-950/80 hover:bg-cyan-900 text-cyan-300 border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.2)]'
                    : 'bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border-cyan-500/40 hover:scale-105'
                }`}
                title={isScreenExpanded ? 'Ripristina vista con scocca esterna' : 'Ingrandisci solo lo schermo a risoluzione estesa'}
              >
                {isScreenExpanded ? (
                  <>
                    <Minimize2 className="w-4 h-4 text-cyan-400" />
                    <span>Mostra Dispositivo (Scocca Intera)</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4 text-cyan-400" />
                    <span>Ingrandisci Schermo (Solo Schermo Touch)</span>
                  </>
                )}
              </button>
            )}
          </div>

          {!battle && <div className="flex items-center gap-2">
            <button
              onClick={() => {
                pokelarAudio.playClick();
                handleSwitchSide('back');
              }}
              className="px-3 py-1.5 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-slate-100 rounded-lg border border-slate-800 text-xs flex items-center gap-1.5 transition-colors"
              title="Capovolgi dispositivo"
            >
              <RotateCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>Capovolgi al Retro</span>
            </button>
          </div>}
        </div>
      )}

      {/* Main Hardware Chassis Box */}
      <div className={frameless ? "relative flex-1 flex flex-col" : "relative flex justify-center items-center"}>
        {/* Device Front View */}
        {effectiveSide === 'front' && (
          <div className={
            frameless
              ? "relative w-full flex-1 bg-slate-950 px-3.5 py-3 flex flex-col justify-between"
              : isScreenExpanded
              ? "relative w-full max-w-4xl mx-auto bg-slate-950 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border-2 sm:border-4 border-cyan-500/50 shadow-[0_20px_60px_rgba(0,0,0,0.85),0_0_35px_rgba(6,182,212,0.2)] overflow-hidden min-h-[580px] flex flex-col justify-between transition-all duration-300"
              : "relative w-full max-w-[460px] sm:max-w-[480px] bg-gradient-to-b from-slate-200 via-slate-100 to-slate-200 dark:from-slate-200 dark:via-slate-100 dark:to-slate-300 rounded-[48px] p-5 sm:p-7 shadow-[0_20px_50px_rgba(0,0,0,0.6),0_0_30px_rgba(6,182,212,0.15)] border-4 border-slate-700/60 transition-all duration-300"
          }>
            {/* If NOT expanded and NOT frameless, render Rugged Black armored side bumper notches, buttons, LEDs, screws, earpiece */}
            {!hideChassisChrome && (
              <>
                <div className="absolute -left-3.5 top-24 w-3.5 h-16 bg-slate-800 rounded-l-md border-y border-l border-slate-900" />
                <div className="absolute -left-3.5 top-44 w-3.5 h-20 bg-slate-800 rounded-l-md border-y border-l border-slate-900" />
                <div className="absolute -left-3.5 top-68 w-3.5 h-16 bg-slate-800 rounded-l-md border-y border-l border-slate-900" />

                <div className="absolute -right-3.5 top-20 w-3.5 h-14 bg-slate-800 rounded-r-md border-y border-r border-slate-900 flex flex-col justify-around py-1.5 items-center">
                  <span className={`w-1.5 h-1.5 rounded-full ${slot1 ? 'bg-cyan-400 shadow-[0_0_6px_#06b6d4]' : 'bg-slate-600'}`} />
                  <span className={`w-1.5 h-1.5 rounded-full ${slot2 ? 'bg-emerald-400 shadow-[0_0_6px_#10b981]' : 'bg-slate-600'}`} />
                  <span className={`w-1.5 h-1.5 rounded-full ${slot3 ? 'bg-amber-400 shadow-[0_0_6px_#f59e0b]' : 'bg-slate-600'}`} />
                </div>
                <div
                  className={`absolute -right-3.5 top-40 w-3.5 h-24 rounded-r-md border-y border-r border-slate-900 cursor-pointer transition-all ${
                    isScreenOff
                      ? 'bg-cyan-500 shadow-[0_0_12px_#06b6d4] hover:bg-cyan-400'
                      : 'bg-slate-800 hover:bg-slate-700'
                  }`}
                  title={isScreenOff ? 'Tasto laterale: Accendi Schermo (Riattiva)' : 'Tasto laterale: Spegni Schermo (Standby)'}
                  onClick={handleToggleScreenPower}
                />
                <div className="absolute -right-3.5 top-68 w-3.5 h-16 bg-slate-800 rounded-r-md border-y border-r border-slate-900" />

                <div className="absolute top-4 left-5 w-3 h-3 rounded-full bg-slate-400 border border-slate-500 shadow-inner flex items-center justify-center">
                  <span className="w-1.5 h-[1px] bg-slate-600 rotate-45" />
                </div>
                <div className="absolute top-4 right-5 w-3 h-3 rounded-full bg-slate-400 border border-slate-500 shadow-inner flex items-center justify-center">
                  <span className="w-1.5 h-[1px] bg-slate-600 -rotate-45" />
                </div>

                <div className="w-16 h-1 bg-slate-600/70 rounded-full mx-auto mb-3" />
              </>
            )}

            {/* THE TOUCHSCREEN (Rugged bezel & OLED inner display, or expanded/frameless terminal view) */}
            <div className={
              hideChassisChrome
                ? "relative w-full flex-1 flex flex-col justify-between"
                : "relative bg-slate-950 rounded-[32px] p-4 sm:p-5 border-4 border-slate-900 shadow-[inset_0_2px_15px_rgba(0,0,0,0.9)] overflow-hidden min-h-[460px] flex flex-col justify-between"
            }>
              {/* Scanline subtle texture */}
              <div className="absolute inset-0 scanline-overlay opacity-30 pointer-events-none" />

              {/* SCREEN OFF / STANDBY MODE: Official Silph Logo & Wake prompt */}
              {isScreenOff ? (
                <div
                  onClick={handleToggleScreenPower}
                  className="relative z-20 flex-1 flex flex-col items-center justify-between p-5 sm:p-6 cursor-pointer select-none min-h-[460px] text-center"
                  title="Tocca lo schermo o premi il tasto laterale per riattivare il PokéLar"
                >
                  <div className="absolute inset-0 bg-slate-950/95 rounded-[28px] pointer-events-none" />
                  {/* Atmospheric dual glow matching the red & blue of the official Silph logo */}
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_25%,rgba(244,63,94,0.18),transparent_65%)] pointer-events-none" />
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_75%,rgba(59,130,246,0.18),transparent_65%)] pointer-events-none" />

                  {/* Top Standby Telemetry Bar */}
                  <div className="relative z-10 w-full flex items-center justify-between text-[11px] font-mono text-slate-400 border-b border-slate-900/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-cyan-400 font-semibold tracking-wider">SILPH OS · STANDBY</span>
                    </div>
                    <div className="text-cyan-300 font-bold tracking-widest text-xs">
                      {standbyTimeStr || timeStr}
                    </div>
                    <div className="flex items-center gap-1 text-slate-400">
                      <BatteryMedium className={`w-3.5 h-3.5 ${batteryColor}`} />
                      <span className="text-[10px]">{batteryPercent==null?"—":`${batteryPercent}%`}</span>
                    </div>
                  </div>

                  {/* Central Hero: Official Requested Silph Image with Animated Neon Glow */}
                  <div className="relative z-10 flex flex-col items-center my-auto py-3">
                    <div className="relative flex items-center justify-center p-3.5 sm:p-4 rounded-3xl bg-slate-900/70 border border-slate-800/90 shadow-[0_0_40px_rgba(244,63,94,0.35),0_0_50px_rgba(59,130,246,0.35)] backdrop-blur-sm">
                      {/* Decorative outer pulse ring */}
                      <div className="absolute -inset-2.5 rounded-3xl border border-dashed border-cyan-500/20 pointer-events-none animate-pulse" />
                      <ProtectedImage
                        src={screensaverImage}
                        alt="Screensaver Silph PokéLar"
                        className="w-36 h-36 sm:w-48 sm:h-48 object-contain screensaver-float select-none pointer-events-none drop-shadow-[0_0_20px_rgba(6,182,212,0.4)]"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (!target.src.endsWith('/screensaver.png')) {
                            target.src = '/screensaver.png';
                          }
                        }}
                      />
                    </div>

                    <div className="mt-4 space-y-1">
                      <div className="text-base sm:text-xl font-display font-bold tracking-[0.35em] uppercase text-transparent bg-clip-text bg-gradient-to-r from-rose-400 via-cyan-300 to-blue-400 drop-shadow-[0_0_12px_rgba(6,182,212,0.5)]">
                        SILPH CORPORATION
                      </div>
                      <div className="text-[11px] font-mono tracking-widest text-slate-400 uppercase">
                        PokéLar · Dispositivo in Risparmio Energetico
                      </div>
                    </div>
                  </div>

                  {/* Bottom Wake Prompt & Image Customization Bar */}
                  <div className="relative z-10 w-full flex flex-col items-center gap-2.5 pt-2">
                    <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-slate-800 text-[10px] sm:text-xs font-mono text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.2)]">
                      <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                      <span>STANDBY · Tocca lo schermo o premi il tasto laterale per riattivare</span>
                    </div>

                    {/* Subtle controls for screensaver image customization */}
                    <div 
                      onClick={(e) => e.stopPropagation()} 
                      className="flex flex-col items-center gap-1.5 text-[10px] text-slate-400 pt-0.5"
                    >
                      <button
                        onClick={() => setShowScreensaverSettings((prev) => !prev)}
                        className="px-2.5 py-1 rounded bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-cyan-300 border border-slate-800 transition-colors flex items-center gap-1.5"
                        title="Personalizza l'immagine dello screen saver"
                      >
                        <ImageIcon className="w-3 h-3 text-cyan-400" />
                        <span>{showScreensaverSettings ? 'Chiudi Opzioni Immagine' : 'Opzioni Immagine Screen Saver'}</span>
                      </button>

                      {showScreensaverSettings && (
                        <div className="flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-xl bg-slate-900/95 border border-cyan-500/30 shadow-2xl">
                          <button
                            onClick={() => handleSetScreensaverImage('/screensaver.png')}
                            className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors flex items-center gap-1 ${
                              screensaverImage === '/screensaver.png'
                                ? 'bg-cyan-500 text-slate-950 shadow-[0_0_8px_rgba(6,182,212,0.5)]'
                                : 'bg-slate-800 text-slate-300 hover:text-white'
                            }`}
                            title="Screensaver ufficiale Silph"
                          >
                            <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" />
                            <span>Screensaver Originale</span>
                          </button>
                          <button
                            onClick={() => handleSetScreensaverImage('/Silph.PNG')}
                            className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors flex items-center gap-1 ${
                              screensaverImage === '/Silph.PNG' || screensaverImage === '/Silph.png'
                                ? 'bg-cyan-500 text-slate-950 shadow-[0_0_8px_rgba(6,182,212,0.5)]'
                                : 'bg-slate-800 text-slate-300 hover:text-white'
                            }`}
                            title="Logo Silph Ufficiale Colorato"
                          >
                            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                            <span>Logo Silph</span>
                          </button>
                          <button
                            onClick={() => handleSetScreensaverImage('/Silph-Bianco.PNG')}
                            className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors flex items-center gap-1 ${
                              screensaverImage === '/Silph-Bianco.PNG' || screensaverImage === '/Silph-Bianco.png'
                                ? 'bg-cyan-500 text-slate-950 shadow-[0_0_8px_rgba(6,182,212,0.5)]'
                                : 'bg-slate-800 text-slate-300 hover:text-white'
                            }`}
                            title="Logo Silph Neon Bianco"
                          >
                            <span className="w-2 h-2 rounded-full bg-white inline-block" />
                            <span>Logo Bianco</span>
                          </button>
                          <button
                            onClick={() => screensaverFileInputRef.current?.click()}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] flex items-center gap-1 transition-colors"
                            title="Carica un file immagine dal tuo dispositivo"
                          >
                            <Upload className="w-2.5 h-2.5 text-cyan-400" />
                            <span>Carica File</span>
                          </button>
                          {screensaverImage !== '/screensaver.png' && (
                            <button
                              onClick={() => handleSetScreensaverImage('/screensaver.png')}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-400 text-[10px] flex items-center gap-1"
                              title="Ripristina screensaver ufficiale"
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              <span>Ripristina</span>
                            </button>
                          )}
                          <input
                            ref={screensaverFileInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleCustomImageUpload}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <DeviceHeaderProvider>
                  {/* Screen Top Status Bar */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-1 gap-y-1 text-xs pb-2 border-b border-slate-800/80 text-slate-300">
                    <div className="flex items-center gap-2">
                      <SilphLogo size={20} glow={true} />
                      <span className="font-display font-bold tracking-widest text-[12px] text-slate-100">SILPH</span>{pokelarConfig?.accessLevel!=null&&<span className="text-[10px] text-cyan-300">ACCESS · LV {pokelarConfig.accessLevel}</span>}
                    </div>

                    <div className="font-mono text-xs tracking-wider font-semibold text-slate-100">
                      {timeStr}
                    </div>

                    <div className="flex items-center gap-1 sm:gap-2 text-slate-300">
                      <Wifi className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="flex items-center gap-1">
                        <BatteryMedium className={`w-3.5 h-3.5 ${batteryColor}`} />
                        <span className="text-[10px] font-mono">{batteryPercent==null?"—":`${batteryPercent}%`}</span>
                      </span>
                      <DeviceHeaderControls/>
                      <button
                        onClick={handleToggleScreenPower}
                        title="Spegni schermo (Standby)"
                        aria-label="Spegni schermo (Standby)"
                        className="silph-tasto-pokelar"
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Hosted Porygon / Evolution inside the PokéLar */}
                  {hostedPorygons.length > 0 && (
                    <div className="relative z-10 mt-2 space-y-1.5">
                      {hostedPorygons.map((hosted) => {
                        const hostedSprite = getPokemonSpriteUrl(
                          hosted.dexNumber || hosted.species || hosted.name
                        );
                        return (
                          <div
                            key={`hosted-${hosted.id}`}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/95 border border-cyan-500/50 shadow-[0_0_16px_rgba(6,182,212,0.14)]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-slate-950 border border-cyan-500/40 flex items-center justify-center shrink-0 overflow-hidden">
                                {hostedSprite ? (
                                  <img
                                    src={hostedSprite}
                                    alt={hosted.name}
                                    className="w-7 h-7 object-contain image-rendering-pixelated"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <span className="text-[10px] font-mono font-bold text-cyan-300">
                                    PG
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-cyan-200 truncate">
                                  {hosted.name}
                                  {hosted.species &&
                                  hosted.species.toLowerCase() !== hosted.name.toLowerCase()
                                    ? ` (${hosted.species})`
                                    : ''}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  Nel PokéLar
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleExitPokelar(hosted.id)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-950/90 hover:bg-rose-900 text-rose-200 border border-rose-500/50 text-[11px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                              <span>Esci dal PokeLar</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

              {visibleScreen === 'home' && <div role="status" className="relative z-10">
                {comUnreadTotal > 0 && <button type="button" onClick={() => {
                  pokelarAudio.playClick();
                  setScreenApp('com');
                }} className="mt-2 flex w-full items-center gap-2 rounded-xl border border-cyan-500/50 bg-cyan-950/80 px-3 py-2 text-left font-mono text-xs font-bold text-cyan-200 transition-colors hover:bg-cyan-900">
                  <MessageSquare aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>COM · {comUnreadTotal} {comUnreadTotal === 1 ? 'messaggio non letto' : 'messaggi non letti'}</span>
                  <ChevronRight aria-hidden="true" className="ml-auto h-4 w-4 shrink-0" />
                </button>}
              </div>}

              {/* Dynamic Screen App Content */}
              <div className={`relative z-10 flex-1 py-3 ${frameless ? '' : battle ? 'overflow-y-auto max-h-[67dvh]' : isScreenExpanded ? 'overflow-y-auto min-h-[460px]' : 'overflow-y-auto max-h-[340px]'}`}>
                {threat && <button type="button" onClick={() => {
                  openSynergy('DEX+RADAR');
                  void synergyAction(false,threat.id,'ack').then(synergies.refresh).catch(() => {});
                }} className="mb-2 flex w-full items-center gap-2 rounded-xl border border-rose-700 bg-rose-950/90 p-2.5 text-left text-rose-100 hover:bg-rose-900">
                  <ShieldAlert className="size-5 shrink-0 text-rose-300" />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">Allarme Sicurezza Wild</span>
                    <span className="block break-words font-mono text-[10px] text-rose-200">Minaccia rilevata · {threat.target}</span>
                  </span>
                  <ChevronRight className="ml-auto size-4 shrink-0" />
                </button>}
                {!battle && modulePairs.length > 0 && <nav aria-label="Sinergie di questo modulo" className="mb-2 flex flex-wrap gap-1">
                  {modulePairs.map(pair => <button key={pair.id} type="button" className={synergyActionClass}
                    onClick={() => openSynergy(pair.id)}><Sparkles size={12} /> {pair.name}</button>)}
                </nav>}
                {visibleScreen === 'home' && (
                  <div className="space-y-2.5">
                    {synergyTrainer && playerPairs.length > 0 && <button type="button" onClick={() => openSynergy()}
                      className="flex w-full items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 p-2.5 text-left text-[#f59e0b] hover:bg-amber-950/60">
                      <Sparkles className="size-4 shrink-0" />
                      <span className="text-xs font-semibold">Sinergie moduli</span>
                      <span className="ml-auto font-mono text-[10px]">{playerPairs.length} {playerPairs.length === 1 ? 'operativa' : 'operative'}</span>
                      <ChevronRight className="size-4 shrink-0" />
                    </button>}

                    {/* MODULO DEX (SOLO SE INSTALLATO) */}
                    {hasDex && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('dex');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-rose-500/50 rounded-xl border border-slate-800 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-rose-600/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                            <Disc className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-rose-300 flex items-center gap-1.5">
                              <span>Modulo DEX</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-500/30">
                                DEX
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Identificazione specie Pokémon & archivio Silph
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-500/40">
                            Cartridge
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-rose-400" />
                        </div>
                      </button>
                    )}

                    {/* MAPPA E RADAR (SOLO SE MAP, RADAR O SONAR) */}
                    {hasMapOrRadar && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('map');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-cyan-500/50 rounded-xl border border-slate-800 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-cyan-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shrink-0">
                            <Compass className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-cyan-300 flex items-center gap-1.5">
                              <span>Mappa e Radar</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                                {hasMap && hasRadar ? 'MAP + RADAR' : hasMap ? 'MAP' : hasRadar ? 'RADAR' : 'SONAR'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Rilevamento topografico, segnali e coordinate
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/40">
                            Cartridge
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400" />
                        </div>
                      </button>
                    )}

                    {/* SCANSIONE AMBIENTALE (SOLO SE SCAN O TRACE) */}
                    {hasScanOrTrace && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('scan');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-emerald-500/50 rounded-xl border border-slate-800 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                            <ScanLine className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-emerald-300 flex items-center gap-1.5">
                              <span>Scansione Ambientale</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                                {hasScan && hasTrace ? 'SCAN + TRACE' : hasScan ? 'SCAN' : 'TRACE'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Spettrometria materiali, radiazioni e tracce forensi
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                            Cartridge
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400" />
                        </div>
                      </button>
                    )}

                    {/* REPAIR (SOLO SE INSTALLATO) */}
                    {hasRepair && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('repair');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-orange-500/50 rounded-xl border border-slate-800 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0">
                            <Wrench className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 flex items-center gap-1.5">
                              <span>Modulo REPAIR</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-orange-950 text-orange-300 border border-orange-500/30">
                                REPAIR
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Diagnostica tecnica, circuiti e assistenza riparazione
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-orange-950/80 text-orange-300 border border-orange-500/40">
                            Cartridge
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-orange-400" />
                        </div>
                      </button>
                    )}

                    {/* MED (SOLO SE INSTALLATO) */}
                    {hasMed && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('med');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-rose-500/50 rounded-xl border border-slate-800 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-rose-600/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                            <HeartPulse className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-rose-300 flex items-center gap-1.5">
                              <span>Modulo MED</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-500/30">
                                MED
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Supporto medico, triage vitale e pronto soccorso
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-500/40">
                            Cartridge
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-rose-400" />
                        </div>
                      </button>
                    )}

                    {/* CAMERA (SOLO SE INSTALLATO) */}
                    {hasCamera && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('camera');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-blue-500/50 rounded-xl border border-slate-800 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
                            <Camera className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-blue-300 flex items-center gap-1.5">
                              <span>Modulo CAMERA</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-blue-950 text-blue-300 border border-blue-500/30">
                                CAMERA
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Sensore ottico HD, riprese e teleobiettivo macro
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-950/80 text-blue-300 border border-blue-500/40">
                            Cartridge
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-blue-400" />
                        </div>
                      </button>
                    )}

                    {/* SPETTROSONDA (SOLO SE INSTALLATO) */}
                    {hasSpettrosonda && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('spettrosonda');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-purple-500/50 rounded-xl border border-slate-800 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400 shrink-0">
                            <Ghost className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-purple-300 flex items-center gap-1.5">
                              <span>Spettrosonda</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-500/30">
                                SPETTROSONDA
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Rilevatore frequenze paranormali e spettri ectoplasmatici
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-purple-950/80 text-purple-300 border border-purple-500/40">
                            Cartridge
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-purple-400" />
                        </div>
                      </button>
                    )}

                    {/* MODULO ROCKET (SEGRETO: ABILITATO SOLO SE IL GIOCATORE HA IL "MODULO NERO" NEL FILE) */}
                    {hasRocketModule && (
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('rocket');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-slate-950 hover:bg-red-950/40 hover:border-red-500/70 rounded-xl border border-red-900/70 transition-all text-left group cursor-pointer shadow-[0_0_15px_rgba(239,68,68,0.14)]"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-red-950 border border-red-500/60 flex items-center justify-center shrink-0">
                            <span className="font-display font-black text-sm text-red-500 leading-none select-none">
                              R
                            </span>
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-red-300 flex items-center gap-1.5">
                              <span>Modulo Rocket</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-red-950 text-red-300 border border-red-500/40 font-bold">
                                NERO
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Accesso file terminali PC & forzatura porte bloccate
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-red-950/90 text-red-300 border border-red-500/40">
                            Clandestino
                          </span>
                          <ChevronRight className="w-4 h-4 text-red-500/80 group-hover:text-red-400 group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </button>
                    )}

                    {/* 1. SQUADRA POKEMON */}
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        setScreenApp('pokemon');
                      }}
                      className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-cyan-500/50 rounded-xl border border-slate-800 transition-all text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full ${activeSquad.length > 0 ? 'bg-rose-600/20 border-rose-500/40 text-rose-400' : 'bg-amber-600/20 border-amber-500/40 text-amber-400'} border flex items-center justify-center`}>
                          <div className={`w-4 h-4 rounded-full border-2 ${activeSquad.length > 0 ? 'border-rose-400' : 'border-amber-400'} flex items-center justify-center`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${activeSquad.length > 0 ? 'bg-rose-400' : 'bg-amber-400'}`} />
                          </div>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-100 group-hover:text-cyan-300 flex items-center gap-1.5">
                            <span>Squadra Pokémon</span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-500/30">
                              TEAM
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {activeSquad.length > 0 ? (
                              <span>Parametri, statistiche, mosse e tiri dadi</span>
                            ) : (
                              <span className="text-amber-300 font-mono flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                                {user ? 'Nessun Pokémon in squadra' : 'Autenticazione richiesta'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-500/40">
                          {activeSquad.length} {activeSquad.length === 1 ? 'Pokémon attivo' : 'Pokémon attivi'}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400" />
                      </div>
                    </button>

                    {/* 3. POI STATUS ALLENATORE */}
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        setScreenApp('status');
                      }}
                      className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-cyan-500/50 rounded-xl border border-slate-800 transition-all text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-cyan-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 overflow-hidden shrink-0">
                          {trainerStatus?.imageUrl ? (
                            <ProtectedImage src={trainerStatus.imageUrl} alt="Trainer" className="w-full h-full object-cover" />
                          ) : (
                            <User className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-100 group-hover:text-cyan-300 flex items-center gap-1.5">
                            <span>STATUS</span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                              ALLENATORE · TRNR
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {trainerStatus?.name ? `${trainerStatus.name} (${trainerStatus.rank || 'Rookie'}${trainerStatus.nature ? ' · ' + trainerStatus.nature : ''}) · HP ${trainerStatus.hpCurrent ?? 10}/${trainerStatus.hpMax ?? 10}` : 'Statistiche, parametri vitali e skill Pokérole'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {trainerStatus && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/40">
                            HP {trainerStatus.hpCurrent ?? 10}/{trainerStatus.hpMax ?? 10}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400" />
                      </div>
                    </button>

                    {campaignClient&&membership?.role==='trainer'&&!battle&&<>

                      <button
                        type="button"
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('activities');
                        }}
                        className="w-full flex items-center justify-between gap-2 p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-indigo-500/50 rounded-xl border border-slate-800 transition-all text-left group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 shrink-0 rounded-full bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                            <Clock className="w-4 h-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-indigo-300">Attività Secondarie</div>
                            <div className="text-[10px] text-slate-400">Tempo, crafting, foraging, riposo e allenamento</div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 shrink-0 text-slate-500 group-hover:text-indigo-400" aria-hidden="true" />
                      </button>
                    </>}
                    {/* 4. POI BORSA */}
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        setScreenApp('borsa');
                      }}
                      className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-emerald-500/50 rounded-xl border border-slate-800 transition-all text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                          <Backpack className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-100 group-hover:text-emerald-300 flex items-center gap-1.5">
                            <span>BORSA</span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                              STATUS · TRNR
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">Oggetti tenuti dal giocatore</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                          {borsaItems.length} {borsaItems.length === 1 ? 'oggetto' : 'oggetti'}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400" />
                      </div>
                    </button>

                    {/* 5. POI COM */}
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        setScreenApp('com');
                      }}
                      className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-cyan-500/50 rounded-xl border border-slate-800 transition-all text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
                          <Radio className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-100 group-hover:text-cyan-300 flex items-center gap-1.5">
                            <span>COM</span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-blue-950 text-blue-300 border border-blue-500/30">
                              Radio Base
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">Comunicazioni sul campo Silph & canali operativi</div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400" />
                    </button>

                    {/* 6. INFINE ARCHIVE */}
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        setScreenApp('archive');
                      }}
                      className="w-full flex items-center justify-between p-2.5 bg-slate-900/90 hover:bg-slate-850 hover:border-amber-500/50 rounded-xl border border-slate-800 transition-all text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-amber-600/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                          <FolderArchive className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-100 group-hover:text-amber-300 flex items-center gap-1.5">
                            <span>ARCHIVE</span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/30">
                              Memoria Interna
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">Archivio personale · File PDF, PNG e schede</div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400" />
                    </button>

                  </div>
                )}

                {/* Sub-view: Parametri vitali della squadra Pokémon */}
                {visibleScreen === 'pokemon' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-5 h-5 rounded-full bg-cyan-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                          <Activity className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Squadra Pokémon</span>
                          <span className="text-[10px] text-cyan-400 font-mono ml-2">Monitoraggio & Dadi</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {onRefreshTrainer && (
                          <DeviceHeaderButton kind="refresh"
                            onClick={() => {
                              pokelarAudio.playClick();
                              onRefreshTrainer();
                            }}
                            title="Ricarica squadra da MariaDB"
                            aria-label="Aggiorna"
                            className="silph-tasto-menu"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span className="hidden sm:inline">Aggiorna</span>
                          </DeviceHeaderButton>
                        )}
                        <DeviceHeaderButton kind="back"
                          onClick={() => {
                            pokelarAudio.playClick();
                            setScreenApp('home');
                          }}
                          className="silph-tasto-menu"
                        >
                          <ArrowLeft className="w-3 h-3" />
                          <span>Indietro</span>
                        </DeviceHeaderButton>
                      </div>
                    </div>

                    {pkmnTransferSuccess && (
                      <div className="p-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 text-[11px] font-mono flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{pkmnTransferSuccess}</span>
                      </div>
                    )}

                    {activeSquad.length > 0 ? (
                      <div className="space-y-3">
                        <div role="group" aria-label="Seleziona Pokémon della squadra"
                          className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80 p-1.5 [scrollbar-width:thin]">
                          {activeSquad.map(pkmn => {
                            const selected = visibleSquadPokemonId === pkmn.id;
                            const name = pkmn.nickname || pkmn.name;
                            return (
                              <button key={pkmn.id} type="button" aria-label={name} title={name} aria-pressed={selected}
                                onClick={() => { if (!selected) { pokelarAudio.playClick(); setSelectedSquadPokemonId(pkmn.id); } }}
                                className={`relative flex size-12 sm:size-16 shrink-0 items-center justify-center rounded-lg border-2 p-0.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-cyan-200 ${selected
                                  ? 'border-cyan-400 bg-cyan-950/70 shadow-[0_0_8px_rgba(34,211,238,0.3)]'
                                  : 'border-slate-700 bg-slate-900 hover:border-cyan-600 hover:bg-slate-800'}`}>
                                <img src={getPokemonSpriteUrl(pkmn.dexNumber || pkmn.species || pkmn.name, pkmn.species)}
                                  alt="" className="h-full w-full object-contain [image-rendering:pixelated]" draggable={false}
                                  onError={e => { if (!e.currentTarget.src.endsWith('/Silph.PNG')) e.currentTarget.src = '/Silph.PNG'; }} />
                              </button>
                            );
                          })}
                        </div>
                        {activeSquad.map((pkmn) => {
                          const currentStats = {
                            ...pkmn.stats,
                            tou: pkmn.socialStats?.tough ?? pkmn.stats?.tou,
                            coo: pkmn.socialStats?.cool ?? pkmn.stats?.coo,
                            bea: pkmn.socialStats?.beauty ?? pkmn.stats?.bea,
                            cut: pkmn.socialStats?.cute ?? pkmn.stats?.cut,
                            cle: pkmn.socialStats?.clever ?? pkmn.stats?.cle,
                            will: pkmn.willCurrent,
                            happiness: /^\d+$/.test(String(pkmn.happiness)) ? Number(pkmn.happiness) : undefined,
                            loyalty: /^\d+$/.test(String(pkmn.loyalty)) ? Number(pkmn.loyalty) : undefined,
                          };
                          const knownMoves = (pkmn.moves ?? []).filter((move) => move.isLearned !== false);
                          const currentTab = pokemonCardTab[pkmn.id] || 'stats';
                          const openHeldTab = () => setPokemonCardTab((prev) => ({ ...prev, [pkmn.id]: 'held' }));
                          const tabId = `${pokemonTabsId}-pokemon-${encodeURIComponent(pkmn.id)}`;
                          const tabs = [
                            { id: 'stats', label: 'Statistiche', icon: ChartNoAxesColumn },
                            { id: 'moves', label: `Mosse (${knownMoves.length})`, icon: Swords },
                            { id: 'abilities', label: 'Abilità & Resistenze', icon: Shield },
                            { id: 'vitals', label: 'Condizioni', icon: HeartPulse },
                            { id: 'held', label: 'Strumento tenuto', icon: Package },
                            { id: 'progression', label: `Progressione · ${pkmn.trainingPoints ?? 0} TP`, icon: TrendingUp },
                          ] as const;
                          const progression = pokemonProgression[pkmn.id];
                          const selectTab = (tab: PokemonCardTab) => {
                            pokelarAudio.playClick();
                            setPokemonCardTab(prev => ({ ...prev, [pkmn.id]: tab }));
                            if (tab === 'progression' && pkmn.dbId) {
                              setPokemonProgression(prev => prev[pkmn.id] ? prev : { ...prev, [pkmn.id]: { revision: 0 } });
                            }
                          };
                          const configureMega = (megaForm: number) => {
                            if (!pkmn.dbId) return;
                            selectTab('progression');
                            setPokemonProgression(prev => ({
                              ...prev, [pkmn.id]: { megaForm, revision: (prev[pkmn.id]?.revision ?? 0) + 1 },
                            }));
                          };
                          const hpPercent = pkmn.hpPercent ?? 100;
                          const spriteUrl = getPokemonSpriteUrl(pkmn.dexNumber || pkmn.species || pkmn.name);
                          const canEnterPokelar = isPorygonEvolution(pkmn);
                          const isInsidePokelar = canEnterPokelar && inPokelarIds.includes(pkmn.id);

                          return (
                            <div
                              key={pkmn.id}
                              hidden={pkmn.id !== visibleSquadPokemonId}
                              className={`${pkmn.id !== visibleSquadPokemonId ? 'hidden ' : ''}p-3 bg-slate-900/95 rounded-xl border space-y-2.5 shadow-md transition-colors ${
                                isInsidePokelar
                                  ? 'border-cyan-500/60 shadow-[0_0_18px_rgba(6,182,212,0.16)]'
                                  : 'border-slate-800'
                              }`}
                            >
                              {/* Main Card Content with Pokémon Image on Left */}
                              <div className="flex gap-3">
                                {/* Pokémon Sprite / Artwork on Left */}
                                <div className="w-20 sm:w-24 shrink-0 flex flex-col items-center justify-center p-1.5 bg-slate-950/80 rounded-xl border border-slate-800 shadow-inner">
                                  {spriteUrl ? (
                                    <img
                                      src={spriteUrl}
                                      alt={pkmn.name}
                                      className="w-16 h-16 sm:w-20 sm:h-20 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)] image-rendering-pixelated"
                                      loading="lazy"
                                      onError={(e) => {
                                        (e.target as HTMLElement).style.display = 'none';
                                      }}
                                    />
                                  ) : (
                                    <div className="w-16 h-16 rounded-lg bg-cyan-950/40 border border-cyan-500/20 flex items-center justify-center text-sm font-bold text-cyan-400 font-mono">
                                      {pkmn.name.substring(0, 2).toUpperCase()}
                                    </div>
                                  )}
                                  <div className="text-[9px] font-mono font-bold text-cyan-400 mt-1">
                                    {pkmn.dexNumber || `#${pkmn.id}`}
                                  </div>
                                </div>

                                {/* Right Side: Header and HP / Will Vitals */}
                                <div className="flex-1 min-w-0 space-y-2">
                                  {/* Header: Nickname, Species, Rank, Nature */}
                                  <div className="flex items-start justify-between gap-1.5 border-b border-slate-800 pb-1.5">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-xs font-bold text-slate-100 truncate">{pkmn.name}</span><PokeballIcon pokemon={pkmn} />
                                        {canEnterPokelar && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              isInsidePokelar
                                                ? handleExitPokelar(pkmn.id)
                                                : handleEnterPokelar(pkmn)
                                            }
                                            className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                                              isInsidePokelar
                                                ? 'bg-rose-950/90 hover:bg-rose-900 text-rose-200 border-rose-500/50'
                                                : 'bg-cyan-950/90 hover:bg-cyan-900 text-cyan-200 border-cyan-500/50'
                                            }`}
                                          >
                                            {isInsidePokelar ? (
                                              <>
                                                <LogOut className="w-3 h-3 text-rose-300 shrink-0" />
                                                <span>Esci dal PokeLar</span>
                                              </>
                                            ) : (
                                              <>
                                                <LogIn className="w-3 h-3 text-cyan-300 shrink-0" />
                                                <span>Entra nel PokeLar</span>
                                              </>
                                            )}
                                          </button>
                                        )}
                                        {pkmn.nickname && pkmn.nickname !== pkmn.name && (
                                          <span className="text-[10px] text-cyan-300 font-mono italic">
                                            "{pkmn.nickname}"
                                          </span>
                                        )}
                                        {pkmn.rank && (
                                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                            {pkmn.rank}
                                          </span>
                                        )}
                                      </div>
                                      <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px] font-mono text-slate-400">
                                        <div className="min-w-0 truncate">
                                          <span>{pkmn.species}</span>
                                          <span className="mx-1">·</span>
                                          <span className="text-cyan-400">{pkmn.types}</span>
                                          {pkmn.nature && (
                                            <>
                                              <span className="mx-1">·</span>
                                              <span className="text-amber-300">{findPokemonNature(pkmn.nature, masterNatures)?.name ?? pkmn.nature}</span>
                                            </>
                                          )}
                                          {isInsidePokelar && (
                                            <>
                                              <span className="mx-1">·</span>
                                              <span className="text-cyan-300 font-semibold">Nel PokéLar</span>
                                            </>
                                          )}
                                        </div>
                                        <PokemonHeldShortcut pokemon={pkmn} onOpen={openHeldTab} />
                                      </div>
                                    </div>

                                      <div className="flex flex-col items-end gap-1 shrink-0">
                                        <span
                                          className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                            pkmn.statusCondition?.toLowerCase().includes('in forma') || pkmn.statusCondition?.toLowerCase().includes('healthy')
                                              ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                                              : 'bg-amber-950 text-amber-300 border-amber-500/30'
                                          }`}
                                        >
                                          {pkmn.statusCondition || 'In Forma'}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenTransferPokemonModal(pkmn)}
                                          className="px-2 py-0.5 rounded-md bg-cyan-950/70 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/40 hover:border-cyan-400 text-[9px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                          title="Trasferisci questo Pokémon alla squadra di un altro allenatore"
                                        >
                                          <ArrowRightLeft className="w-2.5 h-2.5" />
                                          <span>Trasferisci</span>
                                        </button>
                                      </div>
                                    </div>

                                  {/* Parametri vitali e salvataggio */}
                                  {(() => {
                                    const displayedHp = pkmn.hpCurrent;
                                    const displayedHpPct = hpPercent;
                                    const effectiveWillMax = pkmn.willMax ?? Math.max(5, pkmn.willCurrent ?? 3);
                                    const displayedWill = pkmn.willCurrent ?? effectiveWillMax;
                                    const displayedWillPct = effectiveWillMax > 0
                                      ? Math.min(100, Math.max(0, Math.round(displayedWill / effectiveWillMax * 100)))
                                      : 100;
                                    const feedback = vitalsFeedback[pkmn.id];
                                    const controlsDisabled = feedback?.type === 'saving' || !pkmn.dbId || !getBackendSessionToken();

                                    return (
                                      <div className="space-y-2 text-[10px] font-mono bg-slate-950/70 p-2 rounded-lg border border-slate-800">
                                        {/* HP Row + Controls */}
                                        <div>
                                          <div className="flex items-center justify-between gap-2 text-slate-400 mb-1">
                                            <span>Punti Salute (HP)</span>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => savePokemonVital(pkmn, 'hp', -1)}
                                                disabled={displayedHp <= 0 || controlsDisabled}
                                                className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 text-rose-300 border border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors active:scale-95"
                                                title="Diminuisci HP di 1"
                                              >
                                                <Minus className="w-3 h-3" />
                                              </button>
                                              <span
                                                className={`min-w-[68px] text-center ${
                                                  displayedHpPct > 50
                                                    ? 'text-emerald-400 font-bold'
                                                    : displayedHpPct > 20
                                                    ? 'text-amber-400 font-bold'
                                                    : 'text-rose-400 font-bold'
                                                }`}
                                              >
                                                {displayedHp} / {pkmn.hpMax} ({displayedHpPct}%)
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => savePokemonVital(pkmn, 'hp', 1)}
                                                disabled={displayedHp >= pkmn.hpMax || controlsDisabled}
                                                className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors active:scale-95"
                                                title="Aumenta HP di 1"
                                              >
                                                <Plus className="w-3 h-3" />
                                              </button>
                                            </div>
                                          </div>
                                          <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                                            <div
                                              className={`h-full rounded-full transition-all duration-200 ${
                                                displayedHpPct > 50
                                                  ? 'bg-emerald-500'
                                                  : displayedHpPct > 20
                                                  ? 'bg-amber-500'
                                                  : 'bg-rose-500'
                                              }`}
                                              style={{ width: `${displayedHpPct}%` }}
                                            />
                                          </div>
                                        </div>

                                        {/* WILL Row + Controls */}
                                        <div>
                                          <div className="flex items-center justify-between gap-2 text-slate-400 mb-1">
                                            <span>Volontà (WILL)</span>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => savePokemonVital(pkmn, 'will', -1)}
                                                disabled={displayedWill <= 0 || controlsDisabled}
                                                className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 text-purple-300 border border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors active:scale-95"
                                                title="Diminuisci WILL di 1"
                                              >
                                                <Minus className="w-3 h-3" />
                                              </button>
                                              <span
                                                className="min-w-[68px] text-center font-bold text-cyan-300"
                                              >
                                                {displayedWill} / {effectiveWillMax}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => savePokemonVital(pkmn, 'will', 1)}
                                                disabled={displayedWill >= effectiveWillMax || controlsDisabled}
                                                className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors active:scale-95"
                                                title="Aumenta WILL di 1"
                                              >
                                                <Plus className="w-3 h-3" />
                                              </button>
                                            </div>
                                          </div>
                                          <div className="w-full bg-slate-800 rounded-full h-1 overflow-hidden">
                                            <div
                                              className="bg-cyan-500 h-full rounded-full transition-all duration-200"
                                              style={{ width: `${displayedWillPct}%` }}
                                            />
                                          </div>
                                        </div>

                                        {feedback && (
                                          <div
                                            role={feedback.type === 'err' ? 'alert' : 'status'}
                                            className={`p-1.5 rounded text-[9px] border ${
                                              feedback.type === 'ok' ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                                                : feedback.type === 'err' ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                                                  : 'bg-slate-900 text-slate-300 border-slate-700'
                                            }`}
                                          >
                                            {feedback.text}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>

                              <div role="tablist" aria-label={`Schede di ${pkmn.nickname || pkmn.name}`}
                                className="grid w-fit max-w-[95%] grid-cols-2 gap-1 sm:grid-cols-3">
                                {tabs.map(({ id, label, icon: Icon }, index) => (
                                  <button key={id} type="button" role="tab" id={`${tabId}-tab-${id}`}
                                    aria-controls={`${tabId}-panel-${id}`} aria-selected={currentTab === id}
                                    tabIndex={currentTab === id ? 0 : -1}
                                    className={`silph-tasto-menu justify-center text-center${currentTab === id ? ' silph-tasto-menu-attivo' : ''}`}
                                    onClick={() => selectTab(id)}
                                    onKeyDown={event => {
                                      const last = tabs.length - 1;
                                      const destinations: Record<string, number> = {
                                        ArrowLeft: index === 0 ? last : index - 1,
                                        ArrowRight: index === last ? 0 : index + 1,
                                        Home: 0,
                                        End: last,
                                      };
                                      const nextIndex = destinations[event.key];
                                      const next = tabs[nextIndex];
                                      if (!next) return;
                                      event.preventDefault();
                                      selectTab(next.id);
                                      event.currentTarget.parentElement?.querySelectorAll('button')[nextIndex]?.focus();
                                    }}>
                                    <Icon className="w-3 h-3 shrink-0" />
                                    <span>{label}</span>
                                  </button>
                                ))}
                              </div>

                              {pkmn.megaSummary && <MegaSheetRequirements summary={pkmn.megaSummary}
                                configure={pkmn.dbId ? configureMega : undefined} />}

                              {pkmn.disobedience && pkmn.disobedience !== 'none' && <p className="rounded-lg border border-amber-500/30 bg-amber-950/40 p-2 text-xs text-amber-200">
                                Disobbedienza {pkmn.disobedience === 'low' ? 'bassa' : 'alta'} · da risolvere con il Master prima dell’azione.
                              </p>}

                              {tabs.filter(tab => tab.id !== currentTab && tab.id !== 'progression').map(({ id }) =>
                                <div key={id} hidden role="tabpanel" id={`${tabId}-panel-${id}`} aria-labelledby={`${tabId}-tab-${id}`} />)}
                              <div hidden={currentTab !== 'progression'} tabIndex={0} role="tabpanel"
                                id={`${tabId}-panel-progression`} aria-labelledby={`${tabId}-tab-progression`}>
                                {progression && pkmn.dbId && <ProgressionPanel key={progression.revision}
                                  title={`Progressione · ${pkmn.nickname || pkmn.name}`} pokemonId={pkmn.dbId}
                                  initialMegaForm={progression.megaForm} onChanged={onRefreshTrainerStatus} />}
                                {!pkmn.dbId && <p className="silph-container text-xs text-slate-400">Progressione non disponibile.</p>}
                              </div>
                              {currentTab !== 'progression' && <div role="tabpanel" tabIndex={0} id={`${tabId}-panel-${currentTab}`}
                                aria-labelledby={`${tabId}-tab-${currentTab}`}>
                              {currentTab === 'held' && <PokemonHeldSlot pokemon={pkmn} items={borsaItems ?? []}
                                onChanged={() => (onRefreshTrainerStatus ?? onRefreshBorsa)?.()} />}

                              {/* TAB 1: MOVES & DIRECT D6 ROLLS (Collegato a Enciclopedia Mosse IT) */}
                              {currentTab === 'moves' && (() => {
                                const movesCatalog =
                                  masterMoves && masterMoves.length > 0
                                    ? masterMoves
                                    : [];

                                const legendEntries: Array<{ label: string; comment: string; isFromCatalog?: boolean }> = [];
                                const legendSeen = new Set<string>();
                                (masterMovePropertyNotes || []).forEach((n) => {
                                  const k = n.label.trim().toLowerCase();
                                  if (k && !legendSeen.has(k)) {
                                    legendSeen.add(k);
                                    legendEntries.push({ label: n.label.trim(), comment: n.comment.trim(), isFromCatalog: true });
                                  }
                                });
                                Object.entries(POKEROLE_MOVE_PROPERTY_GLOSSARY).forEach(([label, comment]) => {
                                  const k = label.trim().toLowerCase();
                                  if (!legendSeen.has(k)) {
                                    legendSeen.add(k);
                                    legendEntries.push({ label, comment, isFromCatalog: false });
                                  }
                                });

                                const propMeaningMap = new Map<string, string>();
                                legendEntries.forEach((e) => {
                                  const norm = normalizeMoveProperty(e.label);
                                  if (norm && !propMeaningMap.has(norm)) propMeaningMap.set(norm, e.comment);
                                });

                                return (
                                  <div className="silph-container">
                                    <div className="silph-titolo-container flex-wrap gap-2">
                                      <h3 className="text-xs font-mono font-bold uppercase text-rose-400 flex items-center gap-2">
                                        <Swords className="w-4 h-4 text-rose-400" />
                                        Mosse
                                      </h3>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            pokelarAudio.playClick();
                                            setShowPokemonMoveLegend((prev) => !prev);
                                          }}
                                          aria-pressed={showPokemonMoveLegend}
                                          className={`text-[9px] font-mono px-1.5 py-0.5 rounded border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                            showPokemonMoveLegend
                                              ? 'bg-amber-950/60 text-amber-200 border-amber-500/50'
                                              : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/40'
                                          }`}
                                          title="Mostra significati delle proprietà delle mosse"
                                        >
                                          <MessageSquare className="w-2.5 h-2.5 text-amber-400" />
                                          <span>{showPokemonMoveLegend ? 'Nascondi Proprietà' : 'Legenda Proprietà'}</span>
                                        </button>
                                        {onRefreshMasterEncyclopedias && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              pokelarAudio.playClick();
                                              onRefreshMasterEncyclopedias();
                                            }}
                                            className="silph-tasto-menu"
                                            title="Aggiorna le mosse da MariaDB"
                                          >
                                            <RefreshCw className="w-2.5 h-2.5" />
                                            <span>Aggiorna</span>
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {showPokemonMoveLegend && (
                                      <div className="p-2.5 rounded-lg bg-amber-950/20 border border-amber-500/35 space-y-1.5 max-h-40 overflow-y-auto">
                                        <div className="text-[10px] font-mono font-bold text-amber-300 flex items-center gap-1">
                                          <Tag className="w-3 h-3" />
                                          <span>Significato Proprietà Mosse</span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                          {legendEntries.map((entry, idx) => (
                                            <div key={`${entry.label}-${idx}`} className="p-1.5 rounded bg-slate-950/85 border border-slate-800 text-[9px]">
                                              <span className="font-mono font-bold text-amber-300">{entry.label}: </span>
                                              <span className="text-slate-300">{entry.comment}</span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-900 p-2 text-xs">
                                      {([['physical','Difesa bersaglio'],['special','Difesa speciale bersaglio']] as const).map(([key,label]) =>
                                        <label key={key}>{label} <input type="number" min={0} step={1} className="ml-1 w-14 rounded border border-slate-700 bg-slate-950 p-1"
                                          value={opposingDefense[key]} onChange={(event) => setOpposingDefense({ ...opposingDefense,[key]:event.target.value })} /></label>)}
                                      <span className="text-slate-400">La difesa sottrae dadi alla riserva di danno.</span>
                                    </div>
                                    {knownMoves.length > 0 ? (
                                      knownMoves.map((move, mIdx) => {
                                        const matched = findMatchingMoveInEncyclopedia(move.name, movesCatalog);
                                        const displayName = matched?.name || move.name;
                                        const displayEn =
                                          matched?.nameEn ||
                                          (matched && matched.name.toLowerCase() !== move.name.toLowerCase()
                                            ? move.name
                                            : undefined);

                                        const displayType =
                                          matched?.type ||
                                          translatePokemonTypeToItalian(move.type) ||
                                          'Normale';
                                        const typeCfg = POKEMON_TYPE_CONFIG[displayType] || {
                                          bg: 'bg-slate-900',
                                          text: 'text-slate-300',
                                          border: 'border-slate-700'
                                        };
                                        const displayCategory =
                                          matched?.category ||
                                          translateMoveCategoryToItalian(move.category);

                                        const translatedAccuracy = translatePokeroleFormulaToItalian(move.accuracyFormula ?? undefined);
                                        const translatedDamage = translatePokeroleFormulaToItalian(move.damageFormula ?? undefined);

                                        const accFormulaDisplay =
                                          translatedAccuracy ||
                                          matched?.accuracyFormula ||
                                          [matched?.accuracyStat, matched?.accuracySkill].filter(Boolean).join(' + ') ||
                                          (move.accuracyDice ? `${move.accuracyDice}d6` : '--');

                                        const dmgFormulaDisplay =
                                          translatedDamage || matched?.damageFormula ||
                                          ((displayCategory === 'Stato' || displayCategory === 'Supporto')
                                            ? 'Nessun danno'
                                            : [
                                                matched?.power !== undefined && matched?.power !== '--'
                                                  ? String(matched.power)
                                                  : '',
                                                matched?.damageStat
                                              ]
                                                .filter(Boolean)
                                                .join(' + ') ||
                                              (matched?.power !== undefined ? String(matched.power) : move.damageDice ? `${move.damageDice}d6` : '--'));

                                        const accuracyFormula = move.accuracyFormula || matched?.accuracyFormula;
                                        const damageFormula = move.damageFormula || matched?.damageFormula;
                                        const precision = explainPokeroleMoveDicePool({
                                          formula: accuracyFormula, statHint: matched?.accuracyStat, skillHint: matched?.accuracySkill,
                                          stats: currentStats, skills: pkmn.skills,
                                        });
                                        const damage = (displayCategory === 'Stato' || displayCategory === 'Supporto') ? null :
                                          explainPokeroleMoveDicePool({
                                            formula: damageFormula, statHint: matched?.damageStat, powerHint: matched?.power,
                                            stats: currentStats, skills: pkmn.skills,
                                          });
                                        const skillBonus = pkmn.derived?.skillBonus ?? 0;
                                        const bonusFor = (formula?: string | null, hint?: string) => {
                                          const terms = [...(formula ?? '').split(/[+()−–-]|\b(?:o|or|oppure)\b/i), hint ?? ''];
                                          return terms.some((term) => canonicalSkill(term.trim())) ? skillBonus : 0;
                                        };
                                        const resolvedAccDice = precision ? precision.total + bonusFor(accuracyFormula, matched?.accuracySkill) :
                                          !accuracyFormula && !matched?.accuracyStat ? move.accuracyDice : null;
                                        const rawDamage = damage ? damage.total + bonusFor(damageFormula) :
                                          !damageFormula && !matched?.damageStat && displayCategory !== 'Stato' && displayCategory !== 'Supporto' ? move.damageDice : null;
                                        const ignoresDefense = splitMoveProperties(matched?.properties).some((property) =>
                                          /^(ignora le difese|ignore defenses|ignores defenses)$/i.test(property));
                                        const enteredDefense = Number(opposingDefense[displayCategory === 'Speciale' ? 'special' : 'physical']);
                                        const appliedDefense = ignoresDefense || !Number.isSafeInteger(enteredDefense) ? 0 : Math.max(0,enteredDefense);
                                        const resolvedDmgDice = rawDamage == null ? null : Math.max(0,rawDamage - appliedDefense);

                                        const displayDescription = matched?.description;
                                        const displayEffect =
                                          matched?.effect && matched.effect.trim()
                                            ? matched.effect
                                            : move.effects;
                                        const displayComments = matched?.comments;

                                        return (
                                          <div
                                            key={mIdx}
                                            className="p-2.5 bg-slate-950/90 rounded-xl border border-slate-800 space-y-2"
                                          >
                                            {/* Header: Italian Name, EN Name, Priority, Target, Type & Category */}
                                            <div className="flex items-start justify-between gap-2">
                                              <div>
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                  <span className="text-xs font-bold text-slate-100 font-mono">
                                                    {displayName}
                                                  </span>
                                                  {matched?.priority !== undefined && matched.priority !== 0 && (
                                                    <span
                                                      className={`text-[9px] px-1.5 py-0.2 rounded border font-mono ${
                                                        matched.priority > 0
                                                          ? 'bg-amber-950 text-amber-300 border-amber-500/40'
                                                          : 'bg-slate-900 text-slate-300 border-slate-700'
                                                      }`}
                                                    >
                                                      {matched.priority > 0 ? `+${matched.priority}` : matched.priority} Priorità
                                                    </span>
                                                  )}
                                                </div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                  {displayEn && (
                                                    <span className="text-[10px] text-slate-400 font-mono italic">
                                                      en: {displayEn}
                                                    </span>
                                                  )}
                                                  {matched?.target && (
                                                    <span className="text-[9px] text-cyan-300/90 font-mono">
                                                      · Bersaglio: {matched.target}
                                                    </span>
                                                  )}
                                                </div>
                                              </div>

                                              <div className="flex items-center gap-1.5 shrink-0">
                                                <span
                                                  className={`text-[9px] font-mono px-1.5 py-0.5 rounded border font-semibold ${typeCfg.bg} ${typeCfg.text} ${typeCfg.border}`}
                                                >
                                                  {displayType}
                                                </span>
                                                <span
                                                  className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                                    (displayCategory === 'Fisico' || displayCategory === 'Fisica')
                                                      ? 'bg-orange-950/60 text-orange-300 border-orange-500/30'
                                                      : displayCategory === 'Speciale'
                                                      ? 'bg-blue-950/60 text-blue-300 border-blue-500/30'
                                                      : 'bg-slate-900 text-slate-300 border-slate-700'
                                                  }`}
                                                >
                                                  {displayCategory}
                                                </span>
                                              </div>
                                            </div>

                                            {/* Stats Lanci Accuracy & Danno in Italiano */}
                                            <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                                              <div className="p-1.5 rounded-lg bg-slate-900 border border-cyan-500/20">
                                                <div className="text-[9px] text-cyan-400 uppercase flex items-center justify-between">
                                                  <span>Lancio Accuracy</span>
                                                  {matched?.accuracy !== undefined &&
                                                    matched.accuracy !== '--' &&
                                                    String(matched.accuracy) !== accFormulaDisplay && (
                                                      <span className="text-slate-400">
                                                        {typeof matched.accuracy === 'number'
                                                          ? `${matched.accuracy}%`
                                                          : matched.accuracy}
                                                      </span>
                                                    )}
                                                </div>
                                                <div className="font-bold text-slate-100 mt-0.5">
                                                  {accFormulaDisplay}
                                                </div>
                                                {(matched?.accuracyStat || matched?.accuracySkill) && (
                                                  <div className="text-[9px] text-slate-400">
                                                    {[matched.accuracyStat, matched.accuracySkill].filter(Boolean).join(' · ')}
                                                  </div>
                                                )}
                                              </div>

                                              <div className="p-1.5 rounded-lg bg-slate-900 border border-rose-500/20">
                                                <div className="text-[9px] text-rose-400 uppercase">
                                                  <span>Lancio Danno</span>
                                                </div>
                                                <div className="font-bold text-slate-100 mt-0.5">
                                                  {dmgFormulaDisplay}
                                                </div>
                                                {(matched?.power !== undefined || matched?.damageStat) && (
                                                  <div className="text-[9px] text-slate-400">
                                                    Pot: {matched?.power !== undefined ? matched.power : '--'}
                                                    {matched?.damageStat ? ` · Stat: ${matched.damageStat}` : ''}
                                                  </div>
                                                )}
                                              </div>
                                            </div>

                                            <MoveLegend move={matched} category={displayCategory} definitions={propMeaningMap} targetLimit={pkmn.derived?.targetLimit} />

                                            {(accuracyFormula && !precision || damageFormula && !damage && displayCategory !== 'Stato' && displayCategory !== 'Supporto') && (
                                              <p className="text-[10px] text-amber-200">
                                                {accuracyFormula && !precision && 'Precisione da determinare. '}
                                                {damageFormula && !damage && displayCategory !== 'Stato' && displayCategory !== 'Supporto' && !/^[-—]+$/.test(damageFormula) && 'Danno da determinare.'}
                                              </p>
                                            )}
                                            {/* Interactive D6 Roll Buttons */}
                                            {rawDamage != null && appliedDefense > 0 && <p className="text-xs text-slate-400">
                                              Danno {rawDamage} − difesa {appliedDefense} = {resolvedDmgDice}d6{resolvedDmgDice === 0 && ' · verifica Chance Dice al tavolo'}
                                            </p>}
                                            {(resolvedAccDice || resolvedDmgDice) && (
                                              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-900 text-[10px] font-mono">
                                                {resolvedAccDice ? (
                                                  <button
                                                    onClick={() => {
                                                      const count = resolvedAccDice;
                                                      const dice: number[] = [];
                                                      for (let i = 0; i < count; i++) dice.push(Math.floor(Math.random() * 6) + 1);
                                                      const successes = dice.filter((d) => d >= 4).length;
                                                      setLastInlineRoll((prev) => ({
                                                        ...prev,
                                                        [`${pkmn.name}_${move.name}`]: {
                                                          dice,
                                                          successes,
                                                          label: `Accuratezza (${count}d6)`
                                                        }
                                                      }));
                                                      if (onLaunchCustomDice) {
                                                        onLaunchCustomDice(
                                                          `${pkmn.name}: ${displayName} (Accuratezza)`,
                                                          count,
                                                          'DEX'
                                                        );
                                                      }
                                                    }}
                                                    className="px-2 py-0.5 rounded bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-500/40 flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                                                    title="Lancia dadi D6 di Accuratezza"
                                                  >
                                                    <Dices className="w-3 h-3 text-cyan-400" />
                                                    Lancia Acc: {accuracyFormula || accFormulaDisplay} ({resolvedAccDice}d6){precision?.choices.length ? ' · ' + precision.choices.join(', ') : ''}
                                                  </button>
                                                ) : null}

                                                {resolvedDmgDice ? (
                                                  <button
                                                    onClick={() => {
                                                      const count = resolvedDmgDice;
                                                      const dice: number[] = [];
                                                      for (let i = 0; i < count; i++) dice.push(Math.floor(Math.random() * 6) + 1);
                                                      const successes = dice.filter((d) => d >= 4).length;
                                                      setLastInlineRoll((prev) => ({
                                                        ...prev,
                                                        [`${pkmn.name}_${move.name}`]: {
                                                          dice,
                                                          successes,
                                                          label: `Danno (${count}d6)`
                                                        }
                                                      }));
                                                      if (onLaunchCustomDice) {
                                                        onLaunchCustomDice(
                                                          `${pkmn.name}: ${displayName} (Danno)`,
                                                          count,
                                                          'DEX'
                                                        );
                                                      }
                                                    }}
                                                    className="px-2 py-0.5 rounded bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-500/40 flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                                                    title="Lancia dadi D6 di Danno"
                                                  >
                                                    <Dices className="w-3 h-3 text-rose-400" />
                                                    Lancia Danni: {damageFormula || dmgFormulaDisplay} ({resolvedDmgDice}d6){damage?.choices.length ? ' · ' + damage.choices.join(', ') : ''}
                                                  </button>
                                                ) : null}

                                                {lastInlineRoll[`${pkmn.name}_${move.name}`] && (
                                                  <div className="w-full mt-1 p-1.5 bg-slate-950 rounded border border-cyan-500/30 flex items-center justify-between text-[10px] font-mono">
                                                    <div className="flex items-center gap-1.5">
                                                      <span className="text-slate-400">{lastInlineRoll[`${pkmn.name}_${move.name}`].label}:</span>
                                                      <span className="text-slate-200">
                                                        [{lastInlineRoll[`${pkmn.name}_${move.name}`].dice.map((d, i) => (
                                                          <span
                                                            key={i}
                                                            className={
                                                              d >= 4
                                                                ? d === 6
                                                                  ? 'text-amber-400 font-bold'
                                                                  : 'text-emerald-400 font-bold'
                                                                : 'text-slate-500'
                                                            }
                                                          >
                                                            {d}
                                                            {i < lastInlineRoll[`${pkmn.name}_${move.name}`].dice.length - 1 ? ' ' : ''}
                                                          </span>
                                                        ))}]
                                                      </span>
                                                    </div>
                                                    <span
                                                      className={`font-bold px-1.5 py-0.5 rounded text-[9px] ${
                                                        lastInlineRoll[`${pkmn.name}_${move.name}`].successes > 0
                                                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                                                          : 'bg-rose-950 text-rose-300 border border-rose-500/40'
                                                      }`}
                                                    >
                                                      {lastInlineRoll[`${pkmn.name}_${move.name}`].successes}{' '}
                                                      {lastInlineRoll[`${pkmn.name}_${move.name}`].successes === 1 ? 'Successo' : 'Successi'} (4-5-6)
                                                    </span>
                                                  </div>
                                                )}
                                              </div>
                                            )}

                                            {/* Description, Effect & Comments */}
                                            {displayDescription && (
                                              <p className="text-[10px] text-slate-400 italic leading-snug whitespace-pre-line">
                                                {displayDescription}
                                              </p>
                                            )}

                                            {displayEffect && (
                                              <p className="text-[11px] text-slate-300 leading-relaxed whitespace-pre-line">
                                                {displayEffect}
                                              </p>
                                            )}

                                            {displayComments && (
                                              <div className="p-2 rounded-lg bg-amber-950/25 border border-amber-500/30 text-[10px] text-amber-100/90 leading-snug space-y-0.5">
                                                <span className="text-[9px] font-mono uppercase text-amber-300 font-semibold flex items-center gap-1">
                                                  <MessageSquare className="w-2.5 h-2.5" /> Commento / Proprietà:
                                                </span>
                                                <p className="whitespace-pre-line">{displayComments}</p>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })
                                    ) : (
                                      <div className="text-[11px] text-slate-500 font-mono py-2 text-center">
                                        Nessuna mossa registrata.
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {currentTab === 'stats' && <PokemonCardStats playerLayout pokemon={pkmn}
                                currentStats={currentStats} onLaunchCustomDice={onLaunchCustomDice} />}

                              {/* TAB 3: ABILITIES & TYPE MATCHUPS (Italiano collegato a Enciclopedia Abilità) */}
                              {currentTab === 'abilities' && (
                                <div className="space-y-2.5 text-xs">
                                  {pkmn.abilities && pkmn.abilities.length > 0 && (
                                    <div className="silph-container">
                                      <div className="silph-titolo-container flex-wrap gap-2">
                                        <h3 className="text-xs font-mono font-bold uppercase text-purple-400 flex items-center gap-2">
                                          <Sparkles className="w-4 h-4 text-purple-400" />
                                          Abilità speciali
                                        </h3>
                                        {onRefreshMasterEncyclopedias && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              pokelarAudio.playClick();
                                              onRefreshMasterEncyclopedias();
                                            }}
                                            className="silph-tasto-menu"
                                            title="Aggiorna le abilità da MariaDB"
                                          >
                                            <RefreshCw className="w-2.5 h-2.5" />
                                            <span>Aggiorna</span>
                                          </button>
                                        )}
                                      </div>
                                      {pkmn.abilities.map((ab, abIdx) => {
                                        const ability = pokemonAbilityDetails(ab, masterAbilities);
                                        const abilityType = ability.type;

                                        return (
                                          <div
                                            key={ab.id ?? abIdx}
                                            className={`p-3 rounded-xl bg-slate-950/90 border transition-all space-y-2 ${
                                              ab.isActive
                                                ? 'border-purple-500/45 shadow-[0_0_10px_rgba(168,85,247,0.12)]'
                                                : 'border-slate-800'
                                            }`}
                                          >
                                            <div className="flex items-start justify-between gap-2">
                                              <div>
                                                <h4 className="text-xs font-bold text-slate-100 font-mono flex items-center gap-1.5 flex-wrap">
                                                  <span>{ability.name}</span>
                                                  {ab.isActive && (
                                                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                                                      ✓ Attiva
                                                    </span>
                                                  )}
                                                </h4>
                                                {ability.nameEn && (
                                                  <span className="text-[10px] text-slate-400 font-mono italic">
                                                    en: {ability.nameEn}
                                                  </span>
                                                )}
                                              </div>

                                              {abilityType && (
                                                <span
                                                  className={`text-[10px] font-mono px-2 py-0.5 rounded border font-semibold shrink-0 ${
                                                    abilityType === 'Passiva'
                                                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                                                      : abilityType === 'Attiva'
                                                      ? 'bg-blue-950/60 text-blue-300 border-blue-500/40'
                                                      : 'bg-purple-950/60 text-purple-300 border-purple-500/40'
                                                  }`}
                                                >
                                                  {abilityType}
                                                </span>
                                              )}
                                            </div>

                                            <AbilityDetails {...ability} />
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Type Matchups (Debolezze & Resistenze in Italiano) */}
                                  {pkmn.typeMatchups && (
                                    <div className="silph-container">
                                      <div className="silph-titolo-container">
                                        <h3 className="text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2">
                                          <Shield className="w-4 h-4 text-cyan-400" /> Debolezze, resistenze e immunità
                                        </h3>
                                      </div>
                                      <div className="text-[10px] font-mono space-y-1.5">
                                      <div className="text-rose-400 uppercase font-semibold">Debolezze:</div>
                                      <div className="text-slate-300">
                                        {pkmn.typeMatchups.veryWeak && pkmn.typeMatchups.veryWeak.length > 0 && (
                                          <span className="text-rose-300 font-bold">
                                            +2: {translateTypeListToItalian(pkmn.typeMatchups.veryWeak).join(', ')}
                                            {pkmn.typeMatchups.weak && pkmn.typeMatchups.weak.length > 0 ? ' · ' : ''}
                                          </span>
                                        )}
                                        {pkmn.typeMatchups.weak && pkmn.typeMatchups.weak.length > 0
                                          ? translateTypeListToItalian(pkmn.typeMatchups.weak).map((t) => `${t} (+1)`).join(', ')
                                          : (!pkmn.typeMatchups.veryWeak || pkmn.typeMatchups.veryWeak.length === 0) && 'Nessuna'}
                                      </div>
                                      <div className="text-emerald-400 uppercase font-semibold pt-1">
                                        Resistenze & Immunità:
                                      </div>
                                      <div className="text-slate-300 space-y-0.5">
                                        <div>
                                          <span className="text-emerald-300">Resiste:</span>{' '}
                                          {[
                                            ...translateTypeListToItalian(pkmn.typeMatchups.veryResisted).map((t) => `${t} (−2)`),
                                            ...translateTypeListToItalian(pkmn.typeMatchups.resist).map((t) => `${t} (−1)`)
                                          ].join(', ') || 'Nessuna'}
                                        </div>
                                        <div>
                                          <span className="text-cyan-300">Immune:</span>{' '}
                                          {translateTypeListToItalian(pkmn.typeMatchups.immune).join(', ') || 'Nessuna'}
                                        </div>
                                      </div>
                                      </div>
                                    </div>
                                  )}

                                  {pkmn.evolutionLine && (
                                    <div className="silph-container">
                                      <div className="silph-titolo-container">
                                        <h3 className="text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2">
                                          <TrendingUp className="w-4 h-4 text-cyan-400" /> Evoluzione
                                        </h3>
                                      </div>
                                      <p className="text-[10px] font-mono text-slate-400">{pkmn.evolutionLine}</p>
                                    </div>
                                  )}
                                </div>
                              )}

                              {currentTab === 'vitals' && <TrainerCampaignConditions pokemon={pkmn}
                                hunger={pkmn.hungerPercent} effects={pkmn.campaignEffects} campaignHour={trainerStatus?.campaignHour} />}
                              </div>}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-4 bg-slate-900/95 rounded-xl border border-amber-500/40 text-left space-y-3 shadow-lg">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                            <ShieldAlert className="w-5 h-5 animate-pulse" />
                          </div>
                          <div>
                            <h3 className="text-xs sm:text-sm font-bold text-slate-100 flex items-center gap-1.5">
                              <span>AVVISO DI SISTEMA: AUTENTICAZIONE RICHIESTA</span>
                            </h3>
                            <p className="text-[11px] text-amber-300 font-mono mt-0.5">
                              Nessuna squadra Pokémon agganciata al terminale PokéLar
                            </p>
                          </div>
                        </div>

                        <p className="text-xs text-slate-300 leading-relaxed">
                          Per visualizzare le statistiche, i parametri vitali e le mosse della tua squadra Pokémon, 
                          effettua l'accesso con il tuo account Google per accedere alla squadra.
                        </p>

                        <div className="p-2.5 bg-slate-950/80 rounded-lg border border-slate-800 space-y-1 text-[11px] font-mono text-slate-400">
                          <div className="text-cyan-400 font-bold uppercase text-[10px]">Dati disponibili in PokéLar</div>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <span className="text-emerald-400">✓</span> <span><strong>Tiri:</strong> Registrazione automatica di tutti i tiri D6 eseguiti</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <span className="text-emerald-400">✓</span> <span><strong>COM:</strong> Messaggi con il Campo Base e gli altri PG</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <span className="text-emerald-400">✓</span> <span><strong>Squadra:</strong> Monitoraggio continuo di PS, Volontà, Status e Mosse</span>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                          {!user ? (
                            <button
                              onClick={() => {
                                pokelarAudio.playClick();
                                void onSignIn?.();
                              }}
                              className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs rounded-lg shadow-md flex items-center justify-center gap-2 transition-all active:scale-95"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Accedi con Google</span>
                            </button>
                          ) : (
                            <div className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              <span>Account connesso: {user.email}</span>
                            </div>
                          )}

                        </div>
                      </div>
                    )}

                    {mod1?.id === 'MED' || mod2?.id === 'MED' || mod3?.id === 'MED' ? (
                      <div className="text-[10px] text-emerald-300 bg-emerald-950/40 p-1.5 rounded border border-emerald-500/20">
                        🩺 Modulo MED attivo: Parametri biochimici stabilizzati e telemetria vitale continua.
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 bg-slate-950 p-1.5 rounded border border-slate-800">
                        Installa il Modulo MED per diagnosi clinica approfondita.
                      </div>
                    )}


                    {transferPkmn && <SilphTransferDialog icon={ArrowRightLeft} title="Trasferisci Pokémon a TRNR"
                      subtitle="Squadra Pokémon · MariaDB" confirmLabel="Conferma Trasferimento" busyLabel="Trasferimento…" busy={isTransferringPkmn}
                      canConfirm={Boolean(selectedPkmnTargetFolderId && selectedTargetSlotNum && !isLoadingTargetSlots && !isLoadingPkmnTargets)}
                      onClose={() => setTransferPkmn(null)} onConfirm={handleConfirmTransferPokemon}>
                      <div className={`${silphTransferSummary} flex items-center gap-3`}>
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1">
                          <img className="h-full w-full object-contain [image-rendering:pixelated]" src={getPokemonSpriteUrl(transferPkmn.dexNumber, transferPkmn.species, transferPkmn.spriteUrl)} alt="" />
                        </div>
                        <div className="min-w-0">
                          <strong className="flex items-center gap-1.5 text-xs text-slate-100"><span className="min-w-0 break-words">{transferPkmn.name}</span><PokeballIcon pokemon={transferPkmn} /></strong>
                          <p className="font-mono text-[10px] text-slate-400">{transferPkmn.species}{trainerStatus?.name && ` · Da: ${trainerStatus.name}`}</p>
                        </div>
                      </div>
                      <fieldset className="space-y-2">
                        <legend className="w-full">
                          <span className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-slate-200"><Users className="h-3.5 w-3.5 text-cyan-400" /> Destinatario TRNR</span>
                            <button type="button" className={silphRadioAction} disabled={isTransferringPkmn || isLoadingPkmnTargets || isLoadingTargetSlots}
                              onClick={() => void loadPokemonRecipients(selectedPkmnTargetFolderId)}>
                              <RefreshCw className={`h-2.5 w-2.5 ${isLoadingPkmnTargets ? 'animate-spin' : ''}`} /> Aggiorna elenco
                            </button>
                          </span>
                        </legend>
                        <div className="max-h-[min(34dvh,15rem)] [scrollbar-color:#155e75_#020617] space-y-2 overflow-y-auto pr-1">
                          {(['PG','PNG'] as const).map((type) => {
                            const trainers = pkmnTrnrTargets.filter((trainer) => trainer.trainerType === type);
                            return <div key={type} role="group" aria-label={type} className="space-y-1.5">
                              <p className="font-mono text-[10px] font-bold text-cyan-200">{type}</p>
                              {trainers.map((trainer) => <SilphTransferChoice key={trainer.id} name={trainer.name}
                                description={trainer.trnrCode} group="pokemon-destination" value={String(trainer.id)}
                                selected={selectedPkmnTargetFolderId === String(trainer.id)} disabled={isTransferringPkmn || isLoadingPkmnTargets || isLoadingTargetSlots}
                                onSelect={() => { pokelarAudio.playClick(); void selectTrainer(String(trainer.id)); }} />)}
                              {!trainers.length && !isLoadingPkmnTargets && !pkmnTargetsError && <p className="font-mono text-[10px] text-slate-400">Nessun {type} disponibile.</p>}
                            </div>;
                          })}
                        </div>
                      </fieldset>
                      <label className={`${silphTransferSummary} block space-y-1 font-mono text-[10px] font-bold text-slate-300`}>Slot squadra
                        <select className="w-full rounded-lg border border-cyan-500/40 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-cyan-200 focus:border-cyan-400 focus:outline-none"
                          value={selectedTargetSlotNum} onChange={(e) => setSelectedTargetSlotNum(Number(e.target.value) || '')}
                          disabled={isLoadingTargetSlots || isTransferringPkmn || !targetPkmnSlots.length}>
                          {!targetPkmnSlots.length && <option value="">{isLoadingTargetSlots ? 'Verifica slot liberi…' : selectedPkmnTargetFolderId ? 'Nessuno slot disponibile' : 'Seleziona allenatore'}</option>}
                          {targetPkmnSlots.map((slot) => <option key={slot} value={slot}>Slot #{slot} · Libero</option>)}
                        </select>
                      </label>
                      {(isLoadingTargetSlots || isLoadingPkmnTargets) && <p role="status" className="font-mono text-[11px] text-slate-400">Caricamento…</p>}
                      {(pkmnTargetsError || targetSlotsError || transferPkmnError) && <p role="alert" className="rounded-xl border border-rose-500/50 bg-rose-950/80 p-2.5 font-mono text-xs text-rose-200">{pkmnTargetsError || targetSlotsError || transferPkmnError}</p>}
                    </SilphTransferDialog>}
                  </div>
                )}

                <Suspense fallback={loadingModule}>
                {visibleScreen==='activities'&&campaignClient&&membership?.role==='trainer'&&
                  <ActivitiesWorkspace client={campaignClient} membership={membership} onBack={()=>setScreenApp('home')}/>}
                {/* Sub-view: Modulo COM (Sempre Presente) */}
                {visibleScreen === 'com' && (
                  <ComTouchScreen
                    key={comTrainerId}
                    onBack={() => setScreenApp('home')}
                    trainerId={comTrainerId}
                    unreadCounts={comUnreadCounts}
                    onMessagesRead={onComMessagesRead}
                  />
                )}

                {/* Sub-view: Modulo ARCHIVE (Sempre Presente come COM) */}
                {visibleScreen === 'archive' && (
                  <ArchiveTouchScreen
                    onBack={() => setScreenApp('home')}
                  />
                )}

                {/* Sub-view: STATUS ALLENATORE  */}
                {visibleScreen === 'status' && (
                  <StatusTouchScreen
                    onBack={() => setScreenApp('home')}
                    trainerStatus={trainerStatus}
                    onRefresh={onRefreshTrainerStatus}
                    onLaunchCustomDice={onLaunchCustomDice}
                  />
                )}

                {/* Sub-view: Modulo BORSA (Sempre Presente come COM e ARCHIVE) */}
                {visibleScreen === 'borsa' && (
                  <BorsaTouchScreen
                    campaignClient={membership?.role==='trainer'?campaignClient:undefined}
                    onAddCatalogItem={onAddCatalogItem}
                    pokemon={pokemonSquad ?? []}
                    onBack={() => setScreenApp('home')}
                    onLaunchTest={onLaunchTest}
                    onLaunchCustomDice={onLaunchCustomDice}
                    items={borsaItems}
                    onRefreshBorsa={onRefreshBorsa}
                    onItemsChange={onBorsaItemsChange}
                    onSignIn={onSignIn}
                    user={user}
                    itemCatalog={itemCatalog}
                    masterEncyclopediaItems={masterEncyclopediaItems}
                    onRefreshMasterEncyclopedias={onRefreshMasterEncyclopedias}
                    trainerStatus={trainerStatus}
                  />
                )}

                {/* Sub-view: Mappa e Radar (Solo se MAP, RADAR o SONAR) */}
                {visibleScreen === 'map' && hasMapOrRadar && (
                  <MapRadarTouchScreen
                    campaignClient={!battle&&membership?.role==='trainer'?campaignClient:undefined}
                    hasMap={hasMap}
                    hasRadar={hasRadar}
                    hasSonar={hasSonar}
                    onBack={() => setScreenApp('home')}
                    onSignIn={onSignIn}
                  />
                )}

                {/* Sub-view: Scansione Ambientale (Solo se SCAN o TRACE) */}
                {visibleScreen === 'scan' && hasScanOrTrace && (
                  <ScanTraceTouchScreen
                    campaignClient={!battle&&membership?.role==='trainer'?campaignClient:undefined}
                    hasScan={hasScan}
                    hasTrace={hasTrace}
                    onBack={() => setScreenApp('home')}
                  />
                )}

                {/* Sub-view: Modulo DEX (A parte con tasto identificazione e Pokédex) */}
                {visibleScreen === 'dex' && hasDex && (
                  <DexTouchScreen
                    pokedexEntries={pokedexEntries}
                    onUpdatePokedex={onUpdatePokedex}
                    battleScan={battle ? () => apiRequest(`/api/battle/${battle.id}/dex`, {method:'POST',body:{key:battleModule?.target}}) : undefined}
                    onRecordDexScan={onRecordDexScan}
                    onBack={() => setScreenApp('home')}
                    onOpenMasterConfig={onOpenMasterConfig}
                    hasTrainer={Boolean(trainerStatus)}
                    hasMedModule={hasMed}
                    onRefreshTrainer={onRefreshTrainer}
                  />
                )}

                {/* Sub-view: Repair (Separato per modulo REPAIR) */}
                {visibleScreen === 'repair' && hasRepair && (
                  <RepairTouchScreen
                    campaignClient={!battle&&membership?.role==='trainer'?campaignClient:undefined}
                    onBack={() => setScreenApp('home')}
                  />
                )}

                {/* Sub-view: Med (Separato per modulo MED) */}
                {visibleScreen === 'med' && hasMed && (
                  <MedTouchScreen
                    onBack={() => setScreenApp('home')}
                  />
                )}

                {/* Sub-view: Camera (Sensore Ottico) */}
                {visibleScreen === 'camera' && hasCamera && (
                  <CameraTouchScreen
                    campaignClient={!battle&&membership?.role==='trainer'?campaignClient:undefined}
                    onBack={() => setScreenApp('home')}
                    onSignIn={onSignIn}
                  />
                )}

                {/* Sub-view: Spettrosonda (Rilevatore Paranormale) */}
                {visibleScreen === 'spettrosonda' && hasSpettrosonda && (
                  <SpettrosondaTouchScreen
                    onBack={() => setScreenApp('home')}
                  />
                )}

                {/* Sub-view: Modulo Rocket (Modulo Nero) */}
                {visibleScreen === 'rocket' && hasRocketModule && (
                  <RocketTouchScreen
                    campaignClient={!battle&&membership?.role==='trainer'?campaignClient:undefined}
                    onBack={() => setScreenApp('home')}
                    onOpenArchive={() => setScreenApp('archive')}
                    trainerStatus={trainerStatus}
                    pokelarConfig={pokelarConfig}
                  />
                )}

                </Suspense>
                {visibleScreen === 'synergies' && <PlayerSynergies key={`${synergyTrainer}-${synergyFocus.id ?? ''}`}
                  available={playerPairs} dashboard={synergies.data} selected={synergyFocus.id}
                  onBack={() => setScreenApp(synergyFocus.back)} onCatalog={onOpenSynergies} refresh={synergies.refresh} error={synergies.error} />}

              </div>

                </DeviceHeaderProvider>
              )}
            </div>

            {/* Bottom Physical Silph Mark & Horizontal Neon LED Lightbar (Only when NOT expanded and NOT frameless) */}
            {!hideChassisChrome && (
              <div className="mt-4 flex flex-col items-center">
                <div className="mb-2">
                  <SilphLogo size={34} variant="colored" glow={true} />
                </div>
                {/* Blue glowing LED bar from Pokelar-Fronte.png */}
                <div className="w-28 h-2 rounded-full bg-cyan-400 shadow-[0_0_12px_#06b6d4,0_0_24px_rgba(6,182,212,0.8)] border border-cyan-300" />
                <div className="text-[9px] font-mono tracking-widest text-slate-600 mt-1 uppercase">
                  LED di Stato · Connesso
                </div>
              </div>
            )}
          </div>
        )}

        {/* Device Back View: The 3 Module Slots from PokeLar.png (Desktop only) */}
        {!frameless && effectiveSide === 'back' && (
          <div className="relative w-full max-w-[460px] sm:max-w-[480px] bg-gradient-to-b from-slate-900 via-slate-850 to-slate-900 rounded-[48px] p-5 sm:p-7 shadow-[0_20px_50px_rgba(0,0,0,0.8),0_0_30px_rgba(6,182,212,0.2)] border-4 border-slate-700 transition-all duration-300">
            {/* Corner Industrial Hex Screws as shown in PokeLar.png */}
            <div className="absolute top-4 left-5 w-4 h-4 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center shadow-inner">
              <div className="w-2 h-2 rounded-sm bg-slate-950" />
            </div>
            <div className="absolute top-4 right-5 w-4 h-4 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center shadow-inner">
              <div className="w-2 h-2 rounded-sm bg-slate-950" />
            </div>
            <div className="absolute bottom-4 left-5 w-4 h-4 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center shadow-inner">
              <div className="w-2 h-2 rounded-sm bg-slate-950" />
            </div>
            <div className="absolute bottom-4 right-5 w-4 h-4 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center shadow-inner">
              <div className="w-2 h-2 rounded-sm bg-slate-950" />
            </div>

            {/* Top Amber LED indicator bar on the back */}
            <div className="w-20 h-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b] mx-auto mb-4 border border-amber-300" />

            <div className="text-center mb-4">
              <div className="text-xs font-display uppercase tracking-widest text-slate-300 font-bold">
                Alloggiamento Moduli Intercambiabili
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                Silph Modular Bay · 3 Cartucce
              </div>
            </div>

            {/* THE 3 SLOTS AS SHOWN IN POKELAR.PNG */}
            <div className="space-y-3.5 my-2">
              {/* SLOT 1 (Cyan LED strip) */}
              <div
                className={`relative rounded-2xl p-4 transition-all border-2 ${
                  mod1
                    ? 'bg-slate-950/90 border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.15)]'
                    : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Right edge LED indicator bar (Cyan for Slot 1) */}
                <div
                  className={`absolute right-3 top-3 bottom-3 w-1.5 rounded-full transition-all ${
                    mod1
                      ? 'bg-cyan-400 shadow-[0_0_10px_#06b6d4]'
                      : 'bg-cyan-950 border border-cyan-800'
                  }`}
                />

                <div className="pr-6">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-mono tracking-widest uppercase text-slate-400 font-semibold">
                      SLOT 1
                    </span>
                    {mod1 && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                        {mod1.category}
                      </span>
                    )}
                  </div>

                  {mod1 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-cyan-400" />
                          {mod1.name}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => {
                              pokelarAudio.playClick();
                              setDeviceSide('front');
                              if (onSwitchSide) onSwitchSide('front');
                              const targetApp = mapModuleIdToScreenApp(mod1.id);
                              setScreenApp(targetApp);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 rounded flex items-center gap-1 transition-colors cursor-pointer"
                            title="Avvia modulo sul display touch frontale"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span>Avvia Touch</span>
                          </button>
                          <button
                            onClick={() => handleStartModuleTest(mod1.id, mod1.name)}
                            className="px-2.5 py-1 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Dices className="w-3.5 h-3.5" />
                            Prova Modulo
                          </button>
                          <button
                            onClick={() => {
                              pokelarAudio.playEjectModule();
                              onSetSlot(1, null);
                            }}
                            title="Espelli modulo"
                            className="p-1 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-800 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                        {mod1.summary}
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between py-1">
                      <div className="text-xs text-slate-500 font-mono">
                        Nessun modulo installato
                      </div>
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setEditingSlot(1);
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 flex items-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Installa in Slot 1
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* SLOT 2 (Green LED strip) */}
              <div
                className={`relative rounded-2xl p-4 transition-all border-2 ${
                  mod2
                    ? 'bg-slate-950/90 border-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.15)]'
                    : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Right edge LED indicator bar (Green for Slot 2) */}
                <div
                  className={`absolute right-3 top-3 bottom-3 w-1.5 rounded-full transition-all ${
                    mod2
                      ? 'bg-emerald-400 shadow-[0_0_10px_#10b981]'
                      : 'bg-emerald-950 border border-emerald-800'
                  }`}
                />

                <div className="pr-6">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-mono tracking-widest uppercase text-slate-400 font-semibold">
                      SLOT 2
                    </span>
                    {mod2 && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                        {mod2.category}
                      </span>
                    )}
                  </div>

                  {mod2 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          {mod2.name}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => {
                              pokelarAudio.playClick();
                              setDeviceSide('front');
                              if (onSwitchSide) onSwitchSide('front');
                              const targetApp = mapModuleIdToScreenApp(mod2.id);
                              setScreenApp(targetApp);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/40 rounded flex items-center gap-1 transition-colors cursor-pointer"
                            title="Avvia modulo sul display touch frontale"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span>Avvia Touch</span>
                          </button>
                          <button
                            onClick={() => handleStartModuleTest(mod2.id, mod2.name)}
                            className="px-2.5 py-1 text-xs font-semibold bg-emerald-500 text-slate-950 rounded hover:bg-emerald-400 flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Dices className="w-3.5 h-3.5" />
                            Prova Modulo
                          </button>
                          <button
                            onClick={() => {
                              pokelarAudio.playEjectModule();
                              onSetSlot(2, null);
                            }}
                            title="Espelli modulo"
                            className="p-1 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-800 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                        {mod2.summary}
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between py-1">
                      <div className="text-xs text-slate-500 font-mono">
                        Nessun modulo installato
                      </div>
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setEditingSlot(2);
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 flex items-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Installa in Slot 2
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* SLOT 3 (Amber LED strip) */}
              <div
                className={`relative rounded-2xl p-4 transition-all border-2 ${
                  mod3
                    ? 'bg-slate-950/90 border-amber-500/50 shadow-[0_0_15px_rgba(245,158,11,0.15)]'
                    : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Right edge LED indicator bar (Amber for Slot 3) */}
                <div
                  className={`absolute right-3 top-3 bottom-3 w-1.5 rounded-full transition-all ${
                    mod3
                      ? 'bg-amber-400 shadow-[0_0_10px_#f59e0b]'
                      : 'bg-amber-950 border border-amber-800'
                  }`}
                />

                <div className="pr-6">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-mono tracking-widest uppercase text-slate-400 font-semibold">
                      SLOT 3
                    </span>
                    {mod3 && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-500/30">
                        {mod3.category}
                      </span>
                    )}
                  </div>

                  {mod3 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-amber-400" />
                          {mod3.name}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => {
                              pokelarAudio.playClick();
                              setDeviceSide('front');
                              if (onSwitchSide) onSwitchSide('front');
                              const targetApp = mapModuleIdToScreenApp(mod3.id);
                              setScreenApp(targetApp);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/40 rounded flex items-center gap-1 transition-colors cursor-pointer"
                            title="Avvia modulo sul display touch frontale"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span>Avvia Touch</span>
                          </button>
                          <button
                            onClick={() => handleStartModuleTest(mod3.id, mod3.name)}
                            className="px-2.5 py-1 text-xs font-semibold bg-amber-500 text-slate-950 rounded hover:bg-amber-400 flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Dices className="w-3.5 h-3.5" />
                            Prova Modulo
                          </button>
                          <button
                            onClick={() => {
                              pokelarAudio.playEjectModule();
                              onSetSlot(3, null);
                            }}
                            title="Espelli modulo"
                            className="p-1 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-800 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                        {mod3.summary}
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between py-1">
                      <div className="text-xs text-slate-500 font-mono">
                        Nessun modulo installato
                      </div>
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setEditingSlot(3);
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 flex items-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Installa in Slot 3
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Mechanical Quick-Release Lever (Espelli Tutti) */}
            <div className="mt-5 pt-3 border-t border-slate-800/80 flex flex-col items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  pokelarAudio.playEjectModule();
                  onSetSlot(1, null);
                  onSetSlot(2, null);
                  onSetSlot(3, null);
                }}
                className="group w-full max-w-xs flex items-center justify-between px-4 py-2.5 bg-slate-950 hover:bg-slate-900 border-2 border-slate-800 hover:border-cyan-500/60 rounded-xl transition-all shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)] active:scale-[0.98]"
                title="Leva di sgancio rapido meccanico — Premi per espellere tutti i moduli"
              >
                <div className="flex flex-col text-left">
                  <span className="text-[11px] font-display font-bold tracking-widest text-slate-200 uppercase group-hover:text-cyan-300 transition-colors">
                    Leva di Sgancio Rapido
                  </span>
                  <span className="text-[9px] font-mono text-slate-500 tracking-wider">
                    Espulsione meccanica · Tutti i 3 Slot
                  </span>
                </div>

                {/* Industrial mechanical slider lever */}
                <div className="w-16 h-7 bg-slate-900 rounded-lg border border-slate-700/80 flex items-center px-1 group-hover:border-cyan-400 shadow-inner overflow-hidden">
                  <div className="w-7 h-5 bg-gradient-to-r from-slate-400 via-slate-200 to-slate-400 rounded-md shadow-md group-hover:translate-x-7 group-active:translate-x-7 transition-transform duration-200 flex items-center justify-center border border-slate-300">
                    <span className="w-2.5 h-[2px] bg-slate-600 -rotate-45" />
                  </div>
                </div>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Module Selector Dialog when clicking to install into a slot */}
      {editingSlot && (
        <div className={`${silphOverlay} z-50`}>
          <div className={`${silphDialogSurface} max-h-[85dvh] w-full max-w-2xl space-y-4 overflow-y-auto p-5`}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100 font-display">
                  Installa Modulo nello <span className="text-cyan-400">SLOT {editingSlot}</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Scegli tra i moduli Silph di esplorazione, investigazione, supporto o anomali.
                </p>
              </div>
              <button
                onClick={() => setEditingSlot(null)}
                className="p-1 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                ...INSTALLABLE_MODULES.filter((m) => {
                  if (!pokelarConfig?.installableModuleIds) {
                    return pokelarConfig?.hasBlackModule ? false : true;
                  }
                  return pokelarConfig.installableModuleIds.includes(m.id);
                }),
                ...(ownsBlackModule ? [SECRET_BLACK_MODULE] : [])
              ].map((m) => {
                const isCurrentlyEquipped =
                  (editingSlot !== 1 && slot1 === m.id) ||
                  (editingSlot !== 2 && slot2 === m.id) ||
                  (editingSlot !== 3 && slot3 === m.id);
                const customModLevel = pokelarConfig?.moduleLevels?.[m.id];

                return (
                  <button
                    key={m.id}
                    disabled={isCurrentlyEquipped}
                    onClick={() => {
                      pokelarAudio.playInsertModule();
                      onSetSlot(editingSlot, m.id);
                      setEditingSlot(null);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between ${
                      isCurrentlyEquipped
                        ? 'opacity-40 bg-slate-950 border-slate-800 cursor-not-allowed'
                        : 'bg-slate-850 hover:bg-slate-800 border-slate-700 hover:border-cyan-500/50 hover:shadow-lg'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: m.accentHex }}
                          />
                          {m.name}
                        </span>
                        <div className="flex items-center gap-1">
                          {customModLevel && (
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/40 font-bold">
                              Lv.{customModLevel}
                            </span>
                          )}
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800">
                            {m.shortCode}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                        {m.summary}
                      </p>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px]">
                      <span className="text-slate-500 font-mono">{m.category}</span>
                      {isCurrentlyEquipped ? (
                        <span className="text-amber-400">Già installato</span>
                      ) : (
                        <span className="text-cyan-400 font-medium">Installa in Slot {editingSlot} →</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* QUICK PROVA MODULO DICE PROMPT MODAL */}
      {promptModule && (
        <div className={`${silphOverlay} z-50 animate-fadeIn`}>
          <div className={`${silphDialogSurface} relative w-full max-w-sm space-y-4 p-5 text-left`}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Dices className="w-5 h-5 text-cyan-400 animate-pulse" />
                <div>
                  <h4 className="font-display font-bold text-sm text-slate-100">
                    Prova Modulo {promptModule.id}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {promptModule.name}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPromptModule(null)}
                className="p-1 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-mono text-slate-300 block">
                Quanti dadi D6 vuoi tirare per questa prova?
              </label>

              {/* Stepper */}
              <div className="flex items-center justify-center gap-4 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setPromptDiceCount(Math.max(1, promptDiceCount - 1));
                  }}
                  className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-100 font-bold text-lg flex items-center justify-center cursor-pointer transition-colors"
                >
                  -
                </button>
                <span className="font-mono font-bold text-2xl text-cyan-300 w-12 text-center">
                  {promptDiceCount}
                </span>
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setPromptDiceCount(Math.min(15, promptDiceCount + 1));
                  }}
                  className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-100 font-bold text-lg flex items-center justify-center cursor-pointer transition-colors"
                >
                  +
                </button>
              </div>

              {/* Quick Presets */}
              <div className="flex items-center justify-center gap-1.5 pt-1 flex-wrap">
                {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      pokelarAudio.playClick();
                      setPromptDiceCount(n);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                      promptDiceCount === n
                        ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-400'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {n}d6
                  </button>
                ))}
              </div>
            </div>

            <div className="text-[10px] text-slate-400 font-mono text-center">
              Regola Silph D6: ogni 4, 5, 6 = 1 Successo
            </div>

            {/* Launch button */}
            <button
              disabled={isPromptRolling}
              onClick={handleExecuteChassisRoll}
              className="w-full py-3.5 rounded-xl font-bold font-display text-xs tracking-wider flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-600 via-cyan-500 to-blue-500 hover:from-cyan-500 hover:to-blue-400 text-slate-950 shadow-lg shadow-cyan-950/50 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50"
            >
              <Dices className={`w-4 h-4 ${isPromptRolling ? 'animate-spin' : ''}`} />
              <span>
                {isPromptRolling ? 'LANCIO IN CORSO...' : '🎲 LANCIA DADI E VAI AL MODULO'}
              </span>
            </button>
          </div>
        </div>
      )}

    </div>}
  </>);
}

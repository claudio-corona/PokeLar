import { useState, useEffect, useRef } from 'react';
import { ModuleInfo, INSTALLABLE_MODULES, SECRET_BLACK_MODULE, getModuleByIdWithSecret } from '../data/modulesData';
import { PokemonMember, PokedexEntry, PokelarSheetConfig, getPokemonSpriteUrl } from '../services/googleDrivePokemon';
import {
  ItalianItemEntry,
  ItalianMoveEntry,
  ItalianAbilityEntry,
  POKEMON_TYPE_CONFIG,
  POKEROLE_MOVE_PROPERTY_GLOSSARY,
  findMatchingAbilityInEncyclopedia,
  findMatchingMoveInEncyclopedia,
  translatePokemonTypeToItalian,
  translateMoveCategoryToItalian,
  translatePokeroleFormulaToItalian,
  translateTypeListToItalian,
  splitMoveProperties,
  resolvePokeroleMoveDicePool
} from '../data/encyclopediaData';
import {
  getDeduplicatedAbilitiesDatabase,
  getDeduplicatedMovesDatabase,
  MovePropertyNoteEntry
} from '../services/adminMasterSheet';
import { SilphLogo } from './SilphLogo';
import { 
  Wifi, 
  BatteryMedium, 
  MapPin, 
  ShieldAlert, 
  Radio, 
  Activity, 
  ScanLine, 
  Plus, 
  Minus,
  Save,
  X, 
  RotateCw, 
  Dices, 
  Info, 
  ChevronRight, 
  FileSpreadsheet, 
  FolderSync, 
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
  MessageSquare
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { DexTouchScreen } from './touchscreen/DexTouchScreen';
import { MapRadarTouchScreen } from './touchscreen/MapRadarTouchScreen';
import { ScanTraceTouchScreen } from './touchscreen/ScanTraceTouchScreen';
import { RepairTouchScreen } from './touchscreen/RepairTouchScreen';
import { MedTouchScreen } from './touchscreen/MedTouchScreen';
import { CameraTouchScreen } from './touchscreen/CameraTouchScreen';
import { SpettrosondaTouchScreen } from './touchscreen/SpettrosondaTouchScreen';
import { ComTouchScreen } from './touchscreen/ComTouchScreen';
import { ArchiveTouchScreen } from './touchscreen/ArchiveTouchScreen';
import { BorsaTouchScreen } from './touchscreen/BorsaTouchScreen';
import { StatusTouchScreen } from './touchscreen/StatusTouchScreen';
import { RocketTouchScreen } from './touchscreen/RocketTouchScreen';
import { saveModuleRoll, mapModuleIdToScreenApp } from '../utils/moduleRollStore';
import {
  logDiceRollToSheet,
  BorsaItem,
  SheetItemCatalogEntry,
  TrainerStatus,
  hasSecretBlackModule,
  updatePokemonHpWillOnSheet,
  PkmnSheetSlotInfo,
  fetchPkmnSheetSlots,
  transferPokemonBetweenTrnrSheets
} from '../services/googleDrivePokemon';
import { getAccessToken, getCachedAccessToken } from '../services/googleAuth';
import {
  ArchiveTrnrTarget,
  TrnrSpreadsheetOption,
  fetchArchiveTrnrTransferTargets,
  saveTrnrSpreadsheetMapping,
  getCampaignFolderId
} from '../services/driveArchiveService';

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
  activeSide?: 'front' | 'back';
  onSwitchSide?: (side: 'front' | 'back') => void;
  slot1: string | null;
  slot2: string | null;
  slot3: string | null;
  onSetSlot: (slotNum: 1 | 2 | 3, moduleId: string | null) => void;
  onLaunchTest: (moduleId: string) => void;
  onOpenSynergies: () => void;
  pokemonSquad?: PokemonMember[];
  driveSourceInfo?: { name: string; time: string };
  onOpenDriveSync?: () => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  pokedexEntries?: PokedexEntry[];
  onTogglePokedexSeen?: (dexNumber: string) => void;
  onTogglePokedexCaught?: (dexNumber: string) => void;
  user?: any;
  accessToken?: string | null;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  masterSpreadsheetId?: string | null;
  onOpenMasterConfig?: () => void;
  onSignIn?: () => Promise<void>;
  targetScreenApp?: string | null;
  onResetTargetScreenApp?: () => void;
  pokelarConfig?: PokelarSheetConfig;
  onSyncPokedexFromSheet?: () => Promise<void>;
  borsaItems?: BorsaItem[];
  isBorsaFromSheet?: boolean;
  itemCatalog?: SheetItemCatalogEntry[];
  masterEncyclopediaItems?: ItalianItemEntry[];
  masterMoves?: ItalianMoveEntry[];
  masterMovePropertyNotes?: MovePropertyNoteEntry[];
  masterAbilities?: ItalianAbilityEntry[];
  onRefreshMasterEncyclopedias?: () => Promise<void> | void;
  onRefreshBorsa?: () => Promise<void>;
  onBorsaItemsChange?: (items: BorsaItem[]) => void;
  trainerStatus?: TrainerStatus | null;
  onRefreshTrainerStatus?: () => Promise<void> | void;
  onAccessTokenRefreshed?: (newToken: string) => void;
  onUpdatePokemonVitals?: (pokemonId: string, patch: Partial<PokemonMember>) => void;
  onPokemonTransferred?: (pokemonId: string) => void;
  frameless?: boolean;
}

export function PokelarChassis({
  activeSide = 'front',
  onSwitchSide,
  slot1,
  slot2,
  slot3,
  onSetSlot,
  onLaunchTest,
  onOpenSynergies,
  pokemonSquad = [],
  driveSourceInfo,
  onOpenDriveSync,
  onLaunchCustomDice,
  pokedexEntries = [],
  onTogglePokedexSeen,
  onTogglePokedexCaught,
  user,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  masterSpreadsheetId,
  onOpenMasterConfig,
  onSignIn,
  targetScreenApp,
  onResetTargetScreenApp,
  pokelarConfig,
  onSyncPokedexFromSheet,
  borsaItems = [],
  isBorsaFromSheet = false,
  itemCatalog = [],
  masterEncyclopediaItems,
  masterMoves,
  masterMovePropertyNotes,
  masterAbilities,
  onRefreshMasterEncyclopedias,
  onRefreshBorsa,
  onBorsaItemsChange,
  trainerStatus,
  onRefreshTrainerStatus,
  onAccessTokenRefreshed,
  onUpdatePokemonVitals,
  onPokemonTransferred,
  frameless = false
}: PokelarChassisProps) {
  // Device view mode: 'front' (Touch Display) or 'back' (The 3 slots from PokeLar.png)
  const [deviceSide, setDeviceSide] = useState<'front' | 'back'>(activeSide);
  const [showPokemonMoveLegend, setShowPokemonMoveLegend] = useState(false);
  const [expandedPokemonMovePropKey, setExpandedPokemonMovePropKey] = useState<string | null>(null);
  // Fullscreen / screen-only enlarged mode to make reading and rolling comfortable
  const [isScreenExpanded, setIsScreenExpanded] = useState<boolean>(false);
  const effectiveSide = frameless ? 'front' : deviceSide;
  const hideChassisChrome = frameless || isScreenExpanded;
  // Screen power state: turned on/off via side button or power trigger
  const [isScreenOff, setIsScreenOff] = useState<boolean>(false);

  // Screensaver image: defaults to the official screensaver from Google Drive (/screensaver.png)
  const [screensaverImage, setScreensaverImage] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('pokelar_screensaver_img');
      // If user had previous default or not set, prefer the new /screensaver.png
      if (saved && saved !== '/Silph.PNG' && saved !== '/Silph.png') {
        return saved;
      }
      return '/screensaver.png';
    } catch {
      return '/screensaver.png';
    }
  });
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

  const handleSetScreensaverImage = (imgSrc: string) => {
    setScreensaverImage(imgSrc);
    try {
      localStorage.setItem('pokelar_screensaver_img', imgSrc);
    } catch (e) {
      console.warn('Could not save screensaver image:', e);
    }
  };

  const handleCustomImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleSetScreensaverImage(reader.result);
        pokelarAudio.playSuccessChirp();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleToggleScreenPower = () => {
    pokelarAudio.playClick();
    setIsScreenOff((prev) => !prev);
  };

  useEffect(() => {
    if (activeSide) {
      setDeviceSide(activeSide);
    }
  }, [activeSide]);

  const handleSwitchSide = (side: 'front' | 'back') => {
    setDeviceSide(side);
    if (onSwitchSide) {
      onSwitchSide(side);
    }
  };

  // Internal screen app selected
  const [screenApp, setScreenApp] = useState<
    'home' | 'pokemon' | 'status' | 'com' | 'archive' | 'borsa' | 'map' | 'scan' | 'dex' | 'repair' | 'med' | 'camera' | 'spettrosonda' | 'rocket' | 'danger'
  >('home');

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
      saveModuleRoll(promptModule.id, promptDiceCount, results, successes);

      // Log roll to Google Sheets if connected
      if (accessToken && spreadsheetId) {
        const now = new Date();
        const dateFormatted = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        await logDiceRollToSheet(accessToken, spreadsheetId, {
          timestamp: dateFormatted,
          actionName: `Prova Modulo ${promptModule.name}`,
          diceCount: promptDiceCount,
          results,
          successes,
          outcome: successes === 0 ? '0 Successi: prova fallita o segnale disturbato.' : `${successes} Successi: parametri acquisiti.`
        });
      }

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
  const [pokemonCardTab, setPokemonCardTab] = useState<Record<string, 'moves' | 'stats' | 'abilities' | 'vitals'>>({});
  // Track live inline dice roll results for moves
  const [lastInlineRoll, setLastInlineRoll] = useState<Record<string, { dice: number[]; successes: number; label: string }>>({});
  // Staged HP & WILL adjustments per Pokémon (confirmed explicitly before overwriting Google Drive)
  const [stagedVitals, setStagedVitals] = useState<Record<string, { hp?: number; will?: number }>>({});
  const [confirmOverwritePkmn, setConfirmOverwritePkmn] = useState<PokemonMember | null>(null);
  const [savingVitalsId, setSavingVitalsId] = useState<string | null>(null);
  const [vitalsFeedback, setVitalsFeedback] = useState<Record<string, { type: 'ok' | 'err'; text: string }>>({});

  // Pokémon Transfer to another TRNR (ARCHIVE folders)
  const [transferPkmn, setTransferPkmn] = useState<PokemonMember | null>(null);
  const [pkmnTrnrTargets, setPkmnTrnrTargets] = useState<ArchiveTrnrTarget[]>([]);
  const [pkmnAllSpreadsheets, setPkmnAllSpreadsheets] = useState<TrnrSpreadsheetOption[]>([]);
  const [isLoadingPkmnTargets, setIsLoadingPkmnTargets] = useState(false);
  const [pkmnTargetsError, setPkmnTargetsError] = useState<string | null>(null);
  const [selectedPkmnTargetFolderId, setSelectedPkmnTargetFolderId] = useState<string>('');
  const [overridePkmnTargetSheetId, setOverridePkmnTargetSheetId] = useState<string>('');
  const [targetPkmnSlots, setTargetPkmnSlots] = useState<PkmnSheetSlotInfo[]>([]);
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

  // Allarme Sicurezza Wild is active only if BOTH DEX and RADAR modules are inserted in slots
  const hasWildDangerAlarm = hasDex && hasRadar;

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
    if (screenApp === 'danger' && !hasWildDangerAlarm) setScreenApp('home');
  }, [slot1, slot2, slot3, screenApp, hasMapOrRadar, hasScanOrTrace, hasDex, hasRepair, hasMed, hasCamera, hasSpettrosonda, hasRocketModule, hasWildDangerAlarm]);

  // Filter active Pokémon squad members to never show empty or placeholder slots (from the 12 sheet slots)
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

  // Porygon & evolutions ("Entra nel PokeLar" / "Esci dal PokeLar") persisted per sheet
  const porygonStorageKey = `pokelar_porygon_inside_${spreadsheetId || 'local'}`;
  const [inPokelarIds, setInPokelarIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(`pokelar_porygon_inside_${spreadsheetId || 'local'}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(porygonStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setInPokelarIds(Array.isArray(parsed) ? parsed : []);
    } catch {
      setInPokelarIds([]);
    }
  }, [porygonStorageKey]);

  const hostedPorygons = activeSquad.filter(
    (pkmn) => isPorygonEvolution(pkmn) && inPokelarIds.includes(pkmn.id)
  );

  const handleEnterPokelar = (pkmn: PokemonMember) => {
    pokelarAudio.playInsertModule();
    setInPokelarIds((prev) => {
      const next = prev.includes(pkmn.id) ? prev : [...prev, pkmn.id];
      try {
        localStorage.setItem(porygonStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleExitPokelar = (pokemonId: string) => {
    pokelarAudio.playEjectModule();
    setInPokelarIds((prev) => {
      const next = prev.filter((id) => id !== pokemonId);
      try {
        localStorage.setItem(porygonStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleStagePokemonVital = (pkmn: PokemonMember, field: 'hp' | 'will', delta: number) => {
    pokelarAudio.playClick();
    const effectiveWillMax = pkmn.willMax ?? Math.max(5, pkmn.willCurrent ?? 3);
    const origVal = field === 'hp' ? pkmn.hpCurrent : (pkmn.willCurrent ?? effectiveWillMax);
    const upperLimit =
      field === 'hp'
        ? Math.max(pkmn.hpMax || 1, origVal)
        : Math.max(effectiveWillMax, origVal);

    setStagedVitals((prev) => {
      const entry = prev[pkmn.id] || {};
      const curVal = entry[field] ?? origVal;
      const nextVal = Math.max(0, Math.min(upperLimit, curVal + delta));
      const updated = { ...entry, [field]: nextVal };
      if (updated.hp === pkmn.hpCurrent) delete updated.hp;
      if (updated.will === (pkmn.willCurrent ?? effectiveWillMax)) delete updated.will;
      if (updated.hp === undefined && updated.will === undefined) {
        const clone = { ...prev };
        delete clone[pkmn.id];
        return clone;
      }
      return { ...prev, [pkmn.id]: updated };
    });
  };

  const handleDiscardStagedVital = (pokemonId: string) => {
    pokelarAudio.playClick();
    setStagedVitals((prev) => {
      const clone = { ...prev };
      delete clone[pokemonId];
      return clone;
    });
  };

  const handleConfirmOverwritePokemonVitals = async () => {
    const pkmn = confirmOverwritePkmn;
    if (!pkmn) return;
    const staged = stagedVitals[pkmn.id];
    if (!staged) {
      setConfirmOverwritePkmn(null);
      return;
    }

    const effectiveWillMax = pkmn.willMax ?? Math.max(5, pkmn.willCurrent ?? 3);
    const updates: { hpCurrent?: number; willCurrent?: number } = {};
    if (staged.hp !== undefined && staged.hp !== pkmn.hpCurrent) {
      updates.hpCurrent = staged.hp;
    }
    if (staged.will !== undefined && staged.will !== (pkmn.willCurrent ?? effectiveWillMax)) {
      updates.willCurrent = staged.will;
    }

    if (updates.hpCurrent === undefined && updates.willCurrent === undefined) {
      setConfirmOverwritePkmn(null);
      return;
    }

    setSavingVitalsId(pkmn.id);
    try {
      let token = accessToken;
      if (!token) {
        token = await getAccessToken(true);
        if (token && onAccessTokenRefreshed) {
          onAccessTokenRefreshed(token);
        }
      }

      const res = await updatePokemonHpWillOnSheet(token, spreadsheetId, pkmn, updates);
      if (res.success) {
        const nextHp = updates.hpCurrent ?? pkmn.hpCurrent;
        const nextWill = updates.willCurrent ?? pkmn.willCurrent;
        const nextHpPct =
          pkmn.hpMax > 0
            ? Math.min(100, Math.max(0, Math.round((nextHp / pkmn.hpMax) * 100)))
            : 100;

        if (onUpdatePokemonVitals) {
          onUpdatePokemonVitals(pkmn.id, {
            hpCurrent: nextHp,
            hpPercent: nextHpPct,
            willCurrent: nextWill,
            hpCurrentCell: res.hpCurrentCell ?? pkmn.hpCurrentCell,
            willCurrentCell: res.willCurrentCell ?? pkmn.willCurrentCell,
            pkmnSheetTitle: res.pkmnSheetTitle ?? pkmn.pkmnSheetTitle
          });
        }

        setStagedVitals((prev) => {
          const clone = { ...prev };
          delete clone[pkmn.id];
          return clone;
        });
        setVitalsFeedback((prev) => ({
          ...prev,
          [pkmn.id]: { type: 'ok', text: res.message }
        }));
        setTimeout(() => {
          setVitalsFeedback((prev) => {
            const clone = { ...prev };
            delete clone[pkmn.id];
            return clone;
          });
        }, 4500);
        pokelarAudio.playSuccess();
        setConfirmOverwritePkmn(null);
      } else {
        setVitalsFeedback((prev) => ({
          ...prev,
          [pkmn.id]: { type: 'err', text: res.message }
        }));
        pokelarAudio.playFailBeep();
        setConfirmOverwritePkmn(null);
      }
    } catch (err: any) {
      setVitalsFeedback((prev) => ({
        ...prev,
        [pkmn.id]: { type: 'err', text: err?.message || 'Errore sovrascrittura su Drive' }
      }));
      pokelarAudio.playFailBeep();
      setConfirmOverwritePkmn(null);
    } finally {
      setSavingVitalsId(null);
    }
  };

  const inspectTargetPkmnSheetSlots = async (sheetId: string) => {
    if (!sheetId) {
      setTargetPkmnSlots([]);
      setSelectedTargetSlotNum('');
      setTargetSlotsError(null);
      return;
    }
    const token = accessToken || getCachedAccessToken();
    if (!token) return;
    setIsLoadingTargetSlots(true);
    setTargetSlotsError(null);
    try {
      const overview = await fetchPkmnSheetSlots(token, sheetId);
      setTargetPkmnSlots(overview.slots);
      const firstFree =
        overview.slots.find((s) => !s.isOccupied && s.isTemplateValid) ||
        overview.slots.find((s) => !s.isOccupied);
      setSelectedTargetSlotNum(firstFree ? firstFree.slotNumber : '');
    } catch (err: any) {
      setTargetPkmnSlots([]);
      setSelectedTargetSlotNum('');
      setTargetSlotsError(err?.message || 'Impossibile leggere gli slot del foglio PKMN di destinazione.');
    } finally {
      setIsLoadingTargetSlots(false);
    }
  };

  const loadPkmnTrnrTargets = async () => {
    const token = accessToken || getCachedAccessToken();
    if (!token) {
      setPkmnTargetsError('Accesso Google richiesto per leggere le cartelle TRNR di ARCHIVE.');
      return;
    }
    setIsLoadingPkmnTargets(true);
    setPkmnTargetsError(null);
    setTargetPkmnSlots([]);
    setSelectedTargetSlotNum('');
    setTargetSlotsError(null);
    try {
      const res = await fetchArchiveTrnrTransferTargets(
        token,
        spreadsheetId,
        trainerStatus?.name,
        spreadsheetTitle,
        getCampaignFolderId()
      );
      setPkmnTrnrTargets(res.targets);
      setPkmnAllSpreadsheets(res.allSpreadsheets);

      const candidates = res.targets.filter((t) => !t.isSelf);
      const preferred = candidates.find((t) => t.matchedSpreadsheet) || candidates[0];
      if (preferred) {
        setSelectedPkmnTargetFolderId(preferred.folder.id);
        const sheetId = preferred.matchedSpreadsheet?.id || '';
        setOverridePkmnTargetSheetId(sheetId);
        if (sheetId) {
          await inspectTargetPkmnSheetSlots(sheetId);
        }
      } else {
        setSelectedPkmnTargetFolderId('');
        setOverridePkmnTargetSheetId('');
      }
    } catch (err: any) {
      setPkmnTargetsError(err?.message || 'Errore lettura cartelle TRNR da ARCHIVE.');
    } finally {
      setIsLoadingPkmnTargets(false);
    }
  };

  const handleOpenTransferPokemonModal = (pkmn: PokemonMember) => {
    pokelarAudio.playClick();
    setTransferPkmn(pkmn);
    setTransferPkmnError(null);
    loadPkmnTrnrTargets();
  };

  const handleConfirmTransferPokemon = async () => {
    if (!transferPkmn) return;
    const selectedTarget = pkmnTrnrTargets.find((t) => t.folder.id === selectedPkmnTargetFolderId);
    const targetSheetId = overridePkmnTargetSheetId || selectedTarget?.matchedSpreadsheet?.id || '';
    const targetTrnrName = selectedTarget?.folder.name || 'TRNR Destinatario';

    if (!targetSheetId) {
      setTransferPkmnError(`Seleziona il Foglio Google collegato a ${targetTrnrName}.`);
      return;
    }

    if (selectedTarget && overridePkmnTargetSheetId) {
      saveTrnrSpreadsheetMapping(selectedTarget.folder.id, overridePkmnTargetSheetId);
    }

    setIsTransferringPkmn(true);
    setTransferPkmnError(null);
    try {
      let token = accessToken || getCachedAccessToken();
      if (!token) {
        token = await getAccessToken(true);
        if (token && onAccessTokenRefreshed) {
          onAccessTokenRefreshed(token);
        }
      }

      const res = await transferPokemonBetweenTrnrSheets({
        accessToken: token,
        sourceSpreadsheetId: spreadsheetId,
        targetSpreadsheetId: targetSheetId,
        targetTrnrName,
        pokemon: transferPkmn,
        preferredTargetSlotNumber:
          typeof selectedTargetSlotNum === 'number' ? selectedTargetSlotNum : undefined
      });

      if (!res.success) {
        pokelarAudio.playFailBeep();
        setTransferPkmnError(res.message);
        return;
      }

      pokelarAudio.playSuccessChirp();
      if (inPokelarIds.includes(transferPkmn.id)) {
        handleExitPokelar(transferPkmn.id);
      }
      onPokemonTransferred?.(transferPkmn.id);
      setPkmnTransferSuccess(res.message);
      setTimeout(() => setPkmnTransferSuccess(null), 5000);
      setTransferPkmn(null);
    } catch (err: any) {
      pokelarAudio.playFailBeep();
      setTransferPkmnError(err?.message || 'Errore durante il trasferimento del Pokémon.');
    } finally {
      setIsTransferringPkmn(false);
    }
  };

  return (
    <div className={frameless ? "w-full flex-1 flex flex-col" : "w-full max-w-5xl mx-auto py-1 sm:py-4"}>
      {/* Top action row: Enlarge/Minimize Screen toggle & Flip PokéLar (Desktop only) */}
      {!frameless && (
        <div className="flex items-center justify-between mb-4 px-1">
          <div>
            {effectiveSide === 'front' ? (
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setIsScreenExpanded(!isScreenExpanded);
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
            ) : (
              <div className="text-xs text-slate-400 font-mono flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span>Retro PokéLar · Alloggiamento 3 Slot Moduli</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                pokelarAudio.playClick();
                handleSwitchSide(effectiveSide === 'front' ? 'back' : 'front');
              }}
              className="px-3 py-1.5 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-slate-100 rounded-lg border border-slate-800 text-xs flex items-center gap-1.5 transition-colors"
              title="Capovolgi dispositivo"
            >
              <RotateCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>{effectiveSide === 'front' ? 'Capovolgi al Retro' : 'Vai allo Schermo Touch'}</span>
            </button>
          </div>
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
                      <BatteryMedium className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-[10px]">98%</span>
                    </div>
                  </div>

                  {/* Central Hero: Official Requested Silph Image with Animated Neon Glow */}
                  <div className="relative z-10 flex flex-col items-center my-auto py-3">
                    <div className="relative flex items-center justify-center p-3.5 sm:p-4 rounded-3xl bg-slate-900/70 border border-slate-800/90 shadow-[0_0_40px_rgba(244,63,94,0.35),0_0_50px_rgba(59,130,246,0.35)] backdrop-blur-sm">
                      {/* Decorative outer pulse ring */}
                      <div className="absolute -inset-2.5 rounded-3xl border border-dashed border-cyan-500/20 pointer-events-none animate-pulse" />
                      <img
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
                            title="Screensaver Ufficiale Silph fornito da Google Drive"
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
                <>
                  {/* Screen Top Status Bar */}
                  <div className="relative z-10 flex items-center justify-between text-xs pb-2 border-b border-slate-800/80 text-slate-300">
                    <div className="flex items-center gap-2">
                      <SilphLogo size={20} glow={true} />
                      <span className="font-display font-bold tracking-widest text-[12px] text-slate-100">SILPH</span>
                    </div>

                    <div className="font-mono text-xs tracking-wider font-semibold text-slate-100">
                      {timeStr}
                    </div>

                    <div className="flex items-center gap-2 text-slate-300">
                      <Wifi className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="flex items-center gap-1">
                        <BatteryMedium className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-[10px] font-mono">98%</span>
                      </span>
                      <button
                        onClick={handleToggleScreenPower}
                        title="Spegni schermo (Standby)"
                        className="p-1 rounded bg-slate-900/90 hover:bg-slate-800 text-slate-400 hover:text-cyan-400 border border-slate-800 hover:border-cyan-500/40 transition-colors ml-1"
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

              {/* Dynamic Screen App Content */}
              <div className={`relative z-10 flex-1 py-3 ${frameless ? '' : isScreenExpanded ? 'overflow-y-auto min-h-[460px]' : 'overflow-y-auto max-h-[340px]'}`}>
                {screenApp === 'home' && (
                  <div className="space-y-2.5">
                    {/* ALLARME SICUREZZA WILD (DEX + RADAR) SE ATTIVO */}
                    {hasWildDangerAlarm && (
                      <button
                        onClick={() => {
                          pokelarAudio.playDangerSiren();
                          setScreenApp('danger');
                        }}
                        className="w-full flex items-center justify-between p-2.5 bg-rose-950/90 hover:bg-rose-900 hover:border-rose-500/70 rounded-xl border border-rose-800 transition-all text-left group animate-pulse cursor-pointer shadow-[0_0_15px_rgba(244,63,94,0.3)]"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-rose-600/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                            <ShieldAlert className="w-4 h-4 text-rose-300 animate-bounce" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-rose-100 group-hover:text-rose-200 flex items-center gap-1.5">
                              <span>Allarme Sicurezza Wild</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-900 text-rose-300 border border-rose-700 font-bold">
                                DEX + RADAR
                              </span>
                            </div>
                            <div className="text-[10px] text-rose-300 font-mono">
                              Wild Pokémon ostile rilevato nel perimetro (&lt; 25m)
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-rose-900/80 text-rose-200 border border-rose-600/40">
                            PERICOLO
                          </span>
                          <ChevronRight className="w-4 h-4 text-rose-400 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>
                    )}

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
                                {user ? 'Nessun foglio agganciato · Seleziona PKMN' : 'Autenticazione richiesta'}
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
                            <img src={trainerStatus.imageUrl} alt="Trainer" className="w-full h-full object-cover" />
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
                          <div className="text-[10px] text-slate-400">Archivio personale Drive · File PDF, PNG e schede</div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400" />
                    </button>

                  </div>
                )}

                {/* Sub-view: Pokémon squad vitals (Inspired by datasheet monitor & Drive PKMN sync) */}
                {screenApp === 'pokemon' && (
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
                        {onSyncPokedexFromSheet && (
                          <button
                            onClick={() => {
                              pokelarAudio.playClick();
                              onSyncPokedexFromSheet();
                            }}
                            title="Ricarica squadra dal foglio Google"
                            className="p-1 rounded bg-slate-900 text-cyan-400 hover:text-cyan-300 border border-slate-800 hover:border-cyan-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span className="hidden sm:inline">Aggiorna</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            pokelarAudio.playClick();
                            setScreenApp('home');
                          }}
                          className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                          <span>Indietro</span>
                        </button>
                      </div>
                    </div>

                    {/* Google Drive Status Bar */}
                    {driveSourceInfo ? (
                      <div className="p-2 bg-emerald-950/40 rounded-lg border border-emerald-500/30 flex items-center justify-between text-[10px] font-mono text-emerald-300">
                        <div className="truncate max-w-[200px]">
                          📁 {driveSourceInfo.name}
                        </div>
                        <span className="text-slate-400 text-[9px] shrink-0">
                          {driveSourceInfo.time}
                        </span>
                      </div>
                    ) : (
                      <div className="p-2 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between text-[10px]">
                        <span className="text-slate-400">Dati locali simulati (Silph Test)</span>
                        {onOpenDriveSync && (
                          <button
                            onClick={onOpenDriveSync}
                            className="text-cyan-400 hover:text-cyan-300 font-semibold hover:underline flex items-center gap-1"
                          >
                            <FolderSync className="w-3 h-3" />
                            Carica da Drive (PKMN)
                          </button>
                        )}
                      </div>
                    )}

                    {pkmnTransferSuccess && (
                      <div className="p-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 text-[11px] font-mono flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{pkmnTransferSuccess}</span>
                      </div>
                    )}

                    {/* Pokémon List: Loaded from Google Drive PKMN sheet or default RPG squad */}
                    {activeSquad.length > 0 ? (
                      <div className="space-y-3">
                        {activeSquad.map((pkmn) => {
                          const currentTab = pokemonCardTab[pkmn.id] || 'stats';
                          const hpPercent = pkmn.hpPercent ?? 100;
                          const spriteUrl = getPokemonSpriteUrl(pkmn.dexNumber || pkmn.species || pkmn.name);
                          const canEnterPokelar = isPorygonEvolution(pkmn);
                          const isInsidePokelar = canEnterPokelar && inPokelarIds.includes(pkmn.id);

                          return (
                            <div
                              key={pkmn.id}
                              className={`p-3 bg-slate-900/95 rounded-xl border space-y-2.5 shadow-md transition-colors ${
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
                                        <span className="text-xs font-bold text-slate-100 truncate">{pkmn.name}</span>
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
                                      <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                                        <span>{pkmn.species}</span>
                                        <span className="mx-1">·</span>
                                        <span className="text-cyan-400">{pkmn.types}</span>
                                        {pkmn.nature && (
                                          <>
                                            <span className="mx-1">·</span>
                                            <span className="text-amber-300">{pkmn.nature}</span>
                                          </>
                                        )}
                                        {isInsidePokelar && (
                                          <>
                                            <span className="mx-1">·</span>
                                            <span className="text-cyan-300 font-semibold">Nel PokéLar</span>
                                          </>
                                        )}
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
                                          title="Trasferisci questo Pokémon sul foglio PKMN di un altro TRNR"
                                        >
                                          <ArrowRightLeft className="w-2.5 h-2.5" />
                                          <span>Trasferisci</span>
                                        </button>
                                      </div>
                                    </div>

                                  {/* Vitals Summary: HP & Will with Drive Overwrite Controls */}
                                  {(() => {
                                    const staged = stagedVitals[pkmn.id];
                                    const displayedHp = staged?.hp ?? pkmn.hpCurrent;
                                    const displayedHpPct =
                                      pkmn.hpMax > 0
                                        ? Math.min(100, Math.max(0, Math.round((displayedHp / pkmn.hpMax) * 100)))
                                        : hpPercent;
                                    const effectiveWillMax = pkmn.willMax ?? Math.max(5, pkmn.willCurrent ?? 3);
                                    const origWill = pkmn.willCurrent ?? effectiveWillMax;
                                    const displayedWill = staged?.will ?? origWill;
                                    const displayedWillPct =
                                      effectiveWillMax > 0
                                        ? Math.min(100, Math.max(0, Math.round((displayedWill / effectiveWillMax) * 100)))
                                        : 100;
                                    const hasPendingHp = staged?.hp !== undefined && staged.hp !== pkmn.hpCurrent;
                                    const hasPendingWill = staged?.will !== undefined && staged.will !== origWill;
                                    const hasPending = hasPendingHp || hasPendingWill;
                                    const feedback = vitalsFeedback[pkmn.id];
                                    const isSavingThis = savingVitalsId === pkmn.id;

                                    return (
                                      <div className="space-y-2 text-[10px] font-mono bg-slate-950/70 p-2 rounded-lg border border-slate-850">
                                        {/* HP Row + Controls */}
                                        <div>
                                          <div className="flex items-center justify-between gap-2 text-slate-400 mb-1">
                                            <span>Punti Salute (HP)</span>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => handleStagePokemonVital(pkmn, 'hp', -1)}
                                                disabled={displayedHp <= 0 || isSavingThis}
                                                className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 text-rose-300 border border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors active:scale-95"
                                                title="Diminuisci HP di 1"
                                              >
                                                <Minus className="w-3 h-3" />
                                              </button>
                                              <span
                                                className={`min-w-[68px] text-center ${
                                                  hasPendingHp
                                                    ? 'text-amber-300 font-extrabold'
                                                    : displayedHpPct > 50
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
                                                onClick={() => handleStagePokemonVital(pkmn, 'hp', 1)}
                                                disabled={displayedHp >= Math.max(pkmn.hpMax || 1, pkmn.hpCurrent) || isSavingThis}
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
                                                onClick={() => handleStagePokemonVital(pkmn, 'will', -1)}
                                                disabled={displayedWill <= 0 || isSavingThis}
                                                className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 text-purple-300 border border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors active:scale-95"
                                                title="Diminuisci WILL di 1"
                                              >
                                                <Minus className="w-3 h-3" />
                                              </button>
                                              <span
                                                className={`min-w-[68px] text-center font-bold ${
                                                  hasPendingWill ? 'text-amber-300' : 'text-cyan-300'
                                                }`}
                                              >
                                                {displayedWill} / {effectiveWillMax}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => handleStagePokemonVital(pkmn, 'will', 1)}
                                                disabled={displayedWill >= Math.max(effectiveWillMax, origWill) || isSavingThis}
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

                                        {/* Staged Changes Action Bar (Explicit Save Confirmation Trigger) */}
                                        {hasPending && (
                                          <div className="pt-1.5 border-t border-amber-500/30 flex flex-wrap items-center justify-between gap-2">
                                            <div className="text-[9px] text-amber-300 flex items-center gap-1.5 flex-wrap">
                                              <span className="font-bold uppercase">Da sovrascrivere:</span>
                                              {hasPendingHp && (
                                                <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-500/30">
                                                  HP {pkmn.hpCurrent} → {staged!.hp}
                                                </span>
                                              )}
                                              {hasPendingWill && (
                                                <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-500/30">
                                                  WILL {origWill} → {staged!.will}
                                                </span>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => handleDiscardStagedVital(pkmn.id)}
                                                disabled={isSavingThis}
                                                className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-[9px] cursor-pointer"
                                              >
                                                Annulla
                                              </button>
                                              {spreadsheetId ? (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    pokelarAudio.playClick();
                                                    setConfirmOverwritePkmn(pkmn);
                                                  }}
                                                  disabled={isSavingThis}
                                                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-[9px] flex items-center gap-1 cursor-pointer shadow-sm"
                                                >
                                                  <Save className="w-3 h-3" />
                                                  <span>Sovrascrivi su Drive</span>
                                                </button>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    pokelarAudio.playClick();
                                                    if (onOpenDriveSync) onOpenDriveSync();
                                                  }}
                                                  className="px-2 py-1 rounded bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-500/40 font-bold text-[9px] cursor-pointer"
                                                >
                                                  Collega Drive per salvare
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        )}

                                        {feedback && (
                                          <div
                                            className={`p-1.5 rounded text-[9px] border ${
                                              feedback.type === 'ok'
                                                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                                                : 'bg-rose-950/60 text-rose-300 border-rose-500/40'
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

                              {/* Card Tabs: Statistiche | Mosse (D6) | Abilità | Vitals */}
                              <div className="flex items-center gap-1 border-b border-slate-800 pb-1 text-[10px] font-mono overflow-x-auto">
                                <button
                                  onClick={() => setPokemonCardTab((prev) => ({ ...prev, [pkmn.id]: 'stats' }))}
                                  className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                                    currentTab === 'stats'
                                      ? 'bg-cyan-950 text-cyan-300 font-bold border border-cyan-500/40'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Statistiche & Skill
                                </button>
                                <button
                                  onClick={() => setPokemonCardTab((prev) => ({ ...prev, [pkmn.id]: 'moves' }))}
                                  className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                                    currentTab === 'moves'
                                      ? 'bg-cyan-950 text-cyan-300 font-bold border border-cyan-500/40'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Mosse ({pkmn.moves?.length || 0})
                                </button>
                                <button
                                  onClick={() => setPokemonCardTab((prev) => ({ ...prev, [pkmn.id]: 'abilities' }))}
                                  className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                                    currentTab === 'abilities'
                                      ? 'bg-cyan-950 text-cyan-300 font-bold border border-cyan-500/40'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Abilità & Resistenze
                                </button>
                                <button
                                  onClick={() => setPokemonCardTab((prev) => ({ ...prev, [pkmn.id]: 'vitals' }))}
                                  className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                                    currentTab === 'vitals'
                                      ? 'bg-cyan-950 text-cyan-300 font-bold border border-cyan-500/40'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Condizioni
                                </button>
                              </div>

                              {/* TAB 1: MOVES & DIRECT D6 ROLLS (Collegato a Enciclopedia Mosse IT) */}
                              {currentTab === 'moves' && (() => {
                                const movesCatalog =
                                  masterMoves && masterMoves.length > 0
                                    ? masterMoves
                                    : getDeduplicatedMovesDatabase();

                                const legendEntries: Array<{ label: string; comment: string; isFromSheet?: boolean }> = [];
                                const legendSeen = new Set<string>();
                                (masterMovePropertyNotes || []).forEach((n) => {
                                  const k = n.label.trim().toLowerCase();
                                  if (k && !legendSeen.has(k)) {
                                    legendSeen.add(k);
                                    legendEntries.push({ label: n.label.trim(), comment: n.comment.trim(), isFromSheet: true });
                                  }
                                });
                                Object.entries(POKEROLE_MOVE_PROPERTY_GLOSSARY).forEach(([label, comment]) => {
                                  const k = label.trim().toLowerCase();
                                  if (!legendSeen.has(k)) {
                                    legendSeen.add(k);
                                    legendEntries.push({ label, comment, isFromSheet: false });
                                  }
                                });

                                const propMeaningMap = new Map<string, string>();
                                legendEntries.forEach((e) => {
                                  const norm = e.label
                                    .normalize('NFD')
                                    .replace(/[\u0300-\u036f]/g, '')
                                    .trim()
                                    .toLowerCase();
                                  if (norm && !propMeaningMap.has(norm)) propMeaningMap.set(norm, e.comment);
                                });

                                return (
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <span className="text-[10px] font-mono text-rose-300 uppercase font-semibold">
                                        Mosse ({masterMoves && masterMoves.length > 0 ? 'Enciclopedia Master' : 'Enciclopedia IT'}):
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            pokelarAudio.playClick();
                                            setShowPokemonMoveLegend((prev) => !prev);
                                          }}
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
                                            className="text-[9px] font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                                            title="Aggiorna le mosse dal Foglio Master"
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

                                    {pkmn.moves && pkmn.moves.length > 0 ? (
                                      pkmn.moves.map((move, mIdx) => {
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

                                        const rawSheetAccFormula = translatePokeroleFormulaToItalian(move.accuracyFormula);
                                        const rawSheetDmgFormula = translatePokeroleFormulaToItalian(move.damageFormula);

                                        const accFormulaDisplay =
                                          matched?.accuracyFormula ||
                                          [matched?.accuracyStat, matched?.accuracySkill].filter(Boolean).join(' + ') ||
                                          rawSheetAccFormula ||
                                          (move.accuracyDice ? `${move.accuracyDice}d6` : '--');

                                        const dmgFormulaDisplay =
                                          matched?.damageFormula ||
                                          (displayCategory === 'Stato'
                                            ? 'Nessun danno'
                                            : [
                                                matched?.power !== undefined && matched?.power !== '--'
                                                  ? String(matched.power)
                                                  : '',
                                                matched?.damageStat
                                              ]
                                                .filter(Boolean)
                                                .join(' + ') ||
                                              rawSheetDmgFormula ||
                                              (matched?.power !== undefined ? String(matched.power) : move.damageDice ? `${move.damageDice}d6` : '--'));

                                        const resolvedAccDice =
                                          resolvePokeroleMoveDicePool({
                                            formula: matched?.accuracyFormula || move.accuracyFormula,
                                            statHint: matched?.accuracyStat,
                                            skillHint: matched?.accuracySkill,
                                            stats: pkmn.stats,
                                            skills: pkmn.skills
                                          }) ?? (move.accuracyDice || null);

                                        const resolvedDmgDice =
                                          displayCategory === 'Stato'
                                            ? null
                                            : resolvePokeroleMoveDicePool({
                                                formula: matched?.damageFormula || move.damageFormula,
                                                statHint: matched?.damageStat,
                                                powerHint: matched?.power,
                                                stats: pkmn.stats,
                                                skills: pkmn.skills
                                              }) ?? (move.damageDice || null);

                                        const propTokens = splitMoveProperties(matched?.properties);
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
                                                    displayCategory === 'Fisico'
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

                                            {/* Proprietà Mossa */}
                                            {propTokens.length > 0 && (
                                              <div className="space-y-1">
                                                <div className="flex flex-wrap items-center gap-1">
                                                  {propTokens.map((prop, pIdx) => {
                                                    const normProp = prop
                                                      .normalize('NFD')
                                                      .replace(/[\u0300-\u036f]/g, '')
                                                      .trim()
                                                      .toLowerCase();
                                                    const meaning = propMeaningMap.get(normProp);
                                                    const propKey = `${pkmn.id}::${mIdx}::${prop}::${pIdx}`;
                                                    const isExpanded = expandedPokemonMovePropKey === propKey;
                                                    return (
                                                      <button
                                                        key={propKey}
                                                        type="button"
                                                        onClick={() => {
                                                          if (!meaning) return;
                                                          pokelarAudio.playClick();
                                                          setExpandedPokemonMovePropKey((prev) => (prev === propKey ? null : propKey));
                                                        }}
                                                        title={meaning ? `${meaning} (clicca per espandere)` : prop}
                                                        className={`text-[9px] font-mono px-1.5 py-0.5 rounded border inline-flex items-center gap-1 transition-colors ${
                                                          meaning
                                                            ? isExpanded
                                                              ? 'bg-amber-500/25 text-amber-100 border-amber-400 cursor-pointer'
                                                              : 'bg-amber-950/45 text-amber-200 border-amber-500/40 hover:border-amber-400 cursor-pointer'
                                                            : 'bg-slate-900 text-slate-300 border-slate-700 cursor-default'
                                                        }`}
                                                      >
                                                        <Tag className="w-2.5 h-2.5 text-amber-400/80" />
                                                        <span>{prop}</span>
                                                      </button>
                                                    );
                                                  })}
                                                </div>
                                                {propTokens.map((prop, pIdx) => {
                                                  const propKey = `${pkmn.id}::${mIdx}::${prop}::${pIdx}`;
                                                  if (expandedPokemonMovePropKey !== propKey) return null;
                                                  const normProp = prop
                                                    .normalize('NFD')
                                                    .replace(/[\u0300-\u036f]/g, '')
                                                    .trim()
                                                    .toLowerCase();
                                                  const meaning = propMeaningMap.get(normProp);
                                                  if (!meaning) return null;
                                                  return (
                                                    <div
                                                      key={`exp-${propKey}`}
                                                      className="p-1.5 rounded-lg bg-amber-950/35 border border-amber-500/40 text-[9px] text-amber-100 leading-snug"
                                                    >
                                                      <span className="font-mono font-bold text-amber-300">{prop}: </span>
                                                      <span>{meaning}</span>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            )}

                                            {/* Interactive D6 Roll Buttons */}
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
                                                    Lancia Acc: {accFormulaDisplay} ({resolvedAccDice}d6)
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
                                                    Lancia Danni: {dmgFormulaDisplay} ({resolvedDmgDice}d6)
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
                                        Nessuna mossa registrata nel foglio.
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* TAB 2: STATS & SKILLS (Click to roll any skill!) */}
                              {currentTab === 'stats' && (
                                <div className="space-y-2.5">
                                  {pkmn.stats && (
                                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                                      <div className="p-1.5 rounded bg-slate-950 border border-slate-800 text-center">
                                        <div className="text-slate-400">STR</div>
                                        <div className="text-xs font-bold text-slate-100">{pkmn.stats.str}</div>
                                      </div>
                                      <div className="p-1.5 rounded bg-slate-950 border border-slate-800 text-center">
                                        <div className="text-slate-400">DEX</div>
                                        <div className="text-xs font-bold text-cyan-300">{pkmn.stats.dex}</div>
                                      </div>
                                      <div className="p-1.5 rounded bg-slate-950 border border-slate-800 text-center">
                                        <div className="text-slate-400">VIT</div>
                                        <div className="text-xs font-bold text-slate-100">{pkmn.stats.vit}</div>
                                      </div>
                                      <div className="p-1.5 rounded bg-slate-950 border border-slate-800 text-center">
                                        <div className="text-slate-400">SPE</div>
                                        <div className="text-xs font-bold text-slate-100">{pkmn.stats.spe}</div>
                                      </div>
                                      <div className="p-1.5 rounded bg-slate-950 border border-slate-800 text-center">
                                        <div className="text-slate-400">INS</div>
                                        <div className="text-xs font-bold text-slate-100">{pkmn.stats.ins}</div>
                                      </div>
                                      <div className="p-1.5 rounded bg-slate-950 border border-slate-800 text-center">
                                        <div className="text-slate-400">ACC</div>
                                        <div className="text-xs font-bold text-slate-100">{pkmn.stats.acc}</div>
                                      </div>
                                    </div>
                                  )}

                                  {/* Defenses */}
                                  <div className="flex items-center justify-between p-1.5 bg-slate-950 rounded text-[10px] font-mono text-slate-300">
                                    <span>DEF: {pkmn.stats?.def ?? 3}</span>
                                    <span>SP. DEF: {pkmn.stats?.spDef ?? 2}</span>
                                    <span>Evasione: {pkmn.stats?.evasion ?? 4}</span>
                                    <span>Iniziativa: {pkmn.stats?.initiative ?? '1d6+5'}</span>
                                  </div>

                                  {/* Skills Table with Clickable Roll D6 */}
                                  {pkmn.skills && (
                                    <div className="space-y-1">
                                      <div className="text-[10px] font-mono text-slate-400 uppercase">
                                        Competenze (Clicca per lanciare D6):
                                      </div>
                                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] font-mono">
                                        {Object.entries(pkmn.skills).map(([skillName, skillRank]) => {
                                          if (skillRank === undefined || skillRank === 0) return null;

                                          // Map skill to proper Pokérole primary attribute:
                                          // Brawl, Clash, Vigor -> STR
                                          // Acrobatics, Stealth, Evasion -> DEX
                                          // Alert, Nature -> INS
                                          // Channel -> SPE
                                          // Intimidate -> STR or TOU (default STR)
                                          const lowerSkill = skillName.toLowerCase();
                                          let attrVal = pkmn.stats?.dex || 3;
                                          let attrName = 'DEX';

                                          if (['brawl', 'clash', 'vigor', 'forza'].includes(lowerSkill)) {
                                            attrVal = pkmn.stats?.str || 3;
                                            attrName = 'STR';
                                          } else if (['alert', 'nature', 'insight', 'vigilanza'].includes(lowerSkill)) {
                                            attrVal = pkmn.stats?.ins || 3;
                                            attrName = 'INS';
                                          } else if (['channel', 'special'].includes(lowerSkill)) {
                                            attrVal = pkmn.stats?.spe || 3;
                                            attrName = 'SPE';
                                          } else if (['stealth', 'evasion', 'acrobatics', 'destrezza'].includes(lowerSkill)) {
                                            attrVal = pkmn.stats?.dex || 3;
                                            attrName = 'DEX';
                                          } else if (['athletic', 'atletica'].includes(lowerSkill)) {
                                            attrVal = Math.max(pkmn.stats?.str || 3, pkmn.stats?.dex || 3);
                                            attrName = (pkmn.stats?.str || 0) >= (pkmn.stats?.dex || 0) ? 'STR' : 'DEX';
                                          } else if (['intimidate', 'intimidire'].includes(lowerSkill)) {
                                            attrVal = pkmn.stats?.str || 3;
                                            attrName = 'STR';
                                          }

                                          const pool = attrVal + skillRank;

                                          return (
                                            <button
                                              key={skillName}
                                              onClick={() => {
                                                if (onLaunchCustomDice) {
                                                  onLaunchCustomDice(`${pkmn.name}: Prova ${skillName} (${attrName} ${attrVal} + Rank ${skillRank})`, pool, 'DEX');
                                                }
                                              }}
                                              className="p-1.5 rounded bg-slate-950 hover:bg-slate-850 border border-slate-800 hover:border-cyan-500/40 text-left flex items-center justify-between transition-colors"
                                            >
                                              <span className="capitalize text-slate-300">{skillName}</span>
                                              <span className="text-cyan-400 font-bold" title={`Rank: ${skillRank} | Base ${attrName}: ${attrVal} | Pool: ${pool}d6`}>
                                                Rank {skillRank} ({pool}d6)
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* TAB 3: ABILITIES & TYPE MATCHUPS (Italiano collegato a Enciclopedia Abilità) */}
                              {currentTab === 'abilities' && (
                                <div className="space-y-2.5 text-xs">
                                  {pkmn.abilities && pkmn.abilities.length > 0 && (
                                    <div className="space-y-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-mono text-purple-300 uppercase font-semibold">
                                          Abilità Speciali ({masterAbilities && masterAbilities.length > 0 ? 'Enciclopedia Master' : 'Enciclopedia IT'}):
                                        </span>
                                        {onRefreshMasterEncyclopedias && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              pokelarAudio.playClick();
                                              onRefreshMasterEncyclopedias();
                                            }}
                                            className="text-[9px] font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                                            title="Aggiorna le abilità dal Foglio Master"
                                          >
                                            <RefreshCw className="w-2.5 h-2.5" />
                                            <span>Aggiorna</span>
                                          </button>
                                        )}
                                      </div>
                                      {pkmn.abilities.map((ab, abIdx) => {
                                        const abilitiesCatalog =
                                          masterAbilities && masterAbilities.length > 0
                                            ? masterAbilities
                                            : getDeduplicatedAbilitiesDatabase();
                                        const matched = findMatchingAbilityInEncyclopedia(ab.name, abilitiesCatalog);
                                        const displayName = matched?.name || ab.name;
                                        const displayEn =
                                          matched?.nameEn ||
                                          (matched && matched.name.toLowerCase() !== ab.name.toLowerCase()
                                            ? ab.name
                                            : undefined);
                                        const abilityType = matched?.type;
                                        const abilityTrigger = matched?.trigger;
                                        const abilityDesc =
                                          matched?.description && matched.description.trim()
                                            ? matched.description
                                            : ab.description;

                                        return (
                                          <div
                                            key={abIdx}
                                            className={`p-3 rounded-xl bg-slate-950/90 border transition-all space-y-2 ${
                                              ab.isActive
                                                ? 'border-purple-500/45 shadow-[0_0_10px_rgba(168,85,247,0.12)]'
                                                : 'border-slate-800'
                                            }`}
                                          >
                                            <div className="flex items-start justify-between gap-2">
                                              <div>
                                                <h4 className="text-xs font-bold text-slate-100 font-mono flex items-center gap-1.5 flex-wrap">
                                                  <span>{displayName}</span>
                                                  {ab.isActive && (
                                                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                                                      ✓ Attiva
                                                    </span>
                                                  )}
                                                </h4>
                                                {displayEn && (
                                                  <span className="text-[10px] text-slate-400 font-mono italic">
                                                    en: {displayEn}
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

                                            {abilityTrigger && abilityTrigger.trim() && abilityTrigger.trim() !== '-' && (
                                              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono space-y-0.5">
                                                <span className="text-slate-400 uppercase text-[9px] block">
                                                  Innesco / Trigger:
                                                </span>
                                                <span className="text-cyan-300 font-medium">
                                                  {abilityTrigger}
                                                </span>
                                              </div>
                                            )}

                                            {abilityDesc && abilityDesc.trim() ? (
                                              <p className="text-[11px] text-slate-300 leading-relaxed whitespace-pre-line">
                                                {abilityDesc}
                                              </p>
                                            ) : (
                                              <p className="text-[10px] text-slate-500 italic font-mono">
                                                Nessuna descrizione disponibile.
                                              </p>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Type Matchups (Debolezze & Resistenze in Italiano) */}
                                  {pkmn.typeMatchups && (
                                    <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-[10px] font-mono space-y-1.5">
                                      <div className="text-rose-400 uppercase font-semibold">Debolezze:</div>
                                      <div className="text-slate-300">
                                        {pkmn.typeMatchups.veryWeak && pkmn.typeMatchups.veryWeak.length > 0 && (
                                          <span className="text-rose-300 font-bold">
                                            4x: {translateTypeListToItalian(pkmn.typeMatchups.veryWeak).join(', ')}
                                            {pkmn.typeMatchups.weak && pkmn.typeMatchups.weak.length > 0 ? ' · ' : ''}
                                          </span>
                                        )}
                                        {pkmn.typeMatchups.weak && pkmn.typeMatchups.weak.length > 0
                                          ? translateTypeListToItalian(pkmn.typeMatchups.weak).join(', ')
                                          : (!pkmn.typeMatchups.veryWeak || pkmn.typeMatchups.veryWeak.length === 0) && 'Nessuna'}
                                      </div>
                                      <div className="text-emerald-400 uppercase font-semibold pt-1">
                                        Resistenze & Immunità:
                                      </div>
                                      <div className="text-slate-300 space-y-0.5">
                                        <div>
                                          <span className="text-emerald-300">Resiste:</span>{' '}
                                          {[
                                            ...translateTypeListToItalian(pkmn.typeMatchups.veryResisted).map((t) => `${t} (¼x)`),
                                            ...translateTypeListToItalian(pkmn.typeMatchups.resist)
                                          ].join(', ') || 'Nessuna'}
                                        </div>
                                        <div>
                                          <span className="text-cyan-300">Immune:</span>{' '}
                                          {translateTypeListToItalian(pkmn.typeMatchups.immune).join(', ') || 'Nessuna'}
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  {pkmn.evolutionLine && (
                                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800 text-[10px] font-mono text-slate-400">
                                      Evoluzione: {pkmn.evolutionLine}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* TAB 4: GENERAL VITALS & NOTES */}
                              {currentTab === 'vitals' && (
                                <div className="space-y-2 text-[10px] font-mono">
                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="p-2 bg-slate-950 rounded border border-slate-800">
                                      <div className="text-slate-400">Fame / Nutrizione</div>
                                      <div className="text-cyan-400 font-bold text-xs">{pkmn.hungerPercent ?? 88}%</div>
                                    </div>
                                    <div className="p-2 bg-slate-950 rounded border border-slate-800">
                                      <div className="text-slate-400">Felicità / Affiatamento</div>
                                      <div className="text-amber-400 font-bold text-xs">{pkmn.happinessPercent ?? 92}%</div>
                                    </div>
                                  </div>
                                  {pkmn.notes && (
                                    <div className="p-2 bg-slate-950 rounded border border-slate-800 text-slate-300 text-[10px] leading-relaxed">
                                      {pkmn.notes}
                                    </div>
                                  )}
                                </div>
                              )}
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
                          effettua l'accesso con il tuo account Google e collega il foglio Google Drive con la tua scheda RPG.
                        </p>

                        <div className="p-2.5 bg-slate-950/80 rounded-lg border border-slate-800 space-y-1 text-[11px] font-mono text-slate-400">
                          <div className="text-cyan-400 font-bold uppercase text-[10px]">Integrazioni con il tuo Foglio Google:</div>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <span className="text-emerald-400">✓</span> <span><strong>Foglio "Tiri":</strong> Registrazione automatica di tutti i tiri D6 eseguiti</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <span className="text-emerald-400">✓</span> <span><strong>Foglio "COM":</strong> Ricezione e invio messaggi radio sui 4 canali Silph</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <span className="text-emerald-400">✓</span> <span><strong>Foglio "PKMN":</strong> Monitoraggio continuo di PS, Volontà, Status e Mosse</span>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                          {!user ? (
                            <button
                              onClick={() => {
                                pokelarAudio.playClick();
                                if (onSignIn) {
                                  onSignIn();
                                } else if (onOpenDriveSync) {
                                  onOpenDriveSync();
                                }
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

                          {onOpenDriveSync && (
                            <button
                              onClick={() => {
                                pokelarAudio.playClick();
                                onOpenDriveSync();
                              }}
                              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-750 text-emerald-400 border border-emerald-500/40 font-semibold text-xs rounded-lg flex items-center justify-center gap-2 transition-all"
                            >
                              <FolderSync className="w-3.5 h-3.5" />
                              <span>Collega Foglio Google (Drive PKMN)</span>
                            </button>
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

                    {/* Confirmation Modal Before Overwriting Pokémon HP/WILL in Google Drive */}
                    {confirmOverwritePkmn && (() => {
                      const staged = stagedVitals[confirmOverwritePkmn.id] || {};
                      const effWillMax = confirmOverwritePkmn.willMax ?? Math.max(5, confirmOverwritePkmn.willCurrent ?? 3);
                      const origWill = confirmOverwritePkmn.willCurrent ?? effWillMax;
                      const hasHpDiff = staged.hp !== undefined && staged.hp !== confirmOverwritePkmn.hpCurrent;
                      const hasWillDiff = staged.will !== undefined && staged.will !== origWill;
                      const isSaving = savingVitalsId === confirmOverwritePkmn.id;
                      const sheetTab = confirmOverwritePkmn.pkmnSheetTitle || 'PKMN';

                      return (
                        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
                          <div className="w-full max-w-md bg-slate-900 border border-emerald-500/40 rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3.5 text-left">
                            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                                  <FileSpreadsheet className="w-4 h-4" />
                                </div>
                                <div>
                                  <h3 className="text-sm font-bold text-slate-100">
                                    Conferma sovrascrittura su Google Drive
                                  </h3>
                                  <p className="text-[11px] font-mono text-emerald-300">
                                    {confirmOverwritePkmn.name} · Foglio "{sheetTab}"
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setConfirmOverwritePkmn(null)}
                                disabled={isSaving}
                                className="p-1 text-slate-400 hover:text-slate-100 rounded-lg cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
                              <p>
                                Stai per sovrascrivere i seguenti valori nella scheda Google{' '}
                                <strong className="text-slate-100">
                                  {spreadsheetTitle || driveSourceInfo?.name || 'PokéLar'}
                                </strong>
                                :
                              </p>
                              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] space-y-1.5">
                                {hasHpDiff && (
                                  <div className="flex items-center justify-between">
                                    <span className="text-slate-400">
                                      HP Current {confirmOverwritePkmn.hpCurrentCell ? `(${confirmOverwritePkmn.hpCurrentCell})` : ''}:
                                    </span>
                                    <span className="text-amber-300 font-bold">
                                      {confirmOverwritePkmn.hpCurrent} → {staged.hp}
                                    </span>
                                  </div>
                                )}
                                {hasWillDiff && (
                                  <div className="flex items-center justify-between">
                                    <span className="text-slate-400">
                                      WILL Current {confirmOverwritePkmn.willCurrentCell ? `(${confirmOverwritePkmn.willCurrentCell})` : ''}:
                                    </span>
                                    <span className="text-cyan-300 font-bold">
                                      {origWill} → {staged.will}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  pokelarAudio.playClick();
                                  setConfirmOverwritePkmn(null);
                                }}
                                disabled={isSaving}
                                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                onClick={handleConfirmOverwritePokemonVitals}
                                disabled={isSaving}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-md"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>{isSaving ? 'Salvataggio su Drive...' : 'Conferma e Sovrascrivi'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Confirmation Modal: Transfer Pokémon Block (B2:DS19 / B21:DS38 / ...) to another TRNR */}
                    {transferPkmn && (() => {
                      const senderLabel = trainerStatus?.name || spreadsheetTitle || 'TRNR Attuale';
                      const selectedTarget = pkmnTrnrTargets.find(
                        (t) => t.folder.id === selectedPkmnTargetFolderId
                      );
                      const resolvedSheet =
                        pkmnAllSpreadsheets.find((s) => s.id === overridePkmnTargetSheetId) ||
                        selectedTarget?.matchedSpreadsheet ||
                        null;
                      const freeSlots = targetPkmnSlots.filter((s) => !s.isOccupied && s.isTemplateValid);
                      const fallbackFreeSlots =
                        freeSlots.length > 0 ? freeSlots : targetPkmnSlots.filter((s) => !s.isOccupied);
                      const chosenDstSlot = fallbackFreeSlots.find(
                        (s) => s.slotNumber === selectedTargetSlotNum
                      ) || fallbackFreeSlots[0];

                      const canConfirm =
                        !isTransferringPkmn &&
                        !isLoadingPkmnTargets &&
                        !isLoadingTargetSlots &&
                        Boolean(accessToken && spreadsheetId) &&
                        Boolean(selectedTarget && !selectedTarget.isSelf) &&
                        Boolean(overridePkmnTargetSheetId || selectedTarget?.matchedSpreadsheet?.id) &&
                        Boolean(chosenDstSlot);

                      return (
                        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/85 backdrop-blur-sm">
                          <div className="w-full max-w-md bg-slate-900 border border-cyan-500/50 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-left">
                            {/* Header */}
                            <div className="p-3.5 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                                  <ArrowRightLeft className="w-4 h-4" />
                                </div>
                                <div>
                                  <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-display">
                                    Trasferisci Pokémon a TRNR
                                  </h3>
                                  <p className="text-[10px] text-slate-400 font-mono">
                                    Trasferimento blocco completo scheda PKMN
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isTransferringPkmn}
                                onClick={() => {
                                  pokelarAudio.playClick();
                                  setTransferPkmn(null);
                                }}
                                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Body */}
                            <div className="p-4 space-y-3.5 overflow-y-auto">
                              {/* Pokémon summary */}
                              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center gap-3">
                                <div className="w-12 h-12 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 p-1">
                                  <img
                                    src={getPokemonSpriteUrl(transferPkmn.dexNumber || transferPkmn.species || transferPkmn.name)}
                                    alt={transferPkmn.name}
                                    className="w-full h-full object-contain image-rendering-pixelated"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-bold text-slate-100">{transferPkmn.name}</span>
                                    {transferPkmn.slotNumber && transferPkmn.blockRange && (
                                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                                        Slot #{transferPkmn.slotNumber} ({transferPkmn.blockRange})
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                    {transferPkmn.species} · HP {transferPkmn.hpCurrent}/{transferPkmn.hpMax}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                    Da: <strong className="text-slate-200">{senderLabel}</strong>
                                  </div>
                                </div>
                              </div>

                              {(!accessToken || !spreadsheetId) && (
                                <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200 font-mono">
                                  Accedi con Google e collega il tuo Foglio Google (PKMN) per trasferire un Pokémon.
                                </div>
                              )}

                              {/* Destination TRNR selector */}
                              {accessToken && spreadsheetId && (
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold text-slate-200 font-mono flex items-center gap-1.5">
                                      <Users className="w-3.5 h-3.5 text-cyan-400" />
                                      <span>Destinatario TRNR (ARCHIVE)</span>
                                    </label>
                                    <button
                                      type="button"
                                      onClick={loadPkmnTrnrTargets}
                                      disabled={isLoadingPkmnTargets || isTransferringPkmn}
                                      className="text-[10px] font-mono text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <RefreshCw className={`w-2.5 h-2.5 ${isLoadingPkmnTargets ? 'animate-spin' : ''}`} />
                                      <span>Aggiorna</span>
                                    </button>
                                  </div>

                                  {isLoadingPkmnTargets ? (
                                    <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400 font-mono flex items-center justify-center gap-2">
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                                      <span>Lettura cartelle TRNR in ARCHIVE...</span>
                                    </div>
                                  ) : pkmnTargetsError ? (
                                    <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300 font-mono">
                                      {pkmnTargetsError}
                                    </div>
                                  ) : pkmnTrnrTargets.length === 0 ? (
                                    <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-300 font-mono">
                                      Nessuna cartella TRNR trovata in ARCHIVE.
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                                      {pkmnTrnrTargets.map((target) => {
                                        const isSelected = target.folder.id === selectedPkmnTargetFolderId;
                                        return (
                                          <button
                                            key={target.folder.id}
                                            type="button"
                                            disabled={target.isSelf || isTransferringPkmn}
                                            onClick={() => {
                                              pokelarAudio.playClick();
                                              setSelectedPkmnTargetFolderId(target.folder.id);
                                              const nextSheetId = target.matchedSpreadsheet?.id || '';
                                              setOverridePkmnTargetSheetId(nextSheetId);
                                              setTransferPkmnError(null);
                                              inspectTargetPkmnSheetSlots(nextSheetId);
                                            }}
                                            className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                                              target.isSelf
                                                ? 'bg-slate-950/40 border-slate-800/60 opacity-50 cursor-not-allowed'
                                                : isSelected
                                                  ? 'bg-cyan-950/60 border-cyan-400 text-slate-100 shadow-sm cursor-pointer'
                                                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300 cursor-pointer'
                                            }`}
                                          >
                                            <div className="min-w-0">
                                              <div className="text-xs font-bold flex items-center gap-1.5">
                                                <span>{target.folder.name}</span>
                                                {target.isSelf && (
                                                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                                                    Attuale
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                                                {target.isSelf
                                                  ? 'Mittente corrente'
                                                  : target.matchedSpreadsheet
                                                    ? `Foglio: ${target.matchedSpreadsheet.name}`
                                                    : 'Nessun foglio associato automaticamente'}
                                              </div>
                                            </div>
                                            {!target.isSelf && (
                                              <span
                                                className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                                                  isSelected
                                                    ? 'bg-cyan-400 border-cyan-300'
                                                    : 'border-slate-600'
                                                }`}
                                              />
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Fallback manual Google Sheet association */}
                                  {selectedTarget &&
                                    !selectedTarget.isSelf &&
                                    !selectedTarget.matchedSpreadsheet &&
                                    pkmnAllSpreadsheets.length > 0 && (
                                      <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-1.5">
                                        <div className="text-[10px] font-mono text-amber-300">
                                          Seleziona il Foglio Google di{' '}
                                          <strong>{selectedTarget.folder.name}</strong>:
                                        </div>
                                        <select
                                          value={overridePkmnTargetSheetId}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setOverridePkmnTargetSheetId(val);
                                            setTransferPkmnError(null);
                                            inspectTargetPkmnSheetSlots(val);
                                          }}
                                          className="w-full bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-cyan-400"
                                        >
                                          <option value="">
                                            -- Seleziona Foglio Google di {selectedTarget.folder.name} --
                                          </option>
                                          {pkmnAllSpreadsheets.map((s) => (
                                            <option key={s.id} value={s.id}>
                                              {s.name}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}

                                  {/* Destination PKMN Slot selector */}
                                  {resolvedSheet && (
                                    <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                                      <div className="text-[10px] font-mono text-slate-300 font-bold">
                                        Slot di destinazione sul foglio PKMN di {selectedTarget?.folder.name}:
                                      </div>
                                      {isLoadingTargetSlots ? (
                                        <div className="text-[11px] font-mono text-cyan-300 flex items-center gap-1.5">
                                          <RefreshCw className="w-3 h-3 animate-spin" />
                                          <span>Verifica slot liberi su PKMN...</span>
                                        </div>
                                      ) : targetSlotsError ? (
                                        <div className="text-[11px] font-mono text-rose-300">
                                          {targetSlotsError}
                                        </div>
                                      ) : fallbackFreeSlots.length === 0 ? (
                                        <div className="text-[11px] font-mono text-rose-300">
                                          Nessuno slot Pokémon libero trovato nella scheda PKMN di {selectedTarget?.folder.name}.
                                        </div>
                                      ) : (
                                        <select
                                          value={selectedTargetSlotNum}
                                          onChange={(e) =>
                                            setSelectedTargetSlotNum(
                                              e.target.value ? parseInt(e.target.value, 10) : ''
                                            )
                                          }
                                          disabled={isTransferringPkmn}
                                          className="w-full bg-slate-900 border border-cyan-500/40 rounded-lg px-2.5 py-1.5 text-xs text-cyan-200 font-mono focus:outline-none focus:border-cyan-400"
                                        >
                                          {fallbackFreeSlots.map((slot) => (
                                            <option key={slot.slotNumber} value={slot.slotNumber}>
                                              Slot #{slot.slotNumber} ({slot.rangeBToDS}) — Libero
                                            </option>
                                          ))}
                                        </select>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Explicit confirmation summary */}
                              {selectedTarget && !selectedTarget.isSelf && resolvedSheet && chosenDstSlot && (
                                <div className="p-2.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-[11px] font-mono text-cyan-200 space-y-1">
                                  <div>Confermando verranno aggiornate entrambe le schede PKMN:</div>
                                  <div className="text-emerald-300">
                                    + Copia blocco {transferPkmn.blockRange || 'Pokémon'} su{' '}
                                    <strong>{selectedTarget.folder.name}</strong> in{' '}
                                    <strong>
                                      Slot #{chosenDstSlot.slotNumber} ({chosenDstSlot.rangeBToDS})
                                    </strong>
                                  </div>
                                  <div className="text-amber-300">
                                    − Svuota e ripristina lo slot di {transferPkmn.name} sul tuo foglio PKMN
                                  </div>
                                </div>
                              )}

                              {transferPkmnError && (
                                <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200 font-mono flex items-start gap-2">
                                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                  <span>{transferPkmnError}</span>
                                </div>
                              )}
                            </div>

                            {/* Footer */}
                            <div className="p-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={isTransferringPkmn}
                                onClick={() => {
                                  pokelarAudio.playClick();
                                  setTransferPkmn(null);
                                }}
                                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono font-bold cursor-pointer transition-colors disabled:opacity-50"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                disabled={!canConfirm}
                                onClick={handleConfirmTransferPokemon}
                                className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {isTransferringPkmn ? (
                                  <>
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    <span>Trasferimento...</span>
                                  </>
                                ) : (
                                  <>
                                    <ArrowRightLeft className="w-3.5 h-3.5" />
                                    <span>Conferma Trasferimento</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Sub-view: Modulo COM (Sempre Presente) */}
                {screenApp === 'com' && (
                  <ComTouchScreen
                    onBack={() => setScreenApp('home')}
                    onLaunchTest={onLaunchTest}
                    onLaunchCustomDice={onLaunchCustomDice}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                  />
                )}

                {/* Sub-view: Modulo ARCHIVE (Sempre Presente come COM) */}
                {screenApp === 'archive' && (
                  <ArchiveTouchScreen
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken || null}
                    spreadsheetId={spreadsheetId}
                    spreadsheetTitle={spreadsheetTitle || driveSourceInfo?.name}
                    trainerStatus={trainerStatus}
                    onAccessTokenRefreshed={onAccessTokenRefreshed}
                    onLaunchTest={onLaunchTest}
                    onLaunchCustomDice={onLaunchCustomDice}
                  />
                )}

                {/* Sub-view: STATUS ALLENATORE (Foglio TRNR) */}
                {screenApp === 'status' && (
                  <StatusTouchScreen
                    onBack={() => setScreenApp('home')}
                    trainerStatus={trainerStatus}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                    spreadsheetTitle={spreadsheetTitle || driveSourceInfo?.name}
                    onRefresh={onRefreshTrainerStatus}
                    onLaunchCustomDice={onLaunchCustomDice}
                    onOpenDriveSync={onOpenDriveSync}
                  />
                )}

                {/* Sub-view: Modulo BORSA (Sempre Presente come COM e ARCHIVE) */}
                {screenApp === 'borsa' && (
                  <BorsaTouchScreen
                    onBack={() => setScreenApp('home')}
                    onLaunchTest={onLaunchTest}
                    onLaunchCustomDice={onLaunchCustomDice}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                    spreadsheetTitle={spreadsheetTitle || driveSourceInfo?.name}
                    masterSpreadsheetId={masterSpreadsheetId}
                    items={borsaItems}
                    isFromSheet={isBorsaFromSheet}
                    onRefreshBorsa={onRefreshBorsa}
                    onOpenDriveSync={onOpenDriveSync}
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
                {screenApp === 'map' && hasMapOrRadar && (
                  <MapRadarTouchScreen
                    hasMap={hasMap}
                    hasRadar={hasRadar}
                    hasSonar={hasSonar}
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken}
                    masterSpreadsheetId={masterSpreadsheetId}
                    spreadsheetId={spreadsheetId}
                    onOpenMasterConfig={onOpenMasterConfig}
                    onSignIn={onSignIn}
                    campaignFolderId={getCampaignFolderId()}
                  />
                )}

                {/* Sub-view: Scansione Ambientale (Solo se SCAN o TRACE) */}
                {screenApp === 'scan' && hasScanOrTrace && (
                  <ScanTraceTouchScreen
                    hasScan={hasScan}
                    hasTrace={hasTrace}
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken}
                    masterSpreadsheetId={masterSpreadsheetId}
                    spreadsheetId={spreadsheetId}
                    onOpenMasterConfig={onOpenMasterConfig}
                  />
                )}

                {/* Sub-view: Modulo DEX (A parte con tasto identificazione e Pokédex) */}
                {screenApp === 'dex' && hasDex && (
                  <DexTouchScreen
                    pokedexEntries={pokedexEntries}
                    onToggleSeen={onTogglePokedexSeen}
                    onToggleCaught={onTogglePokedexCaught}
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken}
                    masterSpreadsheetId={masterSpreadsheetId}
                    spreadsheetId={spreadsheetId}
                    onOpenMasterConfig={onOpenMasterConfig}
                    isDriveConnected={Boolean(driveSourceInfo)}
                    playerDexLevel={pokelarConfig?.dexLevel || pokelarConfig?.moduleLevels?.['DEX']}
                    hasMedModule={hasMed}
                    onSyncPokedexFromSheet={onSyncPokedexFromSheet}
                  />
                )}

                {/* Sub-view: Repair (Separato per modulo REPAIR) */}
                {screenApp === 'repair' && hasRepair && (
                  <RepairTouchScreen
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken}
                    masterSpreadsheetId={masterSpreadsheetId}
                    spreadsheetId={spreadsheetId}
                    onOpenMasterConfig={onOpenMasterConfig}
                  />
                )}

                {/* Sub-view: Med (Separato per modulo MED) */}
                {screenApp === 'med' && hasMed && (
                  <MedTouchScreen
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken}
                    masterSpreadsheetId={masterSpreadsheetId}
                    spreadsheetId={spreadsheetId}
                    onOpenMasterConfig={onOpenMasterConfig}
                  />
                )}

                {/* Sub-view: Camera (Sensore Ottico) */}
                {screenApp === 'camera' && hasCamera && (
                  <CameraTouchScreen
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken}
                    masterSpreadsheetId={masterSpreadsheetId}
                    spreadsheetId={spreadsheetId}
                    onOpenMasterConfig={onOpenMasterConfig}
                    onSignIn={onSignIn}
                    campaignFolderId={getCampaignFolderId()}
                  />
                )}

                {/* Sub-view: Spettrosonda (Rilevatore Paranormale) */}
                {screenApp === 'spettrosonda' && hasSpettrosonda && (
                  <SpettrosondaTouchScreen
                    onBack={() => setScreenApp('home')}
                    accessToken={accessToken}
                    masterSpreadsheetId={masterSpreadsheetId}
                    spreadsheetId={spreadsheetId}
                    onOpenMasterConfig={onOpenMasterConfig}
                  />
                )}

                {/* Sub-view: Modulo Rocket (Abilitato segretamente da "Modulo Nero" sul foglio giocatore) */}
                {screenApp === 'rocket' && hasRocketModule && (
                  <RocketTouchScreen
                    onBack={() => setScreenApp('home')}
                    onOpenArchive={() => setScreenApp('archive')}
                    accessToken={accessToken || null}
                    onAccessTokenRefreshed={onAccessTokenRefreshed}
                    spreadsheetId={spreadsheetId}
                    spreadsheetTitle={spreadsheetTitle || driveSourceInfo?.name}
                    trainerStatus={trainerStatus}
                    pokelarConfig={pokelarConfig}
                    onSignIn={onSignIn}
                  />
                )}

                {/* Sub-view: Danger alert (Attivo tramite sinergia hardware DEX + RADAR) */}
                {screenApp === 'danger' && hasWildDangerAlarm && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-rose-900/50 pb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-rose-300">Allarme Sicurezza Wild</span>
                        <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-950 text-rose-400 border border-rose-800 font-bold">
                          DEX + RADAR
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setScreenApp('home');
                        }}
                        className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Indietro</span>
                      </button>
                    </div>

                    <div className="p-3 bg-rose-950/80 rounded-xl border border-rose-600/50 text-center space-y-2 shadow-[0_0_20px_rgba(244,63,94,0.2)]">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-rose-900 text-rose-200 text-xs font-bold uppercase tracking-wider">
                        <ShieldAlert className="w-4 h-4 text-rose-300 animate-bounce" />
                        Pericolo!
                      </div>
                      <div className="text-xs font-medium text-rose-100">
                        Wild Pokémon ostile intercettato dal RADAR nel perimetro.
                      </div>
                      <div className="text-[10px] font-mono text-rose-300/80">
                        Distanza stimata: &lt; 25 metri · Direzione: Nord-Est
                      </div>
                      <div className="pt-1">
                        <button
                          onClick={() => {
                            setScreenApp('dex');
                          }}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-slate-950 font-bold text-xs rounded-lg shadow-sm flex items-center justify-center gap-1.5 mx-auto transition-colors"
                        >
                          <Disc className="w-3.5 h-3.5" />
                          <span>Identifica con Scanner DEX</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

                </>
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
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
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
                  if (!pokelarConfig?.installableModuleIds || pokelarConfig.installableModuleIds.length === 0) {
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-sm bg-slate-900 border border-cyan-500/40 rounded-2xl p-5 shadow-[0_0_35px_rgba(6,182,212,0.3)] space-y-4 text-left">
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
    </div>
  );
}

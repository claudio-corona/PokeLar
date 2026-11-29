import { pokemonSkillGroups, skillLabel, skillValue } from '../../data/pokeroleSkills';
import { findMatchingMoveInEncyclopedia, movePropertyMeaning, normalizeMoveProperty, POKEROLE_MOVE_PROPERTY_GLOSSARY, splitMoveProperties } from '../../data/encyclopediaData';
import { useState, useEffect, useMemo, useRef } from 'react';
import type { DexScanInput, PokedexEntry, PokemonSpeciesEntry } from '../../types/pokelar';
import { fetchMasterBootstrapFromCloudDb, logDexScanInDb } from '../../services/cloudDbClient';
import {
  fetchMasterDexTarget,
  MasterDexTarget,
  MasterDexStatEntry
} from '../../services/masterCatalog';

import { 
  generatePokeroleProfile, 
  parseRankAndNatureFromText,
  PokerolePokemonProfile
} from '../../services/pokeroleEngine';
import { ALL_1025_POKEMON } from '../../data/all1025Pokemon';
import { 
  Disc, 
  Search, 
  Check, 
  Eye, 
  Scan, 
  Info, 
  BookOpen,
  Volume2,
  RefreshCw,
  FileSpreadsheet,
  Globe,
  Sparkles,
  ChevronRight,
  X,
  Swords,
  Zap,
  Heart,
  HeartPulse,
  Brain,
  Activity,
  Shield,
  Award,
  Dna,
  Lock,
  Unlock,
  ArrowLeft,
  Star,
  Crown,
  Lightbulb,
  Smile
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';

interface PokemonOnlineDetails {
  id: number;
  dexNumber: string;
  name: string;
  italianName: string;
  category: string;
  types: string[];
  height: string;
  weight: string;
  abilities: string[];
  stats: { name: string; value: number }[];
  flavorText: string;
  artworkUrl: string;
  animatedSpriteUrl?: string;
  cryAudioUrl?: string;
  source: 'cloudways_db';
}

interface DexTouchScreenProps {
  pokedexEntries?: PokedexEntry[];
  onUpdatePokedex?: (entry: PokedexEntry, field: 'seen' | 'caught', value: boolean) => Promise<void>;
  onRecordDexScan?: (input: DexScanInput) => Promise<void>;
  onBack: () => void;
  accessToken?: string | null;
  masterSpreadsheetId?: string | null;
  spreadsheetId?: string | null;
  onOpenMasterConfig?: () => void;
  isDriveConnected?: boolean;
  playerDexLevel?: number;
  hasMedModule?: boolean;
  onSyncPokedexFromSheet?: () => Promise<void>;
}

const GEN_NAMES: Record<number, string> = {
  1: 'Gen 1 · Kanto',
  2: 'Gen 2 · Johto',
  3: 'Gen 3 · Hoenn',
  4: 'Gen 4 · Sinnoh',
  5: 'Gen 5 · Unova',
  6: 'Gen 6 · Kalos',
  7: 'Gen 7 · Alola',
  8: 'Gen 8 · Galar',
  9: 'Gen 9 · Paldea'
};

/**
 * Attribute Dot Visualizer (Pokérole RPG standard)
 */
function AttributeDotRow({
  label,
  subLabel,
  icon: Icon,
  baseDots,
  bonusDots = 0,
  maxDots = 6,
  showBonus = false,
  colorClass = 'text-cyan-400'
}: {
  label: string;
  subLabel?: string;
  icon: any;
  baseDots: number;
  bonusDots?: number;
  maxDots?: number;
  showBonus?: boolean;
  colorClass?: string;
}) {
  const total = baseDots + (showBonus ? bonusDots : 0);
  const totalDotsToRender = Math.max(maxDots, total);

  return (
    <div className="p-2 sm:p-2.5 bg-slate-950/80 rounded-xl border border-slate-800 flex flex-col justify-between gap-1 shadow-inner">
      <div className="flex items-center justify-between text-[11px] font-mono">
        <div className="flex items-center gap-1.5">
          <Icon className={`w-3.5 h-3.5 ${colorClass}`} />
          <span className="font-bold text-slate-200 uppercase">{label}</span>
        </div>
        <div className="flex items-center gap-1">
          <span className={`text-sm font-bold font-mono ${colorClass}`}>{total}</span>
          {showBonus && bonusDots > 0 && (
            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/40 font-bold">
              +{bonusDots}
            </span>
          )}
        </div>
      </div>

      {/* Dots Visualizer */}
      <div className="flex items-center gap-1 pt-0.5">
        {Array.from({ length: totalDotsToRender }).map((_, i) => {
          const isBase = i < baseDots;
          const isBonus = showBonus && i >= baseDots && i < total;

          if (isBonus) {
            return (
              <span
                key={i}
                className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)] border border-amber-200 animate-pulse"
                title="Punto Bonus da Rank"
              />
            );
          }
          if (isBase) {
            return (
              <span
                key={i}
                className={`w-2.5 h-2.5 rounded-full ${
                  colorClass.includes('rose') ? 'bg-rose-400' :
                  colorClass.includes('amber') ? 'bg-amber-400' :
                  colorClass.includes('emerald') ? 'bg-emerald-400' :
                  colorClass.includes('purple') ? 'bg-purple-400' :
                  'bg-cyan-400'
                } shadow-[0_0_4px_rgba(6,182,212,0.6)]`}
                title="Punto Base di Specie"
              />
            );
          }
          return (
            <span
              key={i}
              className="w-2.5 h-2.5 rounded-full bg-slate-900 border border-slate-800"
              title="Capacità massima"
            />
          );
        })}
      </div>

      {subLabel && (
        <span className="text-[9px] text-slate-500 font-mono block truncate">
          {subLabel}
        </span>
      )}
    </div>
  );
}

function getStatVisualMeta(stat: MasterDexStatEntry): {
  icon: any;
  colorClass: string;
} {
  switch (stat.key) {
    case 'strength':
      return { icon: Swords, colorClass: 'text-rose-400' };
    case 'dexterity':
      return { icon: Zap, colorClass: 'text-amber-400' };
    case 'vitality':
      return { icon: Heart, colorClass: 'text-emerald-400' };
    case 'special':
      return { icon: Sparkles, colorClass: 'text-cyan-400' };
    case 'insight':
      return { icon: Brain, colorClass: 'text-purple-400' };
    case 'tough':
      return { icon: Shield, colorClass: 'text-orange-400' };
    case 'cool':
      return { icon: Crown, colorClass: 'text-sky-400' };
    case 'beauty':
      return { icon: Star, colorClass: 'text-pink-400' };
    case 'cute':
      return { icon: Smile, colorClass: 'text-fuchsia-400' };
    case 'clever':
      return { icon: Lightbulb, colorClass: 'text-lime-400' };
    default:
      return { icon: Activity, colorClass: stat.category === 'social' ? 'text-pink-400' : 'text-indigo-400' };
  }
}

const SKILL_PRIMARY_ATTR_MAP: Record<string, { attrKey: string; shortLabel: string }> = {
  brawl: { attrKey: 'strength', shortLabel: 'FOR' },
  channel: { attrKey: 'special', shortLabel: 'SPEC' },
  clash: { attrKey: 'strength', shortLabel: 'FOR' },
  evasion: { attrKey: 'dexterity', shortLabel: 'DES' },
  alert: { attrKey: 'insight', shortLabel: 'INT' },
  athletic: { attrKey: 'dexterity', shortLabel: 'DES' },
  nature: { attrKey: 'insight', shortLabel: 'INT' },
  stealth: { attrKey: 'dexterity', shortLabel: 'DES' },
  charm: { attrKey: 'cute', shortLabel: 'GRA' },
  etiquette: { attrKey: 'cool', shortLabel: 'CLA' },
  intimidate: { attrKey: 'tough', shortLabel: 'GRI' },
  perform: { attrKey: 'beauty', shortLabel: 'BEL' }
};

export function DexTouchScreen({
  pokedexEntries = [],
  onUpdatePokedex,
  onRecordDexScan,
  onBack,
  accessToken,
  masterSpreadsheetId,
  spreadsheetId,
  onOpenMasterConfig,
  isDriveConnected,
  playerDexLevel,
  hasMedModule = false,
  onSyncPokedexFromSheet
}: DexTouchScreenProps) {
  const [activeTab, setActiveTab] = useState<'scan' | 'pokedex'>('scan');

  // Scanner state
  const effectiveMasterSheetId = masterSpreadsheetId;
  const [masterTarget, setMasterTarget] = useState<MasterDexTarget | null>(null);
  const [identifiedPokemon, setIdentifiedPokemon] = useState<PokemonOnlineDetails | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPullingSheet, setIsPullingSheet] = useState(false);
  const [manualLookup, setManualLookup] = useState('');
  const [audioCryPlaying, setAudioCryPlaying] = useState(false);

  // Authorized Dex Scanner Level from player's Pokelar sheet (Level 1, 2 or 3)
  const hasManualLevelRef = useRef(false);
  const [dexLevel, setDexLevel] = useState<1 | 2 | 3>(() => {
    return (playerDexLevel && playerDexLevel >= 1 && playerDexLevel <= 3)
      ? (playerDexLevel as 1 | 2 | 3)
      : 1;
  });

  // Strict effective DEX level: if player's Pokelar sheet defines a level, enforce it strictly
  const activeDexLevel: 1 | 2 | 3 =
    playerDexLevel && playerDexLevel >= 1 && playerDexLevel <= 3
      ? (playerDexLevel as 1 | 2 | 3)
      : dexLevel;

  // Keep dexLevel in sync if playerDexLevel changes
  useEffect(() => {
    if (playerDexLevel && playerDexLevel >= 1 && playerDexLevel <= 3) {
      setDexLevel(playerDexLevel as 1 | 2 | 3);
    }
  }, [playerDexLevel]);

  // Pokédex browser state
  const [selectedGen, setSelectedGen] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'seen' | 'caught' | 'unseen'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = selectedGen !== 'all' ? 200 : 160;

  // Selected Pokemon modal preview in Pokedex tab
  const [inspectPokemon, setInspectPokemon] = useState<PokemonOnlineDetails | null>(null);
  const [isLoadingInspect, setIsLoadingInspect] = useState(false);

  // Load Master DEX target from spreadsheet
  const loadMasterDexTarget = async (silent: boolean = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const target = await fetchMasterDexTarget();
      setMasterTarget(target);
      if (target?.dexLevel && !playerDexLevel && !hasManualLevelRef.current) {
        setDexLevel(target.dexLevel);
      }
      if (!silent) {
        pokelarAudio.playSuccessChirp();
      }
      return target;
    } catch (e) {
      console.warn('Could not load master DEX target:', e);
      if (!silent) pokelarAudio.playFailBeep();
      return null;
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadMasterDexTarget(true);
  }, [effectiveMasterSheetId, accessToken]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        loadMasterDexTarget(true);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [effectiveMasterSheetId, accessToken]);

  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof fetchMasterBootstrapFromCloudDb>>>();
  const [linkedPokemon, setLinkedPokemon] = useState<MasterDexTarget['pokemon']>();
  const [identifiedSpecies, setIdentifiedSpecies] = useState<PokemonSpeciesEntry>();
  const [inspectSpecies, setInspectSpecies] = useState<PokemonSpeciesEntry>();
  const [lookupError, setLookupError] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);
  const [pokedexMessage, setPokedexMessage] = useState<{ text: string; error?: boolean }>();

  const saveEntry = async (entry: PokedexEntry, field: 'seen' | 'caught') => {
    if (!onUpdatePokedex || savingEntry) return;
    setSavingEntry(true);
    setPokedexMessage(undefined);
    try {
      await onUpdatePokedex(entry, field, !entry[field]);
      setPokedexMessage({ text: `${entry.name} · Pokédex aggiornato.` });
    } catch (error) {
      setPokedexMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setSavingEntry(false);
    }
  };


  const lookupSpecies = async (query: string, number?: string, speciesId?: number): Promise<PokemonSpeciesEntry | undefined> => {
    const data = await fetchMasterBootstrapFromCloudDb();
    setCatalog(data);
    const rows = data?.encyclopedias.species;
    if (!rows) throw new Error('Catalogo specie MariaDB non disponibile.');
    const value = query.trim().toLowerCase();
    const dex = /^#?\d+$/.test(value) ? '#' + value.replace('#', '').padStart(3, '0') : null;
    const found = (speciesId == null ? undefined : rows.find((row) => row.id === speciesId))
      ?? rows.find((row) => [row.catalogName, row.name, row.formName].some((name) => name?.toLowerCase() === value))
      ?? rows.find((row) => row.dexNumber === (dex ?? number));
    if (!found) throw new Error('Specie assente nel catalogo MariaDB.');
    return found;
  };

  const toDexDetails = (row: PokemonSpeciesEntry): PokemonOnlineDetails => ({
    id: row.id, dexNumber: row.dexNumber, name: row.catalogName ?? row.name, italianName: row.name,
    category: row.formName ?? '', types: row.types,
    height: row.heightM == null ? '—' : `${row.heightM} m`, weight: row.weightKg == null ? '—' : `${row.weightKg} kg`,
    abilities: row.abilities ?? [],
    stats: Object.entries(row.baseStats ?? {}).flatMap(([name, value]) => typeof value === 'number' ? [{ name, value }] : []),
    flavorText: row.notes ?? '', artworkUrl: row.spriteUrl ?? '', source: 'cloudways_db'
  });

  // Main Action: Identifica Pokémon davanti a te (SENZA LANCIO DADI)
  const handleIdentifyPokemon = async () => {
    pokelarAudio.playScanningBeep();
    setIsScanning(true);

    try {
      // 1. Fetch current target from Master Google Sheet
      const currentTarget = await fetchMasterDexTarget();
      setMasterTarget(currentTarget);
      if (currentTarget?.dexLevel && !playerDexLevel && !hasManualLevelRef.current) {
        setDexLevel(currentTarget.dexLevel);
      }

      setLinkedPokemon(undefined);
      if (!manualLookup.trim() && currentTarget?.pokemon) {
        setLookupError('');
        const member = currentTarget.pokemon;
        setIdentifiedPokemon(null);
        setIdentifiedSpecies(undefined);
        setLinkedPokemon(member);
        if (!catalog) setCatalog(await fetchMasterBootstrapFromCloudDb());
        await (onRecordDexScan ?? logDexScanInDb)({
          pokemonName: member.name, dexNumber: member.dexNumber ?? undefined,
          speciesId: member.speciesId ?? undefined, dexLevelUsed: activeDexLevel,
        });
        pokelarAudio.playSuccessChirp(true);
        return;
      }

      const queryName = manualLookup.trim() || currentTarget?.pokemonName || currentTarget?.dexNumber || '';

      // 2. Fetch real-time online data from MariaDB
      setLookupError('');
      const row = await lookupSpecies(queryName, currentTarget?.dexNumber);
      setIdentifiedSpecies(row);
      const onlineData = row ? toDexDetails(row) : null;

      if (onlineData) {
        setIdentifiedPokemon(onlineData);
        await (onRecordDexScan ?? logDexScanInDb)({
          pokemonName: onlineData.name, dexNumber: onlineData.dexNumber, speciesId: onlineData.id, dexLevelUsed: activeDexLevel,
        });
        pokelarAudio.playSuccessChirp(true);

        // Play audio cry if available
        if (onlineData.cryAudioUrl) {
          playPokemonCry(onlineData.cryAudioUrl);
        }
      } else {
        pokelarAudio.playFailBeep();
      }
    } catch (err) {
      setLookupError(String(err));
      setIdentifiedPokemon(null);
      pokelarAudio.playFailBeep();
    } finally {
      setIsScanning(false);
    }
  };

  // Full Pokérole profile generated for the scanned Pokémon
  const pokeroleProfile: PokerolePokemonProfile | null = useMemo(() => {
    if (!identifiedPokemon) return null;
    return generatePokeroleProfile({
      dexNumber: identifiedPokemon.dexNumber,
      name: identifiedPokemon.name,
      italianName: identifiedPokemon.italianName,
      types: identifiedPokemon.types,
      height: identifiedPokemon.height,
      weight: identifiedPokemon.weight,
      rawStats: identifiedPokemon.stats,
      catalogSpecies: identifiedSpecies,
      catalogAbilities: catalog?.encyclopedias.abilities,
      catalogMoves: catalog?.encyclopedias.moves,
      abilitiesRaw: identifiedPokemon.abilities,
      rawRankNature: masterTarget?.rankNature || masterTarget?.levelStatus,
      dexLevel: activeDexLevel
    });
  }, [identifiedPokemon, identifiedSpecies, masterTarget, activeDexLevel, catalog]);

  // Pokérole profile for inspecting Pokémon in the Pokédex tab
  const inspectedProfile: PokerolePokemonProfile | null = useMemo(() => {
    if (!inspectPokemon) return null;
    return generatePokeroleProfile({
      dexNumber: inspectPokemon.dexNumber,
      name: inspectPokemon.name,
      italianName: inspectPokemon.italianName,
      types: inspectPokemon.types,
      height: inspectPokemon.height,
      weight: inspectPokemon.weight,
      rawStats: inspectPokemon.stats,
      catalogSpecies: inspectSpecies,
      catalogAbilities: catalog?.encyclopedias.abilities,
      catalogMoves: catalog?.encyclopedias.moves,
      abilitiesRaw: inspectPokemon.abilities,
      rawRankNature: 'Standard / Decisa',
      dexLevel: 1
    });
  }, [inspectPokemon, inspectSpecies, catalog]);

  const playPokemonCry = (url?: string) => {
    if (!url) return;
    try {
      setAudioCryPlaying(true);
      const audio = new Audio(url);
      audio.volume = 0.65;
      audio.play().catch(() => {});
      audio.onended = () => setAudioCryPlaying(false);
    } catch {
      setAudioCryPlaying(false);
    }
  };

  const handleInspectPokedexEntry = async (name: string, dexNumber: string, speciesId?: number) => {
    setIsLoadingInspect(true);
    try {
      setLookupError('');
      const row = await lookupSpecies(name, dexNumber, speciesId);
      setInspectSpecies(row);
      const data = row ? toDexDetails(row) : null;
      setInspectPokemon(data);
      if (data?.cryAudioUrl) {
        playPokemonCry(data.cryAudioUrl);
      }
    } catch (error) {
      setLookupError(String(error));
      setInspectPokemon(null);
    } finally {
      setIsLoadingInspect(false);
    }
  };

  const fullPokedexList = pokedexEntries;

  const totalEntries = fullPokedexList.length;
  const seenCount = fullPokedexList.filter((p) => p.seen).length;
  const caughtCount = fullPokedexList.filter((p) => p.caught).length;

  const filteredPokedex = fullPokedexList.filter((entry) => {
    // Generation filter
    if (selectedGen !== 'all') {
      const idNum = parseInt(entry.dexNumber.replace('#', ''), 10);
      const pGen = entry.gen || (
        idNum <= 151 ? 1 :
        idNum <= 251 ? 2 :
        idNum <= 386 ? 3 :
        idNum <= 493 ? 4 :
        idNum <= 649 ? 5 :
        idNum <= 721 ? 6 :
        idNum <= 809 ? 7 :
        idNum <= 905 ? 8 : 9
      );
      if (pGen !== selectedGen) return false;
    }

    // Status filter
    if (statusFilter === 'seen' && !entry.seen) return false;
    if (statusFilter === 'caught' && !entry.caught) return false;
    if (statusFilter === 'unseen' && (entry.seen || entry.caught)) return false;

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchName = entry.name.toLowerCase().includes(q);
      const matchDex = entry.dexNumber.toLowerCase().includes(q);
      if (!matchName && !matchDex) return false;
    }

    return true;
  });

  const paginatedEntries = filteredPokedex.slice(0, page * PAGE_SIZE);

  return (
    <div className="space-y-3 text-left">
      {/* Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-rose-950 border border-rose-500/40 flex items-center justify-center text-rose-400">
            <Disc className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Modulo DEX</span>
            <span className="text-[10px] text-rose-400 font-mono ml-2">Silph Bio-Scanner & Pokédex 1025</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              pokelarAudio.playClick();
              loadMasterDexTarget(false);
            }}
            disabled={isRefreshing}
            title="Ricarica dal foglio Master DEX"
            className="p-1 rounded bg-slate-900 text-rose-400 hover:text-rose-300 border border-slate-800 hover:border-rose-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Aggiorna</span>
          </button>

          <button
            onClick={() => {
              pokelarAudio.playClick();
              onBack();
            }}
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Indietro</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs: Scanner vs Pokédex */}
      <div className="flex items-center gap-2 p-1 bg-slate-900 rounded-lg border border-slate-800 text-xs">
        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('scan');
          }}
          className={`flex-1 py-1.5 px-3 rounded-md font-medium text-center flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === 'scan'
              ? 'bg-rose-950/90 text-rose-300 border border-rose-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
          }`}
        >
          <Scan className="w-3.5 h-3.5 text-rose-400" />
          <span>Scanner Bersaglio Davanti a Te</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('pokedex');
          }}
          className={`flex-1 py-1.5 px-3 rounded-md font-medium text-center flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === 'pokedex'
              ? 'bg-rose-950/90 text-rose-300 border border-rose-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 text-rose-400" />
          <span>Pokédex Nazionale ({seenCount} Visti · {caughtCount} Catturati / {totalEntries})</span>
        </button>
      </div>

      {lookupError && <p role="alert" className="text-rose-300">{lookupError}</p>}
      {/* TAB 1: SCANNER FRONTALE (DEX MASTER + ONLINE POKEAPI) */}
      {activeTab === 'scan' && (
        <div className="space-y-3">
          {/* Master Google Sheet DEX Banner */}
          <div className="p-3 bg-slate-950/90 rounded-xl border border-rose-500/30 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono text-[10px] font-bold text-slate-200 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
                  BERSAGLIO MASTER
                </span>
                {masterTarget?.source === 'cloudways_db' ? (
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
                    DB Cloudways: <strong>DEX</strong> [LIVE]
                  </span>
                ) : (
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800">
                    Nessun bersaglio MariaDB
                  </span>
                )}
              </div>

              {/* Refresh Button */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => loadMasterDexTarget(false)}
                  disabled={isRefreshing}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-850 border border-slate-750 text-[10px] font-mono text-cyan-300 flex items-center gap-1 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                  title="Aggiorna la lettura del bersaglio dal Foglio Master DEX senza ricaricare la pagina"
                >
                  <RefreshCw className={`w-3 h-3 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{isRefreshing ? 'Lettura...' : 'Aggiorna Dati'}</span>
                </button>

                {onOpenMasterConfig && (
                  <button
                    onClick={onOpenMasterConfig}
                    className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] cursor-pointer"
                    title="Configura Foglio Master DEX"
                  >
                    <FileSpreadsheet className="w-3 h-3 text-slate-400" />
                  </button>
                )}
              </div>
            </div>

            {/* Current Target in Master Sheet */}
            {masterTarget && (
              <div className="p-2.5 bg-slate-900/95 rounded-xl border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-slate-400 text-[10px] uppercase font-bold">BERSAGLIO MASTER DEX:</span>
                  <strong className="text-rose-300 font-bold text-sm">{masterTarget.pokemonName}</strong>
                  <span className="text-slate-400 text-xs">({masterTarget.dexNumber})</span>
                  {masterTarget.variant && (
                    <span className="text-slate-400 text-[10px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">
                      {masterTarget.variant}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeDexLevel >= 2 ? (
                    <>
                      <span className="text-[10px] text-slate-400 uppercase">RANK / NATURA:</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-500/40">
                        {masterTarget.rankNature || masterTarget.levelStatus || 'Standard / Decisa'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[10px] text-slate-400 uppercase">NATURA:</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-500/40">
                        {parseRankAndNatureFromText(masterTarget.rankNature || masterTarget.levelStatus || 'Standard / Decisa').matchedNature.italianName}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Silph Dex Scanner Authorization Level */}
            <div className="p-2.5 bg-slate-900/90 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-1.5 text-slate-200">
                  <Shield className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="font-bold uppercase tracking-wider text-[11px]">LIVELLO SCANNER DEX ABILITATO:</span>
                </div>
                {playerDexLevel ? (
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/40 font-bold">
                    Scheda Pokelar: Livello {playerDexLevel}
                  </span>
                ) : masterTarget?.dexLevel ? (
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                    Preset Master: Livello {masterTarget.dexLevel}
                  </span>
                ) : null}
              </div>

              {/* If player has a specific level from their Pokelar sheet, show only that enabled level */}
              {playerDexLevel ? (
                <div className="p-2.5 rounded-xl border bg-gradient-to-br from-cyan-950/40 to-slate-900/90 border-cyan-500/40 text-left">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-cyan-300 flex items-center gap-1.5 font-mono">
                      <Unlock className="w-3.5 h-3.5 text-cyan-400" />
                      LIVELLO {playerDexLevel} (FIRMWARE SILPH)
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/40">
                      {playerDexLevel === 1 ? 'LIVELLO 1: SPECIE' : playerDexLevel === 2 ? 'LIVELLO 2: ESEMPLARE' : 'LIVELLO 3: TATTICA'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300 mt-1.5 font-sans leading-relaxed">
                    {playerDexLevel === 1 && 'Abilitato: Specie, Natura, Testo Pokédex & Statistiche Base Specie.'}
                    {playerDexLevel === 2 && 'Abilitato: Dati Esemplare, Rank, Statistiche Effettive, Punti Salute & Abilità.'}
                    {playerDexLevel === 3 && 'Abilitato: Accesso Completo, Mosse Imparate, Tattica da Combattimento & Skill GDR.'}
                  </div>
                </div>
              ) : (
                /* Fallback if no sheet level connected: manual level buttons */
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 font-mono text-[11px]">
                  {/* Livello 1 */}
                  <button
                    onClick={() => {
                      hasManualLevelRef.current = true;
                      setDexLevel(1);
                      pokelarAudio.playClick();
                    }}
                    className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      activeDexLevel === 1
                        ? 'bg-gradient-to-br from-blue-950/90 to-slate-900 border-blue-400 text-blue-200 shadow-[0_0_15px_rgba(59,130,246,0.3)]'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-blue-400 flex items-center gap-1">
                        <Unlock className="w-3 h-3 text-blue-400" />
                        LIVELLO 1
                      </span>
                      <span className="text-[9px] px-1 py-0.2 rounded bg-blue-950/80 text-blue-300 border border-blue-500/30 font-bold">
                        SPECIE
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-300 mt-1 font-sans leading-tight">
                      Natura, Testo Pokédex & Statistiche Base Specie
                    </div>
                  </button>

                  {/* Livello 2 */}
                  <button
                    onClick={() => {
                      hasManualLevelRef.current = true;
                      setDexLevel(2);
                      pokelarAudio.playClick();
                    }}
                    className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      activeDexLevel === 2
                        ? 'bg-gradient-to-br from-purple-950/90 to-slate-900 border-purple-400 text-purple-200 shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-purple-400 flex items-center gap-1">
                        {activeDexLevel >= 2 ? <Unlock className="w-3 h-3 text-purple-400" /> : <Lock className="w-3 h-3 text-slate-500" />}
                        LIVELLO 2
                      </span>
                      <span className="text-[9px] px-1 py-0.2 rounded bg-purple-950/80 text-purple-300 border border-purple-500/30 font-bold">
                        ESEMPLARE
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-300 mt-1 font-sans leading-tight">
                      Rank, Statistiche Effettive, Vitals HP & Abilità
                    </div>
                  </button>

                  {/* Livello 3 */}
                  <button
                    onClick={() => {
                      hasManualLevelRef.current = true;
                      setDexLevel(3);
                      pokelarAudio.playClick();
                    }}
                    className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      activeDexLevel === 3
                        ? 'bg-gradient-to-br from-amber-950/90 to-slate-900 border-amber-400 text-amber-200 shadow-[0_0_15px_rgba(245,158,11,0.3)]'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-amber-400 flex items-center gap-1">
                        {activeDexLevel === 3 ? <Unlock className="w-3 h-3 text-amber-400" /> : <Lock className="w-3 h-3 text-slate-500" />}
                        LIVELLO 3
                      </span>
                      <span className="text-[9px] px-1 py-0.2 rounded bg-amber-950/80 text-amber-300 border border-amber-500/30 font-bold">
                        TATTICA
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-300 mt-1 font-sans leading-tight">
                      Mosse Imparate secondo Rank & Skill GDR
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Main Identification Action: SENZA LANCIO DADI */}
            <div className="pt-1">
              <button
                disabled={isScanning}
                onClick={handleIdentifyPokemon}
                className={`w-full py-3.5 px-4 rounded-xl font-bold font-display text-sm tracking-wider flex items-center justify-center gap-2.5 transition-all shadow-lg active:scale-[0.99] cursor-pointer ${
                  isScanning
                    ? 'bg-rose-900/70 text-rose-300 border border-rose-500/40 animate-pulse'
                    : 'bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 hover:from-rose-500 hover:to-amber-400 text-slate-950 shadow-[0_0_20px_rgba(244,63,94,0.35)]'
                }`}
              >
                <Scan className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
                <span>
                  {isScanning 
                    ? 'RICERCA FREQUENZE & SCARICAMENTO DATI ONLINE...' 
                    : '🔍 IDENTIFICA POKÉMON DAVANTI A TE (ONLINE)'}
                </span>
              </button>
              <p className="text-[10px] text-center text-slate-400 font-mono mt-1">
                Identificazione immediata senza tiro dadi · Dati della specie o della scheda Pokémon
              </p>
            </div>
          </div>

          {linkedPokemon && <LinkedDexPokemon member={linkedPokemon} level={activeDexLevel}
            context={masterTarget?.contextNotes} status={masterTarget?.levelStatus} encyclopedias={catalog?.encyclopedias} />}

          {/* Identified Pokemon Bio-Card with Pokérole RPG System */}
          {identifiedPokemon && pokeroleProfile && (
            <div className="p-3 sm:p-5 bg-slate-900/95 rounded-2xl border border-rose-500/40 space-y-4 shadow-2xl relative overflow-hidden text-left">
              {/* Header: Name, Dex ID, Category, Types */}
              <div className="flex flex-col sm:flex-row items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-3">
                  {identifiedPokemon.artworkUrl && (
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-950 border border-slate-800 p-1 flex items-center justify-center shrink-0 shadow-inner">
                      <img 
                        src={identifiedPokemon.artworkUrl} 
                        alt={identifiedPokemon.name}
                        className="w-full h-full object-contain filter drop-shadow-md"
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-rose-950 text-rose-400 border border-rose-500/30">
                        {identifiedPokemon.dexNumber}
                      </span>
                      <h3 className="text-base sm:text-lg font-bold text-slate-100 font-display">
                        {identifiedPokemon.italianName || identifiedPokemon.name}
                      </h3>
                      {identifiedPokemon.cryAudioUrl && (
                        <button
                          onClick={() => playPokemonCry(identifiedPokemon.cryAudioUrl)}
                          className={`p-1.5 rounded-lg border transition-colors ${
                            audioCryPlaying 
                              ? 'bg-rose-600 text-white border-rose-400 animate-pulse' 
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:text-rose-400'
                          }`}
                          title="Ascolta il verso originale del Pokémon"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 italic mt-0.5">
                      {identifiedPokemon.category}
                    </div>
                  </div>
                </div>

                {/* Types */}
                <div className="flex flex-wrap gap-1.5 self-start sm:self-center">
                  {identifiedPokemon.types.map((t) => (
                    <span
                      key={t}
                      className="text-[10px] font-mono px-2.5 py-1 rounded-md font-bold bg-slate-950 text-rose-300 border border-rose-500/40 shadow-sm"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              {/* Master Context Note if provided in sheet */}
              {masterTarget?.contextNotes && (
                <div className="p-2.5 bg-rose-950/30 rounded-xl border border-rose-500/30 text-xs font-sans text-rose-200 space-y-1">
                  <div className="font-mono text-[10px] font-bold text-rose-400 uppercase tracking-wider flex items-center gap-1">
                    <Info className="w-3 h-3" />
                    <span>CONTESTO INCONTRO SUL CAMPO (MASTER):</span>
                  </div>
                  <p className="italic leading-relaxed">
                    "{masterTarget.contextNotes}"
                  </p>
                </div>
              )}

              {/* ============================================================== */}
              {/* SEZIONE 1: LIVELLO 1 - SPECIE & NATURA (Sempre Visibile) */}
              {/* ============================================================== */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                  <span className="font-mono text-[11px] font-bold text-blue-400 flex items-center gap-1.5 uppercase">
                    <Shield className="w-3.5 h-3.5" />
                    <span>DEX LIVELLO 1 · DATI BIOLOGICI & NATURA DELLA SPECIE</span>
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-blue-950 text-blue-300 border border-blue-500/30">
                    Sbloccato (Base)
                  </span>
                </div>

                {/* Natura & Dati Biometrici */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {/* Natura Box */}
                  <div className="sm:col-span-2 p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold text-slate-400 uppercase">
                        NATURA DEL SOGGETTO:
                      </span>
                      <span className="text-xs font-bold font-mono px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-500/40">
                        {pokeroleProfile.nature.italianName} ({pokeroleProfile.nature.name})
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-200 italic">
                      "{pokeroleProfile.nature.temperament}"
                    </p>
                    <p className="text-[10px] text-slate-400 font-sans leading-relaxed">
                      {pokeroleProfile.nature.description}
                    </p>
                  </div>

                  {/* Physical Specs */}
                  <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between font-mono text-[11px]">
                    <div>
                      <span className="text-slate-500 text-[9px] block">ALTEZZA MEDIATA:</span>
                      <span className="text-slate-200 font-bold">{identifiedPokemon.height}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-850">
                      <span className="text-slate-500 text-[9px] block">PESO MEDIATO:</span>
                      <span className="text-slate-200 font-bold">{identifiedPokemon.weight}</span>
                    </div>
                  </div>
                </div>

                {/* Pokédex Lore text */}
                {identifiedPokemon.flavorText && (
                  <div className="p-2.5 bg-slate-950/70 rounded-xl border border-slate-850 text-xs text-slate-300 font-sans leading-relaxed">
                    <span className="font-mono text-[10px] text-slate-500 font-bold uppercase mr-1.5">
                      TESTO POKÉDEX UFFICIALE:
                    </span>
                    "{identifiedPokemon.flavorText}"
                  </div>
                )}

                {/* Level 1 Base Species Stats (Without Rank Bonus) */}
                {activeDexLevel === 1 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-bold text-blue-300 uppercase flex items-center gap-1">
                        <Dna className="w-3.5 h-3.5 text-blue-400" />
                        Statistiche Base della Specie (Pokérole):
                      </span>
                      <span className="text-[9px] text-slate-400">Media Biologica Standard (No Rank)</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <AttributeDotRow
                        label="Forza (STR)"
                        subLabel="Attacchi Fisici"
                        icon={Swords}
                        baseDots={pokeroleProfile.baseAttributes.strength}
                        colorClass="text-rose-400"
                      />
                      <AttributeDotRow
                        label="Destrezza (DEX)"
                        subLabel="Velocità & Riflessi"
                        icon={Zap}
                        baseDots={pokeroleProfile.baseAttributes.dexterity}
                        colorClass="text-amber-400"
                      />
                      <AttributeDotRow
                        label="Vitalità (VIT)"
                        subLabel="Robustezza & PS"
                        icon={Heart}
                        baseDots={pokeroleProfile.baseAttributes.vitality}
                        colorClass="text-emerald-400"
                      />
                      <AttributeDotRow
                        label="Speciale (SPEC)"
                        subLabel="Potere Elementale"
                        icon={Sparkles}
                        baseDots={pokeroleProfile.baseAttributes.special}
                        colorClass="text-cyan-400"
                      />
                      <AttributeDotRow
                        label="Intuizione (INS)"
                        subLabel="Mente & Allerta"
                        icon={Brain}
                        baseDots={pokeroleProfile.baseAttributes.insight}
                        colorClass="text-purple-400"
                      />
                    </div>

                    <div className="p-2 rounded-lg bg-blue-950/30 border border-blue-500/20 text-[10px] text-blue-300/80 font-mono flex items-center gap-2">
                      <Info className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span>
                        Livello Scanner 1 attivo: visualizzazione unicamente dei parametri biometrici base di specie. Le statistiche effettive del singolo esemplare e il suo Rank richiedono l'autorizzazione al Livello 2.
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* ============================================================== */}
              {/* SEZIONE 2: LIVELLO 2 - ESEMPLARE SPECIFICO & RANK */}
              {/* ============================================================== */}
              <div className="space-y-3 pt-1 border-t border-slate-800">
                <div className="flex items-center justify-between pb-1">
                  <span className="font-mono text-[11px] font-bold text-purple-400 flex items-center gap-1.5 uppercase">
                    <Shield className="w-3.5 h-3.5" />
                    <span>DEX LIVELLO 2 · BIOMETRIA INDIVIDUALE, RANK & VITALI</span>
                  </span>
                  {activeDexLevel >= 2 ? (
                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-500/40">
                      Sbloccato (Autorizzato)
                    </span>
                  ) : (
                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-950 text-slate-500 border border-slate-800 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Bloccato
                    </span>
                  )}
                </div>

                {activeDexLevel < 2 ? (
                  /* Locked Level 2 Banner */
                  <div className="p-3.5 rounded-xl bg-purple-950/20 border border-purple-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="font-mono font-bold text-purple-300 flex items-center gap-1.5">
                        <Lock className="w-4 h-4 text-purple-400" />
                        <span>PARAMETRI INDIVIDUALI & RANK NON AUTORIZZATI</span>
                      </div>
                      <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
                        {playerDexLevel
                          ? 'Il tuo modulo DEX è al Livello 1: serve un aggiornamento al Livello 2 sulla scheda Pokelar per svelare il Rank del soggetto, le sue statistiche effettive dal foglio, i punti ferita (HP) e le abilità.'
                          : 'Seleziona "LIVELLO 2" nel firmware Silph per svelare il Rank del soggetto, le sue statistiche effettive dal foglio, i punti ferita (HP) e le abilità.'}
                      </p>
                    </div>
                    {!playerDexLevel ? (
                      <button
                        onClick={() => {
                          hasManualLevelRef.current = true;
                          setDexLevel(2);
                          pokelarAudio.playSuccessChirp();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-mono font-bold text-xs shrink-0 cursor-pointer shadow-md"
                      >
                        Sblocca Livello 2
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-950 text-purple-300/80 border border-purple-500/30 font-mono text-[10px] shrink-0">
                        Richiede DEX Lv. 2
                      </span>
                    )}
                  </div>
                ) : (
                  /* Unlocked Level 2 Content */
                  <div className="space-y-3">
                    {/* Rank Badge & Description */}
                    <div className="p-3 rounded-xl bg-slate-950/90 border border-purple-500/30 space-y-1.5 shadow-sm">
                      <div className="flex items-center justify-between flex-wrap gap-1.5">
                        <div className="flex items-center gap-2">
                          <Award className="w-4 h-4 text-purple-400" />
                          <span className="font-mono text-xs text-slate-300 font-bold">GRADO / RANK POKÉROLE:</span>
                          <span className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded ${pokeroleProfile.rank.badgeColor} shadow-sm`}>
                            {pokeroleProfile.rank.name.toUpperCase()} · {pokeroleProfile.rank.italianName}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-500/30">
                          +{pokeroleProfile.rank.bonusPoints} Punti Attributo Aggiunti
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 font-sans leading-relaxed">
                        {pokeroleProfile.rank.description}
                      </p>
                    </div>

                    {/* Effective Specimen Attributes (Sheet A3:B13 preferred, fallback to computed) */}
                    {masterTarget?.sheetStats && masterTarget.sheetStats.length > 0 ? (
                      (() => {
                        const visibleSheetStats = masterTarget.sheetStats.filter((s) => {
                          const normalized = s.label.trim().toUpperCase().replace(/[^A-Z]/g, '');
                          return (
                            s.key !== 'accuracy' &&
                            !['ACC', 'ACCURACY', 'ACCURATEZZA', 'PRECISION', 'PRECISIONE'].includes(normalized)
                          );
                        });
                        const combatStats = visibleSheetStats.filter((s) => s.category === 'combat');
                        const socialOrOtherStats = visibleSheetStats.filter((s) => s.category !== 'combat');
                        return (
                          <div className="space-y-3">
                            {combatStats.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between flex-wrap gap-1 text-[11px] font-mono">
                                  <span className="font-bold text-purple-300 uppercase flex items-center gap-1">
                                    <Activity className="w-3.5 h-3.5 text-purple-400" />
                                    Statistiche Effettive del Pokémon:
                                  </span>
                                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-950/80 text-purple-300 border border-purple-500/30">
                                    Foglio Master DEX · A3:B13
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                  {combatStats.map((st, idx) => {
                                    const meta = getStatVisualMeta(st);
                                    if (st.numericValue !== undefined && st.numericValue >= 0 && st.numericValue <= 12) {
                                      return (
                                        <AttributeDotRow
                                          key={`${st.key}_${idx}`}
                                          label={st.label}
                                          icon={meta.icon}
                                          baseDots={st.numericValue}
                                          maxDots={Math.max(5, st.numericValue)}
                                          colorClass={meta.colorClass}
                                        />
                                      );
                                    }
                                    const Icon = meta.icon;
                                    return (
                                      <div
                                        key={`${st.key}_${idx}`}
                                        className="p-2.5 bg-slate-950/80 rounded-xl border border-slate-800 flex items-center justify-between gap-2 font-mono text-xs"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.colorClass}`} />
                                          <span className="font-bold text-slate-200 truncate uppercase text-[11px]">{st.label}</span>
                                        </div>
                                        <span className={`font-bold text-sm shrink-0 ${meta.colorClass}`}>{st.value}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {socialOrOtherStats.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between flex-wrap gap-1 text-[11px] font-mono">
                                  <span className="font-bold text-pink-300 uppercase flex items-center gap-1">
                                    <Sparkles className="w-3.5 h-3.5 text-pink-400" />
                                    Statistiche Sociali & Aggiuntive:
                                  </span>
                                  <span className="text-[9px] text-slate-400">Tratti Sociali · A3:B13</span>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                  {socialOrOtherStats.map((st, idx) => {
                                    const meta = getStatVisualMeta(st);
                                    if (st.numericValue !== undefined && st.numericValue >= 0 && st.numericValue <= 12) {
                                      return (
                                        <AttributeDotRow
                                          key={`${st.key}_${idx}`}
                                          label={st.label}
                                          icon={meta.icon}
                                          baseDots={st.numericValue}
                                          maxDots={Math.max(5, st.numericValue)}
                                          colorClass={meta.colorClass}
                                        />
                                      );
                                    }
                                    const Icon = meta.icon;
                                    return (
                                      <div
                                        key={`${st.key}_${idx}`}
                                        className="p-2.5 bg-slate-950/80 rounded-xl border border-slate-800 flex items-center justify-between gap-2 font-mono text-xs"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.colorClass}`} />
                                          <span className="font-bold text-slate-200 truncate uppercase text-[11px]">{st.label}</span>
                                        </div>
                                        <span className={`font-bold text-sm shrink-0 ${meta.colorClass}`}>{st.value}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span className="font-bold text-purple-300 uppercase flex items-center gap-1">
                            <Activity className="w-3.5 h-3.5 text-purple-400" />
                            Statistiche Effettive del Pokémon (Base + Bonus da Rank):
                          </span>
                          <span className="text-[9px] text-amber-300">
                            ● Punti Base · <span className="text-amber-400 font-bold">● Punti Bonus Rank</span>
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          <AttributeDotRow
                            label="Forza (STR)"
                            subLabel={`Base ${pokeroleProfile.baseAttributes.strength} + Rank ${pokeroleProfile.rankBonusAttributes.strength}`}
                            icon={Swords}
                            baseDots={pokeroleProfile.baseAttributes.strength}
                            bonusDots={pokeroleProfile.rankBonusAttributes.strength}
                            showBonus={true}
                            colorClass="text-rose-400"
                          />
                          <AttributeDotRow
                            label="Destrezza (DEX)"
                            subLabel={`Base ${pokeroleProfile.baseAttributes.dexterity} + Rank ${pokeroleProfile.rankBonusAttributes.dexterity}`}
                            icon={Zap}
                            baseDots={pokeroleProfile.baseAttributes.dexterity}
                            bonusDots={pokeroleProfile.rankBonusAttributes.dexterity}
                            showBonus={true}
                            colorClass="text-amber-400"
                          />
                          <AttributeDotRow
                            label="Vitalità (VIT)"
                            subLabel={`Base ${pokeroleProfile.baseAttributes.vitality} + Rank ${pokeroleProfile.rankBonusAttributes.vitality}`}
                            icon={Heart}
                            baseDots={pokeroleProfile.baseAttributes.vitality}
                            bonusDots={pokeroleProfile.rankBonusAttributes.vitality}
                            showBonus={true}
                            colorClass="text-emerald-400"
                          />
                          <AttributeDotRow
                            label="Speciale (SPEC)"
                            subLabel={`Base ${pokeroleProfile.baseAttributes.special} + Rank ${pokeroleProfile.rankBonusAttributes.special}`}
                            icon={Sparkles}
                            baseDots={pokeroleProfile.baseAttributes.special}
                            bonusDots={pokeroleProfile.rankBonusAttributes.special}
                            showBonus={true}
                            colorClass="text-cyan-400"
                          />
                          <AttributeDotRow
                            label="Intuizione (INS)"
                            subLabel={`Base ${pokeroleProfile.baseAttributes.insight} + Rank ${pokeroleProfile.rankBonusAttributes.insight}`}
                            icon={Brain}
                            baseDots={pokeroleProfile.baseAttributes.insight}
                            bonusDots={pokeroleProfile.rankBonusAttributes.insight}
                            showBonus={true}
                            colorClass="text-purple-400"
                          />
                        </div>
                      </div>
                    )}

                    {/* Sheet HP Block (A15:C18): Base & Max HP on DEX Lv.2, Current HP unlocked ONLY with MED module */}
                    {(() => {
                      const hpInfo = masterTarget?.sheetHp;
                      const sheetStatVal = (k: string) =>
                        masterTarget?.sheetStats?.find((s) => s.key === k)?.numericValue;
                      const effVit = sheetStatVal('vitality') ?? pokeroleProfile.finalAttributes.vitality;
                      const effIns = sheetStatVal('insight') ?? pokeroleProfile.finalAttributes.insight;
                      const effDef = sheetStatVal('def') ?? effVit;
                      const effSpDef = sheetStatVal('spDef') ?? effIns;
                      const effWill = sheetStatVal('will') ?? effIns + 2;
                      const effInit = sheetStatVal('initiative') ?? pokeroleProfile.vitals.initiative;

                      const maxHpDisplay = hpInfo?.maxHp || String(pokeroleProfile.vitals.maxHp);
                      const baseHpDisplay = hpInfo?.baseHp || String(pokeroleProfile.rank.hpBaseBonus);
                      const curNum = hpInfo?.currentHp ? parseFloat(hpInfo.currentHp.replace(',', '.')) : NaN;
                      const maxNum = maxHpDisplay ? parseFloat(maxHpDisplay.replace(',', '.')) : NaN;
                      const hpRatio =
                        !Number.isNaN(curNum) && !Number.isNaN(maxNum) && maxNum > 0
                          ? Math.max(0, Math.min(100, Math.round((curNum / maxNum) * 100)))
                          : null;

                      return (
                        <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                          <div className="flex items-center justify-between flex-wrap gap-1.5">
                            <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                              Parametri Vitali & Punti Salute (HP {hpInfo ? '· Foglio DEX A15:C18' : ''}):
                            </span>
                            {hasMedModule ? (
                              <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                                <HeartPulse className="w-3 h-3 text-emerald-400" />
                                SINERGIA DEX + MED ATTIVA
                              </span>
                            ) : (
                              <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800 flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5 text-rose-400" />
                                HP Attuali riservati al modulo MED
                              </span>
                            )}
                          </div>

                          {/* HP Cards: Base, Massimi, Attuali (MED-gated) */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-center">
                            <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-700/80">
                              <span className="text-slate-400 text-[9px] block font-bold uppercase">HP Base</span>
                              <span className="text-slate-100 font-bold text-base">{baseHpDisplay}</span>
                              <span className="text-[8px] text-slate-500 block">Base Specie/Rank</span>
                            </div>

                            <div className="p-2.5 bg-slate-900 rounded-lg border border-emerald-500/30">
                              <span className="text-emerald-400 text-[9px] block font-bold uppercase">HP Massimi</span>
                              <span className="text-emerald-300 font-bold text-base">{maxHpDisplay} PS</span>
                              <span className="text-[8px] text-slate-500 block">Capacità Vitale Totale</span>
                            </div>

                            {hasMedModule ? (
                              <div className="p-2.5 bg-emerald-950/30 rounded-lg border border-emerald-500/40 space-y-1">
                                <span className="text-emerald-300 text-[9px] font-bold uppercase flex items-center justify-center gap-1">
                                  <HeartPulse className="w-3 h-3 text-emerald-400" />
                                  HP Attuali (MED)
                                </span>
                                <span
                                  className={`font-bold text-base block ${
                                    hpRatio !== null && hpRatio <= 25
                                      ? 'text-rose-400'
                                      : hpRatio !== null && hpRatio <= 50
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                  }`}
                                >
                                  {hpInfo?.currentHp ? `${hpInfo.currentHp} PS` : 'N/D sul foglio'}
                                </span>
                                {hpRatio !== null && (
                                  <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                                    <div
                                      className={`h-full transition-all ${
                                        hpRatio <= 25
                                          ? 'bg-rose-500'
                                          : hpRatio <= 50
                                          ? 'bg-amber-400'
                                          : 'bg-emerald-400'
                                      }`}
                                      style={{ width: `${hpRatio}%` }}
                                    />
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="p-2.5 bg-slate-950 rounded-lg border border-rose-500/25 flex flex-col items-center justify-center gap-0.5">
                                <span className="text-rose-300/90 text-[9px] font-bold uppercase flex items-center gap-1">
                                  <Lock className="w-2.5 h-2.5 text-rose-400" />
                                  HP Attuali
                                </span>
                                <span className="text-slate-500 font-bold text-xs tracking-wider">BLOCCATO</span>
                                <span className="text-[8px] text-slate-500 leading-tight">
                                  Installa modulo MED per leggere lo stato vitale
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Combat Defenses & Initiative */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
                            <div className="p-2 bg-slate-900 rounded-lg border border-purple-500/30">
                              <span className="text-purple-400 text-[9px] block font-bold">VOLONTÀ (WILL)</span>
                              <span className="text-purple-300 font-bold text-sm">{effWill} Punti</span>
                              <span className="text-[8px] text-slate-500 block">INS {effIns} + 2</span>
                            </div>
                            <div className="p-2 bg-slate-900 rounded-lg border border-amber-500/30">
                              <span className="text-amber-400 text-[9px] block font-bold">DIFESA FISICA</span>
                              <span className="text-amber-300 font-bold text-sm">{effDef}</span>
                              <span className="text-[8px] text-slate-500 block">Pari a Vitalità</span>
                            </div>
                            <div className="p-2 bg-slate-900 rounded-lg border border-cyan-500/30">
                              <span className="text-cyan-400 text-[9px] block font-bold">DIFESA SPECIALE</span>
                              <span className="text-cyan-300 font-bold text-sm">{effSpDef}</span>
                              <span className="text-[8px] text-slate-500 block">Pari a Intuizione</span>
                            </div>
                            <div className="p-2 bg-slate-900 rounded-lg border border-yellow-500/30">
                              <span className="text-yellow-400 text-[9px] block font-bold">INIZIATIVA</span>
                              <span className="text-yellow-300 font-bold text-sm">{effInit}</span>
                              <span className="text-[8px] text-slate-500 block">DES + Allerta</span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Pokérole Abilities with RPG effects */}
                    <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                      <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block">
                        Abilità Pokérole del Soggetto:
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {pokeroleProfile.abilities.map((ab) => (
                          <div key={ab.name} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-amber-300 text-xs font-mono">{ab.name}</span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-950/80 text-amber-300 border border-amber-500/30">
                                {ab.type}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-300 font-sans leading-relaxed">
                              {ab.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* ============================================================== */}
              {/* SEZIONE 3: LIVELLO 3 - TATTICA INTEGRALE (MOSSE & SKILL) */}
              {/* ============================================================== */}
              <div className="space-y-3 pt-1 border-t border-slate-800">
                <div className="flex items-center justify-between pb-1">
                  <span className="font-mono text-[11px] font-bold text-amber-400 flex items-center gap-1.5 uppercase">
                    <Shield className="w-3.5 h-3.5" />
                    <span>DEX LIVELLO 3 · ARSENALE TATTICO: MOSSE APPRESE & SKILL GDR</span>
                  </span>
                  {activeDexLevel === 3 ? (
                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/40">
                      Sbloccato (Completo)
                    </span>
                  ) : (
                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-950 text-slate-500 border border-slate-800 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Bloccato
                    </span>
                  )}
                </div>

                {activeDexLevel < 3 ? (
                  /* Locked Level 3 Banner */
                  <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="font-mono font-bold text-amber-300 flex items-center gap-1.5">
                        <Lock className="w-4 h-4 text-amber-400" />
                        <span>ARSENALE TATTICO & SKILL NON AUTORIZZATI (DEX LV. {activeDexLevel})</span>
                      </div>
                      <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
                        {playerDexLevel
                          ? `Il tuo modulo DEX è al Livello ${activeDexLevel}: serve il Livello 3 sulla scheda Pokelar per accedere all'elenco completo delle mosse e alle Skill GDR.`
                          : `Seleziona "LIVELLO 3" nel firmware Silph per accedere all'elenco completo delle mosse apprese in base al Rank (${pokeroleProfile.rank.name}) e alle Skill di ruolo con il pool di dadi calcolato per la sessione.`}
                      </p>
                    </div>
                    {!playerDexLevel ? (
                      <button
                        onClick={() => {
                          hasManualLevelRef.current = true;
                          setDexLevel(3);
                          pokelarAudio.playSuccessChirp();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-mono font-bold text-xs shrink-0 cursor-pointer shadow-md"
                      >
                        Sblocca Livello 3
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-950 text-amber-300/80 border border-amber-500/30 font-mono text-[10px] shrink-0">
                        Richiede DEX Lv. 3
                      </span>
                    )}
                  </div>
                ) : (
                  /* Unlocked Level 3 Content */
                  <div className="space-y-3">
                    {/* Moves Learned (Master Sheet G1:L12 preferred, fallback to computed) */}
                    {masterTarget?.sheetMoves && masterTarget.sheetMoves.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between flex-wrap gap-1 text-xs font-mono">
                          <span className="font-bold text-slate-200 uppercase flex items-center gap-1.5">
                            <Swords className="w-3.5 h-3.5 text-rose-400" />
                            <span>Mosse del Pokémon ({masterTarget.sheetMoves.length}):</span>
                          </span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-950/80 text-amber-300 border border-amber-500/30">
                            Foglio Master DEX · G1:L12
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {masterTarget.sheetMoves.map((move, idx) => {
                            const catUp = (move.category || '').toUpperCase();
                            const isPhys = catUp.includes('FIS') || catUp.includes('PHYS');
                            const isSpec = catUp.includes('SPEC');
                            return (
                              <div
                                key={`${move.name}_${idx}`}
                                className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 hover:border-amber-500/40 transition-colors shadow-sm"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <h4 className="font-bold font-mono text-sm text-slate-100">
                                      {move.name}
                                    </h4>
                                    <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                                      {move.type && (
                                        <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-300 border border-slate-700 font-bold">
                                          {move.type}
                                        </span>
                                      )}
                                      {move.category && (
                                        <span
                                          className={`text-[9px] font-mono px-1.5 py-0.2 rounded font-bold ${
                                            isPhys
                                              ? 'bg-orange-950 text-orange-300 border border-orange-500/30'
                                              : isSpec
                                              ? 'bg-blue-950 text-blue-300 border border-blue-500/30'
                                              : 'bg-emerald-950 text-emerald-300 border border-emerald-500/30'
                                          }`}
                                        >
                                          {move.category}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {(move.accuracy || move.damage) && (
                                    <div className="text-right shrink-0">
                                      {move.accuracy && (
                                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-500/40 font-bold block">
                                          Prec: {move.accuracy}
                                        </span>
                                      )}
                                      {move.damage && (
                                        <span className="text-[9px] text-slate-400 font-mono block mt-0.5">
                                          Danno: {move.damage}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {move.effect && (
                                  <p className="text-[11px] text-slate-300 font-sans leading-relaxed pt-1 border-t border-slate-850">
                                    {move.effect}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-bold text-slate-200 uppercase flex items-center gap-1.5">
                            <Swords className="w-3.5 h-3.5 text-rose-400" />
                            <span>Mosse Apprese dal Soggetto ({pokeroleProfile.moves.length} / Max {pokeroleProfile.rank.maxMoves} per Grado {pokeroleProfile.rank.name}):</span>
                          </span>
                          <span className="text-[10px] text-amber-400">Pronto per Combattimento</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {pokeroleProfile.moves.map((move) => (
                            <div 
                              key={move.name}
                              className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 hover:border-amber-500/40 transition-colors shadow-sm"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h4 className="font-bold font-mono text-sm text-slate-100 flex items-center gap-1.5">
                                    <span>{move.italianName}</span>
                                    <span className="text-[10px] text-slate-500 font-sans">({move.name})</span>
                                  </h4>
                                  <div className="flex items-center gap-1.5 pt-0.5">
                                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-300 border border-slate-700 font-bold">
                                      {move.type}
                                    </span>
                                    <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded font-bold ${
                                      move.category === 'Fisico' 
                                        ? 'bg-orange-950 text-orange-300 border border-orange-500/30'
                                        : move.category === 'Speciale'
                                        ? 'bg-blue-950 text-blue-300 border border-blue-500/30'
                                        : 'bg-emerald-950 text-emerald-300 border border-emerald-500/30'
                                    }`}>
                                      {move.category}
                                    </span>
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-500/40 font-bold block">
                                    Pool: {move.pool}
                                  </span>
                                  <span className="text-[9px] text-slate-400 font-mono block mt-0.5">
                                    Danno: {move.damage}
                                  </span>
                                </div>
                              </div>

                              <p className="text-[11px] text-slate-300 font-sans leading-relaxed pt-1 border-t border-slate-850">
                                {move.effect}
                              </p>

                              <div className="text-[9px] font-mono text-slate-500">
                                Bersaglio: <strong className="text-slate-400">{move.target}</strong>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Pokérole RPG Skills Grid (Master Sheet D3:E14 preferred, fallback to computed) */}
                    {masterTarget?.sheetSkills && masterTarget.sheetSkills.length > 0 ? (
                      <div className="space-y-2 pt-2 border-t border-slate-850">
                        <div className="flex items-center justify-between flex-wrap gap-1 text-xs font-mono">
                          <span className="font-bold text-slate-200 uppercase flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Skill del Pokémon ({masterTarget.sheetSkills.length}):</span>
                          </span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/30">
                            Foglio Master DEX · D3:E14
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {masterTarget.sheetSkills.map((sk, idx) => {
                            const mapping = SKILL_PRIMARY_ATTR_MAP[sk.key];
                            const statFromSheet = mapping
                              ? masterTarget.sheetStats?.find((s) => s.key === mapping.attrKey)?.numericValue
                              : undefined;
                            const fallbackAttr =
                              mapping && mapping.attrKey in pokeroleProfile.finalAttributes
                                ? (pokeroleProfile.finalAttributes as any)[mapping.attrKey]
                                : undefined;
                            const attrVal = statFromSheet ?? fallbackAttr;
                            const totalPool =
                              attrVal !== undefined && sk.numericValue !== undefined
                                ? attrVal + sk.numericValue
                                : null;

                            return (
                              <div
                                key={`${sk.key}_${idx}`}
                                className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between gap-1 shadow-inner"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-mono font-bold text-xs text-slate-200 truncate">
                                    {sk.label}
                                  </span>
                                  <span className="text-[11px] font-mono font-bold px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 shrink-0">
                                    {sk.value}
                                  </span>
                                </div>
                                {totalPool !== null && mapping && (
                                  <span className="text-[9px] font-mono text-slate-400 block truncate">
                                    Pool: {mapping.shortLabel} ({attrVal}) + {sk.numericValue} = {totalPool} D6
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-2 border-t border-slate-850">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-bold text-slate-200 uppercase flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Skill & Abilità di Ruolo Pokérole (Pool Dadi Calcolati):</span>
                          </span>
                          <span className="text-[10px] text-slate-400">Attributo + Punti Abilità</span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {pokeroleProfile.skills.map((sk) => (
                            <div 
                              key={sk.key}
                              className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between gap-1 shadow-inner"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-bold text-xs text-slate-200">{sk.italianName}</span>
                                <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                                  {sk.dicePool} D6
                                </span>
                              </div>
                              <span className="text-[9px] font-mono text-slate-400 block truncate">
                                {sk.poolFormula}
                              </span>
                              <p className="text-[9px] text-slate-500 font-sans leading-tight mt-0.5">
                                {sk.description}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="p-2 rounded-lg bg-amber-950/30 border border-amber-500/20 text-[10px] text-amber-300/80 font-mono flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>
                        Autorizzazione Massima Silph Co. concessa: tutti i dati tattici, mosse del grado {pokeroleProfile.rank.name} e pool di dadi sono operativi per la sessione di gioco.
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: POKÉDEX NAZIONALE COMPLETO (1025 POKEMON) */}
      {activeTab === 'pokedex' && (
        <div className="space-y-3">
          {/* Top Bar: Sheet connection status & progress */}
          <div className="p-2.5 bg-slate-900/90 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-200">Pokédex Nazionale</span>
              {isDriveConnected ? (
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  MariaDB collegato
                </span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-950 text-slate-400 border border-slate-800">
                  Catalogo MariaDB
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px] flex-wrap">
              {/* Aggiorna dati dal Foglio Google al Pokélar button */}
              {(spreadsheetId || isDriveConnected) && (
                <button
                  disabled={isPullingSheet}
                  onClick={async () => {
                    pokelarAudio.playClick();
                    setIsPullingSheet(true);
                    try {
                      if (onSyncPokedexFromSheet) {
                        await onSyncPokedexFromSheet();
                      }
                    } catch (e) {
                      console.warn('Error pulling pokedex:', e);
                    } finally {
                      setIsPullingSheet(false);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1.5 transition-all cursor-pointer ${
                    isPullingSheet
                      ? 'bg-cyan-900/50 text-cyan-300 border-cyan-500/40 animate-pulse'
                      : 'bg-cyan-950/80 hover:bg-cyan-900 text-cyan-300 border-cyan-500/40 hover:border-cyan-400 shadow-sm'
                  }`}
                  title="Aggiorna il Pokédex da MariaDB"
                >
                  <RefreshCw className={`w-3 h-3 ${isPullingSheet ? 'animate-spin text-cyan-300' : 'text-cyan-400'}`} />
                  <span>{isPullingSheet ? 'Caricamento...' : 'Aggiorna Pokédex'}</span>
                </button>
              )}

              <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                Visti: {seenCount}/{totalEntries}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                Catturati: {caughtCount}/{totalEntries}
              </span>
            </div>
          </div>

          {/* Generation Filter Bar (9 Generations) */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[11px] font-mono">
            <button
              onClick={() => {
                setSelectedGen('all');
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                selectedGen === 'all'
                  ? 'bg-rose-600 text-white font-bold'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              Tutte ({totalEntries})
            </button>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((genNum) => (
              <button
                key={genNum}
                onClick={() => {
                  setSelectedGen(genNum);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  selectedGen === genNum
                    ? 'bg-rose-600 text-white font-bold'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {GEN_NAMES[genNum]}
              </button>
            ))}
          </div>

          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row items-center gap-2">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Cerca per nome o numero (#025, Lucario, Char...)"
                className="w-full pl-9 pr-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-100 placeholder:text-slate-600 font-mono focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center gap-1 w-full sm:w-auto text-[11px] font-mono">
              {(['all', 'seen', 'caught', 'unseen'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => {
                    setStatusFilter(mode);
                    setPage(1);
                  }}
                  className={`flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                    statusFilter === mode
                      ? 'bg-slate-800 text-rose-300 border-rose-500/40 font-bold'
                      : 'bg-slate-950 text-slate-400 border-slate-850 hover:text-slate-200'
                  }`}
                >
                  {mode === 'all' && 'Tutti'}
                  {mode === 'seen' && `Visti (${seenCount})`}
                  {mode === 'caught' && `Catturati (${caughtCount})`}
                  {mode === 'unseen' && 'Non Visti'}
                </button>
              ))}
            </div>
          </div>

          {pokedexMessage && <p role={pokedexMessage.error ? 'alert' : 'status'}
            className={pokedexMessage.error ? 'text-sm text-rose-300' : 'text-sm text-emerald-300'}>{pokedexMessage.text}</p>}

          {/* Results Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[500px] overflow-y-auto p-1">
            {paginatedEntries.map((p) => (
              <div
                key={p.speciesId ?? p.dexNumber}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                  p.caught
                    ? 'bg-emerald-950/30 border-emerald-500/40'
                    : p.seen
                    ? 'bg-cyan-950/20 border-cyan-500/30'
                    : 'bg-slate-950/60 border-slate-850 opacity-75'
                }`}
              >
                <div 
                  className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0"
                  onClick={() => handleInspectPokedexEntry(p.name, p.dexNumber, p.speciesId)}
                >
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">
                    {p.dexNumber}
                  </span>
                  <div className="truncate">
                    <span className="text-xs font-bold text-slate-100 truncate block hover:text-rose-400">
                      {p.name}
                    </span>
                    <span className="text-[9px] text-slate-500 font-mono block">
                      {p.gen ? `Gen ${p.gen}` : ''}
                    </span>
                  </div>
                </div>

                {/* Seen and Caught check buttons */}
                <div className="flex items-center gap-1 shrink-0">
                  {onUpdatePokedex && <>
                    <button type="button" disabled={savingEntry || p.caught} aria-pressed={p.seen}
                      aria-label={p.seen ? `Rimuovi visto per ${p.name}` : `Segna ${p.name} come visto`}
                      title={p.caught ? 'Il Pokémon catturato risulta anche visto' : 'Visto'}
                      className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 text-xs disabled:opacity-60 ${p.seen ? 'border-cyan-500/40 bg-cyan-950 text-cyan-300' : 'border-slate-700 bg-slate-900 text-slate-200'}`}
                      onClick={() => void saveEntry(p, 'seen')}>
                      <Eye size={14} /> Visto
                    </button>
                    <button type="button" disabled={savingEntry} aria-pressed={p.caught}
                      aria-label={p.caught ? `Rimuovi catturato per ${p.name}` : `Segna ${p.name} come catturato`}
                      className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 text-xs disabled:opacity-60 ${p.caught ? 'border-emerald-500/40 bg-emerald-950 text-emerald-300' : 'border-slate-700 bg-slate-900 text-slate-200'}`}
                      onClick={() => void saveEntry(p, 'caught')}>
                      <Check size={14} /> Catturato
                    </button>
                  </>}

                  <button
                    onClick={() => handleInspectPokedexEntry(p.name, p.dexNumber, p.speciesId)}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-rose-400 border border-slate-800 cursor-pointer"
                    title="Visualizza dettagli e verso online da MariaDB"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Load More & Show All Buttons */}
          {filteredPokedex.length > paginatedEntries.length && (
            <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
              <button
                onClick={() => setPage((prev) => prev + 1)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-750 text-xs font-mono rounded-xl cursor-pointer transition-colors"
              >
                Carica altri ({Math.min(PAGE_SIZE, filteredPokedex.length - paginatedEntries.length)} rimanenti)
              </button>
              <button
                onClick={() => setPage(Math.ceil(filteredPokedex.length / PAGE_SIZE))}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 text-xs font-mono rounded-xl cursor-pointer transition-colors"
              >
                Mostra Tutti ({filteredPokedex.length})
              </button>
            </div>
          )}
        </div>
      )}

      {/* INSPECT POKEMON MODAL (POKEAPI ONLINE DETAILS) */}
      {inspectPokemon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="relative w-full max-w-md bg-slate-900 border border-rose-500/40 rounded-2xl p-4 shadow-[0_0_35px_rgba(244,63,94,0.3)] space-y-3 text-left">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-rose-950 text-rose-400 border border-rose-500/30">
                  {inspectPokemon.dexNumber}
                </span>
                <h3 className="font-display font-bold text-base text-slate-100">
                  {inspectPokemon.italianName || inspectPokemon.name}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                {inspectPokemon.cryAudioUrl && (
                  <button
                    onClick={() => playPokemonCry(inspectPokemon.cryAudioUrl)}
                    className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-rose-400 hover:bg-rose-950/50 cursor-pointer"
                    title="Ascolta verso"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  onClick={() => setInspectPokemon(null)}
                  className="p-1 text-slate-400 hover:text-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Artwork & Types */}
            <div className="flex items-center gap-3">
              {inspectPokemon.artworkUrl && (
                <div className="w-20 h-20 rounded-xl bg-slate-950 border border-slate-800 p-1 flex items-center justify-center shrink-0">
                  <img src={inspectPokemon.artworkUrl} alt={inspectPokemon.name} className="w-full h-full object-contain" />
                </div>
              )}
              <div className="space-y-1">
                <div className="text-xs text-slate-400 italic">{inspectPokemon.category}</div>
                <div className="flex flex-wrap gap-1">
                  {inspectPokemon.types.map((t) => (
                    <span key={t} className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 text-rose-300 border border-rose-500/30 font-bold">
                      {t}
                    </span>
                  ))}
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  Altezza: {inspectPokemon.height} · Peso: {inspectPokemon.weight}
                </div>
              </div>
            </div>

            {/* Flavor text */}
            {inspectPokemon.flavorText && (
              <div className="p-2.5 bg-slate-950/80 rounded-xl border border-slate-850 text-xs text-slate-300 font-sans leading-relaxed">
                "{inspectPokemon.flavorText}"
              </div>
            )}

            {/* Pokérole Base Attributes */}
            {inspectedProfile && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-mono text-cyan-400 font-bold uppercase tracking-wider block">
                  Statistiche Base Pokérole GDR:
                </span>
                <div className="grid grid-cols-5 gap-1 text-center font-mono text-[10px]">
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">FOR (STR)</span>
                    <span className="text-rose-400 font-bold text-xs">{inspectedProfile.baseAttributes.strength}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">DES (DEX)</span>
                    <span className="text-amber-400 font-bold text-xs">{inspectedProfile.baseAttributes.dexterity}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">VIT (VIT)</span>
                    <span className="text-emerald-400 font-bold text-xs">{inspectedProfile.baseAttributes.vitality}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">SPEC (SPC)</span>
                    <span className="text-cyan-400 font-bold text-xs">{inspectedProfile.baseAttributes.special}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">INT (INS)</span>
                    <span className="text-purple-400 font-bold text-xs">{inspectedProfile.baseAttributes.insight}</span>
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={() => setInspectPokemon(null)}
              className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Chiudi Scheda
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function LinkedDexPokemon({ member, level, context, status, encyclopedias }: {
  member: NonNullable<MasterDexTarget['pokemon']>;
  level: number;
  context?: string;
  status?: string;
  encyclopedias?: NonNullable<Awaited<ReturnType<typeof fetchMasterBootstrapFromCloudDb>>>['encyclopedias'];
}) {
  const propertyNotes = new Map([
    ...Object.entries(POKEROLE_MOVE_PROPERTY_GLOSSARY),
    ...(encyclopedias?.movePropertyNotes ?? []).map((entry): [string, string] => [entry.label, entry.comment]),
  ].map(([label, meaning]) => [normalizeMoveProperty(label), meaning]));
  const socialStats = {
    Grinta: member.socialStats?.tough ?? member.stats?.tou,
    Classe: member.socialStats?.cool ?? member.stats?.coo,
    Bellezza: member.socialStats?.beauty ?? member.stats?.bea,
    Grazia: member.socialStats?.cute ?? member.stats?.cut,
    Acume: member.socialStats?.clever ?? member.stats?.cle,
  };
  const stats: Record<string, string> = { str: 'Forza', dex: 'Destrezza', vit: 'Vitalità',
    spe: 'Speciale', ins: 'Intuito', acc: 'Precisione', def: 'Difesa', spDef: 'Difesa speciale' };
  return <article className="space-y-4 rounded-2xl border border-rose-500/40 bg-slate-900 p-4 text-slate-100">
    <header className="flex gap-3">
      {member.spriteUrl && <img className="h-20 w-20 object-contain" src={member.spriteUrl} alt={member.species || member.name} />}
      <div>
        <h3 className="text-lg font-semibold">{member.name}</h3>
        {member.nickname && member.nickname !== member.name && <p>{member.nickname}</p>}
        <p className="text-sm text-slate-300">{[member.dexNumber, member.species, member.formName, member.types].filter(Boolean).join(' · ')}</p>
        <p className="text-sm text-rose-200">{[member.rank, member.nature, member.statusCondition].filter(Boolean).join(' · ')}</p>
      </div>
    </header>
    {member.notes && <p className="whitespace-pre-wrap text-sm">{member.notes}</p>}
    {context && <p className="whitespace-pre-wrap rounded bg-slate-950 p-2 text-sm">{context}</p>}
    {status && <p className="text-sm text-slate-300">{status}</p>}
    {level >= 2 && <section className="space-y-2">
      <h4 className="font-semibold">Statistiche individuali</h4>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        <div><dt>PS</dt><dd>{member.hpCurrent} / {member.hpMax}</dd></div>
        {member.willCurrent != null && <div><dt>Volontà</dt><dd>{member.willCurrent} / {member.willMax ?? '—'}</dd></div>}
        {member.trainingPoints != null && <div><dt>Training Points</dt><dd>{member.trainingPoints}</dd></div>}
        {Object.entries(member.stats ?? {}).filter(([key]) => !['tou', 'coo', 'bea', 'cut', 'cle'].includes(key)).map(([key, value]) => value != null && <div key={key}><dt>{stats[key] ?? key}</dt><dd>{String(value)}</dd></div>)}
      </dl>
      {Object.values(socialStats).some((value) => value != null) && <div>
        <h4 className="font-semibold">Statistiche sociali</h4>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          {Object.entries(socialStats).map(([key, value]) => value != null && <div key={key}>
            <dt>{key}</dt><dd>{value}</dd>
          </div>)}
        </dl>
      </div>}
      {Object.keys(member.attrLimits ?? {}).length > 0 && <div>
        <h4 className="font-semibold">Limiti attributi</h4>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          {Object.entries(member.attrLimits ?? {}).map(([key, value]) => value != null && <div key={key}>
            <dt>{stats[key.replace(/Max$/, '')] ?? key}</dt><dd>{value}</dd>
          </div>)}
        </dl>
      </div>}
      {Boolean(member.abilities?.length) && <div><h4 className="font-semibold">Abilità</h4>
        {member.abilities?.map((ability, index) => <p key={ability.id ?? index} className="text-sm">
          <strong>{ability.name}</strong>{ability.isActive === false ? ' (inattiva)' : ''}{ability.description ? ` · ${ability.description}` : ''}
        </p>)}
      </div>}
    </section>}
    {level >= 3 && <section className="space-y-2 text-sm">
      <div><h4 className="font-semibold">Skill</h4>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {pokemonSkillGroups.flatMap((group) => group.keys).map((key) => <div key={key}>
            <dt>{skillLabel(key)}</dt><dd>{skillValue({ ...member.skills }, key)}</dd>
          </div>)}
        </dl>
      </div>
      {Boolean(member.moves?.length) && <div><h4 className="font-semibold">Mosse</h4>
        {member.moves?.map((move, index) => {
          const catalogMove = findMatchingMoveInEncyclopedia(move.name, encyclopedias?.moves ?? []);
          return <div key={move.id ?? index} className="border-b border-slate-700 py-1">
            <strong>{move.name}</strong>
            <p>{[move.type, move.category, move.accuracyFormula, move.damageFormula].filter(Boolean).join(' · ')}</p>
            {move.effects && <p>{move.effects}</p>}
            {splitMoveProperties(catalogMove?.properties).map((property) => <details key={property} className="inline-block align-top">
              <summary className="mr-1 cursor-pointer rounded border border-amber-500/40 px-1.5 text-xs text-amber-200"
                title={movePropertyMeaning(property, propertyNotes)}>{property}</summary>
              <p className="max-w-sm p-1 text-xs">{movePropertyMeaning(property, propertyNotes)}</p>
            </details>)}
          </div>;
        })}
      </div>}
      {member.evolutionLine && <p className="whitespace-pre-wrap">{member.evolutionLine}</p>}
      {member.learnsetSummary && <details><summary className="cursor-pointer">Mosse apprendibili</summary>
        <p className="whitespace-pre-wrap">{member.learnsetSummary}</p>
      </details>}
    </section>}
  </article>;
}

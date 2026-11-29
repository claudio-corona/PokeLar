import { DerivedStatsPanel } from '../ProgressionPanel';
import { silphSurface } from '../silphTheme';
import { pokemonSkillGroups, skillLabel, skillValue } from '../../data/pokeroleSkills';
import { findMatchingMoveInEncyclopedia, movePropertyMeaning, normalizeMoveProperty, POKEROLE_MOVE_PROPERTY_GLOSSARY, splitMoveProperties } from '../../data/encyclopediaData';
import { useState, useEffect } from 'react';
import type { DexScanInput, PokedexEntry, PokemonSpeciesEntry } from '../../types/pokelar';
import { fetchMasterBootstrapFromCloudDb, logDexScanInDb } from '../../services/cloudDbClient';
import {
  fetchMasterDexTarget,
  MasterDexTarget
} from '../../services/masterCatalog';

import { findPokemonNature, readPokeroleBaseAttributes } from '../../services/pokeroleEngine';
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
  Brain,
  Shield,
  Dna,
  Lock,
  ArrowLeft,
  Star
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
  flavorText: string;
  artworkUrl: string;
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

function speciesArtwork(species?: PokemonSpeciesEntry): string | undefined {
  if (species?.pokeapiPokemonId && !species.isCustom) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${species.pokeapiPokemonId}.png`;
  }
  return species?.spriteUrl || undefined;
}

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
  const [scan, setScan] = useState<{ species?: PokemonSpeciesEntry; target?: MasterDexTarget }>();
  const [isScanning, setIsScanning] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPullingSheet, setIsPullingSheet] = useState(false);
  const [manualLookup, setManualLookup] = useState('');
  const [audioCryPlaying, setAudioCryPlaying] = useState(false);

  const activeDexLevel = masterTarget?.authorizedDexLevel ?? Math.min(3, Math.max(1, playerDexLevel || 1));

  // Pokédex browser state
  const [selectedGen, setSelectedGen] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'seen' | 'caught' | 'unseen'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = selectedGen !== 'all' ? 200 : 160;

  // Selected Pokemon modal preview in Pokedex tab
  const [inspectPokemon, setInspectPokemon] = useState<PokemonOnlineDetails | null>(null);
  const [isLoadingInspect, setIsLoadingInspect] = useState(false);

  // Refresh the encounter and its authorization from MariaDB
  const loadMasterDexTarget = async (silent: boolean = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const target = await fetchMasterDexTarget();
      setMasterTarget(target);
      setScan((current) => current?.target && (!target || target.lastUpdated !== current.target.lastUpdated ||
        target.authorizedDexLevel !== current.target.authorizedDexLevel) ? undefined : current);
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
    category: row.categoryIt ?? '', types: row.types,
    height: row.heightM == null ? '—' : `${row.heightM} m`, weight: row.weightKg == null ? '—' : `${row.weightKg} kg`,
    flavorText: row.pokedexDescriptionIt ?? '', artworkUrl: speciesArtwork(row) ?? '', cryAudioUrl: row.cryAudioUrl ?? undefined, source: 'cloudways_db'
  });

  const handleIdentifyPokemon = async () => {
    pokelarAudio.playScanningBeep();
    setIsScanning(true);
    setLookupError('');
    setScan(undefined);
    try {
      const currentTarget = await fetchMasterDexTarget();
      setMasterTarget(currentTarget);
      const query = manualLookup.trim();
      const target = query ? undefined : currentTarget ?? undefined;
      if (!target && !query) throw new Error('Il Master deve selezionare un bersaglio, oppure cerca una specie.');
      const species = target?.speciesProfile ?? (query || !target?.pokemon
        ? await lookupSpecies(query || target?.pokemonName || target?.dexNumber || '', target?.dexNumber)
        : undefined);
      if (target?.speciesProfile) setCatalog(await fetchMasterBootstrapFromCloudDb());
      const pokemonName = target?.pokemonName || species?.catalogName || species?.name;
      if (!pokemonName) throw new Error('Specie assente nel catalogo MariaDB.');
      setScan({ species, target });
      await (onRecordDexScan ?? logDexScanInDb)({
        pokemonName, dexNumber: species?.dexNumber ?? target?.dexNumber,
        speciesId: species?.id ?? target?.speciesId ?? undefined,
        dexLevelUsed: target?.authorizedDexLevel ?? activeDexLevel,
      });
      pokelarAudio.playSuccessChirp(true);
    } catch (error) {
      setLookupError(error instanceof Error ? error.message : String(error));
      pokelarAudio.playFailBeep();
    } finally {
      setIsScanning(false);
    }
  };

  const inspectedBase = readPokeroleBaseAttributes(inspectSpecies);

  const playPokemonCry = (url?: string) => {
    if (!url) return;
    try {
      setAudioCryPlaying(true);
      const audio = new Audio(url);
      audio.volume = 0.65;
      void audio.play().catch(() => setAudioCryPlaying(false));
      audio.onerror = () => setAudioCryPlaying(false);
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
            title="Ricarica il bersaglio DEX"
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
                  title="Aggiorna la lettura del bersaglio da MariaDB senza ricaricare la pagina"
                >
                  <RefreshCw className={`w-3 h-3 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{isRefreshing ? 'Lettura...' : 'Aggiorna Dati'}</span>
                </button>

                {onOpenMasterConfig && (
                  <button
                    onClick={onOpenMasterConfig}
                    className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] cursor-pointer"
                    title="Configura il bersaglio DEX"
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
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-500/30 bg-blue-950/30 p-3">
              <span className="flex items-center gap-2 font-mono text-sm font-bold text-blue-300"><Shield size={16} /> DEX Livello {activeDexLevel}</span>
              <label className="min-w-40 flex-1">
                <span className="sr-only">Cerca una specie da scansionare</span>
                <input className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm" value={manualLookup}
                  onChange={(event) => setManualLookup(event.target.value)} placeholder="Cerca una specie per nome o numero" />
              </label>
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
                    ? 'SCANSIONE IN CORSO…'
                    : 'IDENTIFICA POKÉMON DAVANTI A TE'}
                </span>
              </button>
              <p className="text-[10px] text-center text-slate-400 font-mono mt-1">
                Identificazione immediata senza tiro dadi · Dati della specie o della scheda Pokémon
              </p>
            </div>
          </div>

          {scan && <DexScanCard species={scan.species} target={scan.target} level={activeDexLevel}
            encyclopedias={catalog?.encyclopedias} audioPlaying={audioCryPlaying} onPlayCry={playPokemonCry} />}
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
                  <img src={inspectPokemon.artworkUrl} alt={inspectPokemon.name}
                    onError={(event) => { if (!event.currentTarget.src.endsWith('/Silph.png')) event.currentTarget.src = '/Silph.png'; }} className="w-full h-full object-contain" />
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
                {inspectSpecies?.pokedexDescriptionSource && <p className="mt-1 text-slate-400">{inspectSpecies.pokedexDescriptionSource}</p>}
              </div>
            )}

            {/* Pokérole Base Attributes */}
            {Object.keys(inspectedBase).length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-mono text-cyan-400 font-bold uppercase tracking-wider block">
                  Statistiche Base Pokérole GDR:
                </span>
                <div className="grid grid-cols-5 gap-1 text-center font-mono text-[10px]">
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">FOR (STR)</span>
                    <span className="text-rose-400 font-bold text-xs">{inspectedBase.strength ?? '—'}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">DES (DEX)</span>
                    <span className="text-amber-400 font-bold text-xs">{inspectedBase.dexterity ?? '—'}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">VIT (VIT)</span>
                    <span className="text-emerald-400 font-bold text-xs">{inspectedBase.vitality ?? '—'}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">SPEC (SPC)</span>
                    <span className="text-cyan-400 font-bold text-xs">{inspectedBase.special ?? '—'}</span>
                  </div>
                  <div className="p-1 bg-slate-950 rounded border border-slate-800">
                    <span className="text-slate-500 block text-[8px]">INT (INS)</span>
                    <span className="text-purple-400 font-bold text-xs">{inspectedBase.insight ?? '—'}</span>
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

const dexAttributes = [
  { key: 'str', base: 'strength', label: 'Forza (STR)', hint: 'Attacchi fisici', icon: Swords, color: 'text-rose-400' },
  { key: 'dex', base: 'dexterity', label: 'Destrezza (DEX)', hint: 'Velocità e riflessi', icon: Zap, color: 'text-amber-400' },
  { key: 'vit', base: 'vitality', label: 'Vitalità (VIT)', hint: 'Robustezza e PS', icon: Heart, color: 'text-emerald-400' },
  { key: 'spe', base: 'special', label: 'Speciale (SPEC)', hint: 'Potere elementale', icon: Sparkles, color: 'text-cyan-400' },
  { key: 'ins', base: 'insight', label: 'Intuizione (INS)', hint: 'Mente e allerta', icon: Brain, color: 'text-purple-400' },
] as const;

function DexScanCard({ species, target, level, encyclopedias, audioPlaying, onPlayCry }: {
  species?: PokemonSpeciesEntry;
  target?: MasterDexTarget;
  level: number;
  encyclopedias?: NonNullable<Awaited<ReturnType<typeof fetchMasterBootstrapFromCloudDb>>>['encyclopedias'];
  audioPlaying: boolean;
  onPlayCry: (url: string) => void;
}) {
  const member = target?.pokemon;
  const base = readPokeroleBaseAttributes(species);
  const name = member?.name || target?.pokemonName || species?.catalogName || species?.name;
  const natureName = member?.nature || target?.nature;
  const nature = findPokemonNature(natureName, encyclopedias?.natures);
  const sprite = member?.spriteUrl && member.spriteUrl !== species?.spriteUrl ? member.spriteUrl : speciesArtwork(species);
  const fallbackSprite = species?.spriteUrl || (species?.pokeapiPokemonId
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${species.pokeapiPokemonId}.png`
    : '/Silph.png');
  const types = member?.types ? member.types.split(/\s*[|/,]\s*/).filter(Boolean) : species?.types ?? [];
  const rank = member?.rank || target?.rank;
  const hp = member?.hpMax ?? target?.sheetHp?.maxHp;
  const additionalStats = [
    ['Precisione', member?.stats?.acc], ['Difesa', member?.stats?.def], ['Difesa speciale', member?.stats?.spDef],
    ['Grinta', member?.socialStats?.tough ?? member?.stats?.tou], ['Classe', member?.socialStats?.cool ?? member?.stats?.coo],
    ['Bellezza', member?.socialStats?.beauty ?? member?.stats?.bea], ['Grazia', member?.socialStats?.cute ?? member?.stats?.cut],
    ['Acume', member?.socialStats?.clever ?? member?.stats?.cle],
  ] as const;
  const abilities = member?.abilities?.filter((ability) => ability.isActive !== false) ?? [];
  const learned = member ? (member.moves ?? []).filter((move) => move.isLearned !== false) : target?.sheetMoves ?? [];
  const propertyNotes = new Map([
    ...Object.entries(POKEROLE_MOVE_PROPERTY_GLOSSARY),
    ...(encyclopedias?.movePropertyNotes ?? []).map((entry): [string, string] => [entry.label, entry.comment]),
  ].map(([label, meaning]) => [normalizeMoveProperty(label), meaning]));

  return <article className={`${silphSurface} space-y-4 p-4 sm:space-y-5 sm:p-6`}>
    <header className="flex flex-wrap items-center gap-4 border-b border-slate-800 pb-4">
      {sprite && <img src={sprite} alt={name} onError={(event) => {
        const image = event.currentTarget;
        if (image.src.endsWith('/Silph.png')) return;
        image.src = image.src.endsWith(fallbackSprite) ? '/Silph.png' : fallbackSprite;
      }} className="size-20 rounded-2xl border border-slate-800 bg-slate-950 object-contain p-2 sm:size-28" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-rose-500/40 bg-rose-950 px-2 py-1 font-mono text-sm font-bold text-rose-300">{species?.dexNumber || target?.dexNumber}</span>
          <h3 className="font-display text-xl font-bold text-slate-100 sm:text-2xl">{name}</h3>
          {species?.cryAudioUrl && <button type="button" aria-label="Ascolta il verso" aria-pressed={audioPlaying} onClick={() => onPlayCry(species.cryAudioUrl!)}
            className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:border-rose-500/50"><Volume2 size={18} /></button>}
        </div>
        <p className="mt-1 italic text-slate-400">{species?.categoryIt || species?.formName}</p>
      </div>
      <div className="flex flex-wrap gap-2">{types.map((type) =>
        <span key={type} className="rounded-lg border border-rose-500/40 bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold text-rose-300">{type}</span>)}</div>
    </header>

    {target?.contextNotes && <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-4">
      <h4 className="flex items-center gap-2 font-mono text-sm font-bold text-rose-400"><Info size={16} /> CONTESTO INCONTRO SUL CAMPO (MASTER)</h4>
      <p className="mt-2 whitespace-pre-wrap italic text-rose-200">{target.contextNotes}</p>
    </div>}

    <DexSection number={1} level={level} title="Dati biologici e natura della specie">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-sm font-bold">
            <span className="uppercase text-slate-400">Natura del soggetto</span>
            <span className="rounded border border-blue-500/40 bg-blue-950 px-2 py-1 text-blue-300">{nature ? `${nature.name} (${nature.nameEn})` : natureName || 'Non impostata'}</span>
          </div>
          {nature && <><p className="mt-2 italic text-amber-200">{nature.temperament}</p><p className="mt-1 text-sm text-slate-400">{nature.description}</p></>}
        </div>
        <dl className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-2 font-mono">
          <div className="py-2"><dt className="text-xs uppercase text-slate-400">Altezza media</dt><dd className="font-bold">{species?.heightM != null ? `${species.heightM} m` : '—'}</dd></div>
          <div className="py-2"><dt className="text-xs uppercase text-slate-400">Peso medio</dt><dd className="font-bold">{species?.weightKg != null ? `${species.weightKg} kg` : '—'}</dd></div>
        </dl>
      </div>
      <div className="rounded-2xl border border-slate-700 bg-slate-950/80 p-4 text-slate-300">
        <span className="mr-2 font-mono text-xs font-bold uppercase text-slate-400">Testo Pokédex ufficiale</span>
        {species?.pokedexDescriptionIt || 'Descrizione italiana non disponibile.'}
        {species?.pokedexDescriptionSource && <p className="mt-2 font-mono text-xs text-slate-400">{species.pokedexDescriptionSource}</p>}
      </div>
      <div className="space-y-2">
        <h4 className="flex items-center gap-2 font-mono text-sm font-bold uppercase text-blue-300"><Dna size={16} /> Statistiche base della specie (Pokérole)</h4>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-5">{dexAttributes.map(({ key, base: attribute, label, hint, icon, color }) => {
          const value = base[attribute];
          return value == null ? <p key={key} className="rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-sm">{label} · —</p> :
            <AttributeDotRow key={key} label={label} subLabel={hint} icon={icon} baseDots={Number(value)} colorClass={color} />;
        })}</div>
      </div>
    </DexSection>

    <DexSection number={2} level={level} title="Biometria individuale, rank e vitali">
      {level >= 2 && <>
        {member?.derived && <DerivedStatsPanel stats={Object.fromEntries(Object.entries(member.derived).filter(([key]) => !['evasion','physicalClash','specialClash','initiative','moveLimit','skillBonus'].includes(key)))} />}
        <p className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-3 font-mono">Rank <strong className="text-purple-300">{rank ?? '—'}</strong>{member?.derived?.maxHp == null && <span className="ml-4">PS massimi <strong>{hp ?? '—'}</strong></span>}</p>
        {member?.stats && <div className="grid grid-cols-2 gap-2 xl:grid-cols-5">{dexAttributes.flatMap(({ key, label, icon, color }) => {
          const value = member.stats?.[key];
          return value == null ? [] : <AttributeDotRow key={key} label={label} icon={icon} baseDots={value} colorClass={color} />;
        })}</div>}
        {additionalStats.some(([, value]) => value != null) && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {additionalStats.map(([label, value]) => value == null ? null :
            <div key={label} className="flex justify-between rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm"><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        {!member && Boolean(target?.sheetStats?.length) && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{target?.sheetStats?.map((stat) =>
          <div key={stat.key} className="rounded-xl border border-slate-800 bg-slate-950 p-3"><dt>{stat.label}</dt><dd className="font-mono text-purple-200">{stat.value}</dd></div>)}</dl>}
        <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm">
          <h4 className="font-mono font-bold text-purple-200">Abilità individuali</h4>
          {abilities.length ? abilities.map((ability, i) => <p key={ability.id ?? i}><strong>{ability.name}</strong>{ability.description && ` · ${ability.description}`}</p>) : <p className="text-slate-400">Nessuna abilità individuale registrata.</p>}
        </div>
      </>}
    </DexSection>

    <DexSection number={3} level={level} title="Arsenale tattico · mosse apprese e skill GDR">
      {level >= 3 && <>
        <div className="space-y-2">
          <h4 className="font-mono font-bold text-amber-200">Mosse apprese</h4>
          {!learned.length && <p className="text-sm text-slate-400">Nessuna mossa appresa registrata.</p>}
          {learned.map((move, index) => {
            const details = findMatchingMoveInEncyclopedia(move.name, encyclopedias?.moves ?? []);
            const accuracy = 'accuracyFormula' in move ? move.accuracyFormula : 'accuracy' in move ? move.accuracy : undefined;
            const damage = 'damageFormula' in move ? move.damageFormula : 'damage' in move ? move.damage : undefined;
            const effect = 'effects' in move ? move.effects : 'effect' in move ? move.effect : undefined;
            return <div key={index} className="space-y-1 rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm">
              <p><strong>{move.name}</strong> <span className="text-slate-400">{[move.type, move.category].filter(Boolean).join(' · ')}</span></p>
              <p className="font-mono text-xs text-amber-200">Precisione {accuracy || details?.accuracyFormula || '—'} · Danno {damage || details?.damageFormula || '—'}</p>
              {(effect || details?.effect) && <p className="text-slate-300">{effect || details?.effect}</p>}
              {splitMoveProperties(details?.properties).map((prop) => <details key={prop} className="inline-block align-top">
                <summary className="mr-1 cursor-pointer rounded border border-amber-500/40 px-1.5 text-xs text-amber-200"
                  title={movePropertyMeaning(prop, propertyNotes)}>{prop}</summary>
                <p className="p-1 text-xs">{movePropertyMeaning(prop, propertyNotes)}</p>
              </details>)}
            </div>;
          })}
        </div>
        {member?.derived && <DerivedStatsPanel stats={{ evasion:member.derived.evasion, physicalClash:member.derived.physicalClash,
          specialClash:member.derived.specialClash, initiative:member.derived.initiative }} />}
        <h4 className="font-mono font-bold text-amber-200">Skill individuali</h4>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {member ? pokemonSkillGroups.flatMap((group) => group.keys).map((key) => <div key={key} className="flex justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm">
            <dt>{skillLabel(key)}</dt><dd>{skillValue({ ...member.skills }, key)}</dd>
          </div>) : target?.sheetSkills?.map((skill) => <div key={skill.key} className="flex justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm"><dt>{skill.label}</dt><dd>{skill.value}</dd></div>)}
        </dl>
      </>}
    </DexSection>
  </article>;
}

function DexSection({ number, level, title, children }: { number: 1 | 2 | 3; level: number; title: string; children: React.ReactNode }) {
  const palette = [
    'text-blue-400 border-blue-500/30 bg-blue-950/30',
    'text-purple-300 border-purple-500/40 bg-purple-950/30',
    'text-amber-300 border-amber-500/40 bg-amber-950/20',
  ][number - 1];
  const unlocked = level >= number;
  return <section className="space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 font-mono">
      <h3 className={`flex items-center gap-2 text-sm font-bold uppercase ${palette.split(' ')[0]}`}><Shield size={17} /> DEX Livello {number} · {title}</h3>
      <span className={`rounded border px-2 py-0.5 text-xs ${unlocked ? palette : 'border-slate-800 bg-slate-950 text-slate-400'}`}>
        {unlocked ? (number === 1 ? 'Sbloccato (Base)' : 'Sbloccato') : 'Bloccato'}
      </span>
    </header>
    {unlocked ? children : <div className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 sm:p-5 ${palette}`}>
      <div className="flex-1">
        <h4 className="flex items-center gap-2 font-mono text-sm font-bold uppercase"><Lock size={18} /> {number === 2 ? 'Parametri individuali e rank non autorizzati' : 'Arsenale tattico e skill non autorizzati'}</h4>
        <p className="mt-2 text-sm text-slate-400">Il tuo modulo DEX è al livello {level}. Il livello {number} sblocca {number === 2 ? 'rank, statistiche effettive, PS massimi e abilità del soggetto.' : 'mosse apprese, formule e skill individuali.'}</p>
      </div>
      <span className="rounded-xl border border-current/30 bg-slate-950 px-3 py-1.5 font-mono text-xs">Richiede DEX Lv. {number}</span>
    </div>}
  </section>;
}

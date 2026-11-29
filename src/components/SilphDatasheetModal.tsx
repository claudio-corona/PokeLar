import { TypeEffectivenessChart } from './TypeEffectivenessChart';
import { useState, useMemo } from 'react';
import { SilphLogo } from './SilphLogo';
import { 
  Radio, 
  MapPin, 
  ShieldAlert, 
  HeartPulse, 
  Compass, 
  Zap, 
  Watch, 
  Activity, 
  X, 
  Search, 
  BookOpen, 
  Swords, 
  Sparkles, 
  Package, 
  ShieldCheck, 
  Flame, 
  Layers, 
  CheckCircle2, 
  ExternalLink,
  ChevronRight,
  Info,
  Filter,
  Plus,
  Archive,
  RefreshCw,
  FileSpreadsheet,
  Dices,
  Tag,
  MessageSquare,
  UtensilsCrossed
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';
import { 
  POKEMON_TYPE_CONFIG,
  POKEROLE_MOVE_PROPERTY_GLOSSARY,
  splitMoveProperties,
  normalizeMoveProperty,
  movePropertyMeaning,
  ItalianItemEntry,
  ItalianMoveEntry,
  ItalianAbilityEntry 
} from '../data/encyclopediaData';
import {
  buildUnifiedEncyclopediaItems,
  buildMagazzinoSilphItems,
  MagazzinoSilphItem,
  getItemLookupKeys
} from '../data/pokeroleItemsDatabase';
import {
  MasterEncyclopediasData,
  MensaItemEntry
} from '../services/masterCatalog';
import type { BorsaItem, ItemCatalogEntry } from '../types/pokelar';
import { normalizeItemKey } from '../services/pokeApiItemService';
import { AddToBagConfirmModal } from './AddToBagConfirmModal';

function ItemSpriteIcon({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <Package className="w-5 h-5 text-slate-500" />;
  }

  const isArtwork = src.startsWith('/assets/aistudio/');

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className="w-full h-full object-contain"
      style={{ imageRendering: isArtwork ? 'auto' : 'pixelated' }}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export type DatasheetTab = 'hardware' | 'items' | 'warehouse' | 'mensa' | 'moves' | 'abilities' | 'weaknesses';
export type DatasheetViewMode = 'datasheet' | 'items_catalog';

interface SilphDatasheetModalProps {
  onClose?: () => void;
  onSelectPreset?: (presetIndex: number) => void;
  itemCatalog?: ItemCatalogEntry[];
  initialTab?: DatasheetTab;
  viewMode?: DatasheetViewMode;
  accessToken?: string | null;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  masterSpreadsheetId?: string | null;
  masterEncyclopedias?: MasterEncyclopediasData | null;
  onRefreshMasterEncyclopedias?: () => Promise<void> | void;
  onOpenMasterConfig?: () => void;
  borsaItems?: BorsaItem[];
  onBorsaItemsChange?: (items: BorsaItem[], alreadySaved?: boolean, trainerId?: number) => void | Promise<void>;
}

export function SilphDatasheetModal({ 
  onClose, 
  itemCatalog = [], 
  initialTab,
  viewMode = 'datasheet',
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  masterSpreadsheetId,
  masterEncyclopedias,
  onRefreshMasterEncyclopedias,
  onOpenMasterConfig,
  borsaItems = [],
  onBorsaItemsChange
}: SilphDatasheetModalProps) {
  const defaultTab: DatasheetTab =
    initialTab ?? (viewMode === 'items_catalog' ? 'items' : 'hardware');
  const [activeTab, setActiveTab] = useState<DatasheetTab>(defaultTab);
  const [addModalItem, setAddModalItem] = useState<ItalianItemEntry | null>(null);
  const [addModalFromWarehouse, setAddModalFromWarehouse] = useState(false);
  const [addModalWarehouseStock, setAddModalWarehouseStock] = useState<number | undefined>(undefined);
  const [bagNotice, setBagNotice] = useState<string | null>(null);
  const [isRefreshingMaster, setIsRefreshingMaster] = useState(false);

  // --- FILTRI STRUMENTI ---
  const [itemSearch, setItemSearch] = useState('');
  const [selectedItemCategory, setSelectedItemCategory] = useState<string>('Tutti');

  // --- FILTRI MAGAZZINO SILPH ---
  const [warehouseSearch, setWarehouseSearch] = useState('');
  const [selectedWarehouseReparto, setSelectedWarehouseReparto] = useState<string>('Tutti');

  // --- FILTRI MENSA ---
  const [isMensaPurchase, setIsMensaPurchase] = useState(false);
  const [mensaSearch, setMensaSearch] = useState('');
  const [selectedMensaCategory, setSelectedMensaCategory] = useState<string>('Tutti');

  // --- FILTRI MOSSE ---
  const [moveSearch, setMoveSearch] = useState('');
  const [selectedMoveType, setSelectedMoveType] = useState<string>('Tutti');
  const [selectedMoveCategory, setSelectedMoveCategory] = useState<string>('Tutte');
  const [showMovePropertyLegend, setShowMovePropertyLegend] = useState(false);
  const [expandedMovePropKey, setExpandedMovePropKey] = useState<string | null>(null);

  // --- FILTRI ABILITÀ ---
  const [abilitySearch, setAbilitySearch] = useState('');
  const [selectedAbilityType, setSelectedAbilityType] = useState<string>('Tutte');

  const isMasterItemsLive = Boolean(
    masterEncyclopedias?.tabsConnected?.items &&
      masterEncyclopedias.items &&
      masterEncyclopedias.items.length > 0
  );
  const isMasterWarehouseLive = Boolean(
    masterEncyclopedias?.tabsConnected?.warehouse &&
      masterEncyclopedias.warehouse &&
      masterEncyclopedias.warehouse.length > 0
  );
  const isMasterMensaLive = Boolean(
    masterEncyclopedias?.tabsConnected?.mensa &&
      masterEncyclopedias.mensa &&
      masterEncyclopedias.mensa.length > 0
  );
  const isMasterMovesLive = Boolean(
    masterEncyclopedias?.tabsConnected?.moves &&
      masterEncyclopedias.moves &&
      masterEncyclopedias.moves.length > 0
  );
  const isMasterAbilitiesLive = Boolean(
    masterEncyclopedias?.tabsConnected?.abilities &&
      masterEncyclopedias.abilities &&
      masterEncyclopedias.abilities.length > 0
  );
  const hasSheetItems = isMasterItemsLive || Boolean(itemCatalog && itemCatalog.length > 0);

  const handleManualMasterRefresh = async () => {
    if (!onRefreshMasterEncyclopedias || isRefreshingMaster) return;
    pokelarAudio.playClick();
    setIsRefreshingMaster(true);
    try {
      await onRefreshMasterEncyclopedias();
      pokelarAudio.playSuccessChirp();
    } finally {
      setIsRefreshingMaster(false);
    }
  };

  // Quantità già presenti nella Borsa del giocatore (per indicatore rapido bilingue IT/EN)
  const bagQtyByKey = useMemo(() => {
    const map = new Map<string, number>();
    borsaItems.forEach((it) => {
      const q = typeof it.quantity === 'number'
        ? it.quantity
        : parseInt(String(it.quantity).replace(/\D/g, ''), 10) || 0;
      if (q > 0) {
        const keys = getItemLookupKeys(it.name);
        keys.forEach((key) => {
          map.set(key, (map.get(key) || 0) + q);
        });
      }
    });
    return map;
  }, [borsaItems]);

  // Elenco Unico Strumenti:
  // Priorità al Foglio Google Master ("Enciclopedia Strumenti"), altrimenti Foglio Item giocatore o fallback Pokérole
  const combinedItems = masterEncyclopedias?.items ?? [];
  const warehouseItems = masterEncyclopedias?.warehouse ?? [];
  const activeMoves = masterEncyclopedias?.moves ?? [];
  const activeAbilities = masterEncyclopedias?.abilities ?? [];

  const warehouseReparti = useMemo(() => {
    const set = new Set<string>();
    warehouseItems.forEach((it) => {
      if (it.reparto) set.add(it.reparto);
    });
    return ['Tutti', ...Array.from(set)];
  }, [warehouseItems]);

  const filteredWarehouseItems = useMemo(() => {
    return warehouseItems.filter((item) => {
      if (selectedWarehouseReparto !== 'Tutti' && item.reparto !== selectedWarehouseReparto) {
        return false;
      }
      if (warehouseSearch.trim()) {
        const q = warehouseSearch.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchDesc = item.description.toLowerCase().includes(q);
        const matchImp = item.impiego.toLowerCase().includes(q);
        const matchEff = item.effect.toLowerCase().includes(q);
        const matchRep = item.reparto.toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchImp && !matchEff && !matchRep) return false;
      }
      return true;
    });
  }, [warehouseItems, warehouseSearch, selectedWarehouseReparto]);

  const mensaItems = useMemo<MensaItemEntry[]>(() => {
    if (isMasterMensaLive && masterEncyclopedias?.mensa) {
      return masterEncyclopedias.mensa;
    }
    return [];
  }, [isMasterMensaLive, masterEncyclopedias?.mensa]);

  const mensaCategories = useMemo(() => {
    const set = new Set<string>();
    mensaItems.forEach((it) => {
      if (it.category) set.add(it.category);
    });
    return ['Tutti', ...Array.from(set)];
  }, [mensaItems]);

  const filteredMensaItems = useMemo(() => {
    return mensaItems.filter((item) => {
      if (selectedMensaCategory !== 'Tutti' && item.category !== selectedMensaCategory) {
        return false;
      }
      if (mensaSearch.trim()) {
        const q = mensaSearch.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchDesc = item.description.toLowerCase().includes(q);
        const matchEffect = item.effect.toLowerCase().includes(q);
        const matchCat = item.category?.toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchEffect && !matchCat) return false;
      }
      return true;
    });
  }, [mensaItems, mensaSearch, selectedMensaCategory]);

  // Lista categorie uniche strumenti
  const itemCategories = useMemo(() => {
    const set = new Set<string>();
    combinedItems.forEach((it) => {
      if (it.category) set.add(it.category);
    });
    return ['Tutti', ...Array.from(set)];
  }, [combinedItems]);

  // Strumenti filtrati
  const filteredItems = useMemo(() => {
    return combinedItems.filter((item) => {
      if (selectedItemCategory !== 'Tutti' && item.category !== selectedItemCategory) {
        return false;
      }

      if (itemSearch.trim()) {
        const q = itemSearch.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchDesc = item.description.toLowerCase().includes(q);
        const matchEffect = item.effect.toLowerCase().includes(q);
        const matchCat = item.category?.toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchEffect && !matchCat) return false;
      }

      return true;
    });
  }, [combinedItems, itemSearch, selectedItemCategory]);

  // Legenda combinata Proprietà & Commenti delle Mosse (Foglio Master + Glossario Pokérole IT)
  const mergedMovePropertyLegend = useMemo(() => {
    const out: Array<{ label: string; comment: string; isFromSheet?: boolean }> = [];
    const seen = new Set<string>();

    (masterEncyclopedias?.movePropertyNotes || []).forEach((note) => {
      const k = note.label.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        out.push({ label: note.label.trim(), comment: note.comment.trim(), isFromSheet: true });
      }
    });

    Object.entries(POKEROLE_MOVE_PROPERTY_GLOSSARY).forEach(([label, comment]) => {
      const k = label.trim().toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ label, comment, isFromSheet: false });
      }
    });

    return out;
  }, [masterEncyclopedias?.movePropertyNotes]);

  const movePropertyCommentLookup = useMemo(() => {
    const map = new Map<string, string>();
    mergedMovePropertyLegend.forEach((entry) => {
      const norm = normalizeMoveProperty(entry.label);
      if (norm && !map.has(norm)) {
        map.set(norm, entry.comment);
      }
    });
    return map;
  }, [mergedMovePropertyLegend]);

  // Mosse filtrate (ricerca bilingue su nome, formule accuracy/danno, proprietà, commenti, effetto)
  const filteredMoves = useMemo(() => {
    const normStr = (s?: string | number) =>
      String(s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

    return activeMoves.filter((move) => {
      if (selectedMoveType !== 'Tutti' && move.type !== selectedMoveType) {
        return false;
      }
      if (selectedMoveCategory !== 'Tutte' && move.category !== selectedMoveCategory) {
        return false;
      }
      if (moveSearch.trim()) {
        const q = normStr(moveSearch.trim());
        const haystack = [
          move.name,
          move.nameEn,
          move.type,
          move.category,
          move.effect,
          move.description,
          move.properties,
          move.comments,
          move.target,
          move.reaction ?? undefined,
          move.moveGroup ?? undefined,
          move.accuracyFormula,
          move.accuracyStat,
          move.accuracySkill,
          move.damageFormula,
          move.damageStat
        ]
          .map(normStr)
          .join(' ');
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [activeMoves, moveSearch, selectedMoveType, selectedMoveCategory]);

  // Abilità filtrate (ricerca bilingue IT/EN, tipo, trigger e descrizione, senza sensitività agli accenti)
  const filteredAbilities = useMemo(() => {
    const normStr = (s?: string) =>
      (s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

    return activeAbilities.filter((ability) => {
      if (selectedAbilityType !== 'Tutte' && ability.type !== selectedAbilityType) {
        return false;
      }
      if (abilitySearch.trim()) {
        const q = normStr(abilitySearch.trim());
        const matchName = normStr(ability.name).includes(q);
        const matchEn = normStr(ability.nameEn).includes(q);
        const matchDesc = normStr(ability.description).includes(q);
        const matchTrigger = normStr(ability.trigger).includes(q);
        const matchType = normStr(ability.type).includes(q);
        if (!matchName && !matchEn && !matchDesc && !matchTrigger && !matchType) return false;
      }
      return true;
    });
  }, [activeAbilities, abilitySearch, selectedAbilityType]);

  const allMoveTypes = [
    'Tutti',
    'Normale', 'Fuoco', 'Acqua', 'Erba', 'Elettro', 'Ghiaccio',
    'Lotta', 'Veleno', 'Terra', 'Volante', 'Psico', 'Coleottero',
    'Roccia', 'Spettro', 'Drago', 'Buio', 'Acciaio', 'Folletto', 'Senza tipo'
  ];

  return (
    <div className="max-w-6xl mx-auto bg-slate-900 border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xl p-4 sm:p-7 space-y-6">
      {/* Top Banner with Silph Corporation Branding & Close Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-4">
          <SilphLogo size={42} className="text-cyan-400" glow={true} />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono tracking-widest text-cyan-400 uppercase font-semibold">
                SILPH CORPORATION
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                  viewMode === 'items_catalog'
                    ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                    : 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                }`}
              >
                {viewMode === 'items_catalog'
                  ? 'Forniture, Magazzino & Mensa Silph'
                  : 'Scheda Tecnica & Enciclopedie'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-100 font-display tracking-wide">
              {viewMode === 'items_catalog' ? (
                <>
                  Catalogo Strumenti{' '}
                  <span className="text-xs sm:text-sm font-mono text-slate-400 font-normal ml-2">
                    Enciclopedia Strumenti, Magazzino Silph &amp; Mensa
                  </span>
                </>
              ) : (
                <>
                  PokéLar{' '}
                  <span className="text-xs sm:text-sm font-mono text-slate-400 font-normal ml-2">
                    Specifiche Hardware, Mosse e Abilità
                  </span>
                </>
              )}
            </h1>
            <p className="text-xs text-slate-300 italic mt-0.5">
              {viewMode === 'items_catalog'
                ? '"Consulta l’Enciclopedia Strumenti, le scorte del Magazzino Silph e la Mensa con inserimento rapido in Borsa."'
                : '"Specifiche Hardware, Enciclopedia Mosse e Enciclopedia Abilità Pokémon per Allenatori e Game Master."'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Official Silph Certification stamp */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/95 text-slate-900 shadow-md border border-white">
            <SilphLogo size={22} variant="colored" glow={false} />
            <div className="flex flex-col text-left leading-none">
              <span className="text-[10px] font-bold tracking-wider font-display uppercase text-slate-900">
                SILPH CO.
              </span>
              <span className="text-[8px] font-mono text-slate-600">
                Ufficiale Kanto
              </span>
            </div>
          </div>

          {onClose && (
            <button
              onClick={() => {
                pokelarAudio.playClick();
                onClose();
              }}
              className="p-2 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 cursor-pointer transition-colors"
              title={viewMode === 'items_catalog' ? 'Chiudi Catalogo Strumenti' : 'Chiudi Scheda Tecnica'}
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Primary Sub-Navigation Bar */}
      <div className="flex items-center gap-2 p-1.5 bg-slate-950 rounded-xl border border-slate-800 overflow-x-auto">
        {viewMode === 'datasheet' && (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setActiveTab('hardware');
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold font-mono whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'hardware'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 shadow-[0_0_12px_rgba(6,182,212,0.25)]'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <span>Specifiche Hardware</span>
          </button>
        )}

        {viewMode === 'items_catalog' && (
          <>
            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('items');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold font-mono whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'items'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Package className="w-4 h-4 text-amber-400" />
              <span>Enciclopedia Strumenti</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                {combinedItems.length}
              </span>
            </button>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('warehouse');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold font-mono whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'warehouse'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Archive className="w-4 h-4 text-emerald-400" />
              <span>Magazzino Silph</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                {warehouseItems.length}
              </span>
            </button>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('mensa');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold font-mono whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'mensa'
                  ? 'bg-orange-500/20 text-orange-300 border border-orange-500/50 shadow-[0_0_12px_rgba(249,115,22,0.25)]'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4 text-orange-400" />
              <span>Mensa</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                {mensaItems.length}
              </span>
            </button>
          </>
        )}

        {viewMode === 'datasheet' && (
          <>
            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('moves');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold font-mono whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'moves'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/50 shadow-[0_0_12px_rgba(244,63,94,0.25)]'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Swords className="w-4 h-4 text-rose-400" />
              <span>Enciclopedia Mosse</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                {activeMoves.length}
              </span>
            </button>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('abilities');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold font-mono whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'abilities'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/50 shadow-[0_0_12px_rgba(168,85,247,0.25)]'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Zap className="w-4 h-4 text-purple-400" />
              <span>Enciclopedia Abilità</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                {activeAbilities.length}
              </span>
            </button>
            <button type="button" onClick={() => { pokelarAudio.playClick(); setActiveTab('weaknesses'); }}
              aria-pressed={activeTab === 'weaknesses'}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 font-mono text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${activeTab === 'weaknesses'
                ? 'border border-cyan-500/50 bg-cyan-500/20 text-cyan-200'
                : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'}`}>
              <Layers className="h-4 w-4 text-cyan-300" />
              <span>Schema Debolezze</span>
            </button>
          </>
        )}

        {onRefreshMasterEncyclopedias && (
          <button
            type="button"
            onClick={handleManualMasterRefresh}
            disabled={isRefreshingMaster}
            className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold font-mono whitespace-nowrap bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-300 border border-cyan-500/30 transition-colors cursor-pointer disabled:opacity-50"
            title="Ricarica le schede dal Foglio Google Master"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingMaster ? 'animate-spin' : ''}`} />
            <span>{isRefreshingMaster ? 'Aggiornamento...' : 'Aggiorna da Master'}</span>
          </button>
        )}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: SPECIFICHE HARDWARE (Il poster tecnico ufficiale Silph)       */}
      {/* ==================================================================== */}
      {activeTab === 'hardware' && (
        <div className="space-y-8 animate-fadeIn">
          {/* Hero Overview Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Left Column: 4 Pillars of PokéLar */}
            <div className="space-y-3 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-mono text-cyan-400 uppercase tracking-wider font-semibold border-b border-slate-800 pb-2 flex items-center justify-between">
                <span>Funzioni Chiave PokéLar</span>
                <SilphLogo size={14} className="text-cyan-500" />
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                  <Compass className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-100">Tracciamento in tempo reale</h4>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Localizza con estrema precisione i Pokémon della tua squadra e segnali di interesse sul campo.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                  <Radio className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-100">Comunicazione Silph</h4>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Scambio istantaneo di messaggi di testo, coordinate vocali e telemetria tra allenatori e campo base.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-100">Mappa Topografica 3D</h4>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Visualizzazione cartografica dinamica di dislivelli, ripari, sentieri e varchi sotterranei.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-100">Sicurezza & Alert Pericolo</h4>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Avviso immediato con sensori perimetrali in caso di Pokémon ostili, gas velenosi o anomalie fisiche.
                  </p>
                </div>
              </div>
            </div>

            {/* Center: Device Form Factor & Wearable Modes */}
            <div className="space-y-4 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-mono text-cyan-400 uppercase tracking-wider font-semibold border-b border-slate-800 pb-2">
                Ergonomia & Modalità Indossabili
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Il telaio corazzato in polimero ultra-resistente Silph e le guarnizioni impermeabili consentono 3 differenti configurazioni d'aggancio rapido:
              </p>

              <div className="grid grid-cols-3 gap-2 text-center pt-2">
                <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-1">
                  <div className="w-7 h-7 mx-auto rounded-full bg-slate-800 flex items-center justify-center text-cyan-400">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-bold text-slate-200">Clip</div>
                  <div className="text-[10px] text-slate-400">Su spallaccio zaino o pettorina</div>
                </div>

                <div className="p-3 bg-slate-900 rounded-lg border border-cyan-500/40 space-y-1 shadow-[0_0_10px_rgba(6,182,212,0.15)]">
                  <div className="w-7 h-7 mx-auto rounded-full bg-cyan-950 flex items-center justify-center text-cyan-300">
                    <Watch className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-bold text-cyan-300">Bracciale</div>
                  <div className="text-[10px] text-slate-400">Al polso per consultazione touch</div>
                </div>

                <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-1">
                  <div className="w-7 h-7 mx-auto rounded-full bg-slate-800 flex items-center justify-center text-amber-400">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-bold text-slate-200">Cintura</div>
                  <div className="text-[10px] text-slate-400">Aggancio rapido alle Poké Ball</div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                <div className="font-mono text-cyan-400 uppercase font-semibold">Specifiche Telaio Silph:</div>
                <div>· Peso: 142 grammi (chassis vuoto)</div>
                <div>· Resistenza: Certificazione IP68 contro polvere e immersioni fino a 10 metri</div>
                <div>· Display: Schermo touch OLED anti-riflesso ad alta luminosità con Gorilla Glass 5</div>
              </div>
            </div>

            {/* Right Column: The 3 Slots Mechanism */}
            <div className="space-y-3 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-mono text-cyan-400 uppercase tracking-wider font-semibold border-b border-slate-800 pb-2">
                Architettura 3 Slot sul Retro
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Sul retro del PokéLar sono alloggiati 3 connettori fisici rinforzati con guide in titanio per cartucce intercambiabili:
              </p>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-2 rounded bg-slate-900 border border-cyan-500/30">
                  <span className="font-mono text-cyan-300 font-semibold">Slot 1 (LED Ciano)</span>
                  <span className="text-[10px] text-slate-400 font-mono">Primario / Esplorativo</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-slate-900 border border-emerald-500/30">
                  <span className="font-mono text-emerald-300 font-semibold">Slot 2 (LED Verde)</span>
                  <span className="text-[10px] text-slate-400 font-mono">Secondario / Analisi</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-slate-900 border border-amber-500/30">
                  <span className="font-mono text-amber-300 font-semibold">Slot 3 (LED Ambra)</span>
                  <span className="text-[10px] text-slate-400 font-mono">Ausiliario / Supporto</span>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 leading-snug pt-1">
                Ogni cartuccia installata sincronizza istantaneamente i propri bus di dati con i moduli interni base: ACCESS, STATUS, COM, ARCHIVE e INTERFACCIA TOUCH.
              </div>
            </div>
          </div>

          {/* The 4 Field Scenarios Visual Banners from Poster */}
          <div className="space-y-3">
            <div className="text-xs font-mono text-slate-400 uppercase tracking-wider font-semibold">
              Scenari Operativi sul Campo (Estratti dal Manuale Utente Silph):
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Card 1: Alla scoperta del mondo */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="text-[11px] font-mono text-cyan-400 uppercase font-bold">
                  1. Alla Scoperta del Mondo
                </div>
                <div className="h-24 bg-slate-900 rounded-lg border border-slate-800 flex flex-col items-center justify-center p-2 text-center relative overflow-hidden">
                  <div className="absolute inset-0 bg-cyan-950/20" />
                  <Compass className="w-6 h-6 text-cyan-400 mb-1" />
                  <span className="text-[10px] text-slate-200 font-mono">Mappa Olografica</span>
                  <span className="text-[9px] text-cyan-300 font-mono">Pikachu agganciato a 38m</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-tight">
                  Il PokéLar ti guida verso i tuoi Pokémon e traccia i percorsi ovunque si trovino.
                </p>
              </div>

              {/* Card 2: Comunicazione */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="text-[11px] font-mono text-blue-400 uppercase font-bold">
                  2. Comunicazione
                </div>
                <div className="h-24 bg-slate-900 rounded-lg border border-slate-800 flex flex-col items-center justify-center p-2 text-center relative overflow-hidden">
                  <div className="absolute inset-0 bg-blue-950/20" />
                  <Radio className="w-6 h-6 text-blue-400 mb-1" />
                  <span className="text-[10px] text-slate-200 font-mono">Canale Campo Base</span>
                  <span className="text-[9px] text-blue-300 font-mono">"Tutto ok. Buona caccia!"</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-tight">
                  Resta in contatto audio e testo con i tuoi compagni di squadra e con le stazioni Silph.
                </p>
              </div>

              {/* Card 3: Monitoraggio */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="text-[11px] font-mono text-emerald-400 uppercase font-bold">
                  3. Monitoraggio
                </div>
                <div className="h-24 bg-slate-900 rounded-lg border border-slate-800 flex flex-col items-center justify-center p-2 text-center relative overflow-hidden">
                  <div className="absolute inset-0 bg-emerald-950/20" />
                  <HeartPulse className="w-6 h-6 text-emerald-400 mb-1" />
                  <span className="text-[10px] text-slate-200 font-mono">Lucario (#448)</span>
                  <span className="text-[9px] text-emerald-300 font-mono">PS 95% · Sazio · Felice</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-tight">
                  Tieni sotto controllo in ogni momento salute, fame e livello di felicità della squadra.
                </p>
              </div>

              {/* Card 4: Sicurezza */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-rose-900/60 space-y-2">
                <div className="text-[11px] font-mono text-rose-400 uppercase font-bold">
                  4. Sicurezza Attiva
                </div>
                <div className="h-24 bg-rose-950/40 rounded-lg border border-rose-800/60 flex flex-col items-center justify-center p-2 text-center relative overflow-hidden">
                  <ShieldAlert className="w-6 h-6 text-rose-400 mb-1" />
                  <span className="text-[10px] text-rose-200 font-bold font-mono">Pericolo!</span>
                  <span className="text-[9px] text-rose-300 font-mono">Wild Pokémon nelle vicinanze</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-tight">
                  Il dispositivo rileva minacce improvvise e invia allarmi sonori e visivi tempestivi.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: ENCICLOPEDIA STRUMENTI (Elenco Unico Pokérole GDR + Foglio)    */}
      {/* ==================================================================== */}
      {activeTab === 'items' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Header & Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Cerca strumento per nome, categoria, descrizione o meccanica GDR..."
                className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 font-mono"
              />
              {itemSearch && (
                <button
                  onClick={() => setItemSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs cursor-pointer"
                  title="Pulisci ricerca"
                >
                  ×
                </button>
              )}
            </div>

            {/* Unified Catalog Indicator */}
            <div className="flex items-center gap-2 shrink-0 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800 text-[11px] font-mono">
              {isMasterItemsLive ? (
                <>
                  <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="text-cyan-300 font-semibold">
                    Foglio Master ({combinedItems.length})
                  </span>
                </>
              ) : hasSheetItems ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300 font-semibold">
                    Elenco Unico Foglio Item ({combinedItems.length})
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-amber-200 font-semibold">
                    Catalogo Base Pokérole ({combinedItems.length})
                  </span>
                </>
              )}
            </div>
          </div>

          {!isMasterItemsLive && (
            <div className="px-3.5 py-2 rounded-lg bg-amber-950/30 border border-amber-500/30 text-[11px] font-mono text-amber-200 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {hasSheetItems
                    ? 'In attesa della scheda "Enciclopedia Strumenti" sul Foglio Master (mostra Foglio Item giocatore + campagna).'
                    : 'Trasferisci o collega la scheda "Enciclopedia Strumenti" nel Foglio Google Master per modificare questo elenco direttamente online.'}
                </span>
              </div>
              {onOpenMasterConfig && masterSpreadsheetId !== undefined && (
                <button
                  type="button"
                  onClick={onOpenMasterConfig}
                  className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 font-bold cursor-pointer"
                >
                  Apri Console Master
                </button>
              )}
            </div>
          )}

          {/* Categories Filter Bar + Magazzino Silph entry */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-mono">
            <button
              type="button"
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('warehouse');
              }}
              className="px-2.5 py-1.5 rounded-lg shrink-0 cursor-pointer transition-colors bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-bold flex items-center gap-1.5"
              title="Apri Magazzino Silph (Campo base del Monte Argento)"
            >
              <Archive className="w-3.5 h-3.5 text-emerald-400" />
              <span>Magazzino Silph ({warehouseItems.length})</span>
            </button>
            {itemCategories.map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  pokelarAudio.playClick();
                  setSelectedItemCategory(cat);
                }}
                className={`px-2.5 py-1.5 rounded-lg shrink-0 cursor-pointer transition-colors ${
                  selectedItemCategory === cat
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Results Summary */}
          <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
            <span>
              Visualizzati <strong className="text-slate-200">{filteredItems.length}</strong> strumenti
              {selectedItemCategory !== 'Tutti' ? ` in ${selectedItemCategory}` : ''}
            </span>
            {hasSheetItems && (
              <span className="text-[11px] text-emerald-400">
                Icone &amp; Meccaniche GDR unite con &ldquo;Foglio Item&rdquo;
              </span>
            )}
          </div>

          {bagNotice && (
            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs font-mono text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{bagNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setBagNotice(null)}
                className="text-emerald-300 hover:text-white cursor-pointer px-1"
                title="Chiudi avviso"
              >
                ×
              </button>
            </div>
          )}

          {/* Items Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[62vh] overflow-y-auto pr-1">
            {filteredItems.map((item) => {
              const ownedQty = bagQtyByKey.get(normalizeItemKey(item.name)) || 0;
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl bg-slate-950/80 border transition-all flex flex-col justify-between gap-2.5 ${
                    item.isFromSheet
                      ? 'border-emerald-500/25 hover:border-emerald-500/55 bg-emerald-950/10'
                      : 'border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 p-1 relative overflow-hidden">
                        <ItemSpriteIcon src={item.imageUrl} alt={item.name} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-bold text-slate-100 font-mono tracking-tight truncate" title={item.name}>
                            {item.name}
                          </h4>
                          <button
                            type="button"
                            onClick={() => {
                              pokelarAudio.playClick();
                              setAddModalFromWarehouse(false);
                              setAddModalWarehouseStock(undefined);
                              setAddModalItem(item);
                            }}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                            title="Aggiungi alla Borsa"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Borsa</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                            {item.category}
                          </span>
                          {item.cost && (
                            <span className="text-[10px] font-mono text-amber-400">
                              {item.cost}
                            </span>
                          )}
                          {ownedQty > 0 && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/30">
                              In Borsa: x{ownedQty}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-[11px] text-slate-300 mt-2.5 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>

                  {item.effect && item.effect.trim() ? (
                    <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/80 text-[10px] text-slate-300 space-y-1">
                      <span className="font-mono text-cyan-400 uppercase font-semibold text-[9px] flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5 text-cyan-400" />
                        <span>Effetto &amp; Meccanica GDR</span>
                      </span>
                      <p className="leading-snug text-slate-300">
                        {item.effect}
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {filteredItems.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-400 font-mono space-y-2">
                <Package className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-sm">Nessuno strumento corrisponde ai filtri impostati.</p>
                <button
                  onClick={() => {
                    setItemSearch('');
                    setSelectedItemCategory('Tutti');
                  }}
                  className="text-xs text-amber-400 hover:underline cursor-pointer"
                >
                  Resetta tutti i filtri
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2B: MAGAZZINO SILPH (Dotazione Campo Base Monte Argento)          */}
      {/* ==================================================================== */}
      {activeTab === 'warehouse' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Warehouse Header Banner */}
          <div className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <Archive className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-emerald-200 font-display uppercase tracking-wider">
                  Magazzino Silph · Campo base del Monte Argento
                </h3>
                <p className="text-[11px] text-slate-300 font-mono mt-0.5">
                  Buono di prelievo Silph · Tunnel BL-04 · Dotazioni in italiano abbinate all&apos;Enciclopedia
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('items');
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/30 text-[11px] font-mono font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Package className="w-3.5 h-3.5" />
              <span>Torna a Enciclopedia Strumenti</span>
            </button>
          </div>

          {/* Search & Reparto Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={warehouseSearch}
                onChange={(e) => setWarehouseSearch(e.target.value)}
                placeholder="Cerca nel Magazzino Silph per articolo, reparto, impiego o effetto GDR..."
                className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50 font-mono"
              />
              {warehouseSearch && (
                <button
                  onClick={() => setWarehouseSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs cursor-pointer"
                  title="Pulisci ricerca"
                >
                  ×
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800 text-[11px] font-mono">
              {isMasterWarehouseLive ? (
                <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              <span className={isMasterWarehouseLive ? 'text-cyan-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                {isMasterWarehouseLive
                  ? `MariaDB · ${warehouseItems.length} articoli`
                  : `${warehouseItems.length} articoli di reparto`}
              </span>
            </div>
          </div>

          {/* Reparti Filter Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-mono">
            {warehouseReparti.map((rep) => (
              <button
                key={rep}
                type="button"
                onClick={() => {
                  pokelarAudio.playClick();
                  setSelectedWarehouseReparto(rep);
                }}
                className={`px-2.5 py-1.5 rounded-lg shrink-0 cursor-pointer transition-colors ${
                  selectedWarehouseReparto === rep
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {rep}
              </button>
            ))}
          </div>

          {bagNotice && (
            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs font-mono text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{bagNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setBagNotice(null)}
                className="text-emerald-300 hover:text-white cursor-pointer px-1"
                title="Chiudi avviso"
              >
                ×
              </button>
            </div>
          )}

          {/* Warehouse Items Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[62vh] overflow-y-auto pr-1">
            {filteredWarehouseItems.map((item) => {
              const ownedQty = bagQtyByKey.get(normalizeItemKey(item.name)) || 0;
              const showWarehouseNote =
                item.impiego &&
                item.impiego.trim().toLowerCase() !== item.description.trim().toLowerCase();

              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-slate-950/80 border border-emerald-500/25 hover:border-emerald-500/55 transition-all flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 p-1 relative overflow-hidden">
                        <ItemSpriteIcon src={item.imageUrl} alt={item.name} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-bold text-slate-100 font-mono tracking-tight truncate" title={item.name}>
                            {item.name}
                          </h4>
                          <button
                            type="button"
                            disabled={item.scortaIniziale <= 0}
                            onClick={() => {
                              pokelarAudio.playClick();
                              setAddModalFromWarehouse(true);
                              setAddModalWarehouseStock(item.scortaIniziale);
                              setAddModalItem(item);
                            }}
                            className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                              item.scortaIniziale <= 0
                                ? 'bg-slate-900 text-slate-500 border-slate-800 cursor-not-allowed opacity-60'
                                : 'bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border-emerald-500/40 cursor-pointer'
                            }`}
                            title={
                              item.scortaIniziale <= 0
                                ? 'Scorta esaurita nel Magazzino Silph'
                                : 'Preleva nella Borsa, scala la Scorta e sincronizza sul Foglio Google'
                            }
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{item.scortaIniziale <= 0 ? 'Esaurito' : 'Borsa'}</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                            {item.reparto}
                          </span>
                          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            item.scortaIniziale <= 0
                              ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                              : 'bg-amber-950/50 text-amber-300 border-amber-500/30'
                          }`}>
                            Scorta: {item.scortaIniziale}
                          </span>
                          {ownedQty > 0 && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/30">
                              In Borsa: x{ownedQty}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-[11px] text-slate-300 mt-2.5 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    {showWarehouseNote && (
                      <p className="text-[10px] text-emerald-300/90 font-mono mt-1.5 leading-snug">
                        Impiego Silph: {item.impiego}
                      </p>
                    )}
                  </div>

                  {item.effect && item.effect.trim() ? (
                    <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/80 text-[10px] text-slate-300 space-y-1">
                      <span className="font-mono text-cyan-400 uppercase font-semibold text-[9px] flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5 text-cyan-400" />
                        <span>Effetto &amp; Meccanica GDR</span>
                      </span>
                      <p className="leading-snug text-slate-300">
                        {item.effect}
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {filteredWarehouseItems.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-400 font-mono space-y-2">
                <Archive className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-sm">Nessun articolo del Magazzino Silph corrisponde ai filtri.</p>
                <button
                  type="button"
                  onClick={() => {
                    setWarehouseSearch('');
                    setSelectedWarehouseReparto('Tutti');
                  }}
                  className="text-xs text-emerald-400 hover:underline cursor-pointer"
                >
                  Resetta tutti i filtri
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2C: MENSA (Scheda "Mensa" dal Foglio Google Master Pokelar)       */}
      {/* ==================================================================== */}
      {activeTab === 'mensa' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Mensa Header Banner */}
          <div className="p-3.5 rounded-xl bg-orange-950/25 border border-orange-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-orange-500/15 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0">
                <UtensilsCrossed className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-orange-200 font-display uppercase tracking-wider">
                  Mensa · Ristoro &amp; Provviste Campo Base
                </h3>
                <p className="text-[11px] text-slate-300 font-mono mt-0.5">
                  Menu e razioni sincronizzate dalla scheda &ldquo;Mensa&rdquo; del Foglio Google Master
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                pokelarAudio.playClick();
                setActiveTab('items');
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/30 text-[11px] font-mono font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Package className="w-3.5 h-3.5" />
              <span>Torna a Enciclopedia Strumenti</span>
            </button>
          </div>

          {/* Search & Live Badge */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={mensaSearch}
                onChange={(e) => setMensaSearch(e.target.value)}
                placeholder="Cerca nella Mensa per nome, categoria, descrizione o effetto GDR..."
                className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500/50 font-mono"
              />
              {mensaSearch && (
                <button
                  onClick={() => setMensaSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs cursor-pointer"
                  title="Pulisci ricerca"
                >
                  ×
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800 text-[11px] font-mono">
              {isMasterMensaLive ? (
                <>
                  <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="text-cyan-300 font-semibold">
                    MariaDB · {mensaItems.length} voci
                  </span>
                </>
              ) : (
                <>
                  <Info className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span className="text-orange-200 font-semibold">
                    In attesa di sincronizzazione
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Categories Filter Bar */}
          {mensaCategories.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-mono">
              {mensaCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    pokelarAudio.playClick();
                    setSelectedMensaCategory(cat);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg shrink-0 cursor-pointer transition-colors ${
                    selectedMensaCategory === cat
                      ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 font-bold'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {bagNotice && (
            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs font-mono text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{bagNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setBagNotice(null)}
                className="text-emerald-300 hover:text-white cursor-pointer px-1"
                title="Chiudi avviso"
              >
                ×
              </button>
            </div>
          )}

          {/* Mensa Items Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[62vh] overflow-y-auto pr-1">
            {filteredMensaItems.map((item) => {
              const ownedQty = bagQtyByKey.get(normalizeItemKey(item.name)) || 0;
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-slate-950/80 border border-orange-500/25 hover:border-orange-500/55 transition-all flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 p-1 relative overflow-hidden">
                        <ItemSpriteIcon src={item.imageUrl} alt={item.name} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-bold text-slate-100 font-mono tracking-tight truncate" title={item.name}>
                            {item.name}
                          </h4>
                          <button
                            type="button"
                            onClick={() => {
                              pokelarAudio.playClick();
                              setAddModalFromWarehouse(false);
                              setIsMensaPurchase(true);
                              setAddModalWarehouseStock(item.scorta);
                              setAddModalItem(item);
                            }}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                            title="Acquista e aggiungi alla Borsa"
                            disabled={item.scorta === 0}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Acquista</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                            {item.category}
                          </span>
                          {item.cost && (
                            <span className="text-[10px] font-mono text-amber-400">
                              {item.cost}
                            </span>
                          )}
                          {typeof item.scorta === 'number' && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-orange-950/60 text-orange-300 border border-orange-500/35">
                              Scorta: {item.scorta}
                            </span>
                          )}
                          {ownedQty > 0 && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/30">
                              In Borsa: x{ownedQty}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-[11px] text-slate-300 mt-2.5 leading-relaxed whitespace-pre-line">
                        {item.description}
                      </p>
                    )}
                  </div>

                  {item.effect && item.effect.trim() ? (
                    <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/80 text-[10px] text-slate-300 space-y-1">
                      <span className="font-mono text-cyan-400 uppercase font-semibold text-[9px] flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5 text-cyan-400" />
                        <span>Effetto &amp; Meccanica GDR</span>
                      </span>
                      <p className="leading-snug text-slate-300 whitespace-pre-line">
                        {item.effect}
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {filteredMensaItems.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-400 font-mono space-y-3">
                <UtensilsCrossed className="w-8 h-8 mx-auto text-slate-600" />
                {mensaItems.length === 0 ? (
                  <>
                    <p className="text-sm text-slate-300">
                      Nessuna voce caricata dalla scheda &ldquo;Mensa&rdquo; del Foglio Master.
                    </p>
                    <p className="text-xs text-slate-400">
                      Assicurati che la scheda si chiami &ldquo;Mensa&rdquo; sul file Google Pokelar e premi Aggiorna da Master.
                    </p>
                    {onRefreshMasterEncyclopedias && (
                      <button
                        type="button"
                        onClick={handleManualMasterRefresh}
                        disabled={isRefreshingMaster}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 border border-orange-500/40 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingMaster ? 'animate-spin' : ''}`} />
                        <span>{isRefreshingMaster ? 'Aggiornamento...' : 'Aggiorna da Master'}</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-sm">Nessuna voce della Mensa corrisponde ai filtri impostati.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setMensaSearch('');
                        setSelectedMensaCategory('Tutti');
                      }}
                      className="text-xs text-orange-400 hover:underline cursor-pointer"
                    >
                      Resetta tutti i filtri
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: ENCICLOPEDIA MOSSE (Italiano con Tipi, Potenza, PP, Effetto)  */}
      {/* ==================================================================== */}
      {activeTab === 'moves' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Search & Category Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={moveSearch}
                onChange={(e) => setMoveSearch(e.target.value)}
                placeholder="Cerca mossa per nome, proprietà, formula accuracy/danno o effetto..."
                className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-9 pr-4 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-500/50 font-mono"
              />
              {moveSearch && (
                <button
                  onClick={() => setMoveSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs"
                >
                  ×
                </button>
              )}
            </div>

            {/* Move Category Filter */}
            <div className="flex items-center gap-1.5 shrink-0 bg-slate-900 p-1 rounded-lg border border-slate-800 text-[11px] font-mono">
              {['Tutte', ...new Set(activeMoves.map((move) => move.category))].map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setSelectedMoveCategory(cat);
                  }}
                  className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                    selectedMoveCategory === cat
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {(cat === 'Fisico' || cat === 'Fisica') && '💥 '}
                  {cat === 'Speciale' && '🌀 '}
                  {(cat === 'Stato' || cat === 'Supporto') && '🛡️ '}
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Elemental Type Filter Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-mono">
            {allMoveTypes.map((t) => {
              const isSelected = selectedMoveType === t;
              const typeCfg = POKEMON_TYPE_CONFIG[t];
              return (
                <button
                  key={t}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setSelectedMoveType(t);
                  }}
                  className={`px-2.5 py-1 rounded-lg shrink-0 cursor-pointer transition-all border ${
                    isSelected
                      ? typeCfg 
                        ? `${typeCfg.bg} ${typeCfg.text} ${typeCfg.border} font-bold ${typeCfg.glow}`
                        : 'bg-rose-500/20 text-rose-300 border-rose-500/50 font-bold'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
                  }`}
                >
                  {t}
                </button>
              );
            })}
          </div>

          {/* Moves Count Summary + Legend Toggle & Master Sync */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-slate-400 px-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span>
                Visualizzate <strong className="text-slate-200">{filteredMoves.length}</strong> mosse in italiano
              </span>
              <button
                type="button"
                onClick={() => {
                  pokelarAudio.playClick();
                  setShowMovePropertyLegend((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] transition-colors cursor-pointer ${
                  showMovePropertyLegend
                    ? 'bg-amber-950/60 text-amber-200 border-amber-500/50'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/40 hover:text-amber-200'
                }`}
              >
                <MessageSquare className="w-3 h-3 text-amber-400" />
                <span>
                  {showMovePropertyLegend
                    ? 'Nascondi Commenti & Legenda Proprietà'
                    : `Legenda Proprietà & Commenti (${mergedMovePropertyLegend.length})`}
                </span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-[11px] flex items-center gap-1.5 ${isMasterMovesLive ? 'text-cyan-300' : 'text-slate-400'}`}>
                {isMasterMovesLive && <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />}
                <span>
                  {isMasterMovesLive
                    ? `Collegato a "Enciclopedia Mosse" (MariaDB · agg. ${masterEncyclopedias?.lastUpdated})`
                    : 'Parametri calibrati per GDR Pokérole & Console'}
                </span>
              </span>
              {onRefreshMasterEncyclopedias && (
                <button
                  type="button"
                  onClick={handleManualMasterRefresh}
                  disabled={isRefreshingMaster}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 text-cyan-300 border border-slate-700 text-[10px] cursor-pointer disabled:opacity-50"
                  title="Ricarica le mosse e i commenti dal Foglio Master"
                >
                  <RefreshCw className={`w-3 h-3 ${isRefreshingMaster ? 'animate-spin' : ''}`} />
                  <span>Aggiorna</span>
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Property Glossary & Sheet Comments Panel */}
          {showMovePropertyLegend && (
            <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/35 space-y-2.5 animate-fadeIn">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-amber-300">
                  <Tag className="w-3.5 h-3.5" />
                  <span>Significato delle Proprietà delle Mosse & Commenti del Foglio</span>
                </div>
                <span className="text-[10px] font-mono text-amber-200/70">
                  {masterEncyclopedias?.movePropertyNotes?.length
                    ? `${masterEncyclopedias.movePropertyNotes.length} note/commenti dal Foglio Master`
                    : 'Glossario GDR Pokérole'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                {mergedMovePropertyLegend.map((entry, idx) => (
                  <div
                    key={`${entry.label}-${idx}`}
                    className={`p-2 rounded-lg border text-[11px] space-y-0.5 ${
                      entry.isFromSheet
                        ? 'bg-slate-950/90 border-cyan-500/30'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono">
                      <span className="font-bold text-amber-300 text-[10px]">{entry.label}</span>
                      {entry.isFromSheet && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                          Foglio Master
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-300 leading-snug whitespace-pre-line">
                      {entry.comment}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Moves Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[62vh] overflow-y-auto pr-1">
            {filteredMoves.map((move) => {
              const typeCfg = POKEMON_TYPE_CONFIG[move.type] || {
                bg: 'bg-slate-800',
                text: 'text-slate-200',
                border: 'border-slate-700'
              };
              const propTokens = splitMoveProperties(move.properties);
              const accRollDisplay =
                move.accuracyFormula ||
                [move.accuracyStat, move.accuracySkill].filter(Boolean).join(' + ') ||
                (typeof move.accuracy === 'number'
                  ? `${move.accuracy}%`
                  : String(move.accuracy ?? '--'));
              const dmgRollDisplay =
                move.damageFormula ||
                ((move.category === 'Stato' || move.category === 'Supporto')
                  ? 'Nessun danno'
                  : [move.power !== '--' && move.power !== undefined ? String(move.power) : '', move.damageStat]
                      .filter(Boolean)
                      .join(' + ') || String(move.power ?? '--'));

              return (
                <div
                  key={move.id}
                  className="p-3.5 rounded-xl bg-slate-950/85 border border-slate-800 hover:border-slate-700 transition-all flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-2.5">
                    {/* Header: Move name, English name, Priority, Type & Category */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-100 font-mono flex items-center gap-1.5 flex-wrap">
                          <span>{move.name}</span>
                          {move.priority !== undefined && move.priority !== 0 && (
                            <span
                              className={`text-[9px] px-1.5 py-0.2 rounded border font-mono ${
                                move.priority > 0
                                  ? 'bg-amber-950 text-amber-300 border-amber-500/40'
                                  : 'bg-slate-900 text-slate-300 border-slate-700'
                              }`}
                            >
                              {move.priority > 0 ? `+${move.priority}` : move.priority} Priorità
                            </span>
                          )}
                        </h4>
                        <div className="flex items-center gap-2 flex-wrap">
                          {move.nameEn && (
                            <span className="text-[10px] text-slate-400 font-mono italic">
                              en: {move.nameEn}
                            </span>
                          )}
                          {move.target && (
                            <span className="text-[9px] text-cyan-300/90 font-mono">
                              · Bersaglio: {move.target}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded border font-semibold ${typeCfg.bg} ${typeCfg.text} ${typeCfg.border}`}
                        >
                          {move.type}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            (move.category === 'Fisico' || move.category === 'Fisica')
                              ? 'bg-orange-950/60 text-orange-300 border-orange-500/30'
                              : move.category === 'Speciale'
                              ? 'bg-blue-950/60 text-blue-300 border-blue-500/30'
                              : 'bg-slate-900 text-slate-300 border-slate-700'
                          }`}
                        >
                          {move.category}
                        </span>
                      </div>
                    </div>

                    {/* Lanci GDR: Accuratezza, Danno & PP */}
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                      <div className="p-2 rounded-lg bg-slate-900 border border-cyan-500/25">
                        <div className="text-cyan-400 text-[9px] uppercase flex items-center justify-between">
                          <span className="flex items-center gap-1">
                            <Dices className="w-2.5 h-2.5" /> Lancio Accuracy
                          </span>
                          {move.accuracy !== undefined &&
                            move.accuracy !== '--' &&
                            String(move.accuracy) !== accRollDisplay && (
                              <span className="text-slate-400">
                                {typeof move.accuracy === 'number' ? `${move.accuracy}%` : move.accuracy}
                              </span>
                            )}
                        </div>
                        <div className="font-bold text-slate-100 mt-0.5 leading-snug">
                          {accRollDisplay}
                        </div>
                        {move.accuracyPenalty && (
                          <div className="text-[9px] text-slate-400 mt-0.5">
                            Penalità: {move.accuracyPenalty}
                          </div>
                        )}
                        {(move.accuracyStat || move.accuracySkill) && (
                          <div className="text-[9px] text-slate-400 mt-0.5">
                            {[move.accuracyStat, move.accuracySkill].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>

                      <div className="p-2 rounded-lg bg-slate-900 border border-rose-500/25">
                        <div className="text-rose-400 text-[9px] uppercase">
                          <span>Lancio Danno</span>
                        </div>
                        <div className="font-bold text-slate-100 mt-0.5 leading-snug">
                          {dmgRollDisplay}
                        </div>
                        <div className="text-[9px] text-slate-400 mt-0.5 flex items-center gap-2">
                          <span>Pot: {move.power !== undefined ? move.power : '--'}</span>
                          {move.damageStat && <span>· Stat: {move.damageStat}</span>}
                        </div>
                      </div>
                    </div>

                    {(move.reaction || move.moveGroup || move.sourcePage) && (
                      <div className="text-[10px] text-slate-400">
                        {[move.reaction && `Reazione: ${move.reaction}`, move.moveGroup,
                          move.sourcePage && `p. ${move.sourcePage}`].filter(Boolean).join(' · ')}
                      </div>
                    )}

                    {/* Proprietà Mossa con significato (da glossario o commenti foglio) */}
                    {propTokens.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {propTokens.map((prop, pIdx) => {
                            const meaning = movePropertyMeaning(prop, movePropertyCommentLookup);
                            const propKey = `${move.id}::${prop}::${pIdx}`;
                            const isExpanded = expandedMovePropKey === propKey;
                            return (
                              <button
                                key={propKey}
                                type="button"
                                onClick={() => {
                                  if (!meaning) return;
                                  pokelarAudio.playClick();
                                  setExpandedMovePropKey((prev) => (prev === propKey ? null : propKey));
                                }}
                                title={meaning ? `${meaning} (clicca per fissare)` : prop}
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
                          const propKey = `${move.id}::${prop}::${pIdx}`;
                          if (expandedMovePropKey !== propKey) return null;
                          const meaning = movePropertyMeaning(prop, movePropertyCommentLookup);
                          if (!meaning) return null;
                          return (
                            <div
                              key={`exp-${propKey}`}
                              className="p-2 rounded-lg bg-amber-950/35 border border-amber-500/40 text-[10px] text-amber-100 leading-snug"
                            >
                              <span className="font-mono font-bold text-amber-300">{prop}: </span>
                              <span>{meaning}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Description & Effect */}
                    {move.description && (
                      <p className="text-[10px] text-slate-400 italic leading-snug whitespace-pre-line">
                        {move.description}
                      </p>
                    )}

                    {move.effect && (
                      <p className="text-[11px] text-slate-300 leading-relaxed whitespace-pre-line">
                        {move.effect}
                      </p>
                    )}

                    {/* Row Comments / Property Meanings from Master Sheet */}
                    {move.comments && (
                      <div className="p-2 rounded-lg bg-amber-950/25 border border-amber-500/30 text-[10px] text-amber-100/90 leading-snug space-y-0.5">
                        <span className="text-[9px] font-mono uppercase text-amber-300 font-semibold flex items-center gap-1">
                          <MessageSquare className="w-2.5 h-2.5" /> Commento / Proprietà:
                        </span>
                        <p className="whitespace-pre-line">{move.comments}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {filteredMoves.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-400 font-mono space-y-2">
                <Swords className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-sm">Nessuna mossa corrisponde ai filtri impostati.</p>
                <button
                  onClick={() => {
                    setMoveSearch('');
                    setSelectedMoveType('Tutti');
                    setSelectedMoveCategory('Tutte');
                  }}
                  className="text-xs text-rose-400 hover:underline cursor-pointer"
                >
                  Resetta tutti i filtri
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: ENCICLOPEDIA ABILITÀ (Italiano con Trigger, Meccaniche GDR)    */}
      {/* ==================================================================== */}
      {activeTab === 'weaknesses' && <TypeEffectivenessChart />}

      {activeTab === 'abilities' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Search & Type Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={abilitySearch}
                onChange={(e) => setAbilitySearch(e.target.value)}
                placeholder="Cerca abilità per nome in italiano, momento di innesco o descrizione..."
                className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-9 pr-4 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-purple-500/50 font-mono"
              />
              {abilitySearch && (
                <button
                  onClick={() => setAbilitySearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs"
                >
                  ×
                </button>
              )}
            </div>

            {/* Ability Type Filter */}
            <div className="flex items-center gap-1.5 shrink-0 bg-slate-900 p-1 rounded-lg border border-slate-800 text-[11px] font-mono">
              {['Tutte', ...new Set(activeAbilities.map((ability) => ability.type))].map((typ) => (
                <button
                  key={typ}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setSelectedAbilityType(typ);
                  }}
                  className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                    selectedAbilityType === typ
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {typ === 'Passiva' && '🟢 '}
                  {typ === 'Attiva' && '🔵 '}
                  {typ === 'Reazione' && '🟣 '}
                  {typ}
                </button>
              ))}
            </div>
          </div>

          {/* Abilities Summary */}
          <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
            <span>
              Visualizzate <strong className="text-slate-200">{filteredAbilities.length}</strong> abilità Pokémon in italiano
            </span>
            <span className={`text-[11px] flex items-center gap-1.5 ${isMasterAbilitiesLive ? 'text-cyan-300' : 'text-slate-400'}`}>
              {isMasterAbilitiesLive && <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />}
              <span>
                {isMasterAbilitiesLive
                  ? `Collegato a "Enciclopedia Abilità" (MariaDB · agg. ${masterEncyclopedias?.lastUpdated})`
                  : 'Regole e inneschi di attivazione per sessioni GDR'}
              </span>
            </span>
          </div>

          {/* Abilities Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[62vh] overflow-y-auto pr-1">
            {filteredAbilities.map((ab) => (
              <div
                key={ab.id}
                className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-slate-700 transition-all flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-100 font-mono">
                        {ab.name}
                      </h4>
                      {ab.nameEn && (
                        <span className="text-[10px] text-slate-400 font-mono italic">
                          en: {ab.nameEn}
                        </span>
                      )}
                    </div>

                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border font-semibold shrink-0 ${
                        ab.type === 'Passiva'
                          ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                          : ab.type === 'Attiva'
                          ? 'bg-blue-950/60 text-blue-300 border-blue-500/40'
                          : 'bg-purple-950/60 text-purple-300 border-purple-500/40'
                      }`}
                    >
                      {ab.type}
                    </span>
                  </div>

                  {/* Trigger Box (mostrato solo se presente nel foglio) */}
                  {ab.trigger && ab.trigger.trim() && ab.trigger.trim() !== '-' && (
                    <div className="mt-2.5 p-2 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono space-y-0.5">
                      <span className="text-slate-400 uppercase text-[9px] block">
                        Innesco / Trigger:
                      </span>
                      <span className="text-cyan-300 font-medium">
                        {ab.trigger}
                      </span>
                    </div>
                  )}

                  {ab.mechanicalEffects && (
                    <p className="text-[11px] text-slate-300 mt-2.5 leading-relaxed whitespace-pre-line">
                      {ab.mechanicalEffects}
                    </p>
                  )}
                  {ab.sourcePage && <span className="text-[10px] text-slate-400">p. {ab.sourcePage}</span>}

                  {/* Description */}
                  {ab.description && ab.description.trim() ? (
                    <p className="text-[11px] text-slate-300 mt-2.5 leading-relaxed whitespace-pre-line">
                      {ab.description}
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-500 italic mt-2.5 font-mono">
                      Nessuna descrizione inserita nel foglio.
                    </p>
                  )}
                </div>
              </div>
            ))}

            {filteredAbilities.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-400 font-mono space-y-2">
                <Zap className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-sm">Nessuna abilità corrisponde ai filtri impostati.</p>
                <button
                  onClick={() => {
                    setAbilitySearch('');
                    setSelectedAbilityType('Tutte');
                  }}
                  className="text-xs text-purple-400 hover:underline cursor-pointer"
                >
                  Resetta tutti i filtri
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Corporate Credo */}
      <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 font-mono gap-2">
        <div className="flex items-center gap-2">
          <SilphLogo size={16} className="text-cyan-400" />
          <span>SILPH CORPORATION · Saffron City · Kanto</span>
        </div>
        <div className="flex items-center gap-4 text-[11px]">
          <span>INNOVAZIONE</span>
          <span>/</span>
          <span>SICUREZZA</span>
          <span>/</span>
          <span className="text-cyan-300 font-semibold">UN MONDO PIÙ VICINO</span>
        </div>
      </div>

      {/* Conferma aggiunta strumento in Borsa & sincronizzazione TRNR */}
      <AddToBagConfirmModal
        item={addModalItem}
        isOpen={Boolean(addModalItem)}
        onClose={() => {
          setAddModalItem(null);
          setIsMensaPurchase(false);
          setAddModalFromWarehouse(false);
          setAddModalWarehouseStock(undefined);
        }}
        isFromWarehouse={addModalFromWarehouse}
        isFromMensa={isMensaPurchase}
        mensaPrice={isMensaPurchase ? Number((addModalItem?.cost ?? '').replace(/\D/g, '')) : 0}
        availableWarehouseStock={addModalWarehouseStock}
        currentItems={borsaItems}
        onItemsUpdated={async (nextItems, msg, alreadySaved, trainerId) => {
          await onBorsaItemsChange?.(nextItems, alreadySaved, trainerId);
          setBagNotice(msg);
          setTimeout(() => setBagNotice(null), 4500);
        }}
        onWarehouseStockUpdated={onRefreshMasterEncyclopedias}
      />
    </div>
  );
}

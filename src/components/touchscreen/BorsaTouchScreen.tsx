import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Backpack,
  Search,
  RefreshCw,
  ArrowLeft,
  HeartPulse,
  CircleDot,
  Compass,
  Apple,
  Swords,
  Box,
  FileSpreadsheet,
  CheckCircle2,
  Lock,
  Plus,
  Minus,
  CheckSquare,
  Square,
  Package,
  Layers,
  Save,
  AlertCircle,
  Cloud,
  ShieldAlert,
  Sparkles,
  BookOpen,
  X,
  ArrowRightLeft,
  Users,
  Archive
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import {
  BorsaItem,
  PotionUnit,
  TrainerStatus,
  fetchBorsaFromSheet,
  syncBorsaToSheet,
  updateBorsaItemQuantityOnSheet,
  transferItemBetweenTrnrSheets,
  transferItemToMasterWarehouse,
  SheetItemCatalogEntry
} from '../../services/googleDrivePokemon';
import {
  ArchiveTrnrTarget,
  TrnrSpreadsheetOption,
  fetchArchiveTrnrTransferTargets,
  saveTrnrSpreadsheetMapping,
  getCampaignFolderId
} from '../../services/driveArchiveService';
import {
  buildUnifiedEncyclopediaItems,
  getItemLookupKeys,
  isPlaceholderDescription
} from '../../data/pokeroleItemsDatabase';
import type { ItalianItemEntry } from '../../data/encyclopediaData';
import { normalizeItemKey, resolveMergedItemImageUrl } from '../../services/pokeApiItemService';
import { AddToBagConfirmModal } from '../AddToBagConfirmModal';
import { getCachedAccessToken } from '../../services/googleAuth';

const MAGAZZINO_SILPH_TARGET_ID = '__MAGAZZINO_SILPH__';

interface BorsaTouchScreenProps {
  onBack: () => void;
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  accessToken?: string | null;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  masterSpreadsheetId?: string | null;
  trainerStatus?: TrainerStatus | null;
  items?: BorsaItem[];
  isFromSheet?: boolean;
  itemCatalog?: SheetItemCatalogEntry[];
  masterEncyclopediaItems?: ItalianItemEntry[];
  onRefreshMasterEncyclopedias?: () => Promise<void> | void;
  onRefreshBorsa?: () => Promise<void>;
  onOpenDriveSync?: () => void;
  onItemsChange?: (items: BorsaItem[]) => void;
  onSignIn?: () => Promise<void> | void;
  user?: any;
}

type SectionTab = 'TUTTI' | 'BORSA' | 'HEALING' | 'TASCA';
type EnrichedBorsaItem = BorsaItem & { masterEffect?: string; isFromMasterSheet?: boolean };

export function BorsaTouchScreen({
  onBack,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  masterSpreadsheetId,
  trainerStatus,
  items: initialItems,
  isFromSheet = false,
  itemCatalog = [],
  masterEncyclopediaItems,
  onRefreshMasterEncyclopedias,
  onRefreshBorsa,
  onOpenDriveSync,
  onItemsChange,
  onSignIn
}: BorsaTouchScreenProps) {
  // Local list with possible manual session modifications
  // When not signed in to Google (!accessToken), Borsa displays NO items ([]).
  const [items, setItems] = useState<BorsaItem[]>(() => {
    if (!accessToken) return [];
    return initialItems && initialItems.length > 0 ? initialItems : [];
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SectionTab>('TUTTI');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshSuccess, setRefreshSuccess] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  // Sync state with Google Sheets
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [catalog, setCatalog] = useState<SheetItemCatalogEntry[]>(itemCatalog || []);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [addModalItem, setAddModalItem] = useState<ItalianItemEntry | null>(null);

  // Transfer item to another TRNR (from ARCHIVE folders)
  const [transferModalItem, setTransferModalItem] = useState<BorsaItem | null>(null);
  const [trnrTargets, setTrnrTargets] = useState<ArchiveTrnrTarget[]>([]);
  const [allDriveSpreadsheets, setAllDriveSpreadsheets] = useState<TrnrSpreadsheetOption[]>([]);
  const [isLoadingTrnrTargets, setIsLoadingTrnrTargets] = useState(false);
  const [trnrTargetsError, setTrnrTargetsError] = useState<string | null>(null);
  const [selectedTargetFolderId, setSelectedTargetFolderId] = useState<string>('');
  const [overrideTargetSheetId, setOverrideTargetSheetId] = useState<string>('');
  const [transferQty, setTransferQty] = useState<number>(1);
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  const hasMasterEncItems = Boolean(masterEncyclopediaItems && masterEncyclopediaItems.length > 0);
  const unifiedEncyclopediaItems = useMemo(() => {
    if (masterEncyclopediaItems && masterEncyclopediaItems.length > 0) {
      return masterEncyclopediaItems;
    }
    return buildUnifiedEncyclopediaItems(catalog);
  }, [masterEncyclopediaItems, catalog]);

  const bagQtyByKey = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((it) => {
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
  }, [items]);

  // Lookup map from Master Sheet "Enciclopedia Strumenti" so Borsa items always reflect Google Sheet descriptions & images
  const masterEncByKey = useMemo(() => {
    const map = new Map<string, ItalianItemEntry>();
    (masterEncyclopediaItems || []).forEach((entry) => {
      const keys = getItemLookupKeys(entry.name);
      keys.forEach((k) => {
        if (k && !map.has(k)) {
          map.set(k, entry);
        }
      });
    });
    return map;
  }, [masterEncyclopediaItems]);

  const enrichedItems = useMemo<EnrichedBorsaItem[]>(() => {
    if (masterEncByKey.size === 0) return items;
    return items.map((item) => {
      const lookupKeys = getItemLookupKeys(item.name);
      let masterMatch: ItalianItemEntry | undefined;
      for (const k of lookupKeys) {
        const hit = masterEncByKey.get(k);
        if (hit) {
          masterMatch = hit;
          break;
        }
      }
      if (!masterMatch) return item;

      const masterHasDesc = !isPlaceholderDescription(masterMatch.description);
      const masterEff = masterMatch.effect && masterMatch.effect.trim() ? masterMatch.effect.trim() : '';
      const resolvedDesc = masterHasDesc
        ? masterMatch.description
        : masterEff || item.description;
      const resolvedImg =
        resolveMergedItemImageUrl(item.name, masterMatch.imageUrl || item.imageUrl) ||
        masterMatch.imageUrl ||
        item.imageUrl;

      return {
        ...item,
        description: resolvedDesc,
        category: masterMatch.category || item.category,
        imageUrl: resolvedImg,
        masterEffect: masterEff && masterEff !== resolvedDesc ? masterEff : undefined,
        isFromMasterSheet: true
      };
    });
  }, [items, masterEncByKey]);

  // Refresh Master Enciclopedia Strumenti when opening Borsa so sheet edits appear immediately
  useEffect(() => {
    if (accessToken && onRefreshMasterEncyclopedias) {
      Promise.resolve(onRefreshMasterEncyclopedias()).catch(() => {});
    }
  }, [accessToken]);

  // Sync state if initialItems prop or accessToken changes from parent
  useEffect(() => {
    if (!accessToken) {
      setItems([]);
      setCatalog([]);
    } else {
      setItems(initialItems && initialItems.length > 0 ? initialItems : []);
      if (itemCatalog && itemCatalog.length > 0) {
        setCatalog(itemCatalog);
      }
    }
  }, [accessToken, initialItems, itemCatalog]);

  // Automatically schedules a batch update to Google Sheets (TRNR tab) when items are changed
  const scheduleSheetSync = (updatedItems: BorsaItem[]) => {
    if (onItemsChange) {
      onItemsChange(updatedItems);
    }
    if (!spreadsheetId) return;

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    setSyncStatus('syncing');
    syncTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await syncBorsaToSheet(accessToken, spreadsheetId, updatedItems);
        if (res.success) {
          setSyncStatus('synced');
          const now = new Date();
          const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
          setLastSyncTime(t);
          setSyncError(null);
        } else {
          setSyncStatus('error');
          setSyncError(res.message || 'Errore salvataggio Google Sheet');
        }
      } catch (err: any) {
        setSyncStatus('error');
        setSyncError(err.message || 'Errore di connessione');
      }
    }, 600);
  };

  // Immediate manual sync to sheet
  const handleForceSyncToSheet = async () => {
    pokelarAudio.playClick();
    if (!spreadsheetId) {
      setSyncError('Nessun Google Sheet collegato. Clicca su "Scheda" per collegare Drive.');
      setSyncStatus('error');
      return;
    }
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const res = await syncBorsaToSheet(accessToken, spreadsheetId, items);
      if (res.success) {
        pokelarAudio.playSuccessChirp();
        setSyncStatus('synced');
        const now = new Date();
        const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        setLastSyncTime(t);
        setRefreshSuccess(`Sincronizzato sul Foglio TRNR alle ${t}`);
        setTimeout(() => setRefreshSuccess(null), 3500);
      } else {
        pokelarAudio.playFailBeep();
        setSyncStatus('error');
        setSyncError(res.message || 'Errore sincronizzazione');
      }
    } catch (err: any) {
      pokelarAudio.playFailBeep();
      setSyncStatus('error');
      setSyncError(err.message || 'Errore durante il salvataggio');
    }
  };

  const handleManualRefresh = async () => {
    pokelarAudio.playClick();
    setRefreshSuccess(null);
    setRefreshError(null);

    if (onRefreshBorsa) {
      setIsRefreshing(true);
      try {
        await Promise.all([
          onRefreshBorsa(),
          onRefreshMasterEncyclopedias ? Promise.resolve(onRefreshMasterEncyclopedias()).catch(() => {}) : Promise.resolve()
        ]);
        pokelarAudio.playSuccessChirp();
        setRefreshSuccess('Sincronizzato dal Foglio TRNR');
        setSyncStatus('synced');
        const now = new Date();
        setLastSyncTime(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
        setTimeout(() => setRefreshSuccess(null), 3500);
      } catch (err: any) {
        pokelarAudio.playFailBeep();
        setRefreshError(err.message || 'Errore nella sincronizzazione TRNR');
      } finally {
        setIsRefreshing(false);
      }
      return;
    }

    if (!spreadsheetId) {
      setRefreshError('Nessun Google Sheet collegato. Clicca su "Collega Drive".');
      return;
    }

    setIsRefreshing(true);
    try {
      const res = await fetchBorsaFromSheet(accessToken || null, spreadsheetId);
      setItems(res.items);
      if (res.itemCatalog && res.itemCatalog.length > 0) {
        setCatalog(res.itemCatalog);
      }
      if (onItemsChange) onItemsChange(res.items);
      pokelarAudio.playSuccessChirp();
      const itemNote = res.itemSheetFound ? ' + foglio "Item"' : '';
      setRefreshSuccess(`Aggiornato alle ${res.lastUpdated} (${res.sheetName}${itemNote})`);
      setSyncStatus('synced');
      setLastSyncTime(res.lastUpdated);
      setTimeout(() => setRefreshSuccess(null), 3500);
    } catch (err: any) {
      pokelarAudio.playFailBeep();
      setRefreshError(err.message || 'Errore durante la lettura del foglio TRNR.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleAdjustQuantity = async (itemId: string, delta: number) => {
    pokelarAudio.playClick();
    const target = items.find((it) => it.id === itemId);
    if (!target) return;

    let targetNewQty = 0;
    let updatedTargetItem: BorsaItem;

    if (target.section === 'HEALING') {
      const maxU = target.maxUses || 2;
      const currentUnits = target.units && target.units.length > 0
        ? target.units
        : [{ unitIndex: 1, maxUses: maxU, usedCount: target.usedCount || 0 }];

      let newUnits: PotionUnit[];
      if (delta > 0) {
        newUnits = [
          ...currentUnits,
          { unitIndex: currentUnits.length + 1, maxUses: maxU, usedCount: 0 }
        ];
      } else {
        newUnits = currentUnits.slice(0, -1);
      }

      const totalUsed = newUnits.reduce((acc, u) => acc + u.usedCount, 0);
      updatedTargetItem = {
        ...target,
        quantity: newUnits.length,
        units: newUnits,
        usedCount: totalUsed
      };
      targetNewQty = newUnits.length;
    } else {
      const currentQty = typeof target.quantity === 'number' ? target.quantity : parseInt(String(target.quantity).replace(/\D/g, ''), 10) || 1;
      targetNewQty = Math.max(0, currentQty + delta);
      updatedTargetItem = { ...target, quantity: targetNewQty };
    }

    const nextItems =
      targetNewQty <= 0
        ? items.filter((it) => it.id !== itemId)
        : items.map((it) => (it.id === itemId ? updatedTargetItem : it));
    setItems(nextItems);
    if (onItemsChange) {
      onItemsChange(nextItems);
    }

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }

    // Auto-sync immediately directly to Google Sheet (TRNR)
    const targetToken = accessToken || getCachedAccessToken();
    const targetSheetId = spreadsheetId || (typeof localStorage !== 'undefined' ? localStorage.getItem('pokelar_spreadsheet_id') : null);
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const res = await updateBorsaItemQuantityOnSheet(targetToken, targetSheetId, updatedTargetItem, targetNewQty);
      if (res.success) {
        pokelarAudio.playSuccessChirp();
        setSyncStatus('synced');
        const now = new Date();
        const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        setLastSyncTime(t);
        setRefreshSuccess(res.message);
        setTimeout(() => setRefreshSuccess(null), 3500);
      } else {
        setSyncStatus('error');
        setSyncError(res.message);
      }
    } catch (err: any) {
      setSyncStatus('error');
      setSyncError(err.message || 'Errore salvataggio quantità');
    }

    // Schedule backup batch sync only when quantity > 0 (so deleted rows stay cleared)
    if (targetNewQty > 0) {
      scheduleSheetSync(nextItems);
    }
  };

  // Toggle checkbox / spunta on a specific potion bottle (unit)
  const handleToggleUnitSpunta = (itemId: string, unitIndex: number, checkIndex: number) => {
    pokelarAudio.playClick();
    setItems((prev) => {
      const next = prev.map((it) => {
        if (it.id === itemId) {
          const maxU = it.maxUses || 2;
          const currentUnits: PotionUnit[] = it.units && it.units.length > 0
            ? [...it.units]
            : [{ unitIndex: 1, maxUses: maxU, usedCount: it.usedCount || 0 }];

          const nextUnits = currentUnits.map((u) => {
            if (u.unitIndex === unitIndex) {
              const currentUsed = u.usedCount;
              let nextUsed: number;
              if (checkIndex < currentUsed) {
                nextUsed = checkIndex;
              } else {
                nextUsed = checkIndex + 1;
              }
              return {
                ...u,
                usedCount: Math.min(Math.max(0, nextUsed), u.maxUses)
              };
            }
            return u;
          });

          const totalUsed = nextUnits.reduce((acc, u) => acc + u.usedCount, 0);
          return {
            ...it,
            units: nextUnits,
            usedCount: totalUsed
          };
        }
        return it;
      });
      scheduleSheetSync(next);
      return next;
    });
  };

  // Consume 1 dose on the first available bottle
  const handleUseSingleDose = (itemId: string) => {
    pokelarAudio.playSuccessChirp();
    setItems((prev) => {
      const next = prev.map((it) => {
        if (it.id === itemId) {
          const maxU = it.maxUses || 2;
          const currentUnits: PotionUnit[] = it.units && it.units.length > 0
            ? [...it.units]
            : [{ unitIndex: 1, maxUses: maxU, usedCount: it.usedCount || 0 }];

          let doseConsumed = false;
          const nextUnits = currentUnits.map((u) => {
            if (!doseConsumed && u.usedCount < u.maxUses) {
              doseConsumed = true;
              return { ...u, usedCount: u.usedCount + 1 };
            }
            return u;
          });

          const totalUsed = nextUnits.reduce((acc, u) => acc + u.usedCount, 0);
          return {
            ...it,
            units: nextUnits,
            usedCount: totalUsed
          };
        }
        return it;
      });
      scheduleSheetSync(next);
      return next;
    });
  };

  // Reset all doses for all bottles of this potion
  const handleResetAllDoses = (itemId: string) => {
    pokelarAudio.playClick();
    setItems((prev) => {
      const next = prev.map((it) => {
        if (it.id === itemId) {
          const maxU = it.maxUses || 2;
          const currentUnits: PotionUnit[] = it.units && it.units.length > 0
            ? [...it.units]
            : [{ unitIndex: 1, maxUses: maxU, usedCount: 0 }];

          const nextUnits = currentUnits.map((u) => ({ ...u, usedCount: 0 }));
          return {
            ...it,
            units: nextUnits,
            usedCount: 0
          };
        }
        return it;
      });
      scheduleSheetSync(next);
      return next;
    });
  };

  // Quantity formatter: ensures "x1", "x2", etc.
  const loadTrnrTargets = async () => {
    const token = accessToken || getCachedAccessToken();
    if (!token) {
      setTrnrTargetsError('Accesso Google richiesto per leggere le cartelle TRNR di ARCHIVE.');
      return;
    }
    setIsLoadingTrnrTargets(true);
    setTrnrTargetsError(null);
    try {
      const res = await fetchArchiveTrnrTransferTargets(
        token,
        spreadsheetId,
        trainerStatus?.name,
        spreadsheetTitle,
        getCampaignFolderId()
      );
      setTrnrTargets(res.targets);
      setAllDriveSpreadsheets(res.allSpreadsheets);

      const candidates = res.targets.filter((t) => !t.isSelf);
      const preferred = candidates.find((t) => t.matchedSpreadsheet) || candidates[0];
      setSelectedTargetFolderId((prev) => {
        if (prev === MAGAZZINO_SILPH_TARGET_ID) return prev;
        if (preferred) {
          setOverrideTargetSheetId(preferred.matchedSpreadsheet?.id || '');
          return preferred.folder.id;
        }
        setOverrideTargetSheetId('');
        return MAGAZZINO_SILPH_TARGET_ID;
      });
    } catch (err: any) {
      setTrnrTargetsError(err?.message || 'Errore lettura cartelle TRNR da ARCHIVE.');
    } finally {
      setIsLoadingTrnrTargets(false);
    }
  };

  const handleOpenTransferModal = (item: BorsaItem) => {
    pokelarAudio.playClick();
    setTransferModalItem(item);
    setTransferQty(1);
    setTransferError(null);
    loadTrnrTargets();
  };

  const handleConfirmTransfer = async () => {
    if (!transferModalItem) return;
    const token = accessToken || getCachedAccessToken();
    const isWarehouseDestination = selectedTargetFolderId === MAGAZZINO_SILPH_TARGET_ID;

    if (isWarehouseDestination) {
      setIsTransferring(true);
      setTransferError(null);
      try {
        const res = await transferItemToMasterWarehouse({
          accessToken: token,
          sourceSpreadsheetId: spreadsheetId,
          sourceItems: items,
          masterSpreadsheetId,
          item: transferModalItem as EnrichedBorsaItem,
          transferQuantity: transferQty
        });

        if (!res.success) {
          pokelarAudio.playFailBeep();
          setTransferError(res.message);
          return;
        }

        pokelarAudio.playSuccessChirp();
        setItems(res.nextSourceItems);
        onItemsChange?.(res.nextSourceItems);
        setSyncStatus('synced');
        const now = new Date();
        setLastSyncTime(
          `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
        );
        setRefreshSuccess(res.message);
        setTimeout(() => setRefreshSuccess(null), 4500);
        setTransferModalItem(null);
        await onRefreshMasterEncyclopedias?.();
      } catch (err: any) {
        pokelarAudio.playFailBeep();
        setTransferError(err?.message || 'Errore durante il trasferimento nel Magazzino Silph.');
      } finally {
        setIsTransferring(false);
      }
      return;
    }

    const selectedTarget = trnrTargets.find((t) => t.folder.id === selectedTargetFolderId);
    const targetSheetId = overrideTargetSheetId || selectedTarget?.matchedSpreadsheet?.id || '';
    const targetTrnrName = selectedTarget?.folder.name || 'TRNR Destinatario';

    if (!targetSheetId) {
      setTransferError(`Seleziona il Foglio Google collegato a ${targetTrnrName}.`);
      return;
    }

    if (selectedTarget && overrideTargetSheetId) {
      saveTrnrSpreadsheetMapping(selectedTarget.folder.id, overrideTargetSheetId);
    }

    setIsTransferring(true);
    setTransferError(null);

    try {
      const res = await transferItemBetweenTrnrSheets({
        accessToken: token,
        sourceSpreadsheetId: spreadsheetId,
        sourceItems: items,
        targetSpreadsheetId: targetSheetId,
        targetTrnrName,
        item: transferModalItem,
        transferQuantity: transferQty
      });

      if (!res.success) {
        pokelarAudio.playFailBeep();
        setTransferError(res.message);
        return;
      }

      pokelarAudio.playSuccessChirp();
      setItems(res.nextSourceItems);
      onItemsChange?.(res.nextSourceItems);
      setSyncStatus('synced');
      const now = new Date();
      setLastSyncTime(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      );
      setRefreshSuccess(res.message);
      setTimeout(() => setRefreshSuccess(null), 4500);
      setTransferModalItem(null);
    } catch (err: any) {
      pokelarAudio.playFailBeep();
      setTransferError(err?.message || 'Errore durante il trasferimento dell\'oggetto.');
    } finally {
      setIsTransferring(false);
    }
  };

  const formatQty = (qty: number | string) => {
    if (typeof qty === 'number') return `x${qty}`;
    const clean = String(qty).trim();
    if (clean.toLowerCase().startsWith('x')) return clean.toLowerCase();
    return `x${clean}`;
  };

  // Category Icon helper
  const getCategoryIcon = (item: BorsaItem) => {
    if (item.section === 'HEALING' || item.category.toLowerCase().includes('healing')) {
      return <HeartPulse className="w-3.5 h-3.5 text-rose-400" />;
    }
    if (item.section === 'TASCA' || item.category.toLowerCase().includes('tasca')) {
      return <Package className="w-3.5 h-3.5 text-cyan-400" />;
    }
    const c = item.category.toLowerCase();
    if (c.includes('ball')) return <CircleDot className="w-3.5 h-3.5 text-rose-400" />;
    if (c.includes('medicin') || c.includes('cura')) return <HeartPulse className="w-3.5 h-3.5 text-emerald-400" />;
    if (c.includes('base') || c.includes('mappa') || c.includes('chiave')) return <Compass className="w-3.5 h-3.5 text-cyan-400" />;
    if (c.includes('bacca') || c.includes('berry')) return <Apple className="w-3.5 h-3.5 text-amber-400" />;
    if (c.includes('lotta') || c.includes('difesa') || c.includes('attacco')) return <Swords className="w-3.5 h-3.5 text-orange-400" />;
    return <Box className="w-3.5 h-3.5 text-indigo-400" />;
  };

  const getCategoryBadge = (item: BorsaItem) => {
    if (item.section === 'HEALING' || item.category.toLowerCase() === 'healing') {
      return {
        label: 'Healing',
        cls: 'bg-rose-950/80 text-rose-300 border-rose-500/40'
      };
    }
    if (item.section === 'TASCA' || item.category.toLowerCase() === 'tasca') {
      return {
        label: 'Tasca',
        cls: 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40'
      };
    }
    return {
      label: item.category || 'Oggetti tenuti',
      cls: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/30'
    };
  };

  // Helper to check if an item has zero quantity (e.g. "x0", "0", 0, or empty units for healing)
  const isZeroQty = (item: BorsaItem): boolean => {
    if (typeof item.quantity === 'number') {
      return item.quantity <= 0;
    }
    const clean = String(item.quantity || '').trim().toLowerCase();
    if (clean === 'x0' || clean === '0' || clean === 'x 0' || clean === '0x' || clean === '-0' || clean === '') {
      return true;
    }
    const num = parseInt(clean.replace(/\D/g, ''), 10);
    return !isNaN(num) && num <= 0;
  };

  // Filter items based on active tab and search query
  const filteredItems = useMemo<EnrichedBorsaItem[]>(() => {
    return enrichedItems.filter((item) => {
      // Regola: Pozioni, Super Pozioni, Iper Pozioni (e in generale strumenti a q.tà 0 / x0) non devono comparire
      if (isZeroQty(item)) return false;
      if (item.section === 'HEALING' && item.units && item.units.length === 0) return false;

      // Tab filter
      if (activeTab === 'BORSA' && item.section !== 'BORSA') return false;
      if (activeTab === 'HEALING' && item.section !== 'HEALING') return false;
      if (activeTab === 'TASCA' && item.section !== 'TASCA') return false;

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesDesc = (item.description || '').toLowerCase().includes(q);
        const matchesEffect = (item.masterEffect || '').toLowerCase().includes(q);
        const matchesCat = (item.category || '').toLowerCase().includes(q);
        if (!matchesName && !matchesDesc && !matchesEffect && !matchesCat) return false;
      }

      return true;
    });
  }, [enrichedItems, activeTab, searchQuery]);

  // Counts by section (excluding items with x0 / 0 quantity)
  const countHeld = enrichedItems.filter((it) => it.section === 'BORSA' && !isZeroQty(it)).length;
  const countHealing = enrichedItems.filter((it) => it.section === 'HEALING' && !isZeroQty(it) && (!it.units || it.units.length > 0)).length;
  const countTasca = enrichedItems.filter((it) => it.section === 'TASCA' && !isZeroQty(it)).length;
  const totalCount = countHeld + countHealing + countTasca;

  return (
    <div className="space-y-3">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-sm shadow-emerald-950/50">
            <Backpack className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-100 uppercase tracking-wider font-display">
                BORSA
              </span>
              <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${
                !accessToken
                  ? 'bg-amber-950 text-amber-300 border-amber-500/30'
                  : 'bg-emerald-950 text-emerald-300 border-emerald-500/30'
              }`}>
                {!accessToken ? 'ACCESSO RICHIESTO' : 'STATUS'}
              </span>
            </div>
            {/* User requirement: "In Borsa nella descrizione metti solo 'Oggetti tenuti dal giocatore'" */}
            <div className="text-[10px] text-slate-400 font-mono">
              Oggetti tenuti dal giocatore
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            title="Ricarica inventario TRNR da Google Sheets"
            className="p-1 rounded bg-slate-900 text-emerald-400 hover:text-emerald-300 border border-slate-800 hover:border-emerald-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors disabled:opacity-50 cursor-pointer"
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

      {!accessToken ? (
        /* Auth Required Screen: Borsa items are hidden until Google sign-in */
        <div className="p-4 sm:p-5 bg-slate-900/95 rounded-xl border border-amber-500/40 text-left space-y-3.5 shadow-lg">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <ShieldAlert className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-100 flex items-center gap-1.5 uppercase font-display">
                <span>AVVISO DI SISTEMA: AUTENTICAZIONE GOOGLE RICHIESTA</span>
              </h3>
              <p className="text-[11px] text-amber-300 font-mono mt-0.5">
                Nessun inventario Borsa visualizzabile senza accesso Google
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Per visualizzare gli oggetti tenuti, le pozioni di cura e gli strumenti della tua Borsa,
            effettua l'accesso con il tuo account Google e collega il foglio Google Drive con la tua scheda RPG (foglio TRNR).
          </p>

          <div className="p-3 bg-slate-950/80 rounded-lg border border-slate-800 space-y-1.5 text-[11px] font-mono text-slate-400">
            <div className="text-emerald-400 font-bold uppercase text-[10px] tracking-wider">
              Sincronizzazione Dati Borsa (Foglio TRNR):
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span className="text-emerald-400">✓</span>
              <span><strong>Oggetti tenuti dal giocatore:</strong> Poké Ball, bacche, pietre, strumenti ed equipaggiamento</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span className="text-emerald-400">✓</span>
              <span><strong>Flaconi e Pozioni di cura:</strong> Monitoraggio dosi per flacone con spunte di utilizzo</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span className="text-emerald-400">✓</span>
              <span><strong>Tasca del giocatore:</strong> Strumenti ad accesso rapido per emergenze sul campo</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span className="text-emerald-400">✓</span>
              <span><strong>Sincronizzazione Automatica:</strong> Ogni variazione di quantità viene salvata all'istante</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <button
              onClick={() => {
                pokelarAudio.playClick();
                if (onSignIn) {
                  onSignIn();
                } else if (onOpenDriveSync) {
                  onOpenDriveSync();
                }
              }}
              className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 font-bold text-xs rounded-lg shadow-md flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer font-mono"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Accedi con Google</span>
            </button>

            {onOpenDriveSync && (
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  onOpenDriveSync();
                }}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-750 text-cyan-400 border border-cyan-500/40 font-semibold text-xs rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer font-mono"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Collega Foglio Google Drive</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Linked Spreadsheet Notice if authenticated but spreadsheet not selected yet */}
          {!spreadsheetId && (
            <div className="p-3 bg-slate-900/90 rounded-xl border border-cyan-500/40 text-left space-y-2">
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shrink-0">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-100 uppercase font-display">
                    Collega il Foglio Google Drive (TRNR)
                  </h4>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Accesso Google attivo. Per caricare gli strumenti della tua Borsa, seleziona il foglio di calcolo della campagna RPG contenente la scheda TRNR.
                  </p>
                </div>
              </div>
              {onOpenDriveSync && (
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    onOpenDriveSync();
                  }}
                  className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 transition-all cursor-pointer font-mono"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Seleziona Foglio su Drive</span>
                </button>
              )}
            </div>
          )}

          {/* Sync Status Info Bar */}
      <div className="flex items-center justify-between px-2.5 py-1.5 bg-slate-900/90 rounded-xl border border-slate-800 text-[11px] font-mono">
        <div className="flex items-center gap-2">
          {syncStatus === 'syncing' ? (
            <div className="flex items-center gap-1.5 text-cyan-300">
              <RefreshCw className="w-3 h-3 animate-spin text-cyan-400" />
              <span>Sincronizzazione col Foglio Google TRNR...</span>
            </div>
          ) : syncStatus === 'synced' ? (
            <div className="flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              <span>Sincronizzato sul Foglio TRNR {lastSyncTime && `(ore ${lastSyncTime})`}</span>
            </div>
          ) : syncStatus === 'error' ? (
            <div className="flex items-center gap-1.5 text-rose-400">
              <AlertCircle className="w-3 h-3 text-rose-400" />
              <span className="truncate max-w-[210px]">{syncError || 'Errore sincronizzazione'}</span>
              <button
                onClick={handleForceSyncToSheet}
                className="text-cyan-300 underline text-[10px] cursor-pointer font-bold"
              >
                Riprova
              </button>
            </div>
          ) : isFromSheet ? (
            <div className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Scheda TRNR Sincronizzata</span>
            </div>
          ) : spreadsheetId ? (
            <div className="flex items-center gap-1.5 text-cyan-300">
              <span className="w-2 h-2 rounded-full bg-cyan-400" />
              <span>Foglio Connesso · Modifiche auto-sincronizzate</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-amber-300">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>Dati Inventario Silph Co.</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {items.some((it) => it.isFromItemSheet) && (
            <span
              className="text-[10px] text-amber-300 bg-amber-950/60 border border-amber-500/40 px-1.5 py-0.5 rounded font-mono flex items-center gap-1"
              title="Descrizioni lette dal foglio Google 'Item'"
            >
              <Sparkles className="w-2.5 h-2.5 text-amber-400" />
              <span>Foglio "Item"</span>
            </span>
          )}
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setCatalogModalOpen(true);
            }}
            className="text-[10px] text-cyan-300 hover:text-cyan-200 bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-500/40 hover:border-cyan-400 px-2 py-0.5 rounded flex items-center gap-1 font-mono cursor-pointer transition-colors"
            title="Visualizza l'Enciclopedia degli Strumenti in italiano"
          >
            <BookOpen className="w-3 h-3 text-cyan-400" />
            <span>
              Enciclopedia{' '}
              {hasMasterEncItems
                ? `(${unifiedEncyclopediaItems.length})`
                : catalog.length > 0
                  ? `(${catalog.length})`
                  : 'Strumenti'}
            </span>
          </button>
          <span className="text-slate-400 text-[10px]">
            {totalCount} strumenti totali
          </span>
          {onOpenDriveSync && (
            <button
              onClick={onOpenDriveSync}
              className="text-[10px] text-cyan-400 hover:text-cyan-300 hover:underline flex items-center gap-0.5 cursor-pointer"
              title="Configura connessione Google Sheets"
            >
              <FileSpreadsheet className="w-3 h-3" />
              <span className="hidden sm:inline">Scheda</span>
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {refreshSuccess && (
        <div className="p-2 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2 font-mono">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{refreshSuccess}</span>
        </div>
      )}
      {refreshError && (
        <div className="p-2 rounded-lg bg-rose-950/80 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2 font-mono">
          <Lock className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{refreshError}</span>
        </div>
      )}

      {/* Search Input */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cerca per nome, categoria o descrizione..."
          className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50 font-mono transition-colors"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs font-mono"
          >
            ×
          </button>
        )}
      </div>

      {/* Section Tabs: TUTTI, OGGETTI TENUTI (AY4:BO12), HEALING (AX16:BF26), TASCA (BI16:BO26) */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-[10px] font-mono">
        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('TUTTI');
          }}
          className={`py-1.5 px-1 rounded-lg text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'TUTTI'
              ? 'bg-emerald-600 text-slate-950 font-bold shadow'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
          }`}
        >
          <Layers className="w-3 h-3" />
          <span>Tutti ({totalCount})</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('BORSA');
          }}
          className={`py-1.5 px-1 rounded-lg text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'BORSA'
              ? 'bg-emerald-600 text-slate-950 font-bold shadow'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
          }`}
        >
          <Backpack className="w-3 h-3" />
          <span>Oggetti ({countHeld})</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('HEALING');
          }}
          className={`py-1.5 px-1 rounded-lg text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'HEALING'
              ? 'bg-rose-600 text-white font-bold shadow'
              : 'text-rose-400 hover:text-rose-300 hover:bg-slate-900'
          }`}
        >
          <HeartPulse className="w-3 h-3" />
          <span>Healing ({countHealing})</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveTab('TASCA');
          }}
          className={`py-1.5 px-1 rounded-lg text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'TASCA'
              ? 'bg-cyan-600 text-slate-950 font-bold shadow'
              : 'text-cyan-400 hover:text-cyan-300 hover:bg-slate-900'
          }`}
        >
          <Package className="w-3 h-3" />
          <span>Tasca ({countTasca})</span>
        </button>
      </div>

      {/* Items List */}
      <div className="space-y-2">
        {filteredItems.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
            <Backpack className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="text-xs font-semibold text-slate-300">
              Nessun oggetto trovato
            </div>
            <p className="text-[10px] text-slate-500 max-w-sm mx-auto">
              {searchQuery
                ? `Nessun risultato per "${searchQuery}". Prova un altro termine di ricerca.`
                : 'Nessun elemento presente in questa sezione della scheda TRNR.'}
            </p>
            {(searchQuery || activeTab !== 'TUTTI') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setActiveTab('TUTTI');
                }}
                className="text-[11px] text-emerald-400 hover:underline font-mono cursor-pointer"
              >
                Mostra tutti gli strumenti
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredItems.map((item) => {
              const badge = getCategoryBadge(item);
              const isHealing = item.section === 'HEALING' || item.category === 'Healing';
              const maxUsesPerBottle = item.maxUses || (item.name.toLowerCase().includes('iper') ? 14 : item.name.toLowerCase().includes('super') ? 4 : 2);

              // Bottle units: if item has multiple bottles, each bottle has its own dedicated spunte
              const units: PotionUnit[] = isHealing
                ? (item.units && item.units.length > 0
                    ? item.units
                    : Array.from({
                        length: Math.max(1, typeof item.quantity === 'number' ? item.quantity : 1)
                      }).map((_, uIdx) => ({
                        unitIndex: uIdx + 1,
                        maxUses: maxUsesPerBottle,
                        usedCount: uIdx === 0 ? (item.usedCount || 0) : 0
                      })))
                : [];

              const totalBottles = isHealing ? units.length : (typeof item.quantity === 'number' ? item.quantity : 1);
              const totalUsedDoses = units.reduce((acc, u) => acc + u.usedCount, 0);
              const totalPossibleDoses = units.reduce((acc, u) => acc + u.maxUses, 0);
              const totalRemainingDoses = Math.max(0, totalPossibleDoses - totalUsedDoses);

              return (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border transition-all ${
                    isHealing
                      ? 'bg-slate-900/90 hover:bg-slate-850 border-rose-900/40 hover:border-rose-500/40'
                      : item.section === 'TASCA'
                      ? 'bg-slate-900/90 hover:bg-slate-850 border-cyan-900/40 hover:border-cyan-500/40'
                      : 'bg-slate-900/90 hover:bg-slate-850 border-slate-800 hover:border-emerald-500/40'
                  }`}
                >
                  {/* Item Main Row */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 overflow-hidden p-0.5 relative ${
                        isHealing
                          ? 'bg-rose-950/60 border-rose-800/40'
                          : item.section === 'TASCA'
                          ? 'bg-cyan-950/60 border-cyan-800/40'
                          : 'bg-slate-950 border-slate-800'
                      }`}>
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-contain filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]"
                            style={{ imageRendering: item.imageUrl.startsWith('/assets/aistudio/') ? 'auto' : 'pixelated' }}
                            loading="lazy"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = 'none';
                              const fallback = (e.currentTarget.parentElement?.querySelector('.category-fallback') as HTMLElement);
                              if (fallback) fallback.style.display = 'flex';
                            }}
                          />
                        ) : null}
                        <div className={`category-fallback ${item.imageUrl ? 'hidden' : 'flex'} items-center justify-center w-full h-full`}>
                          {getCategoryIcon(item)}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-100">
                            {item.name}
                          </span>
                          <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {item.isFromMasterSheet ? (
                            <span
                              className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/40 flex items-center gap-0.5"
                              title="Descrizione e immagine lette da 'Enciclopedia Strumenti' sul Foglio Master"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-cyan-400" />
                              <span>Enciclopedia</span>
                            </span>
                          ) : item.isFromItemSheet ? (
                            <span
                              className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-950/80 text-amber-300 border border-amber-500/40 flex items-center gap-0.5"
                              title="Descrizione e dettagli letti dalla scheda 'Item' di Google Sheets"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-amber-400" />
                              <span>Foglio Item</span>
                            </span>
                          ) : null}
                          {isHealing && (
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-950 text-rose-300 border border-rose-500/30">
                              {maxUsesPerBottle} utilizzi/flacone
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                          {item.description}
                        </p>
                        {item.masterEffect && (
                          <p className="text-[10px] text-cyan-300/90 mt-1 leading-snug">
                            <span className="font-mono uppercase font-semibold text-[9px] text-cyan-400 mr-1">
                              Effetto:
                            </span>
                            {item.masterEffect}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Quantity Badge & Controls */}
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex flex-col items-end gap-1">
                        {/* Quantity badge (always formatted with x1, x2, etc.) */}
                        <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-lg border ${
                          isHealing
                            ? 'text-rose-300 bg-rose-950/90 border-rose-500/40'
                            : 'text-emerald-300 bg-emerald-950 border border-emerald-500/40'
                        }`}>
                          {formatQty(totalBottles)}
                        </span>

                        {/* Adjust quantity (+ / -) */}
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleAdjustQuantity(item.id, -1)}
                            className="w-5 h-5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                            title={isHealing ? 'Rimuovi 1 flacone' : 'Consuma 1 unità'}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleAdjustQuantity(item.id, 1)}
                            className="w-5 h-5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                            title={isHealing ? 'Aggiungi 1 flacone' : 'Aggiungi 1 unità'}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Transfer button to another TRNR */}
                        <button
                          type="button"
                          onClick={() => handleOpenTransferModal(item)}
                          className="px-2 py-0.5 rounded-md bg-cyan-950/70 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/40 hover:border-cyan-400 text-[9px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Trasferisci questo oggetto a un altro TRNR (cartelle ARCHIVE)"
                        >
                          <ArrowRightLeft className="w-2.5 h-2.5" />
                          <span>Trasferisci</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Healing Potion Multi-Bottle Section with Spunte */}
                  {isHealing && (
                    <div className="mt-3 pt-2.5 border-t border-rose-900/30 space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="text-slate-400">
                          {totalBottles === 1 ? '1 flacone a disposizione' : `${totalBottles} flaconi a disposizione`} · <strong className="text-rose-300">{totalRemainingDoses}/{totalPossibleDoses}</strong> dosi rimaste
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleUseSingleDose(item.id)}
                            disabled={totalRemainingDoses === 0}
                            className="px-2 py-0.5 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-500/40 text-[9px] font-mono transition-colors disabled:opacity-40 cursor-pointer"
                            title="Consuma 1 dose dal primo flacone disponibile"
                          >
                            -1 Dose
                          </button>
                          <button
                            onClick={() => handleResetAllDoses(item.id)}
                            className="px-1.5 py-0.5 rounded bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[9px] font-mono transition-colors cursor-pointer"
                            title="Ripristina tutte le dosi"
                          >
                            Reset
                          </button>
                        </div>
                      </div>

                      {/* Individual Potion Bottles Breakdown (User requirement: se ho 2 pozioni avrò 2 spunte per la prima e 2 per la seconda) */}
                      <div className="space-y-1.5">
                        {units.map((unit) => {
                          const uMax = unit.maxUses;
                          const uUsed = unit.usedCount;
                          const uRemaining = Math.max(0, uMax - uUsed);
                          const isDepleted = uRemaining === 0;

                          return (
                            <div
                              key={unit.unitIndex}
                              className={`p-2 rounded-lg border transition-all ${
                                isDepleted
                                  ? 'bg-slate-950/80 border-slate-800/80 opacity-70'
                                  : 'bg-slate-950/60 border-rose-900/40'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono mb-1.5">
                                <div className="flex items-center gap-1.5">
                                  <span className={`w-1.5 h-1.5 rounded-full ${isDepleted ? 'bg-slate-600' : 'bg-rose-400'}`} />
                                  <span className="font-bold text-slate-200">
                                    {totalBottles > 1 ? `Flacone #${unit.unitIndex}` : 'Utilizzi Flacone'}
                                  </span>
                                  <span className="text-slate-400">
                                    ({uRemaining}/{uMax} rimasti)
                                  </span>
                                </div>
                                {isDepleted ? (
                                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800">
                                    Esausto
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-500/30">
                                    {uRemaining === uMax ? 'Pieno' : `${uRemaining} ${uRemaining === 1 ? 'dose' : 'dosi'}`}
                                  </span>
                                )}
                              </div>

                              {/* Interactive checkmark boxes (spunte) for this bottle */}
                              <div className={`grid gap-1.5 ${
                                uMax === 14
                                  ? 'grid-cols-7 sm:grid-cols-14'
                                  : uMax === 4
                                  ? 'grid-cols-4 max-w-xs'
                                  : 'grid-cols-2 max-w-[140px]'
                              }`}>
                                {Array.from({ length: uMax }).map((_, cIdx) => {
                                  const isChecked = cIdx < uUsed;
                                  return (
                                    <button
                                      key={cIdx}
                                      onClick={() => handleToggleUnitSpunta(item.id, unit.unitIndex, cIdx)}
                                      className={`h-7 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                                        isChecked
                                          ? 'bg-rose-950/90 border-rose-500/60 text-rose-400 shadow-sm shadow-rose-950'
                                          : 'bg-slate-950/80 border-slate-700/80 hover:border-rose-400/50 text-slate-600 hover:text-rose-300'
                                      }`}
                                      title={`Dose ${cIdx + 1}: ${isChecked ? 'Utilizzata (clicca per deselezionare)' : 'Disponibile (clicca per spuntare)'}`}
                                    >
                                      {isChecked ? (
                                        <CheckSquare className="w-3.5 h-3.5" />
                                      ) : (
                                        <Square className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
        </>
      )}

      {/* Modal: Catalogo completo dal Foglio "Item" */}
      {catalogModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-slate-900 border border-cyan-500/50 rounded-2xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-3.5 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-100 font-display tracking-wider">
                    ENCICLOPEDIA STRUMENTI IN ITALIANO
                  </h3>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {hasMasterEncItems
                      ? `${unifiedEncyclopediaItems.length} strumenti (Foglio Google Master)`
                      : catalog.length > 0
                        ? `${unifiedEncyclopediaItems.length} strumenti ("Foglio Item" + campagna)`
                        : `${unifiedEncyclopediaItems.length} strumenti base Pokérole GDR`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setCatalogModalOpen(false);
                }}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input in modal */}
            <div className="p-3 border-b border-slate-800 bg-slate-900/50">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Cerca strumento per nome, categoria, descrizione o effetto GDR..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 font-mono"
                  autoFocus
                />
              </div>
            </div>

            {/* Items list */}
            <div className="p-3 overflow-y-auto space-y-2 flex-1 max-h-[55vh]">
              {unifiedEncyclopediaItems
                .filter((entry) => {
                  if (!catalogSearch.trim()) return true;
                  const q = catalogSearch.toLowerCase();
                  return (
                    entry.name.toLowerCase().includes(q) ||
                    entry.description.toLowerCase().includes(q) ||
                    (entry.effect && entry.effect.toLowerCase().includes(q)) ||
                    (entry.category && entry.category.toLowerCase().includes(q))
                  );
                })
                .map((entry, idx) => {
                  const ownedQty = bagQtyByKey.get(normalizeItemKey(entry.name)) || 0;
                  return (
                    <div
                      key={`${entry.id || entry.name}-${idx}`}
                      className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-slate-700 flex items-start gap-2.5"
                    >
                      <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 p-0.5 overflow-hidden relative">
                        {entry.imageUrl ? (
                          <img
                            src={entry.imageUrl}
                            alt={entry.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                            style={{ imageRendering: entry.imageUrl.startsWith('/assets/aistudio/') ? 'auto' : 'pixelated' }}
                            loading="lazy"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <Box className="w-4 h-4 text-slate-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="text-xs font-bold text-slate-100 font-mono">
                              {entry.name}
                            </span>
                            {entry.category && (
                              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-700">
                                {entry.category}
                              </span>
                            )}
                            {entry.cost && (
                              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-500/30">
                                {entry.cost}
                              </span>
                            )}
                            {ownedQty > 0 && (
                              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/30">
                                In Borsa: x{ownedQty}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              pokelarAudio.playClick();
                              setAddModalItem(entry);
                            }}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                            title="Aggiungi nella Borsa e sincronizza sul Foglio Google"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Borsa</span>
                          </button>
                        </div>
                        {entry.description && (
                          <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                            {entry.description}
                          </p>
                        )}
                        {entry.effect && String(entry.effect).trim() && (
                          <div className="mt-1.5 p-1.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-cyan-300">
                            <span className="font-semibold text-cyan-400 block text-[9px] uppercase">
                              Effetto &amp; Meccanica GDR:
                            </span>
                            <span className="text-slate-300">{entry.effect}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {hasMasterEncItems
                    ? 'Collegata a "Enciclopedia Strumenti" (Foglio Master)'
                    : catalog.length > 0
                      ? 'Scheda Google "Item" sincronizzata'
                      : 'Enciclopedia Strumenti in italiano attiva'}
                </span>
              </span>
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setCatalogModalOpen(false);
                }}
                className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold cursor-pointer transition-colors"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Conferma aggiunta strumento in Borsa & sincronizzazione TRNR */}
      <AddToBagConfirmModal
        item={addModalItem}
        isOpen={Boolean(addModalItem)}
        onClose={() => setAddModalItem(null)}
        accessToken={accessToken}
        spreadsheetId={spreadsheetId}
        spreadsheetTitle={spreadsheetTitle}
        currentItems={items}
        onItemsUpdated={(nextItems, msg) => {
          setItems(nextItems);
          onItemsChange?.(nextItems);
          setRefreshSuccess(msg);
          setSyncStatus('synced');
          const now = new Date();
          setLastSyncTime(
            `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
          );
          setTimeout(() => setRefreshSuccess(null), 4000);
        }}
      />

      {/* Modal: Trasferisci Strumento a un altro TRNR (cartelle ARCHIVE) */}
      {transferModalItem && (() => {
        const isHealingItem = transferModalItem.section === 'HEALING' || transferModalItem.category === 'Healing';
        const availableQty = isHealingItem && transferModalItem.units && transferModalItem.units.length > 0
          ? transferModalItem.units.length
          : typeof transferModalItem.quantity === 'number'
            ? transferModalItem.quantity
            : parseInt(String(transferModalItem.quantity).replace(/\D/g, ''), 10) || 1;
        const clampedQty = Math.max(1, Math.min(availableQty, transferQty));
        const remainingAfter = Math.max(0, availableQty - clampedQty);
        const senderLabel = trainerStatus?.name || spreadsheetTitle || 'TRNR Attuale';
        const isWarehouseTarget = selectedTargetFolderId === MAGAZZINO_SILPH_TARGET_ID;
        const selectedTarget = isWarehouseTarget
          ? null
          : trnrTargets.find((t) => t.folder.id === selectedTargetFolderId);
        const resolvedSheet =
          allDriveSpreadsheets.find((s) => s.id === overrideTargetSheetId) ||
          selectedTarget?.matchedSpreadsheet ||
          null;
        const canConfirm =
          !isTransferring &&
          Boolean(spreadsheetId) &&
          (isWarehouseTarget ||
            (!isLoadingTrnrTargets &&
              Boolean(selectedTarget && !selectedTarget.isSelf) &&
              Boolean(overrideTargetSheetId || selectedTarget?.matchedSpreadsheet?.id)));

        return (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
            <div className="bg-slate-900 border border-cyan-500/50 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="p-3.5 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                    <ArrowRightLeft className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-display">
                      Trasferisci Oggetto
                    </h3>
                    <p className="text-[10px] text-slate-400 font-mono">
                      Cartelle TRNR (ARCHIVE) o Magazzino Silph · Google Sheets
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isTransferring}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setTransferModalItem(null);
                  }}
                  className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 space-y-3.5 overflow-y-auto">
                {/* Item summary */}
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 p-1">
                    {transferModalItem.imageUrl ? (
                      <img
                        src={transferModalItem.imageUrl}
                        alt={transferModalItem.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      getCategoryIcon(transferModalItem)
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-100">{transferModalItem.name}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                        Disponibili: x{availableQty}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      Da: <strong className="text-slate-200">{senderLabel}</strong>
                    </div>
                  </div>
                </div>

                {/* Quantity stepper */}
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold text-slate-200 font-mono">
                      Quantità da trasferire
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      {remainingAfter <= 0
                        ? 'Verrà rimosso completamente dal tuo foglio TRNR'
                        : `Nel tuo foglio resterà: x${remainingAfter}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={clampedQty <= 1 || isTransferring}
                      onClick={() => {
                        pokelarAudio.playClick();
                        setTransferQty((q) => Math.max(1, q - 1));
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-sm font-mono font-bold text-cyan-300 min-w-[34px] text-center">
                      x{clampedQty}
                    </span>
                    <button
                      type="button"
                      disabled={clampedQty >= availableQty || isTransferring}
                      onClick={() => {
                        pokelarAudio.playClick();
                        setTransferQty((q) => Math.min(availableQty, q + 1));
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Destination selector (Magazzino Silph + ARCHIVE TRNRs) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-200 font-mono flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Destinatario (TRNR o Magazzino Silph)</span>
                    </label>
                    <button
                      type="button"
                      onClick={loadTrnrTargets}
                      disabled={isLoadingTrnrTargets || isTransferring}
                      className="text-[10px] font-mono text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-2.5 h-2.5 ${isLoadingTrnrTargets ? 'animate-spin' : ''}`} />
                      <span>Aggiorna elenco</span>
                    </button>
                  </div>

                  {/* Fixed destination: Magazzino Silph (Master Sheet) */}
                  <button
                    type="button"
                    disabled={isTransferring}
                    onClick={() => {
                      pokelarAudio.playClick();
                      setSelectedTargetFolderId(MAGAZZINO_SILPH_TARGET_ID);
                      setOverrideTargetSheetId('');
                      setTransferError(null);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      isWarehouseTarget
                        ? 'bg-emerald-950/60 border-emerald-400 text-slate-100 shadow-sm'
                        : 'bg-slate-950/80 border-emerald-500/30 hover:border-emerald-500/60 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                        <Archive className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold flex items-center gap-1.5">
                          <span>Magazzino Silph</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40">
                            Foglio Master
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                          Deposita nel Campo Base · Incrementa Scorta su Google Sheets
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                        isWarehouseTarget
                          ? 'bg-emerald-400 border-emerald-300'
                          : 'border-slate-600'
                      }`}
                    />
                  </button>

                  {isLoadingTrnrTargets ? (
                    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400 font-mono flex items-center justify-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                      <span>Lettura cartelle TRNR in ARCHIVE...</span>
                    </div>
                  ) : trnrTargetsError ? (
                    <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-[11px] text-rose-300 font-mono">
                      {trnrTargetsError}
                    </div>
                  ) : trnrTargets.length === 0 ? (
                    <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-[11px] text-amber-300 font-mono">
                      Nessuna cartella TRNR trovata in ARCHIVE (puoi comunque depositare nel Magazzino Silph).
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {trnrTargets.map((target) => {
                        const isSelected = target.folder.id === selectedTargetFolderId;
                        return (
                          <button
                            key={target.folder.id}
                            type="button"
                            disabled={target.isSelf || isTransferring}
                            onClick={() => {
                              pokelarAudio.playClick();
                              setSelectedTargetFolderId(target.folder.id);
                              setOverrideTargetSheetId(target.matchedSpreadsheet?.id || '');
                              setTransferError(null);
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

                  {/* Fallback manual Google Sheet association when a folder isn't auto-matched */}
                  {selectedTarget && !selectedTarget.isSelf && !selectedTarget.matchedSpreadsheet && allDriveSpreadsheets.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-1.5">
                      <div className="text-[10px] font-mono text-amber-300">
                        Seleziona il Foglio Google di <strong>{selectedTarget.folder.name}</strong> (verrà salvato per i prossimi trasferimenti):
                      </div>
                      <select
                        value={overrideTargetSheetId}
                        onChange={(e) => {
                          setOverrideTargetSheetId(e.target.value);
                          setTransferError(null);
                        }}
                        className="w-full bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-cyan-400"
                      >
                        <option value="">-- Seleziona Foglio Google di {selectedTarget.folder.name} --</option>
                        {allDriveSpreadsheets.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Explicit action summary before confirming */}
                {isWarehouseTarget ? (
                  <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-[11px] font-mono text-emerald-200 space-y-1">
                    <div>
                      Confermando verranno aggiornati entrambi i Fogli Google:
                    </div>
                    <div className="text-emerald-300">
                      + Deposita <strong>{transferModalItem.name} x{clampedQty}</strong> nel <strong>Magazzino Silph</strong> (aumenta Scorta)
                    </div>
                    <div className="text-amber-300">
                      {remainingAfter <= 0
                        ? `− Rimuove ${transferModalItem.name} dal tuo foglio TRNR`
                        : `− Aggiorna la tua quantità a x${remainingAfter}`}
                    </div>
                  </div>
                ) : selectedTarget && !selectedTarget.isSelf && resolvedSheet ? (
                  <div className="p-2.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-[11px] font-mono text-cyan-200 space-y-1">
                    <div>
                      Confermando verranno modificati entrambi i Fogli Google:
                    </div>
                    <div className="text-emerald-300">
                      + Aggiunge <strong>{transferModalItem.name} x{clampedQty}</strong> a <strong>{selectedTarget.folder.name}</strong> ({resolvedSheet.name})
                    </div>
                    <div className="text-amber-300">
                      {remainingAfter <= 0
                        ? `− Rimuove ${transferModalItem.name} dal tuo foglio TRNR`
                        : `− Aggiorna la tua quantità a x${remainingAfter}`}
                    </div>
                  </div>
                ) : null}

                {transferError && (
                  <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200 font-mono flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{transferError}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isTransferring}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setTransferModalItem(null);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono font-bold cursor-pointer transition-colors disabled:opacity-50"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  disabled={!canConfirm}
                  onClick={handleConfirmTransfer}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isTransferring ? (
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
  );
}

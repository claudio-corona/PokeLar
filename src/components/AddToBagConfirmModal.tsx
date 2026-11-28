import { useState, useEffect } from 'react';
import {
  Package,
  Plus,
  Minus,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileSpreadsheet
} from 'lucide-react';
import { ItalianItemEntry } from '../data/encyclopediaData';
import {
  BorsaItem,
  addItemToBorsaAndSheet
} from '../services/googleDrivePokemon';
import { normalizeItemKey } from '../services/pokeApiItemService';
import { areSameItemNames } from '../data/pokeroleItemsDatabase';
import { pokelarAudio } from '../utils/audio';
import { adjustMasterWarehouseStock, getMasterSpreadsheetId } from '../services/adminMasterSheet';

interface AddToBagConfirmModalProps {
  item: ItalianItemEntry | null;
  isOpen: boolean;
  onClose: () => void;
  accessToken?: string | null;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  masterSpreadsheetId?: string | null;
  isFromWarehouse?: boolean;
  availableWarehouseStock?: number;
  currentItems: BorsaItem[];
  onItemsUpdated: (items: BorsaItem[], message: string) => void;
  onWarehouseStockUpdated?: () => Promise<void> | void;
}

function isFixedHealingPotion(name: string): boolean {
  const norm = normalizeItemKey(name);
  return (
    norm === 'pozione' ||
    norm === 'potion' ||
    norm === 'pozionepotion' ||
    norm === 'superpozione' ||
    norm === 'superpotion' ||
    norm === 'superpotionsuperpozione' ||
    norm === 'iperpozione' ||
    norm === 'hyperpotion' ||
    norm === 'hyperpotioniperpozione'
  );
}

export function AddToBagConfirmModal({
  item,
  isOpen,
  onClose,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  masterSpreadsheetId,
  isFromWarehouse = false,
  availableWarehouseStock,
  currentItems,
  onItemsUpdated,
  onWarehouseStockUpdated
}: AddToBagConfirmModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [section, setSection] = useState<'BORSA' | 'TASCA' | 'HEALING'>('BORSA');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && item) {
      setQuantity(1);
      setErrorMsg(null);
      setIsSaving(false);
      if (isFixedHealingPotion(item.name)) {
        setSection('HEALING');
      } else {
        // Default to same section if item already exists in TASCA
        const existing = currentItems.find((it) => areSameItemNames(it.name, item.name));
        setSection(existing?.section === 'TASCA' ? 'TASCA' : 'BORSA');
      }
    }
  }, [isOpen, item, currentItems]);

  if (!isOpen || !item) return null;

  const targetSheetId =
    spreadsheetId ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('pokelar_spreadsheet_id') : null);
  const displaySheetName =
    spreadsheetTitle ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('pokelar_spreadsheet_title') : null) ||
    'Foglio Giocatore (TRNR)';

  const isPotion = isFixedHealingPotion(item.name);
  const effectiveSection: 'BORSA' | 'TASCA' | 'HEALING' = isPotion ? 'HEALING' : section;
  const maxSelectableQty =
    isFromWarehouse && typeof availableWarehouseStock === 'number'
      ? Math.max(0, availableWarehouseStock)
      : 99;
  const clampedQuantity =
    isFromWarehouse && typeof availableWarehouseStock === 'number'
      ? Math.max(1, Math.min(Math.max(1, availableWarehouseStock), quantity))
      : quantity;
  const isOutOfStock = isFromWarehouse && typeof availableWarehouseStock === 'number' && availableWarehouseStock <= 0;

  // Check if item is already present in player's bag (IT/EN match)
  const existingMatch = currentItems.find((it) => areSameItemNames(it.name, item.name));
  const existingQty = existingMatch
    ? typeof existingMatch.quantity === 'number'
      ? existingMatch.quantity
      : parseInt(String(existingMatch.quantity).replace(/\D/g, ''), 10) || 0
    : 0;

  const handleConfirm = async () => {
    if (isOutOfStock) {
      pokelarAudio.playFailBeep();
      setErrorMsg('Scorta esaurita nel Magazzino Silph.');
      return;
    }

    pokelarAudio.playClick();
    setErrorMsg(null);
    setIsSaving(true);

    try {
      const effectiveMasterId = masterSpreadsheetId || getMasterSpreadsheetId();

      // If prelievo from Magazzino Silph, decrement Master Google Sheet first to verify permissions & stock
      let whStockMsg = '';
      if (isFromWarehouse) {
        const whRes = await adjustMasterWarehouseStock({
          accessToken,
          masterSpreadsheetId: effectiveMasterId,
          itemName: item.name,
          delta: -clampedQuantity
        });
        if (!whRes.success) {
          pokelarAudio.playFailBeep();
          setErrorMsg(whRes.message);
          return;
        }
        if (typeof whRes.newStock === 'number') {
          whStockMsg = ` · Scorta Magazzino Silph rimasta: ${whRes.newStock}`;
        }
      }

      const res = await addItemToBorsaAndSheet(accessToken, targetSheetId, currentItems, {
        name: item.name,
        quantity: clampedQuantity,
        section: effectiveSection,
        category: item.category,
        description: item.description,
        imageUrl: item.imageUrl
      });

      if (res.success) {
        if (isFromWarehouse) {
          await onWarehouseStockUpdated?.();
        }
        pokelarAudio.playSuccessChirp();
        onItemsUpdated(res.items, `${res.message}${whStockMsg}`);
        onClose();
      } else {
        // Rollback Magazzino Silph decrement if writing to TRNR Borsa failed
        if (isFromWarehouse) {
          await adjustMasterWarehouseStock({
            accessToken,
            masterSpreadsheetId: effectiveMasterId,
            itemName: item.name,
            delta: clampedQuantity
          }).catch(() => {});
        }
        pokelarAudio.playFailBeep();
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      pokelarAudio.playFailBeep();
      setErrorMsg(err.message || 'Errore durante la sincronizzazione con Google Drive.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 p-1 overflow-hidden">
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                  style={{ imageRendering: item.imageUrl.startsWith('/assets/aistudio/') ? 'auto' : 'pixelated' }}
                />
              ) : (
                <Package className="w-5 h-5 text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-100 font-display truncate">
                Aggiungi in Borsa &amp; Drive
              </h3>
              <p className="text-[11px] font-mono text-slate-400 truncate">
                {item.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              pokelarAudio.playClick();
              onClose();
            }}
            disabled={isSaving}
            className="min-w-[40px] min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 flex items-center justify-center cursor-pointer transition-colors"
            title="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {item.description && (
            <p className="text-xs text-slate-300 leading-relaxed">
              {item.description}
            </p>
          )}

          {existingQty > 0 && (
            <div className="px-3 py-2 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-xs font-mono text-emerald-300 flex items-center justify-between">
              <span>Già presente in {existingMatch?.section || 'Borsa'}:</span>
              <span className="font-bold">x{existingQty} → x{existingQty + clampedQuantity}</span>
            </div>
          )}

          {isFromWarehouse && typeof availableWarehouseStock === 'number' && (
            <div className={`px-3 py-2 rounded-lg border text-xs font-mono flex items-center justify-between ${
              isOutOfStock
                ? 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                : 'bg-amber-950/40 border-amber-500/30 text-amber-300'
            }`}>
              <span>Scorta Magazzino Silph:</span>
              <span className="font-bold">
                {isOutOfStock
                  ? 'Esaurito (0)'
                  : `${availableWarehouseStock} → ${Math.max(0, availableWarehouseStock - clampedQuantity)}`}
              </span>
            </div>
          )}

          {/* Quantity Controls */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono text-slate-400 uppercase block">
              {isFromWarehouse ? 'Quantità da prelevare dal Magazzino' : 'Quantità da aggiungere'}
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  pokelarAudio.playClick();
                  setQuantity((q) => Math.max(1, q - 1));
                }}
                disabled={clampedQuantity <= 1 || isSaving || isOutOfStock}
                className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 border border-slate-700 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <div className="flex-1 h-[44px] rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-base font-bold font-mono text-amber-300 tabular-nums">
                x{clampedQuantity}
              </div>
              <button
                type="button"
                onClick={() => {
                  pokelarAudio.playClick();
                  setQuantity((q) => Math.min(Math.max(1, maxSelectableQty), q + 1));
                }}
                disabled={isSaving || isOutOfStock || clampedQuantity >= Math.max(1, maxSelectableQty)}
                className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 border border-slate-700 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Section Selector */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono text-slate-400 uppercase block">
              Destinazione nel Foglio TRNR
            </label>
            {isPotion ? (
              <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-rose-200">
                    Healing (Utilizzi tracciati)
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-500/40">
                    Sezione fissa
                  </span>
                </div>
                <p className="text-[11px] text-rose-200/80 leading-snug">
                  Pozione, Super Pozione e Iper Pozione vengono inserite nella sezione Healing per gestirne flaconi e utilizzi.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    pokelarAudio.playClick();
                    setSection('BORSA');
                  }}
                  disabled={isSaving}
                  className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-mono font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                    section === 'BORSA'
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  Borsa (AY4:BO12)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pokelarAudio.playClick();
                    setSection('TASCA');
                  }}
                  disabled={isSaving}
                  className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-mono font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                    section === 'TASCA'
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/50'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  Tasca (BI16:BO26)
                </button>
              </div>
            )}
          </div>

          {/* Explicit Confirmation Notice (Workspace Integration Policy) */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 flex items-start gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="leading-snug">
                Confermi di voler aggiungere <strong className="text-slate-100">{clampedQuantity}x {item.name}</strong> nella sezione <strong className="text-slate-100">{effectiveSection}</strong> e aggiornare il foglio Google <strong className="text-emerald-300">{displaySheetName}</strong>
                {isFromWarehouse ? (
                  <> scalando <strong className="text-amber-300">{clampedQuantity}</strong> dalla Scorta di <strong className="text-cyan-300">Magazzino Silph</strong></>
                ) : null}
                ?
              </p>
              {!targetSheetId && (
                <p className="text-[11px] text-amber-300 font-mono">
                  Nessun foglio TRNR collegato al momento.
                </p>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              pokelarAudio.playClick();
              onClose();
            }}
            disabled={isSaving}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSaving || !targetSheetId || isOutOfStock}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-mono font-bold flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Sincronizzazione...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Conferma e Sincronizza</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

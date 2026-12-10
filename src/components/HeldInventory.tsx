import type {BoundCampaignClient} from '../services/campaignSession';
import { useState } from 'react';
import { Package, ShieldPlus } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { resolveMergedItemImageUrl } from '../services/pokeApiItemService';
import type { BorsaItem, PokemonMember } from '../types/pokelar';
import { HeldEquipmentDetails } from './ItemEffects';
import { SilphTransferChoice, SilphTransferDialog } from './SilphTransferDialog';
import { silphCompactAction } from './silphTheme';

export function isPokemonEquipment(item: BorsaItem) {
  return item.equipmentKind === 'held' || item.equipmentKind === 'megaStone';
}

type Candidate = Pick<PokemonMember, 'dbId' | 'name' | 'heldInventoryId' | 'isReserve'>;

export function HeldInventory({ pokemon, items, fromItem, onChanged, beforeChange, actionClass = silphCompactAction, campaignClient }: {
  pokemon: Candidate[]; items: BorsaItem[]; fromItem?: BorsaItem;
  onChanged: () => void | Promise<void>; beforeChange?: () => Promise<void>; actionClass?: string; campaignClient?: BoundCampaignClient;
}) {
  const [dialog,setDialog] = useState<'assign' | 'remove'>();
  const [choice,setChoice] = useState<number>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const member = pokemon[0];
  const options = items.filter(item => item.dbId && isPokemonEquipment(item) &&
    item.dbId !== member?.heldInventoryId && (item.availableQuantity ?? item.quantity) > 0);
  const current = fromItem ? undefined : member?.heldInventoryId;
  async function save() {
    const pokemonId = fromItem ? choice : member?.dbId;
    const inventoryId = dialog === 'remove' ? null : fromItem?.dbId ?? choice;
    if (!pokemonId || inventoryId === undefined || busy) return;
    setBusy(true);
    setError('');
    try {
      await beforeChange?.();
      const path=`/api/trainers/me/pokemon/${pokemonId}/vitals`;
      const body={heldInventoryId:inventoryId};
      if(campaignClient) await campaignClient.scoped(path,'PATCH',body);
      else await apiRequest(path,{method:'PATCH',body});
      await onChanged();
      setDialog(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }
  const open = (mode: 'assign' | 'remove') => {setError(''); setChoice(undefined); setDialog(mode);};
  const candidates = pokemon.filter(entry => entry.dbId && entry.heldInventoryId !== fromItem?.dbId);
  return <>
    <button type="button" className={actionClass} disabled={fromItem ? !candidates.length || (fromItem.availableQuantity ?? fromItem.quantity) < 1 : !options.length}
      title={!fromItem && !options.length ? 'Nessuno strumento compatibile libero in Borsa' : undefined}
      onClick={() => open('assign')}><ShieldPlus className="size-2.5" /> {current ? 'Cambia' : 'Equipaggia'}</button>
    {!fromItem && Boolean(current) && <button type="button" className={actionClass} onClick={() => open('remove')}>Rimuovi</button>}
    {dialog && <SilphTransferDialog icon={Package} title={dialog === 'remove' ? 'Rimuovi strumento' : 'Assegna strumento tenuto'}
      subtitle={fromItem?.name ?? member?.name ?? ''} confirmLabel={dialog === 'remove' ? 'Rimuovi' : 'Conferma assegnazione'}
      busyLabel="Salvataggio…" busy={busy} canConfirm={dialog === 'remove' || Boolean(choice)}
      onClose={() => setDialog(undefined)} onConfirm={save}>
      {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
      {dialog === 'remove' ? <p className="text-sm text-slate-300">L’esemplare tornerà disponibile in Borsa.</p> :
        <div className="grid gap-2 sm:grid-cols-2">
          {fromItem ? candidates.map(entry => <SilphTransferChoice key={entry.dbId} group="equip-pokemon" value={String(entry.dbId)} name={entry.name}
            description={entry.isReserve ? 'Riserva' : 'Squadra'} selected={choice === entry.dbId} onSelect={() => setChoice(entry.dbId)} />) :
            options.map(item => <SilphTransferChoice key={item.dbId} group="equip-item" value={String(item.dbId)} name={item.name}
              description={`${item.availableQuantity ?? item.quantity} disponibili`} imageUrl={resolveMergedItemImageUrl(item.name,item.imageUrl)}
              selected={choice === item.dbId} onSelect={() => setChoice(item.dbId)} />)}
        </div>}
    </SilphTransferDialog>}
  </>;
}

export function PokemonHeldShortcut({ pokemon, onOpen }: {pokemon: PokemonMember; onOpen: () => void}) {
  const name = pokemon.heldEquipment?.name ?? pokemon.heldItemName;
  if (!name) return null;
  const image = resolveMergedItemImageUrl(name, pokemon.heldEquipment?.imageUrl);
  return <button type="button" className="inline-flex min-w-0 max-w-[65%] shrink-0 items-center gap-1 rounded px-1 font-mono text-[10px] leading-none text-cyan-300 hover:bg-cyan-950 hover:text-cyan-100"
    aria-label={`Apri Strumento tenuto · ${name}`} title={name} onClick={onOpen}>
    {image ? <img src={image} alt="" className="size-3.5 shrink-0 object-contain" /> : <Package className="size-3 shrink-0" />}
    <span className="truncate">{name}</span>
  </button>;
}

export function PokemonHeldSlot({ pokemon, items, onChanged }: {pokemon: PokemonMember; items: BorsaItem[]; onChanged: () => void | Promise<void>}) {
  return <section className="silph-container">
    <div className="silph-titolo-container">
      <h4 className="text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2">
        <Package className="w-4 h-4 text-cyan-400" /> Strumento tenuto
      </h4>
    </div>
    <HeldEquipmentDetails equipment={pokemon.heldEquipment ?? (pokemon.heldItemName
      ? { name: pokemon.heldItemName, status: 'unverified' } : undefined)} />
    {pokemon.dbId && <div className="flex flex-wrap gap-2"><HeldInventory pokemon={[pokemon]} items={items} onChanged={onChanged} actionClass="silph-tasto-menu" /></div>}
  </section>;
}

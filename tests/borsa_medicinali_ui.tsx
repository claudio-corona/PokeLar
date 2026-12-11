import { createRoot } from 'react-dom/client';
import {useState} from 'react';
import { BorsaTouchScreen } from '../src/components/touchscreen/BorsaTouchScreen';
import { googleSignIn } from '../src/services/googleAuth';
import type { BorsaItem, ItemCatalogEntry, PotionUnit } from '../src/types/pokelar';

function medicine(id: number, name: string, capacity: number, units?: PotionUnit[], usedCount = 0): BorsaItem {
  return {
    id: String(id), dbId: id, name, category: 'Healing', section: 'HEALING', slotIndex: id,
    description: 'Un medicinale in flacone.', quantity: units?.length ?? 1, useAction: 'Usa',
    medicine: { kind: 'potion', capacity, target: 'either' }, useRevision: 'fixture', units, usedCount
  };
}

const itemCatalog: ItemCatalogEntry[] = [];
const items = [
  medicine(1, 'Pozione', 2, [{ unitIndex: 1, maxUses: 2, usedCount: 1 }, { unitIndex: 2, maxUses: 2, usedCount: 0 }]),
  medicine(2, 'Superpozione', 4, undefined, 2),
  medicine(3, 'Iperpozione', 14, undefined, 3),
];

// The Borsa is a controlled view; the fixture plays the role of App's
// authoritative refresh after a successful server operation.
function Fixture() {
  const [inventory,setInventory]=useState(items);
  return <BorsaTouchScreen itemCatalog={itemCatalog} items={inventory}
    onItemsChange={(rows,alreadySaved)=>{if(!alreadySaved)throw new Error('Unexpected manual write');setInventory(rows);}}
    pokemon={[{ dbId: 21, name: 'Scintilla' }]} onBack={() => {}} />;
}
void googleSignIn().then(() => createRoot(document.getElementById('root')!).render(<Fixture/>));

// Selected types from Terminale-Silph 859f63e; no virtual inventory persisted.
export type EnergyType = 'standard' | 'psico' | 'fuoco' | 'elettro';

export interface VirtualItem {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  quantity: number;
  category: 'cella_elementale' | 'modulo_accesso' | 'componente' | 'campione' | 'strumento';
  compatibilityTags: string[];
  energyType?: EnergyType;
  energyOutput?: number;
  state: 'integro' | 'danneggiato' | 'scarico';
  consumable: boolean;
  isBypassModule?: boolean;
}

export interface CircuitCell {
  row: number;
  col: number;
  type:
    | 'empty'
    | 'source'
    | 'destination'
    | 'elemental_cell'
    | 'conductor'
    | 'battery'
    | 'resistor'
    | 'switch'
    | 'diverter'
    | 'converter'
    | 'accumulator'
    | 'damaged'
    | 'slot';
  rotation: 0 | 90 | 180 | 270;
  shape?: 'straight' | 'corner' | 'tee' | 'cross';
  energyType?: EnergyType;
  energyAmount?: number;
  requiredAmount?: number;
  requiredType?: EnergyType;
  convertToType?: EnergyType;
  switchClosed?: boolean;
  locked?: boolean;
  acceptedTag?: string;
  insertedItemId?: string;
  label?: string;
}

export interface CircuitGridConfig {
  rows: number;
  cols: number;
  cells: CircuitCell[];
  requireExactMatch?: boolean;
}


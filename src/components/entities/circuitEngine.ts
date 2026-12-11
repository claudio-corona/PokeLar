import type { CircuitCell, CircuitGridConfig, EnergyType, VirtualItem } from './circuitTypes';

export type Direction = 'N' | 'E' | 'S' | 'W';

export interface CellEnergyState {
  energized: boolean;
  energyType: EnergyType;
  power: number;
  ports: Direction[];
  satisfied?: boolean;
}

export interface CircuitEvaluationResult {
  cellStates: Record<string, CellEnergyState>;
  destinationsTotal: number;
  destinationsSatisfied: number;
  allSatisfied: boolean;
  edges: Array<{
    fromRow: number;
    fromCol: number;
    toRow: number;
    toCol: number;
    energized: boolean;
    energyType: EnergyType;
  }>;
}

const OPPOSITE: Record<Direction, Direction> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

const DELTA: Record<Direction, [number, number]> = {
  N: [-1, 0],
  E: [0, 1],
  S: [1, 0],
  W: [0, -1],
};

function rotatePort(dir: Direction, rotation: 0 | 90 | 180 | 270): Direction {
  const order: Direction[] = ['N', 'E', 'S', 'W'];
  const idx = order.indexOf(dir);
  const steps = rotation / 90;
  return order[(idx + steps) % 4];
}

export function getCellPorts(cell: CircuitCell): Direction[] {
  if (cell.type === 'empty' || cell.type === 'damaged') {
    return [];
  }
  if (cell.type === 'switch' && cell.switchClosed === false) {
    return [];
  }
  if (cell.type === 'slot' && !cell.insertedItemId) {
    return [];
  }

  const shape = cell.shape;
  if (
    cell.type === 'source' ||
    cell.type === 'destination' ||
    cell.type === 'elemental_cell' ||
    cell.type === 'slot'
  ) {
    return ['N', 'E', 'S', 'W'];
  }

  if (cell.type === 'accumulator' || cell.type === 'battery' || cell.type === 'converter' || cell.type === 'resistor') {
    if (shape === 'corner') {
      return (['N', 'E'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
    }
    if (shape === 'tee') {
      return (['N', 'E', 'S'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
    }
    if (shape === 'cross') {
      return ['N', 'E', 'S', 'W'];
    }
    // default straight or all-pass if unspecified
    if (!shape) return ['N', 'E', 'S', 'W'];
    return (['N', 'S'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
  }

  if (cell.type === 'diverter') {
    // Diverter connects input port to one output port based on rotation
    return (['N', 'E'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
  }

  if (cell.type === 'switch') {
    return (['N', 'S'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
  }

  // conductor
  if (shape === 'corner') {
    return (['N', 'E'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
  }
  if (shape === 'tee') {
    return (['N', 'E', 'S'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
  }
  if (shape === 'cross') {
    return ['N', 'E', 'S', 'W'];
  }
  return (['N', 'S'] as Direction[]).map((d) => rotatePort(d, cell.rotation));
}

export function evaluateCircuitGrid(
  grid: CircuitGridConfig,
  overrides: Record<string, { rotation?: 0 | 90 | 180 | 270; switchClosed?: boolean; insertedItemId?: string }> = {},
  itemsCatalog: VirtualItem[] = []
): CircuitEvaluationResult {
  const cellMap = new Map<string, CircuitCell>();
  for (const rawCell of grid.cells) {
    const key = `${rawCell.row},${rawCell.col}`;
    const ov = overrides[key];
    const merged: CircuitCell = {
      ...rawCell,
      rotation: ov?.rotation ?? rawCell.rotation,
      switchClosed: ov?.switchClosed ?? rawCell.switchClosed,
      insertedItemId: ov?.insertedItemId ?? rawCell.insertedItemId,
    };
    cellMap.set(key, merged);
  }

  const cellStates: Record<string, CellEnergyState> = {};
  const queue: Array<{ row: number; col: number; energyType: EnergyType; power: number }> = [];

  for (const [key, cell] of cellMap.entries()) {
    const ports = getCellPorts(cell);
    cellStates[key] = {
      energized: false,
      energyType: cell.energyType || 'standard',
      power: 0,
      ports,
    };

    if (cell.type === 'source') {
      const eType = cell.energyType || 'standard';
      const power = cell.energyAmount ?? 100;
      cellStates[key].energized = true;
      cellStates[key].energyType = eType;
      cellStates[key].power = power;
      queue.push({ row: cell.row, col: cell.col, energyType: eType, power });
    } else if ((cell.type === 'elemental_cell' || cell.type === 'slot') && cell.insertedItemId) {
      const item = itemsCatalog.find((it) => it.id === cell.insertedItemId);
      if (item && item.energyOutput && item.energyOutput > 0) {
        const eType = item.energyType || cell.energyType || 'standard';
        const power = item.energyOutput;
        cellStates[key].energized = true;
        cellStates[key].energyType = eType;
        cellStates[key].power = power;
        queue.push({ row: cell.row, col: cell.col, energyType: eType, power });
      }
    }
  }

  // BFS propagation with deterministic power & type transformation
  let safetyCounter = 0;
  while (queue.length > 0 && safetyCounter < 2000) {
    safetyCounter++;
    const current = queue.shift()!;
    const curKey = `${current.row},${current.col}`;
    const curCell = cellMap.get(curKey);
    const curState = cellStates[curKey];
    if (!curCell || !curState) continue;
    // Destinations are terminal sinks and do not re-emit energy to adjacent cells
    if (curCell.type === 'destination') continue;

    let outgoingType = current.energyType;
    let outgoingPower = current.power;

    if (curCell.type === 'converter' && curCell.convertToType) {
      outgoingType = curCell.convertToType;
    } else if (curCell.type === 'resistor') {
      outgoingPower = Math.max(10, outgoingPower - 20);
    } else if (curCell.type === 'battery' || curCell.type === 'accumulator') {
      outgoingPower = Math.min(200, outgoingPower + 25);
    }

    for (const dir of curState.ports) {
      const [dr, dc] = DELTA[dir];
      const nr = current.row + dr;
      const nc = current.col + dc;
      if (nr < 0 || nr >= grid.rows || nc < 0 || nc >= grid.cols) continue;

      const nKey = `${nr},${nc}`;
      const neighbor = cellMap.get(nKey);
      const neighborState = cellStates[nKey];
      if (!neighbor || !neighborState) continue;
      // Sources and elemental slots are emitters, not pass-through wires for adjacent sources
      if (neighbor.type === 'source' || neighbor.type === 'slot' || neighbor.type === 'elemental_cell') continue;

      if (!neighborState.ports.includes(OPPOSITE[dir])) continue;

      // If neighbor is an elemental_cell slot with an inserted item that is not a source, it acts as a conductor or boosts
      const shouldUpdate =
        !neighborState.energized ||
        neighborState.power < outgoingPower ||
        (neighbor.type === 'destination' &&
          neighbor.requiredType &&
          neighborState.energyType !== neighbor.requiredType &&
          outgoingType === neighbor.requiredType);

      if (shouldUpdate) {
        neighborState.energized = true;
        neighborState.energyType = outgoingType;
        neighborState.power = outgoingPower;
        queue.push({ row: nr, col: nc, energyType: outgoingType, power: outgoingPower });
      }
    }
  }

  // Evaluate destinations
  let destinationsTotal = 0;
  let destinationsSatisfied = 0;

  for (const [key, cell] of cellMap.entries()) {
    if (cell.type === 'destination') {
      destinationsTotal++;
      const state = cellStates[key];
      const minPower = cell.requiredAmount ?? 40;
      const typeOk =
        !cell.requiredType ||
        cell.requiredType === 'standard' ||
        state.energyType === cell.requiredType;
      const satisfied = state.energized && state.power >= minPower && typeOk;
      state.satisfied = satisfied;
      if (satisfied) destinationsSatisfied++;
    }
  }

  // Build visual edges between connected adjacent ports
  const edges: CircuitEvaluationResult['edges'] = [];
  for (const [key, cell] of cellMap.entries()) {
    const state = cellStates[key];
    for (const dir of ['E', 'S'] as Direction[]) {
      if (!state.ports.includes(dir)) continue;
      const [dr, dc] = DELTA[dir];
      const nr = cell.row + dr;
      const nc = cell.col + dc;
      const nKey = `${nr},${nc}`;
      const nState = cellStates[nKey];
      if (!nState || !nState.ports.includes(OPPOSITE[dir])) continue;
      edges.push({
        fromRow: cell.row,
        fromCol: cell.col,
        toRow: nr,
        toCol: nc,
        energized: state.energized && nState.energized,
        energyType: state.energized ? state.energyType : nState.energyType,
      });
    }
  }

  return {
    cellStates,
    destinationsTotal,
    destinationsSatisfied,
    allSatisfied: destinationsTotal > 0 && destinationsSatisfied === destinationsTotal,
    edges,
  };
}

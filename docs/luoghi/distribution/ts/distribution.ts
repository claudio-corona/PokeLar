/** Candidate shared client contract; no actual endpoint registration. */
export type Section = 'BORSA' | 'TASCA' | 'HEALING';
export type ReceiptStatus = 'pending' | 'applied' | 'rejected' | 'cancelled';
export type CatalogItem = { id: number; itemId: number; name: string; stock: number | null; remainingLimit: number | null; unitPrice: number };
export type Catalog = { stationId: number; mode: 'free' | 'request'; items: CatalogItem[] };
export type Request = { requestKey: string; stationId: number; rowId: number; quantity: number; section: Section; expectedUnitPrice: number };
export type Receipt = { ok: true; requestKey: string; status: ReceiptStatus };
const positive = (v: number): boolean => Number.isSafeInteger(v) && v > 0;
export function maxQuantity(row: CatalogItem): number {
  const values = [row.stock, row.remainingLimit];
  if (values.some(v => v !== null && (!Number.isSafeInteger(v) || v < 0))) return 0;
  return Math.min(99, ...values.map(v => v === null ? 99 : v));
}
export function buildRequest(catalog: Catalog, rowId: number, quantity: number, section: Section, requestKey: string): Request {
  const row = catalog.items.find(r => r.id === rowId);
  if (!row || !positive(catalog.stationId) || !positive(rowId) || !positive(row.itemId) || !positive(quantity) || quantity > maxQuantity(row) || !Number.isSafeInteger(row.unitPrice) || row.unitPrice < 0 || !Number.isSafeInteger(row.unitPrice * quantity) || !/^[A-Za-z0-9_-]{16,64}$/.test(requestKey) || !['BORSA', 'TASCA', 'HEALING'].includes(section)) throw new Error('invalid_selection');
  return {requestKey,stationId:catalog.stationId,rowId,quantity,section,expectedUnitPrice:row.unitPrice};
}
/** Caller retains the original payload during ambiguous network failures; no new key for retry. */
export function receiptState(request: Request, response: unknown): {status: ReceiptStatus; refreshInventory: boolean; message: string} {
  if (typeof response !== 'object' || response === null) throw new Error('invalid_receipt');
  const r = response as Partial<Receipt>;
  if (r.ok !== true || r.requestKey !== request.requestKey || !r.status || !['pending','applied','rejected','cancelled'].includes(r.status)) throw new Error('invalid_receipt');
  const messages: Record<ReceiptStatus,string> = {pending:'In attesa del Master',applied:'Prelievo confermato',rejected:'Richiesta rifiutata',cancelled:'Richiesta annullata'};
  // Refresh canonical inventory on applied; never patch quantities from a receipt or a preview.
  return {status:r.status,refreshInventory:r.status==='applied',message:messages[r.status]};
}

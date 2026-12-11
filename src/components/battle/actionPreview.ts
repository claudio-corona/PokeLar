import catalog from './actionDescriptions.json';
export type ActionCharge = { key: string; cost: number };
export type ActionQuote = { actionCharges: ActionCharge[]; available: boolean; reasonLabel?: string; revision: number; freeRemaining?: number };
export type ActionDescription = { label: string; description: string; formula: string | null; opposition: string | null; limit: string | null; restrictions: string[]; sourcePages: number[] };
const localized: Record<string,string> = {
  'Strength + Athletic/Brawl':'Forza + Atletica/Lotta', 'Strength oppure Dexterity; parità favorevole al bersaglio':'Forza oppure Destrezza; parità favorevole al bersaglio',
  'Will':'Volontà','Clever + Medicine':'Acume + Medicina','Insight + Alert':'Intuito + Allerta','Dexterity + Athletic':'Destrezza + Atletica',
  'Dexterity + Stealth':'Destrezza + Furtività','Dexterity + Evasion':'Destrezza + Evasione','Strength + Clash':'Forza + Contrasto','Special + Clash':'Speciale + Contrasto',
  'Per cure: Clever + Medicine':'Per cure: Acume + Medicina','Strength/Dexterity + Throw':'Forza/Destrezza + Lancio','Dexterity + Athletic; parità favorevole a chi insegue':'Destrezza + Atletica; parità favorevole a chi insegue','Dexterity + Brawl/Channel/Throw':'Destrezza + Lotta/Canalizzare/Lancio','Insight + Alert; parità favorevole al bersaglio':'Intuito + Allerta; parità favorevole al bersaglio'
};
const translate = (s: string | null): string | null => s===null ? null : localized[s] ?? s;
export function actionDescription(kind: string): ActionDescription | undefined {
  const row=catalog.actions.find(x=>x.id===kind);
  return row ? {...row,formula:translate(row.formula),opposition:translate(row.opposition),limit:row.limit?.replace('/round',' per round').replace('/hour',' all’ora').replace('catalog','Secondo catalogo') ?? null} : undefined;
}
/** Costs always come from authoritative quote; labels from filtered projection. */
export function chargeLabels(quote: ActionQuote, labelFor: (key:string)=>string): string[] {
  return quote.actionCharges.length ? quote.actionCharges.map(c=>`${labelFor(c.key)}: ${c.cost} ${c.cost===1?'azione':'azioni'}`) : [quote.available ? 'Gratuita' : 'Costo non disponibile'];
}
export function moveReachLabel(input: { category: string; effectiveContact?: boolean; effectiveRanged?: boolean }): string {
  const category=input.category.trim().toLowerCase();
  if (['supporto','support','status','stato'].includes(category)) return 'Supporto';
  if (['speciale','special'].includes(category)) return 'A distanza';
  if (['fisica','fisico','physical'].includes(category)) {
    if (input.effectiveContact===true) return 'A contatto';
    if (input.effectiveContact===false || input.effectiveRanged===true) return 'A distanza / senza contatto';
    return 'Contatto da verificare'; // never infer from missing metadata
  }
  return 'Categoria da definire';
}

import firebaseConfig from '../../firebase-applet-config.json';
import { parseRankAndNatureFromText } from './pokeroleEngine';
import type {
  ModuleResponseTier,
  MasterDexTarget,
  MasterDexStatEntry,
  MasterDexHpInfo,
  MasterDexSkillEntry,
  MasterDexMoveEntry,
  MovePropertyNoteEntry,
  MensaItemEntry
} from './adminMasterSheet';
import type {
  ItalianItemEntry,
  ItalianMoveEntry,
  ItalianAbilityEntry
} from '../data/encyclopediaData';
import type { MagazzinoSilphItem } from '../data/pokeroleItemsDatabase';

const MODULE_IDS = ['SCAN', 'TRACE', 'MAP', 'RADAR', 'SONAR', 'MED', 'REPAIR', 'CAMERA', 'SPETTROSONDA', 'DEX'] as const;
const ENCYCLOPEDIA_IDS = ['ITEMS', 'WAREHOUSE', 'MENSA', 'MOVES', 'ABILITIES'] as const;

export interface LegacyFirestoreSnapshot {
  masterSpreadsheetId: string | null;
  moduleResponses: Record<string, Record<number, ModuleResponseTier>>;
  dexTarget: MasterDexTarget | null;
  encyclopedias: {
    items?: ItalianItemEntry[];
    warehouse?: MagazzinoSilphItem[];
    mensa?: MensaItemEntry[];
    moves?: ItalianMoveEntry[];
    movePropertyNotes?: MovePropertyNoteEntry[];
    abilities?: ItalianAbilityEntry[];
  };
  foundDocsCount: number;
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return String(val.stringValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields || {});
  }
  return null;
}

function decodeFirestoreFields(fields: Record<string, any> | undefined): Record<string, any> {
  if (!fields || typeof fields !== 'object') return {};
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

async function exchangeGoogleTokenForFirebaseIdToken(googleAccessToken: string): Promise<string | null> {
  const apiKey = (firebaseConfig as { apiKey?: string }).apiKey;
  if (!apiKey || !googleAccessToken) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postBody: `access_token=${encodeURIComponent(googleAccessToken)}&providerId=google.com`,
          requestUri: typeof window !== 'undefined' ? window.location.origin : 'https://localhost',
          returnIdpCredential: true,
          returnSecureToken: true
        })
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.idToken === 'string' ? data.idToken : null;
  } catch {
    return null;
  }
}

async function fetchFirestoreDocRest(
  idToken: string,
  collectionPath: string,
  docId: string
): Promise<Record<string, any> | null> {
  const projectId = (firebaseConfig as { projectId?: string }).projectId;
  const dbId =
    (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)';
  if (!projectId) return null;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    if (!res.ok) return null;
    const json = await res.json();
    return decodeFirestoreFields(json?.fields);
  } catch {
    return null;
  }
}

function safeJsonParse<T>(raw: unknown): T | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

/**
 * Legge IN SOLA LETTURA tutti i documenti già salvati su Firestore (Zero scritture, Zero SDK Firebase)
 * usando lo scambio Google OAuth -> Firebase REST ID Token.
 */
export async function readLegacyFirestoreDataWithGoogleToken(
  googleAccessToken: string
): Promise<LegacyFirestoreSnapshot> {
  const snapshot: LegacyFirestoreSnapshot = {
    masterSpreadsheetId: null,
    moduleResponses: {},
    dexTarget: null,
    encyclopedias: {},
    foundDocsCount: 0
  };

  const idToken = await exchangeGoogleTokenForFirebaseIdToken(googleAccessToken);
  if (!idToken) {
    return snapshot;
  }

  // 1. campaign_config/master
  const cfgDoc = await fetchFirestoreDocRest(idToken, 'campaign_config', 'master');
  if (cfgDoc?.masterSpreadsheetId) {
    snapshot.masterSpreadsheetId = String(cfgDoc.masterSpreadsheetId).trim();
    snapshot.foundDocsCount++;
  }

  // 2. master_modules/{SCAN..DEX}
  const modDocs = await Promise.all(
    MODULE_IDS.map(async (modId) => ({
      modId,
      doc: await fetchFirestoreDocRest(idToken, 'master_modules', modId)
    }))
  );

  for (const { modId, doc } of modDocs) {
    if (!doc) continue;
    snapshot.foundDocsCount++;
    if (!snapshot.masterSpreadsheetId && typeof doc.masterSpreadsheetId === 'string') {
      snapshot.masterSpreadsheetId = doc.masterSpreadsheetId.trim();
    }

    if (modId === 'DEX') {
      const pName = String(doc.dexPokemonName || '').trim();
      if (pName) {
        const rawRN = String(doc.dexRankNature || '').trim() || 'Standard / Decisa';
        const parsedRN = parseRankAndNatureFromText(rawRN);
        const lvl = Number(doc.dexLevel);
        snapshot.dexTarget = {
          pokemonName: pName,
          dexNumber: String(doc.dexNumber || ''),
          variant: String(doc.dexVariant || 'Standard'),
          contextNotes: String(doc.dexContextNotes || ''),
          rankNature: rawRN,
          rank: parsedRN.matchedRank.name,
          nature: parsedRN.matchedNature.italianName,
          dexLevel: lvl === 1 || lvl === 2 || lvl === 3 ? lvl : 1,
          levelStatus: rawRN,
          sheetStats: safeJsonParse<MasterDexStatEntry[]>(doc.dexStatsJson),
          sheetHp: safeJsonParse<MasterDexHpInfo>(doc.dexHpJson),
          sheetSkills: safeJsonParse<MasterDexSkillEntry[]>(doc.dexSkillsJson),
          sheetMoves: safeJsonParse<MasterDexMoveEntry[]>(doc.dexMovesJson),
          source: 'cloudways_db',
          lastUpdated: 'Importato da Firestore'
        };
      }
      continue;
    }

    const tiers: Record<number, ModuleResponseTier> = {};
    for (let s = 0; s <= 4; s++) {
      const title = String(doc[`tier${s}Title`] || '').trim();
      const desc = String(doc[`tier${s}Desc`] || '').trim();
      const telem = String(doc[`tier${s}Telem`] || '').trim();
      const notes = String(doc[`tier${s}Notes`] || '').trim();
      if (title || desc) {
        tiers[s] = {
          successes: s,
          successLabel: s === 4 ? '4+ Successi (Critico)' : `${s} Success${s === 1 ? 'o' : 'i'}`,
          title: title || 'Risposta Master',
          description: desc || title,
          telemetry: telem || undefined,
          notes: notes || undefined
        };
      }
    }
    if (Object.keys(tiers).length > 0) {
      snapshot.moduleResponses[modId] = tiers;
    }
  }

  // 3. master_encyclopedias/{ITEMS,WAREHOUSE,MENSA,MOVES,ABILITIES}
  const encDocs = await Promise.all(
    ENCYCLOPEDIA_IDS.map(async (encId) => ({
      encId,
      doc: await fetchFirestoreDocRest(idToken, 'master_encyclopedias', encId)
    }))
  );

  for (const { encId, doc } of encDocs) {
    if (!doc || !Array.isArray(doc.entries) || doc.entries.length === 0) continue;
    snapshot.foundDocsCount++;
    const rawEntries = doc.entries;

    if (encId === 'ITEMS') {
      snapshot.encyclopedias.items = rawEntries.map((r: any, idx: number) => ({
        id: String(r.id || `fs-item-${idx}`),
        name: String(r.name || ''),
        category: String(r.category || 'Equipaggiamento'),
        cost: r.cost ? String(r.cost) : undefined,
        description: String(r.description || ''),
        effect: String(r.effect || ''),
        imageUrl: r.imageUrl ? String(r.imageUrl) : undefined,
        isFromSheet: true
      }));
    } else if (encId === 'WAREHOUSE') {
      snapshot.encyclopedias.warehouse = rawEntries.map((r: any, idx: number) => ({
        id: String(r.id || `fs-wh-${idx}`),
        name: String(r.name || ''),
        category: String(r.reparto || 'Attrezzatura di reparto'),
        reparto: String(r.reparto || 'Attrezzatura di reparto'),
        scortaIniziale: typeof r.scortaIniziale === 'number' ? r.scortaIniziale : 1,
        impiego: String(r.impiego || ''),
        description: String(r.description || ''),
        effect: String(r.effect || ''),
        imageUrl: r.imageUrl ? String(r.imageUrl) : undefined,
        cost: r.cost ? String(r.cost) : `Scorta: ${r.scortaIniziale ?? 1}`,
        isFromSheet: true
      }));
    } else if (encId === 'MENSA') {
      snapshot.encyclopedias.mensa = rawEntries.map((r: any, idx: number) => ({
        id: String(r.id || `fs-mensa-${idx}`),
        name: String(r.name || ''),
        category: String(r.category || 'Mensa'),
        cost: r.cost ? String(r.cost) : undefined,
        scorta: typeof r.scorta === 'number' ? r.scorta : undefined,
        description: String(r.description || ''),
        effect: String(r.effect || ''),
        imageUrl: r.imageUrl ? String(r.imageUrl) : undefined,
        isFromSheet: true
      }));
    } else if (encId === 'MOVES') {
      const moves: ItalianMoveEntry[] = [];
      for (let idx = 0; idx < rawEntries.length; idx++) {
        const r = rawEntries[idx];
        if (r?.id === '__PROPERTY_GLOSSARY__' && r?.glossaryJson) {
          const notes = safeJsonParse<MovePropertyNoteEntry[]>(r.glossaryJson);
          if (Array.isArray(notes) && notes.length > 0) {
            snapshot.encyclopedias.movePropertyNotes = notes;
          }
          continue;
        }
        moves.push({
          id: String(r.id || `fs-move-${idx}`),
          name: String(r.name || ''),
          nameEn: r.nameEn ? String(r.nameEn) : undefined,
          type: (r.type || 'Normale') as ItalianMoveEntry['type'],
          category: (r.category || 'Fisico') as ItalianMoveEntry['category'],
          power: r.power ?? '--',
          accuracy: r.accuracy ?? '--',
          pp: typeof r.pp === 'number' ? r.pp : 15,
          priority: typeof r.priority === 'number' && r.priority !== 0 ? r.priority : undefined,
          effect: String(r.effect || ''),
          target: r.target ? String(r.target) : undefined,
          description: r.description ? String(r.description) : undefined,
          accuracyStat: r.accuracyStat ? String(r.accuracyStat) : undefined,
          accuracySkill: r.accuracySkill ? String(r.accuracySkill) : undefined,
          accuracyFormula: r.accuracyFormula ? String(r.accuracyFormula) : undefined,
          damageStat: r.damageStat ? String(r.damageStat) : undefined,
          damageFormula: r.damageFormula ? String(r.damageFormula) : undefined,
          properties: r.properties ? String(r.properties) : undefined,
          comments: r.comments ? String(r.comments) : undefined
        });
      }
      snapshot.encyclopedias.moves = moves;
    } else if (encId === 'ABILITIES') {
      snapshot.encyclopedias.abilities = rawEntries.map((r: any, idx: number) => ({
        id: String(r.id || `fs-ab-${idx}`),
        name: String(r.name || ''),
        nameEn: r.nameEn ? String(r.nameEn) : undefined,
        type: (r.type || 'Passiva') as ItalianAbilityEntry['type'],
        trigger: String(r.trigger || ''),
        description: String(r.description || '')
      }));
    }
  }

  return snapshot;
}

import {
  readLegacyFirestoreDataWithGoogleToken,
  type LegacyFirestoreSnapshot
} from './legacyFirestoreExport';
import {
  DEFAULT_MASTER_SPREADSHEET_ID,
  MASTER_MODULE_DEFINITIONS,
  fetchMasterDexTarget,
  fetchMasterEncyclopediasFromSheet,
  fetchMasterModuleTiers,
  getMasterSpreadsheetId,
  type MasterDexTarget,
  type ModuleResponseTier,
  type MovePropertyNoteEntry,
  type MensaItemEntry
} from './adminMasterSheet';
import {
  fetchPokemonFromSheet,
  listDriveSpreadsheets,
  type BorsaItem,
  type DriveSpreadsheetFile,
  type PokedexEntry,
  type PokelarSheetConfig,
  type PokemonMember,
  type TrainerStatus
} from './googleDrivePokemon';
import {
  DEFAULT_CAMPAIGN_FOLDER_ID,
  fetchArchivePlayerFolders,
  fetchFolderFiles,
  getCampaignFolderId
} from './driveArchiveService';
import type {
  ItalianAbilityEntry,
  ItalianItemEntry,
  ItalianMoveEntry
} from '../data/encyclopediaData';
import type { MagazzinoSilphItem } from '../data/pokeroleItemsDatabase';

export interface DiscoveredTrnrSheet {
  spreadsheetId: string;
  spreadsheetTitle: string;
  selected: boolean;
  assignedEmail: string;
}

export interface MigratedTrainerBundle {
  trnrCode: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  assignedEmail?: string;
  trainerStatus: TrainerStatus;
  members: PokemonMember[];
  borsaItems: BorsaItem[];
  pokedexEntries: PokedexEntry[];
  pokelarConfig?: PokelarSheetConfig;
}

export interface MigratedArchiveDoc {
  folderName: string;
  title: string;
  category: string;
  mimeType: string;
  webViewLink?: string;
  driveFileId: string;
}

export interface FullMigrationBundle {
  campaignName: string;
  masterSpreadsheetId: string;
  archiveFolderId: string;
  switchToDbOnly: boolean;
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
  trainers: MigratedTrainerBundle[];
  archiveDocuments: MigratedArchiveDoc[];
  sourcesSummary: {
    firestoreDocsRead: number;
    sheetReadOk: boolean;
    trainersParsed: number;
    archiveDocsParsed: number;
  };
}

/**
 * Individua tutti gli Spreadsheet Google Drive che rappresentano schede TRNR esistenti.
 */
export async function discoverExistingTrnrSheets(
  accessToken: string,
  masterSheetId?: string | null
): Promise<DiscoveredTrnrSheet[]> {
  const cleanMaster = masterSheetId || getMasterSpreadsheetId() || DEFAULT_MASTER_SPREADSHEET_ID;
  const files: DriveSpreadsheetFile[] = await listDriveSpreadsheets(accessToken);

  return files
    .filter((f) => f.id !== cleanMaster)
    .map((f) => {
      const n = f.name.toLowerCase();
      const looksLikeTrnr =
        n.includes('trnr') ||
        n.includes('pokelar') ||
        n.includes('pokélar') ||
        n.includes('scheda') ||
        n.includes('allenatore') ||
        n.includes('pkmn') ||
        n.includes('giogio') ||
        n.includes('zefir') ||
        n.includes('cyfia');
      return {
        spreadsheetId: f.id,
        spreadsheetTitle: f.name,
        selected: looksLikeTrnr,
        assignedEmail: ''
      };
    });
}

function sqlStr(val: string | null | undefined): string {
  if (val === null || val === undefined) return 'NULL';
  const escaped = String(val)
    .replace(/\\/g, '\\\\')
    .replace(/\u0000/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/'/g, "\\'");
  return `'${escaped}'`;
}

function sqlNum(val: number | null | undefined, fallback = 0): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return String(fallback);
  return String(Math.round(val));
}

function makeSlug(raw: string, prefix = 'entry', idx = 0): string {
  const base = String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base ? base.slice(0, 120) : `${prefix}-${idx}`;
}

/**
 * Estrae TUTTO in blocco da:
 * 1. Firestore esistente (in sola lettura)
 * 2. Foglio Google Master PokéLar (Items, Magazzino Silph, Mensa, Mosse, Abilità, SCAN..DEX)
 * 3. Tutti i fogli TRNR selezionati su Google Drive
 * 4. Documenti delle cartelle ARCHIVE su Drive
 */
export async function buildFullMigrationBundle(params: {
  accessToken: string;
  masterSpreadsheetId?: string | null;
  trnrSheets: DiscoveredTrnrSheet[];
  switchToDbOnly?: boolean;
  includeArchiveDocs?: boolean;
  onProgress?: (step: string) => void;
}): Promise<FullMigrationBundle> {
  const { accessToken, trnrSheets, onProgress } = params;
  const masterId =
    params.masterSpreadsheetId || getMasterSpreadsheetId() || DEFAULT_MASTER_SPREADSHEET_ID;
  const archiveFolderId = getCampaignFolderId() || DEFAULT_CAMPAIGN_FOLDER_ID;

  // 1. Firestore read-only
  onProgress?.('Lettura dati già salvati su Firestore...');
  const fsSnap: LegacyFirestoreSnapshot = await readLegacyFirestoreDataWithGoogleToken(accessToken).catch(
    (): LegacyFirestoreSnapshot => ({
      masterSpreadsheetId: null,
      moduleResponses: {},
      dexTarget: null,
      encyclopedias: {},
      foundDocsCount: 0
    })
  );

  const effectiveMasterId = masterId || fsSnap.masterSpreadsheetId || DEFAULT_MASTER_SPREADSHEET_ID;

  // 2. Live PokéLar Master Google Sheet
  onProgress?.('Lettura Foglio Google Master PokéLar (Enciclopedie, Mensa, Moduli)...');
  let sheetReadOk = false;
  const liveEnc = await fetchMasterEncyclopediasFromSheet(accessToken, effectiveMasterId, {
    forceRefresh: true,
    skipFirestoreFallback: true
  }).catch(() => null);

  if (
    liveEnc &&
    (liveEnc.tabsConnected.items ||
      liveEnc.tabsConnected.warehouse ||
      liveEnc.tabsConnected.mensa ||
      liveEnc.tabsConnected.moves ||
      liveEnc.tabsConnected.abilities)
  ) {
    sheetReadOk = true;
  }

  // Fusione intelligente Firestore + Sheet Live (vince il live sheet se letto e non vuoto, altrimenti Firestore)
  const mergedEncyclopedias: FullMigrationBundle['encyclopedias'] = {
    items:
      liveEnc?.items && liveEnc.items.length > 0 ? liveEnc.items : fsSnap.encyclopedias.items,
    warehouse:
      liveEnc?.warehouse && liveEnc.warehouse.length > 0
        ? liveEnc.warehouse
        : fsSnap.encyclopedias.warehouse,
    mensa:
      liveEnc?.mensa && liveEnc.mensa.length > 0 ? liveEnc.mensa : fsSnap.encyclopedias.mensa,
    moves:
      liveEnc?.moves && liveEnc.moves.length > 0 ? liveEnc.moves : fsSnap.encyclopedias.moves,
    movePropertyNotes:
      liveEnc?.movePropertyNotes && liveEnc.movePropertyNotes.length > 0
        ? liveEnc.movePropertyNotes
        : fsSnap.encyclopedias.movePropertyNotes,
    abilities:
      liveEnc?.abilities && liveEnc.abilities.length > 0
        ? liveEnc.abilities
        : fsSnap.encyclopedias.abilities
  };

  // Risposte 9 moduli + DEX Target
  const mergedModules: Record<string, Record<number, ModuleResponseTier>> = {
    ...fsSnap.moduleResponses
  };
  const modIds = Object.keys(MASTER_MODULE_DEFINITIONS).filter((k) => k !== 'DEX');
  for (const modId of modIds) {
    const res = await fetchMasterModuleTiers(accessToken, effectiveMasterId, modId).catch(() => null);
    if (res && Object.keys(res.tiers).length > 0 && res.source === 'google_sheets') {
      mergedModules[modId] = res.tiers;
      sheetReadOk = true;
    }
  }

  let mergedDex: MasterDexTarget | null = fsSnap.dexTarget;
  const liveDex = await fetchMasterDexTarget(accessToken, effectiveMasterId).catch(() => null);
  if (liveDex && liveDex.source === 'google_sheets') {
    mergedDex = liveDex;
    sheetReadOk = true;
  }

  // 3. Parse ogni TRNR selezionato
  const selectedSheets = trnrSheets.filter((t) => t.selected);
  const trainers: MigratedTrainerBundle[] = [];
  for (let i = 0; i < selectedSheets.length; i++) {
    const item = selectedSheets[i];
    onProgress?.(
      `Estrazione TRNR ${i + 1}/${selectedSheets.length}: ${item.spreadsheetTitle}...`
    );
    try {
      const parsed = await fetchPokemonFromSheet(accessToken, item.spreadsheetId);
      const tName = parsed.trainerStatus?.name?.trim() || item.spreadsheetTitle;
      const trnrCode = makeSlug(tName, 'TRNR', i + 1).toUpperCase();
      trainers.push({
        trnrCode,
        spreadsheetId: item.spreadsheetId,
        spreadsheetTitle: item.spreadsheetTitle,
        assignedEmail: item.assignedEmail.trim().toLowerCase() || undefined,
        trainerStatus: parsed.trainerStatus || {
          name: tName,
          hpCurrent: 4,
          hpMax: 4,
          willCurrent: 4,
          willMax: 4,
          stats: { strength: 1, dexterity: 1, vitality: 1, special: 1, insight: 1, accuracy: 1 },
          socialStats: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
          skills: {
            brawl: 0,
            channel: 0,
            clash: 0,
            evasion: 0,
            alert: 0,
            athletic: 0,
            nature: 0,
            stealth: 0,
            charm: 0,
            etiquette: 0,
            intimidate: 0,
            perform: 0
          }
        },
        members: parsed.members || [],
        borsaItems: parsed.borsaItems || [],
        pokedexEntries: parsed.pokedexEntries || [],
        pokelarConfig: parsed.pokelarConfig
      });
    } catch (err) {
      console.warn(`Errore parsing scheda TRNR ${item.spreadsheetTitle}:`, err);
    }
  }

  // 4. Archive docs (metadata da cartelle Drive giocatori)
  const archiveDocuments: MigratedArchiveDoc[] = [];
  if (params.includeArchiveDocs !== false) {
    onProgress?.('Scansione cartelle ARCHIVE su Google Drive...');
    try {
      const archiveRes = await fetchArchivePlayerFolders(accessToken, archiveFolderId);
      for (const folder of archiveRes.folders) {
        const files = await fetchFolderFiles(accessToken, folder.id).catch(() => []);
        for (const f of files) {
          archiveDocuments.push({
            folderName: folder.name,
            title: f.name,
            category: f.category,
            mimeType: f.mimeType,
            webViewLink: f.webViewLink,
            driveFileId: f.id
          });
        }
      }
    } catch (err) {
      console.warn('Scansione ARCHIVE saltata:', err);
    }
  }

  return {
    campaignName: 'Progetto Argento',
    masterSpreadsheetId: effectiveMasterId,
    archiveFolderId,
    switchToDbOnly: Boolean(params.switchToDbOnly),
    moduleResponses: mergedModules,
    dexTarget: mergedDex,
    encyclopedias: mergedEncyclopedias,
    trainers,
    archiveDocuments,
    sourcesSummary: {
      firestoreDocsRead: fsSnap.foundDocsCount,
      sheetReadOk,
      trainersParsed: trainers.length,
      archiveDocsParsed: archiveDocuments.length
    }
  };
}

/**
 * Genera uno script .SQL autonomo e idempotente (INSERT ... ON DUPLICATE KEY UPDATE)
 * con tutti i dati estratti da Firestore, Foglio PokéLar e TRNR esistenti.
 */
export function generateMigrationSqlScript(bundle: FullMigrationBundle): string {
  const lines: string[] = [];
  lines.push('-- ============================================================================');
  lines.push('-- PokéLar — Export Completo Dati Live (Firestore + Foglio PokéLar + TRNR Drive)');
  lines.push(`-- Generato il: ${new Date().toISOString()}`);
  lines.push('-- Importare DOPO database/full_install.sql (o schema.sql)');
  lines.push('-- ============================================================================');
  lines.push('SET NAMES utf8mb4;');
  lines.push('');

  lines.push(
    `INSERT INTO \`campaign_config\` (\`id\`, \`campaign_name\`, \`legacy_master_sheet_id\`, \`legacy_archive_folder_id\`, \`data_mode\`, \`migration_completed_at\`, \`updated_by_email\`) VALUES ('master', ${sqlStr(bundle.campaignName)}, ${sqlStr(bundle.masterSpreadsheetId)}, ${sqlStr(bundle.archiveFolderId)}, ${sqlStr(bundle.switchToDbOnly ? 'db_only' : 'hybrid')}, NOW(), 'claudio.corona.1@gmail.com') ON DUPLICATE KEY UPDATE \`legacy_master_sheet_id\`=VALUES(\`legacy_master_sheet_id\`), \`legacy_archive_folder_id\`=VALUES(\`legacy_archive_folder_id\`), \`data_mode\`=VALUES(\`data_mode\`), \`migration_completed_at\`=NOW();`
  );
  lines.push('');

  // Items
  (bundle.encyclopedias.items || []).forEach((it, idx) => {
    if (!it.name) return;
    const slug = makeSlug(it.name, 'item', idx);
    const isHealing = /pozion|antidot|antiscott|antigel|antisopor|antipar|ricarica|revital|cura/i.test(
      `${it.name} ${it.category}`
    )
      ? 1
      : 0;
    const maxUses = /iper\s*pozione/i.test(it.name)
      ? 14
      : /super\s*pozione/i.test(it.name)
        ? 4
        : /pozione/i.test(it.name)
          ? 2
          : null;
    lines.push(
      `INSERT INTO \`items\` (\`slug\`, \`name\`, \`category\`, \`description\`, \`effect\`, \`cost\`, \`image_url\`, \`is_healing_item\`, \`default_max_uses\`) VALUES (${sqlStr(slug)}, ${sqlStr(it.name)}, ${sqlStr(it.category || 'Strumento Base')}, ${sqlStr(it.description || '')}, ${sqlStr(it.effect || '')}, ${sqlStr(it.cost || null)}, ${sqlStr(it.imageUrl || null)}, ${isHealing}, ${maxUses === null ? 'NULL' : maxUses}) ON DUPLICATE KEY UPDATE \`category\`=VALUES(\`category\`), \`description\`=VALUES(\`description\`), \`effect\`=VALUES(\`effect\`), \`cost\`=VALUES(\`cost\`), \`image_url\`=VALUES(\`image_url\`);`
    );
  });

  // Warehouse
  (bundle.encyclopedias.warehouse || []).forEach((w, idx) => {
    if (!w.name) return;
    const slug = makeSlug(w.name, 'wh', idx);
    lines.push(
      `INSERT INTO \`warehouse_items\` (\`item_id\`, \`slug\`, \`item_name\`, \`category\`, \`impiego\`, \`stock_qty\`, \`price\`, \`description\`, \`effect\`, \`image_url\`, \`sort_order\`) VALUES ((SELECT \`id\` FROM \`items\` WHERE \`slug\`=${sqlStr(slug)} LIMIT 1), ${sqlStr(slug)}, ${sqlStr(w.name)}, ${sqlStr(w.reparto || w.category || 'Attrezzatura di reparto')}, ${sqlStr(w.impiego || '')}, ${sqlNum(w.scortaIniziale, 1)}, ${sqlStr(w.cost || null)}, ${sqlStr(w.description || '')}, ${sqlStr(w.effect || '')}, ${sqlStr(w.imageUrl || null)}, ${idx + 1}) ON DUPLICATE KEY UPDATE \`stock_qty\`=VALUES(\`stock_qty\`), \`description\`=VALUES(\`description\`), \`effect\`=VALUES(\`effect\`), \`image_url\`=VALUES(\`image_url\`);`
    );
  });

  // Mensa
  (bundle.encyclopedias.mensa || []).forEach((m, idx) => {
    if (!m.name) return;
    const slug = makeSlug(m.name, 'mensa', idx);
    lines.push(
      `INSERT INTO \`mensa_items\` (\`slug\`, \`item_name\`, \`category\`, \`price\`, \`stock_qty\`, \`effect\`, \`description\`, \`image_url\`, \`available\`, \`sort_order\`) VALUES (${sqlStr(slug)}, ${sqlStr(m.name)}, ${sqlStr(m.category || 'Mensa')}, ${sqlStr(m.cost || null)}, ${m.scorta !== undefined && m.scorta !== null ? sqlNum(m.scorta) : 'NULL'}, ${sqlStr(m.effect || '')}, ${sqlStr(m.description || '')}, ${sqlStr(m.imageUrl || null)}, 1, ${idx + 1}) ON DUPLICATE KEY UPDATE \`price\`=VALUES(\`price\`), \`stock_qty\`=VALUES(\`stock_qty\`), \`effect\`=VALUES(\`effect\`), \`description\`=VALUES(\`description\`), \`image_url\`=VALUES(\`image_url\`);`
    );
  });

  // Move notes & Moves
  (bundle.encyclopedias.movePropertyNotes || []).forEach((n, idx) => {
    if (!n.label) return;
    lines.push(
      `INSERT INTO \`move_property_notes\` (\`property_key\`, \`label\`, \`description\`) VALUES (${sqlStr(makeSlug(n.label, 'prop', idx))}, ${sqlStr(n.label)}, ${sqlStr(n.comment || '')}) ON DUPLICATE KEY UPDATE \`description\`=VALUES(\`description\`);`
    );
  });

  (bundle.encyclopedias.moves || []).forEach((mv, idx) => {
    if (!mv.name || mv.name === '__PROPERTY_GLOSSARY__') return;
    const slug = makeSlug(mv.id || mv.name, 'move', idx);
    lines.push(
      `INSERT INTO \`moves\` (\`slug\`, \`name_it\`, \`name_en\`, \`move_type\`, \`category\`, \`power\`, \`accuracy\`, \`pp\`, \`priority\`, \`accuracy_stat\`, \`accuracy_skill\`, \`accuracy_formula\`, \`damage_stat\`, \`damage_formula\`, \`target\`, \`effect_description\`, \`short_description\`, \`properties_text\`, \`comments\`) VALUES (${sqlStr(slug)}, ${sqlStr(mv.name)}, ${sqlStr(mv.nameEn || null)}, ${sqlStr(mv.type || 'Normale')}, ${sqlStr(mv.category || 'Fisico')}, ${sqlStr(String(mv.power ?? '--'))}, ${sqlStr(String(mv.accuracy ?? '--'))}, ${sqlNum(mv.pp, 15)}, ${sqlNum(mv.priority, 0)}, ${sqlStr(mv.accuracyStat || null)}, ${sqlStr(mv.accuracySkill || null)}, ${sqlStr(mv.accuracyFormula || null)}, ${sqlStr(mv.damageStat || null)}, ${sqlStr(mv.damageFormula || null)}, ${sqlStr(mv.target || null)}, ${sqlStr(mv.effect || '')}, ${sqlStr(mv.description || null)}, ${sqlStr(mv.properties || null)}, ${sqlStr(mv.comments || null)}) ON DUPLICATE KEY UPDATE \`effect_description\`=VALUES(\`effect_description\`), \`properties_text\`=VALUES(\`properties_text\`);`
    );
  });

  // Abilities
  (bundle.encyclopedias.abilities || []).forEach((ab, idx) => {
    if (!ab.name) return;
    const slug = makeSlug(ab.id || ab.name, 'ab', idx);
    lines.push(
      `INSERT INTO \`abilities\` (\`slug\`, \`name_it\`, \`name_en\`, \`ability_type\`, \`trigger_text\`, \`description\`) VALUES (${sqlStr(slug)}, ${sqlStr(ab.name)}, ${sqlStr(ab.nameEn || null)}, ${sqlStr(ab.type || 'Passiva')}, ${sqlStr(ab.trigger || '')}, ${sqlStr(ab.description || '')}) ON DUPLICATE KEY UPDATE \`description\`=VALUES(\`description\`);`
    );
  });

  // Module Responses
  Object.entries(bundle.moduleResponses).forEach(([modId, tiers]) => {
    lines.push(`INSERT IGNORE INTO \`module_definitions\` (\`module_id\`, \`display_name\`) VALUES (${sqlStr(modId)}, ${sqlStr(`Modulo ${modId}`)});`);
    Object.values(tiers).forEach((t) => {
      lines.push(
        `INSERT INTO \`master_module_responses\` (\`module_id\`, \`successes\`, \`success_label\`, \`title\`, \`description\`, \`telemetry\`, \`notes\`) VALUES (${sqlStr(modId)}, ${sqlNum(t.successes)}, ${sqlStr(t.successLabel)}, ${sqlStr(t.title)}, ${sqlStr(t.description || '')}, ${sqlStr(t.telemetry || null)}, ${sqlStr(t.notes || null)}) ON DUPLICATE KEY UPDATE \`title\`=VALUES(\`title\`), \`description\`=VALUES(\`description\`), \`telemetry\`=VALUES(\`telemetry\`), \`notes\`=VALUES(\`notes\`);`
      );
    });
  });

  // DEX Target
  if (bundle.dexTarget) {
    const d = bundle.dexTarget;
    lines.push(
      `INSERT INTO \`master_dex_target\` (\`id\`, \`pokemon_name\`, \`dex_number\`, \`variant\`, \`context_notes\`, \`rank_nature\`, \`rank_label\`, \`nature_label\`, \`dex_level\`, \`level_status\`, \`sheet_stats_json\`, \`sheet_hp_json\`, \`sheet_skills_json\`, \`sheet_moves_json\`) VALUES ('active', ${sqlStr(d.pokemonName)}, ${sqlStr(d.dexNumber)}, ${sqlStr(d.variant || null)}, ${sqlStr(d.contextNotes || null)}, ${sqlStr(d.rankNature || null)}, ${sqlStr(d.rank || null)}, ${sqlStr(d.nature || null)}, ${sqlNum(d.dexLevel, 1)}, ${sqlStr(d.levelStatus || null)}, ${sqlStr(d.sheetStats ? JSON.stringify(d.sheetStats) : null)}, ${sqlStr(d.sheetHp ? JSON.stringify(d.sheetHp) : null)}, ${sqlStr(d.sheetSkills ? JSON.stringify(d.sheetSkills) : null)}, ${sqlStr(d.sheetMoves ? JSON.stringify(d.sheetMoves) : null)}) ON DUPLICATE KEY UPDATE \`pokemon_name\`=VALUES(\`pokemon_name\`), \`dex_number\`=VALUES(\`dex_number\`), \`context_notes\`=VALUES(\`context_notes\`), \`sheet_stats_json\`=VALUES(\`sheet_stats_json\`), \`sheet_moves_json\`=VALUES(\`sheet_moves_json\`);`
    );
  }

  // Trainers + Team + Inventory + Pokédex + Modules
  bundle.trainers.forEach((tr) => {
    const ts = tr.trainerStatus;
    const trCode = sqlStr(tr.trnrCode);
    const subTrId = `(SELECT \`id\` FROM \`trainers\` WHERE \`trnr_code\`=${trCode} LIMIT 1)`;
    lines.push('');
    lines.push(`-- TRNR: ${ts.name} (${tr.trnrCode})`);
    lines.push(
      `INSERT INTO \`trainers\` (\`trnr_code\`, \`name\`, \`age\`, \`rank_label\`, \`nature\`, \`concept\`, \`image_url\`, \`hp_current\`, \`hp_max\`, \`will_current\`, \`will_max\`, \`strength\`, \`dexterity\`, \`vitality\`, \`special\`, \`insight\`, \`accuracy\`, \`tough\`, \`cool\`, \`beauty\`, \`cute\`, \`clever\`, \`legacy_spreadsheet_id\`, \`legacy_spreadsheet_title\`) VALUES (${trCode}, ${sqlStr(ts.name)}, ${sqlStr(ts.age ? String(ts.age) : null)}, ${sqlStr(ts.rank || null)}, ${sqlStr(ts.nature || null)}, ${sqlStr(ts.concept || null)}, ${sqlStr(ts.imageUrl || null)}, ${sqlNum(ts.hpCurrent, 4)}, ${sqlNum(ts.hpMax, 4)}, ${sqlNum(ts.willCurrent, 4)}, ${sqlNum(ts.willMax, 4)}, ${sqlNum(ts.stats?.strength, 1)}, ${sqlNum(ts.stats?.dexterity, 1)}, ${sqlNum(ts.stats?.vitality, 1)}, ${sqlNum(ts.stats?.special, 1)}, ${sqlNum(ts.stats?.insight, 1)}, ${sqlNum(ts.stats?.accuracy, 1)}, ${sqlNum(ts.socialStats?.tough, 1)}, ${sqlNum(ts.socialStats?.cool, 1)}, ${sqlNum(ts.socialStats?.beauty, 1)}, ${sqlNum(ts.socialStats?.cute, 1)}, ${sqlNum(ts.socialStats?.clever, 1)}, ${sqlStr(tr.spreadsheetId)}, ${sqlStr(tr.spreadsheetTitle)}) ON DUPLICATE KEY UPDATE \`name\`=VALUES(\`name\`), \`hp_current\`=VALUES(\`hp_current\`), \`hp_max\`=VALUES(\`hp_max\`), \`will_current\`=VALUES(\`will_current\`), \`will_max\`=VALUES(\`will_max\`);`
    );

    if (tr.assignedEmail) {
      lines.push(
        `INSERT INTO \`app_users\` (\`email\`, \`role\`, \`trainer_id\`) VALUES (${sqlStr(tr.assignedEmail)}, 'trainer', ${subTrId}) ON DUPLICATE KEY UPDATE \`trainer_id\`=${subTrId};`
      );
    }

    (ts.skillList || []).forEach((sk) => {
      lines.push(
        `INSERT INTO \`trainer_skills\` (\`trainer_id\`, \`skill_key\`, \`skill_name\`, \`category\`, \`base_attr_name\`, \`base_attr_val\`, \`value\`) VALUES (${subTrId}, ${sqlStr(sk.key)}, ${sqlStr(sk.name)}, ${sqlStr(sk.category)}, ${sqlStr(sk.baseAttrName)}, ${sqlNum(sk.baseAttrVal)}, ${sqlNum(sk.value)}) ON DUPLICATE KEY UPDATE \`value\`=VALUES(\`value\`);`
      );
    });

    lines.push(`DELETE FROM \`trainer_pokemon\` WHERE \`trainer_id\`=${subTrId};`);
    tr.members.forEach((pk, pIdx) => {
      const slot = pk.slotNumber || pIdx + 1;
      lines.push(
        `INSERT INTO \`trainer_pokemon\` (\`trainer_id\`, \`slot_number\`, \`name\`, \`nickname\`, \`species_name\`, \`dex_number\`, \`rank_label\`, \`level_label\`, \`nature\`, \`types\`, \`size_label\`, \`hp_current\`, \`hp_max\`, \`hp_base\`, \`will_current\`, \`will_max\`, \`will_base\`, \`status_condition\`, \`happiness\`, \`loyalty\`, \`stats_json\`, \`skills_json\`, \`type_matchups_json\`, \`notes\`) VALUES (${subTrId}, ${slot}, ${sqlStr(pk.name)}, ${sqlStr(pk.nickname || null)}, ${sqlStr(pk.species || null)}, ${sqlStr(pk.dexNumber || null)}, ${sqlStr(pk.rank || null)}, ${sqlStr(pk.level !== undefined ? String(pk.level) : null)}, ${sqlStr(pk.nature || null)}, ${sqlStr(pk.types || 'Normale')}, ${sqlStr(pk.size || null)}, ${sqlNum(pk.hpCurrent, 4)}, ${sqlNum(pk.hpMax, 4)}, ${pk.hpBase !== undefined ? sqlNum(pk.hpBase) : 'NULL'}, ${sqlNum(pk.willCurrent, 4)}, ${sqlNum(pk.willMax, 4)}, ${pk.willBase !== undefined ? sqlNum(pk.willBase) : 'NULL'}, ${sqlStr(pk.statusCondition || 'Sano')}, ${sqlStr(pk.happiness || null)}, ${sqlStr(pk.loyalty || null)}, ${sqlStr(pk.stats ? JSON.stringify(pk.stats) : null)}, ${sqlStr(pk.skills ? JSON.stringify(pk.skills) : null)}, ${sqlStr(pk.typeMatchups ? JSON.stringify(pk.typeMatchups) : null)}, ${sqlStr(pk.notes || null)});`
      );
      (pk.moves || []).forEach((mv, mIdx) => {
        lines.push(
          `INSERT INTO \`trainer_pokemon_moves\` (\`trainer_pokemon_id\`, \`slot_order\`, \`move_name\`, \`move_type\`, \`category\`, \`accuracy_formula\`, \`accuracy_dice\`, \`damage_formula\`, \`damage_dice\`, \`effects\`, \`is_learned\`, \`is_prepared\`) VALUES (LAST_INSERT_ID(), ${mIdx + 1}, ${sqlStr(mv.name)}, ${sqlStr(mv.type || null)}, ${sqlStr(mv.category || null)}, ${sqlStr(mv.accuracyFormula || null)}, ${mv.accuracyDice !== undefined ? sqlNum(mv.accuracyDice) : 'NULL'}, ${sqlStr(mv.damageFormula || null)}, ${mv.damageDice !== undefined ? sqlNum(mv.damageDice) : 'NULL'}, ${sqlStr(mv.effects || null)}, ${mv.isLearned === false ? 0 : 1}, ${mv.isPrepared === false ? 0 : 1});`
        );
      });
    });

    lines.push(`DELETE FROM \`trainer_inventory\` WHERE \`trainer_id\`=${subTrId};`);
    tr.borsaItems.forEach((bi, bIdx) => {
      lines.push(
        `INSERT INTO \`trainer_inventory\` (\`trainer_id\`, \`section\`, \`slot_index\`, \`item_name\`, \`category\`, \`description\`, \`quantity\`, \`max_uses\`, \`used_count\`, \`units_json\`, \`image_url\`) VALUES (${subTrId}, ${sqlStr(bi.section || 'BORSA')}, ${bi.slotIndex || bIdx + 1}, ${sqlStr(bi.name)}, ${sqlStr(bi.category || null)}, ${sqlStr(bi.description || null)}, ${sqlNum(Number(bi.quantity), 1)}, ${bi.maxUses !== undefined ? sqlNum(bi.maxUses) : 'NULL'}, ${sqlNum(bi.usedCount, 0)}, ${sqlStr(bi.units ? JSON.stringify(bi.units) : null)}, ${sqlStr(bi.imageUrl || bi.spriteUrl || null)}) ON DUPLICATE KEY UPDATE \`quantity\`=VALUES(\`quantity\`);`
      );
    });

    if (tr.pokelarConfig) {
      const cfg = tr.pokelarConfig;
      const slots = cfg.installedSlots || ['', '', ''];
      const mods = new Set<string>(cfg.installableModuleIds || []);
      slots.forEach((s) => {
        if (s) mods.add(s.toUpperCase());
      });
      if (cfg.hasBlackModule) mods.add('ROCKET');
      mods.forEach((m) => {
        const eqIdx = slots.findIndex((s) => s && s.toUpperCase() === m);
        const lvl = m === 'DEX' ? cfg.dexLevel || 1 : cfg.moduleLevels?.[m] || 1;
        lines.push(
          `INSERT INTO \`trainer_modules\` (\`trainer_id\`, \`module_id\`, \`is_unlocked\`, \`level\`, \`equipped_slot\`) VALUES (${subTrId}, ${sqlStr(m)}, 1, ${sqlNum(lvl, 1)}, ${eqIdx >= 0 ? eqIdx + 1 : 'NULL'}) ON DUPLICATE KEY UPDATE \`level\`=VALUES(\`level\`), \`equipped_slot\`=VALUES(\`equipped_slot\`);`
        );
      });
    }
  });

  return lines.join('\n');
}

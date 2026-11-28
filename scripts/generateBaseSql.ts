import fs from 'node:fs';
import path from 'node:path';
import { ALL_1025_POKEMON } from '../src/data/all1025Pokemon';
import {
  ITALIAN_MOVES_DATABASE,
  ITALIAN_ABILITIES_DATABASE,
  POKEROLE_MOVE_PROPERTY_GLOSSARY
} from '../src/data/encyclopediaData';
import {
  buildUnifiedEncyclopediaItems,
  buildMagazzinoSilphItems
} from '../src/data/pokeroleItemsDatabase';
import { MASTER_MODULE_DEFINITIONS } from '../src/utils/masterModuleDefaults';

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

function makeSlug(raw: string, fallbackPrefix = 'entry', idx = 0): string {
  const base = String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `${fallbackPrefix}-${idx}`;
}

function main() {
  const out: string[] = [];
  out.push('-- PokéLar Silph Corporation — Seed Base Pre-caricato (1025 Pokémon, Mosse, Abilità, Strumenti, Magazzino, Moduli)');
  out.push('-- Generato automaticamente dai database statici del progetto.');
  out.push('SET NAMES utf8mb4;');
  out.push('');

  // 1. Campaign config + Master initial user
  out.push(
    `INSERT INTO \`campaign_config\` (\`id\`, \`campaign_name\`, \`legacy_master_sheet_id\`, \`legacy_archive_folder_id\`, \`data_mode\`, \`updated_by_email\`) VALUES ('master', 'Progetto Argento', '1yUmW8j0vMVstC5U0iWUMa2pxiKNUj7HHVfthT9lbCxw', '1XULp8bvItZGekiVrvfTGLt1ajW3JTXRn', 'hybrid', 'claudio.corona.1@gmail.com') ON DUPLICATE KEY UPDATE \`campaign_name\`=VALUES(\`campaign_name\`), \`legacy_master_sheet_id\`=COALESCE(\`legacy_master_sheet_id\`, VALUES(\`legacy_master_sheet_id\`)), \`legacy_archive_folder_id\`=COALESCE(\`legacy_archive_folder_id\`, VALUES(\`legacy_archive_folder_id\`));`
  );
  out.push(
    `INSERT INTO \`app_users\` (\`email\`, \`display_name\`, \`role\`) VALUES ('claudio.corona.1@gmail.com', 'Game Master Silph', 'master') ON DUPLICATE KEY UPDATE \`role\`='master';`
  );
  out.push('');

  // 2. Module definitions & default Master responses
  const moduleEntries = Object.values(MASTER_MODULE_DEFINITIONS);
  moduleEntries.forEach((mod, idx) => {
    out.push(
      `INSERT INTO \`module_definitions\` (\`module_id\`, \`display_name\`, \`description\`, \`is_secret\`, \`sort_order\`) VALUES (${sqlStr(mod.id)}, ${sqlStr(mod.name)}, ${sqlStr(`Modulo PokéLar ${mod.tabName}`)}, 0, ${idx + 1}) ON DUPLICATE KEY UPDATE \`display_name\`=VALUES(\`display_name\`), \`sort_order\`=VALUES(\`sort_order\`);`
    );
  });
  out.push(
    `INSERT INTO \`module_definitions\` (\`module_id\`, \`display_name\`, \`description\`, \`is_secret\`, \`sort_order\`) VALUES ('ROCKET', 'Modulo Nero / Bypass Rocket', 'Modulo segreto di decrittazione varchi e accesso avanzato', 1, 99) ON DUPLICATE KEY UPDATE \`display_name\`=VALUES(\`display_name\`), \`is_secret\`=1;`
  );
  out.push('');

  for (const mod of moduleEntries) {
    for (const tier of Object.values(mod.defaultTiers)) {
      out.push(
        `INSERT INTO \`master_module_responses\` (\`module_id\`, \`successes\`, \`success_label\`, \`title\`, \`description\`, \`telemetry\`, \`notes\`) VALUES (${sqlStr(mod.id)}, ${sqlNum(tier.successes)}, ${sqlStr(tier.successLabel)}, ${sqlStr(tier.title)}, ${sqlStr(tier.description)}, ${sqlStr(tier.telemetry || '')}, ${sqlStr(tier.notes || '')}) ON DUPLICATE KEY UPDATE \`title\`=COALESCE(NULLIF(\`title\`, ''), VALUES(\`title\`));`
      );
    }
  }
  out.push('');

  // 3. All 1025 Pokémon species (batched multi-row inserts for fast phpMyAdmin import)
  out.push('-- 1025 Specie Pokémon Nazionali');
  const CHUNK_SIZE = 100;
  for (let i = 0; i < ALL_1025_POKEMON.length; i += CHUNK_SIZE) {
    const chunk = ALL_1025_POKEMON.slice(i, i + CHUNK_SIZE);
    const values = chunk
      .map((p) => {
        const sprite = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${p.id}.png`;
        return `(${p.id}, ${sqlStr(p.dexNumber)}, ${sqlStr(p.name)}, ${p.gen}, ${sqlStr(sprite)})`;
      })
      .join(',\n  ');
    out.push(
      `INSERT INTO \`pokemon_species\` (\`id\`, \`dex_number\`, \`name\`, \`gen\`, \`sprite_url\`) VALUES\n  ${values}\nON DUPLICATE KEY UPDATE \`name\`=VALUES(\`name\`), \`gen\`=VALUES(\`gen\`);`
    );
  }
  out.push('');

  // Default DEX Target (#123 Scyther)
  out.push(
    `INSERT INTO \`master_dex_target\` (\`id\`, \`species_id\`, \`pokemon_name\`, \`dex_number\`, \`variant\`, \`context_notes\`, \`rank_nature\`, \`rank_label\`, \`nature_label\`, \`dex_level\`, \`level_status\`) VALUES ('active', 123, 'Scyther', '#123', 'Forma Selvatica Kanto', 'Esemplare maschio territoriale appostato tra la vegetazione fitta con lame affilate.', 'Standard / Decisa', 'Standard', 'Decisa', 1, 'Standard / Decisa') ON DUPLICATE KEY UPDATE \`id\`=\`id\`;`
  );
  out.push('');

  // 4. Items (Enciclopedia Strumenti)
  const items = buildUnifiedEncyclopediaItems([]);
  const seenItemSlugs = new Set<string>();
  const uniqueItems = items.filter((item, idx) => {
    const slug = makeSlug(item.name || item.id, 'item', idx);
    if (seenItemSlugs.has(slug)) return false;
    seenItemSlugs.add(slug);
    return true;
  });

  out.push(`-- Enciclopedia Strumenti (${uniqueItems.length} oggetti)`);
  for (let i = 0; i < uniqueItems.length; i += 60) {
    const chunk = uniqueItems.slice(i, i + 60);
    const values = chunk
      .map((it, idx) => {
        const slug = makeSlug(it.name || it.id, 'item', i + idx);
        const isHealing = /pozion|antidoto|antiscott|antigelo|antisopor|antipar|ricarica|revitalizz|cura/i.test(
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
        return `(${sqlStr(slug)}, ${sqlStr(it.name)}, ${sqlStr(it.category || 'Strumento Base')}, ${sqlStr(it.description || '')}, ${sqlStr(it.effect || '')}, ${sqlStr(it.cost || null)}, ${sqlStr(it.imageUrl || null)}, ${isHealing}, ${maxUses === null ? 'NULL' : maxUses})`;
      })
      .join(',\n  ');
    out.push(
      `INSERT INTO \`items\` (\`slug\`, \`name\`, \`category\`, \`description\`, \`effect\`, \`cost\`, \`image_url\`, \`is_healing_item\`, \`default_max_uses\`) VALUES\n  ${values}\nON DUPLICATE KEY UPDATE \`category\`=VALUES(\`category\`), \`description\`=VALUES(\`description\`), \`effect\`=VALUES(\`effect\`);`
    );
  }
  out.push('');

  // 5. Warehouse Items (Magazzino Silph)
  const warehouse = buildMagazzinoSilphItems(uniqueItems);
  const seenWarehouseSlugs = new Set<string>();
  const uniqueWarehouse = warehouse.filter((w, idx) => {
    const slug = makeSlug(w.name || w.id, 'wh', idx);
    if (seenWarehouseSlugs.has(slug)) return false;
    seenWarehouseSlugs.add(slug);
    return true;
  });
  out.push(`-- Magazzino Silph (${uniqueWarehouse.length} articoli)`);
  uniqueWarehouse.forEach((w, idx) => {
    const slug = makeSlug(w.name || w.id, 'wh', idx);
    out.push(
      `INSERT INTO \`warehouse_items\` (\`item_id\`, \`slug\`, \`item_name\`, \`category\`, \`impiego\`, \`stock_qty\`, \`price\`, \`description\`, \`effect\`, \`image_url\`, \`sort_order\`) VALUES ((SELECT \`id\` FROM \`items\` WHERE \`slug\`=${sqlStr(slug)} LIMIT 1), ${sqlStr(slug)}, ${sqlStr(w.name)}, ${sqlStr(w.reparto || w.category || 'Attrezzatura di reparto')}, ${sqlStr(w.impiego || '')}, ${sqlNum(w.scortaIniziale, 1)}, ${sqlStr(w.cost || null)}, ${sqlStr(w.description || '')}, ${sqlStr(w.effect || '')}, ${sqlStr(w.imageUrl || null)}, ${idx + 1}) ON DUPLICATE KEY UPDATE \`description\`=VALUES(\`description\`), \`effect\`=VALUES(\`effect\`);`
    );
  });
  out.push('');

  // 6. Move Property Notes + Moves
  out.push('-- Note Proprietà Mosse');
  Object.entries(POKEROLE_MOVE_PROPERTY_GLOSSARY).forEach(([label, desc], idx) => {
    const key = makeSlug(label, 'prop', idx);
    out.push(
      `INSERT INTO \`move_property_notes\` (\`property_key\`, \`label\`, \`description\`) VALUES (${sqlStr(key)}, ${sqlStr(label)}, ${sqlStr(desc)}) ON DUPLICATE KEY UPDATE \`description\`=VALUES(\`description\`);`
    );
  });
  out.push('');

  const seenMoveSlugs = new Set<string>();
  const uniqueMoves = ITALIAN_MOVES_DATABASE.filter((m, idx) => {
    const slug = makeSlug(m.id || m.name, 'move', idx);
    if (seenMoveSlugs.has(slug)) return false;
    seenMoveSlugs.add(slug);
    return true;
  });
  out.push(`-- Enciclopedia Mosse (${uniqueMoves.length} mosse)`);
  for (let i = 0; i < uniqueMoves.length; i += 60) {
    const chunk = uniqueMoves.slice(i, i + 60);
    const values = chunk
      .map((mv, idx) => {
        const slug = makeSlug(mv.id || mv.name, 'move', i + idx);
        return `(${sqlStr(slug)}, ${sqlStr(mv.name)}, ${sqlStr(mv.nameEn || null)}, ${sqlStr(mv.type || 'Normale')}, ${sqlStr(mv.category || 'Fisico')}, ${sqlStr(String(mv.power ?? '--'))}, ${sqlStr(String(mv.accuracy ?? '--'))}, ${sqlNum(mv.pp, 15)}, ${sqlNum(mv.priority, 0)}, ${sqlStr(mv.accuracyStat || null)}, ${sqlStr(mv.accuracySkill || null)}, ${sqlStr(mv.accuracyFormula || null)}, ${sqlStr(mv.damageStat || null)}, ${sqlStr(mv.damageFormula || null)}, ${sqlStr(mv.target || null)}, ${sqlStr(mv.effect || '')}, ${sqlStr(mv.description || null)}, ${sqlStr(mv.properties || null)}, ${sqlStr(mv.comments || null)})`;
      })
      .join(',\n  ');
    out.push(
      `INSERT INTO \`moves\` (\`slug\`, \`name_it\`, \`name_en\`, \`move_type\`, \`category\`, \`power\`, \`accuracy\`, \`pp\`, \`priority\`, \`accuracy_stat\`, \`accuracy_skill\`, \`accuracy_formula\`, \`damage_stat\`, \`damage_formula\`, \`target\`, \`effect_description\`, \`short_description\`, \`properties_text\`, \`comments\`) VALUES\n  ${values}\nON DUPLICATE KEY UPDATE \`name_it\`=VALUES(\`name_it\`), \`effect_description\`=VALUES(\`effect_description\`);`
    );
  }
  out.push('');

  // 7. Abilities
  const seenAbilitySlugs = new Set<string>();
  const uniqueAbilities = ITALIAN_ABILITIES_DATABASE.filter((a, idx) => {
    const slug = makeSlug(a.id || a.name, 'ability', idx);
    if (seenAbilitySlugs.has(slug)) return false;
    seenAbilitySlugs.add(slug);
    return true;
  });
  out.push(`-- Enciclopedia Abilità (${uniqueAbilities.length} abilità)`);
  for (let i = 0; i < uniqueAbilities.length; i += 60) {
    const chunk = uniqueAbilities.slice(i, i + 60);
    const values = chunk
      .map((ab, idx) => {
        const slug = makeSlug(ab.id || ab.name, 'ability', i + idx);
        return `(${sqlStr(slug)}, ${sqlStr(ab.name)}, ${sqlStr(ab.nameEn || null)}, ${sqlStr(ab.type || 'Passiva')}, ${sqlStr(ab.trigger || '')}, ${sqlStr(ab.description || '')})`;
      })
      .join(',\n  ');
    out.push(
      `INSERT INTO \`abilities\` (\`slug\`, \`name_it\`, \`name_en\`, \`ability_type\`, \`trigger_text\`, \`description\`) VALUES\n  ${values}\nON DUPLICATE KEY UPDATE \`name_it\`=VALUES(\`name_it\`), \`description\`=VALUES(\`description\`);`
    );
  }
  out.push('');

  const dbDir = path.resolve(process.cwd(), 'database');
  fs.mkdirSync(dbDir, { recursive: true });
  const seedSql = out.join('\n');
  fs.writeFileSync(path.join(dbDir, 'seed_base.sql'), seedSql, 'utf8');

  const schemaPath = path.join(dbDir, 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    fs.writeFileSync(path.join(dbDir, 'full_install.sql'), `${schemaSql}\n\n${seedSql}\n`, 'utf8');
  }

  console.log(
    `Generated SQL seeds: ${ALL_1025_POKEMON.length} species, ${uniqueItems.length} items, ${uniqueWarehouse.length} warehouse, ${uniqueMoves.length} moves, ${uniqueAbilities.length} abilities.`
  );
}

main();

# Incarico per AI Studio · Effetti passivi degli strumenti tenuti

> Archivio storico. Per il lavoro corrente consultare [STATUS](../../STATUS.md). Le procedure qui riportate non sono istruzioni operative.

> Incarico concluso. Le quattro consegne sono integrate sul branch `cloudflare`. Per il dettaglio delle funzioni attive e di quelle ancora da collegare consulta [lo storico della migrazione](MIGRATION_STATUS.md).

Parti dall’ultima versione del branch `cloudflare` di PokeLar. La base minima è `a037e9a`. Lavora su un ramo separato `ai-studio/held-passives` o su una copia locale e restituisci una patch con il commit di partenza. L’integrazione sul branch condiviso è affidata a Codex.

## File da consegnare

Crea esclusivamente questi due file.

- `cloudflare/battle-held-passives.ts` per le funzioni pure TypeScript.
- `cloudflare/battle-held-passives.smoke.mjs` per i casi mirati, eseguibili con Node 24 e `node:assert/strict`.

Lascia invariati tutti i file esistenti, inclusi `battle.ts`, `battle-held.ts`, `battle-added-effects.ts`, `smoke.mjs`, `MIGRATION_STATUS.md`, router, schema, dipendenze e interfaccia. Codex aggiornerà lo stato all’integrazione. Non pubblicare su main, cloudflare o deploy.

## Porting

Usa il PHP del repository come riferimento. Mantieni ordine delle operazioni, limiti ed eccezioni. Riusa le utilità già esportate da `battle-rules.ts` e `battle-held.ts` dove pertinenti.

1. In `public/api/item_passives.php` porta la validazione di `pokelar_item_held_profile`, il calcolo di `pokelar_item_held_bonus` e le condizioni pure di applicabilità per specie e stadio evolutivo. Gestisci i profili versione 1 con trigger held, gli effetti duplicati, i tipi e le categorie delle mosse e i requisiti di azioni multiple.
2. In `public/api/item_held_events.php` porta `pokelar_item_extended_held_valid`, `pokelar_item_held_traits`, `pokelar_item_move_rules`, `pokelar_item_chance_dice`, `pokelar_item_blocks_added` e `pokelar_item_added_groups`. Tratta i gruppi nel formato originale v1, prima della conversione del Worker. Conserva gli ID e il destinatario. Non tirare dadi.
3. Esporta funzioni tipizzate, con un esempio di chiamata nei test. Ricevi come argomenti i dati già autorizzati del portatore, le regole della mossa e le eventuali scelte già effettuate. Restituisci copie senza modificare gli input. Distingui almeno profilo assente, profilo non supportato e decisione necessaria. Non applicare un profilo parziale o scegliere per il Master.
4. Evita accessi a D1, R2, rete e filesystem nel modulo. Codex gestirà lettura degli strumenti, autorizzazioni, persistenza, consumi, sincronizzazione, registro e collegamento al motore. Mantieni separate le regole di bacche e strumenti già gestite in `battle-held.ts`.

## Consegna

Verifica TypeScript con `npx tsc -p cloudflare` e lancia `node cloudflare/battle-held-passives.smoke.mjs`. Includi casi di bonus applicabile ed escluso, duplicati con chiavi riordinate, scelta mancante, reazione incompatibile, dadi di opportunità e assenza di doppia applicazione sui gruppi. Allega la patch dei due file con l’elenco delle funzioni esportate e delle eventuali differenze residue dal PHP.

# Audit statico — baseline v2.1, revisione funzionale v2.2
Baseline main `3d1639b76ff0a2d1e677357e7620b6295a6f3456`. Lettura in sola lettura tramite GitHub. I riferimenti sono al commit indicato, non al futuro codice Luoghi. Nessuna esecuzione PHP/DB/browser. Consultare CF-INT-01..05 della regia prima di attivare.

| ID | Priorità | Evidenza attuale | Impatto e azione |
|---|---|---|---|
| CF-01 | P0 | database/schema.sql:495–524; public/api/schema_migrator.php:190–218: locations/location_loot già esistono. | Non creare secondo catalogo luoghi. Estendere contratto Luoghi; conservare loot fisso. |
| CF-02 | P0 | public/api/index.php:929–978: GET SELECT *, filtro is_published/is_secret; raccolta usa transazione e row lock, non verifica posizione/POI. | Proiezioni sicure e presenza verificate server-side; migrazione legacy nel pacchetto Luoghi, non sostituzione unilaterale. |
| CF-03 | P0 | index.php:965–974 inserisce direttamente BORSA categoria Oggetto Raccolto; db_ops.php:1040 offre pokelar_append_inventory. | Nuove attività riusano factory e profili (dosi, stack, ID); coordinare correzione vecchio percorso. |
| CF-04 | P0 | db_ops.php:897–929: lock trainer e quantità riservate; schema.sql:340–361: BORSA/HEALING/TASCA, used_count, units_json. | Impedire consumo di tenuti, sfere occupate, dosi parziali, riserve; validazione server e transazione unica. |
| CF-05 | P0 | campaign_time.php:158–216: expectedRevision, fasi 0–2 (day*24+phase*8), eventi/fame; CampaignTime.tsx:167–198. | Ledger UT separato; clock Master invariato, niente equivalenza UT/ora. |
| CF-06 | P1 | App.tsx:63,225–248: sync inventario asincrono con revisione locale. | Dopo operazione server, refresh bundle, impedire overwrite stale con revisioni/patch coordinate. |
| CF-07 | P1 | App.tsx:36,388–399,414–500; TopNav.tsx:81–152; MobileBottomNav.tsx:20,35–38,195–252. | Integrare Crafting e Foraging senza sostituire navigazione, preservare tattica e More. |
| CF-08 | P1 | MasterAdminModal.tsx:317–326,539–559,918; admin_routes.php:2251–2329; cloudDbClient.ts:383–389; types/pokelar.ts:672–698. | Editor Luoghi già presente; aggiungere capacità/profili/postazioni nello stesso editor. |
| CF-09 | P1 | MapRadarTouchScreen.tsx:79–82,463–475: mappe e loot fisso. | Azione Foraging nel contesto autorizzato; MAP non è fonte di verità posizione. |
| CF-10 | P1 | pokeroleSkills.ts:12–25: alert/nature/crafts/medicine/science/cooking; types/pokelar.ts:275, db_ops.php:1307: clever. | Attributo esplicito per ricetta, non alterare skill globale. |
| CF-11 | P1 | DiceSimulatorModal.tsx:31–65; index.php:787–797 log D6; docs/module-synergies.md:9–18 operazioni persistenti, replay, pool. | Riutilizzare UX e log; RNG e ricompense server-side, receipt idempotente, non log generico. |
| CF-12 | P1 | AGENTS.md:3–24: Silph UI, desktop/mobile, distinzione Console/PokéLar/Battle. | Riuso componenti, nessun restyling. |
| CF-13 | P1 | Catalogo di riferimento, 12 definizioni generiche e 3 nuclei speciali; importazione reale non verificata. | Lookup per slug; preflight collisioni, schema e ID; mai importare dump. |
| CF-14 | P2 | index.php:232–241 dispatcher sinergie, progression, battle, com, admin. Nessun handler Crafting/Foraging nel tree baseline. | Nuovi handler modulari e controlli ruolo; separare calcolo puro dalle scritture. |

## Rischio lock cross-feature
Baseline: clock → trainer durante cambio tempo; trainer → location_loot nella raccolta legacy; transfer blocca trainer in ordine ID. Non congelare un ordine incompatibile. Prima di introdurre lock luogo/stazione/entità, inventariare tutti i consumer con regia; adottare piano unico compatibile. Nessuna attesa Master sotto lock. Testare conflitti e rollback.

## Divergenze deliberate
La precedente fonte di campagna contiene ricette e risultati che presuppongono oggetti non verificati nel catalogo corrente (es. ghicocche e funghi). Le fixture usano soltanto riferimenti generici verificati staticamente e 12 materiali proposti, senza introdurre nuovi risultati narrativi. Sostituzioni e valori dei profili sono proposte da playtest. Nessuna modifica degli effetti strumenti. Prezzi/vendita rinviati. L'audit baseline resta storico; rivalidare i file citati prima dell'implementazione dopo Luoghi/Entità/Moduli. I contratti degli altri domini non vengono modificati da questo pacchetto.

## Riesame funzionale v2.2 (6 dicembre)
Confrontato il supplemento di design del 3 novembre (fonte privata, link e dettagli narrativi esclusi). La v2.1 non lo aveva consultato direttamente. Correzioni: Corebook p.35 critico ufficiale; p.120 Revive e Max Revive non fabbricabili e Radicenergia fino a quattro Rimedi; nuclei per modello e riciclo integro; policy no_roll/situational; filtro rare e resa alimentare fissa. Decisioni utente escludono lavori incompleti, scadenze, produzione periodica e commercio. Non cambiano le evidenze di codice della baseline. Audit runtime non rieseguito. Riferimenti Corebook da verificare prima di attivare i seed e non ripubblicare il testo del manuale.

# PokeLar · Stato della migrazione Cloudflare

Branch `cloudflare` · base della revisione `b29db11`. Base Gelofaccia `ff7f105`. Nessun deploy o intervento sui dati.

## Lavori in corso

| ID | Agente | Ambito occupato |
|---|---|---|
| 1.07 | Qwen | Copertura API e indipendenza dal backend precedente |
| 3.04 | Codex | Verifica dei flussi Entità e Luoghi. |

Codex, Google AI Studio e Qwen locale possono lavorare contemporaneamente su qualsiasi task libero delle fasi 0.00–3.00. Registrare qui solo prese in carico effettive e preservare quelle altrui. Nessun ordine tra macrofasi. Vedi [AGENTS](AGENTS.md) e [ROADMAP](ROADMAP.md). Tutti gli sviluppi futuri sono DEFERRED fino a sblocco esplicito del proprietario.

## Riscontri sul codice pubblicato e lavoro residuo

- **0.00** · Priorità e coordinamento aggiornati. Collaudo, sicurezza, migrazione finale, ripristino e rilascio rientrano nelle fasi attive.
- **1.00** · Ingresso Hono presente. In `cloudflare/worker.ts` le rotte non gestite terminano in 501. Per 1.07 confrontare le richieste effettive delle viste con gli handler. Google simulato e revoche verificati localmente, restano OAuth reale dopo refresh, amministrazione su D1 e prove multiplayer in staging.
- **1.04–1.05** · CI su `dbd0820` con 16.511 righe e 30 oggetti verificati. Due effetti senza allenatore conservati senza riattivazione. I 106 media differiti restano da confrontare su copia completa con `--audit-staging`. La musica manca nel dump. Serve una fonte autorizzata completa.
- **2.00** · Torre di Comando, Pancialterna e Accendilotta provate localmente. Gelofaccia verificata localmente per assorbimento, replay, cambio dei PS massimi, persistenza nel profilo e recupero con neve. Stato Zen verificato in SQLite per entrambe le forme, soglia PS, replay e persistenza. Scadenza a mezzanotte di Roma verificata ai cambi di ora. Banco verificato localmente con scelta Master, replay, cura durante attesa e rango temporaneo. Sciamefusione verificata per progressione su due round e rientro senza ripetere la cura. Restano selvatici e D1. In `cloudflare/battle.ts` rimangono risposte 501 per combinazioni di effetti con bersagli multipli, contrasti e immunità. Verificare i casi approvati e le decisioni aperte in [GAME_RULES](docs/GAME_RULES.md).
- **3.01–3.03** · Verificare progressione, evoluzioni e inventari. Training su schema 0075 con catalogo, sessioni, tiri, storico e cinque POST in `cloudflare/activities-router.ts`. Qwen ha completato il confronto dei contratti e TypeScript su `b29db11`. Restano prova nel Worker con D1, riparazione e integrazione raccolta e crafting.
- **3.04–3.07** · Cambio e rimozione copertine verificati su upload validati, con controllo campagna e revisione. Per assegnare media importati serve una mappa con proiezione generata. `cloudflare/distribution-admin.ts` rifiuta `bind` e `associate`. Confrontati i nove accessi e i dodici tipi di puzzle. I documenti escludono tre minigiochi come in PHP. Verificare visibilità LIVE, moduli, dispositivi e riconnessione audio. Un ramo 501 va confrontato con i flussi supportati prima di estendere il codice.

## Decisioni e rilascio

Servono conferme sui casi di regole dubbi e sulle eventuali esclusioni di associazioni storiche. Restano da verificare staging, collaudo 3.08 e procedura di migrazione e ripristino 1.09. Produzione 1.10 non autorizzata. Conservare il precedente ambiente fino a verifica e approvazione separata della dismissione. Il completamento della migrazione non sblocca le espansioni.

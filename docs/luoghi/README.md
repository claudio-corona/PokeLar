# PokéLar — Pacchetto di progettazione Luoghi

> Consegna alla chat globale (Ordine e Prompt) — 6 dicembre 2026, pacchetto 1.1 — decisioni funzionali confermate.
> Repository: `claudio-corona/PokeLar` · Snapshot audit: `3d1639b76ff0a2d1e677357e7620b6295a6f3456`.

## Scopo e stato

Documentazione completa della fase preparatoria Luoghi, pronta da revisionare e integrare nel repository sotto `docs/luoghi/`. Non contiene codice applicativo, prompt per Codex, migrazioni eseguibili o test già eseguiti. La baseline funzionale è approvata; le soluzioni tecniche sono proposte da convalidare. I documenti preesistenti sono aggiornati per recepire le decisioni; l’audit conserva lo snapshot e distingue i nuovi requisiti dai riscontri storici. Questo indice e ROADMAP aggiornano lo stato dei deliverable: le voci precedentemente «da preparare» sono ora documentate, non implementate.

## Ordine di lettura

| File | Versione / stato | Contenuto |
|---|---|---|
| [DECISIONI.md](DECISIONI.md) | 1.0; 20 decisioni approvate | Registro prevalente A1–F20. |
| [LUOGHI.md](LUOGHI.md) | 1.2; baseline aggiornata approvata | Perimetro funzionale e vincoli. Prevale sulle proposte tecniche. |
| [AUDIT.md](AUDIT.md) | 0.2; analisi statica | Codice esistente, riferimenti, rischi, componenti riutilizzabili. |
| [DATABASE.md](DATABASE.md) | 0.1; proposta | Modello relazionale, vincoli e migrazione. |
| [API.md](API.md) | 0.1; proposta | Endpoint, payload, autorizzazioni e concorrenza. |
| [REGOLE.md](REGOLE.md) | 0.1; proposta dettagli | Stati, transizioni, precedenze e comandi. |
| [INTERFACCIA.md](INTERFACCIA.md) | 0.1; proposta | Editor, Master live, giocatore, viewport. |
| [INTEGRAZIONI.md](INTEGRAZIONI.md) | 0.1; contratti da coordinare | Entità, Moduli, Combattimenti, Inventari, ARCHIVE e Console. |
| [TEST.md](TEST.md) | 0.1; non eseguito | Fixture sintetica, test e gate. |
| [ROADMAP.md](ROADMAP.md) | 0.1; proposta | Fasi, dipendenze, registro decisioni e consegna. |

## Indicazioni per la chat globale

1. Confrontare con specifiche delle altre chat e branch effettivo prima del push; preservare eventuali documenti già presenti e non sovrascriverli senza riconciliazione.
2. Usare `LUOGHI.md` come fonte funzionale; DECISIONI.md contiene A1–F20 approvate e prevalenti; REGOLE/API/DATABASE contengono anche proposte tecniche. ROADMAP §3 distingue regole chiuse e contratti ancora da validare.
3. Integrare la roadmap generale e risolvere i contratti POI–Entità, Combattimenti, Moduli, Inventari, Console Master e lock/revisioni prima di implementare le rispettive dipendenze.
4. Il pacchetto è esclusivamente documentale; push documenti separato dall'implementazione. Non eseguire SQL né avviare Codex sulla sola base di questo archivio.
5. Non pubblicare dati riservati della campagna, credenziali o originali di planimetrie. Gli esempi sono sintetici; il repository risulta pubblico nella ricognizione precedente. Controllare la visibilità effettiva prima di ogni commit.

## Limiti

Audit statica sullo snapshot indicato, non su DB Cloudways in esercizio. Nessuna verifica runtime, benchmark, migrazione o suite eseguita. Contratti e nomi tecnici da convalidare con il codice e gli altri documenti. Import documentale autorizzato nel branch comune; nessuna modifica applicativa, migrazione o deploy.

## Revisione 1.1

20/20 decisioni funzionali confermate, incluse E18 (raccolta sempre Master) e F19 (precedenti planimetrie in MAP), D13/E17. Il pacchetto contiene 11 Markdown. Restano allineamenti tecnici e verifica codice; nessun codice applicativo.

## Consegna al branch comune

Riferimento di coordinamento: [README centrale](../coordination/README.md). Il presente pacchetto è la revisione 1.1 del dossier e contiene LUOGHI v1.2 e le 20 decisioni A1–F20 approvate. Gli esempi di campagna sono stati sostituiti con nomi generici per la pubblicazione. Le altre aree e il README centrale non vengono modificati. I test sono scenari e fixture descrittive in TEST.md, i JSON sono esempi di payload in API.md: non sono suite eseguibili né prototipi runtime. Non eseguire SQL, merge o deploy da questo ramo.

Per la revisione globale: rispettare CF-INT-01 (nessuna FK Entità prima del contratto D04), CF-INT-03 (ordine lock da verificare insieme, conservare clock→trainer e trainer→loot nel percorso legacy fino a migrazione coordinata; nessun lock in attesa di approvazione), CF-INT-04 (coordinare avvio/fine combattimento con D13–D15). E18 impone approvazione specifica Master per ogni raccolta; F19 riserva la consultazione delle planimetrie precedenti a MAP. Le regole funzionali sono approvate, ma le firme, le tabelle e le proposte tecniche non lo sono ancora. La sequenza definitiva spetta alla regia globale.

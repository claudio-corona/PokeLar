# Regole di gioco · Pokérole 3.0

## Fonti e autorità

**Ufficiale verificato in questa fase** — nessuna nuova attestazione. Il Corebook completo non è tracciato nel ramo. Le [dieci mosse pilota](Mosse-Pilota-IT.md) citano pagina 442. I [pacchetti delle mosse](../packages/mosse-v2-v3/) contengono profili e decisioni locali. Le [note di estrazione](archive/fonti-estratte.md) citano trascrizioni mancanti o parziali. Conservare gli identificatori inglesi e verificare testo, simboli e pagina prima di attribuire una formula al manuale.

In caso di dubbio confrontare fonte autorizzata, decisione del proprietario, PHP di riferimento e risultato Worker. Non colmare i vuoti con dati di altri giochi. Una differenza non approvata resta da chiarire.

## Varianti e decisioni approvate dal proprietario

| Ambito | Comportamento atteso |
|---|---|
| Prove allenatore | Attributo più Skill. Furtività usa Destrezza, Etichetta usa Grazia. Esempio DES 5 e Furtività 2 danno 7d6 anche sulle entità |
| Danno alternativo | Un solo valore fra standard, medio, massimo e Lucky. Medio arrotonda per eccesso la metà del pool finale, massimo usa tutto il pool come successi. Precisione separata. Conservare eccezioni, immunità, danno fisso e mosse di supporto |
| Lucky | Potenza fissa più successi dei dadi residui. STAB e critico aggiungono un dado ciascuno quando spettano. Difesa e rapporto di tipo si applicano ai punti. Minimo zero. Bug Bite senza altri bonus, potenza 2 e 3 successi su 4 dadi contro Difesa 2 e resistenza 1 infliggono 2 PS |
| Azioni e automazioni | Limite da 1 a 5, predefinito 5. Tiri automatici e passaggio automatico indipendenti. Conservare scelte tattiche, costi e reazioni gratuite. Terminare le azioni rinuncia anche alle reazioni a pagamento fino al nuovo round, diversamente da attendere |
| Forza il destino | 1 Volontà per un successo nei momenti ammessi. Proposta solo se determinante, con modalità su prenotazione. Mai spendere senza scelta |
| Console | Mostrare i limiti sulla scheda. Consentire al Master eccezioni per PNG e Pokémon. Centro Pokémon ripristina la salute dei Pokémon dei PG lasciando invariata la Volontà |

### Decisioni 2.01 approvate per la migrazione

- A. Etichetta usa Grazia + Etichetta anche per i Pokémon.
- B. Nelle prove ordinarie zero successi e almeno un dado con faccia 1 producono un fallimento critico. Zero successi senza 1 sono un fallimento normale. Se vengono dichiarati solo i successi, lo zero da solo non dimostra la presenza di un 1.
- C. Cambio senza riserva valida. L'azione si consuma, danni e malus restano, nessun cambio e nessun consumo del limite dei cambi.
- D. Evoluzioni con soglie ambigue. La decisione spetta al Master. Nessuna soglia universale aggiunta.
- E. Mosse narrative o particolari. Automatizzare i calcoli determinabili e sottoporre al Master solo le decisioni residue.

Queste sono decisioni del proprietario. La loro approvazione non certifica la parità del codice.

## Comportamento osservato nel codice e verifiche aperte

| Area | Implementazione | Verifica da chiudere |
|---|---|---|
| Attributi e abilità | `src/data/pokeroleSkills.ts` e `cloudflare/entity-rolls.ts` condividono skill e profili. Il percorso allenatore forza CUT per Etichetta, la tabella generica indica INS | Distinguere prove allenatore e Pokémon e controllare scheda, moduli e bonus temporanei |
| Dadi | `battle-rules.ts` accetta digitale, facce fisiche o successi dichiarati. Conta facce ≥4, somma automatici e confronta con difficoltà | Verificare limiti sui successi dichiarati nei chiamanti, eccezioni e fallimenti critici |
| Incontri | `battle.ts` distingue selezione abilità, turni, azioni pendenti, reazioni, danni e registro. `rules.ts` ammette difesa `tabletop`, `separate`, `separate_hp_limit` | Confermare parità per difese, area progressiva, azioni sospese, fine round e costi. Controllare che la prenotazione arrivi al Worker anche nel percorso scoped |
| Mosse e condizioni | `battle-catalogue.ts` seleziona i profili supportati. `battle-added-effects.ts` applica effetti aggiuntivi. Alcune varianti e recuperi restituiscono 501 | Confrontare profili importati, abilità, scudi e condizioni persistenti. Uno smoke del calcolo non verifica la risoluzione |
| Strumenti | `inventory.ts`, `item-effects.ts` e `battle-held-passives.ts` distinguono consumo, dosi e oggetto tenuto. [Contratti storici](item_effects_system.md) | Verificare riserve, effetti multipli, consumo unico, scadenze e strumenti non supportati |
| Progressione e allenamento | `trainer-sheets.ts`, `pokemon-editor.ts` e `item-progression.ts` coprono solo parte delle schede. Restano i riferimenti PHP `progression.php` e `campaign_activity_training.php` | Riconciliare punti storici, limiti per età/rango e autorizzazioni prima di assegnare premi |
| Evoluzioni | [Evoluzione permanente](pokemon_evolution.md) conserva i punti guadagnati nel modello legacy. La Megaevoluzione in battaglia usa forme temporanee e ripristino | Verificare separatamente requisiti, strumenti, salute e chiusura. Rinvio al Master se manca una soglia certa |
| Sopravvivenza e crafting | `battery.ts`, `activity-day.ts`, `foraging-resolve.ts` e `crafting-resolve.ts` usano tempo, disponibilità e materiali. [R05](activities_r05.md) descrive l’origine | Controllare cambi di giorno, sazietà, protezioni, ricette e risorse esaurite |
| Moduli | Livello, equipaggiamento e stato dell’entità condizionano le prove. [Sinergie](module-synergies.md), CAMERA e ARCHIVE hanno autorizzazioni e ricevute proprie | Confrontare risposta individuale, ripetizioni, visibilità dei documenti e minigiochi ammessi |

Le verifiche sono pianificate in [ROADMAP](../ROADMAP.md). Le note R04, R05 e gli esempi SQL descrivono anche il sistema legacy.

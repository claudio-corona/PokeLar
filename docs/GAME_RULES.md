# Regole di gioco · Pokérole 3.0

## Fonti e autorità

**Ufficiale verificato in questa fase** — nessuna nuova attestazione. Il Corebook completo non è tracciato nel ramo. Le [dieci mosse pilota](#dieci-mosse-pilota-corebook-30-pag-442) citano pagina 442. I profili delle mosse usati dal Worker sono in [cloudflare/move-profiles](../cloudflare/move-profiles/). Alcune trascrizioni del manuale risultano mancanti o parziali. Conservare gli identificatori inglesi e verificare testo, simboli e pagina prima di attribuire una formula al manuale.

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
| Allenamento Pokémon | Un Pokémon della squadra dell'Allenatore è allenabile indipendentemente dalla posizione nell'esplorazione: dentro o fuori dalla Pokéball, non al seguito, in un luogo diverso o con l'Allenatore non posizionato sulla mappa. L'appartenenza alla squadra è l'unico requisito relativo a presenza e posizione. Restano invariati gli altri vincoli: rango, disobbedienza, punti allenamento, limiti giornalieri e disponibilità delle attività |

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
| Strumenti | `inventory.ts`, `item-effects.ts` e `battle-held-passives.ts` distinguono consumo, dosi e oggetto tenuto | Verificare riserve, effetti multipli, consumo unico, scadenze e strumenti non supportati |
| Progressione e allenamento | `trainer-sheets.ts`, `pokemon-editor.ts` e `item-progression.ts` coprono solo parte delle schede | Riconciliare punti storici, limiti per età/rango e autorizzazioni prima di assegnare premi |
| Evoluzioni | L'evoluzione permanente conserva i punti guadagnati nel modello legacy. La Megaevoluzione in battaglia usa forme temporanee e ripristino | Verificare separatamente requisiti, strumenti, salute e chiusura. Rinvio al Master se manca una soglia certa |
| Sopravvivenza e crafting | `battery.ts`, `activity-day.ts`, `foraging-resolve.ts` e `crafting-resolve.ts` usano tempo, disponibilità e materiali | Controllare cambi di giorno, sazietà, protezioni, ricette e risorse esaurite |
| Moduli | Livello, equipaggiamento e stato dell'entità condizionano le prove. Sinergie, CAMERA e ARCHIVE hanno autorizzazioni e ricevute proprie | Confrontare risposta individuale, ripetizioni, visibilità dei documenti e minigiochi ammessi |

Le verifiche aperte sono tracciate in [STATUS](../STATUS.md) e la pianificazione in [ROADMAP](../ROADMAP.md).

## Contenitori (decisione approvata)

Contenitori con oggetti reali, gestibili da Entità e dal POI, con contenuto separato dal bottino a terra. Riutilizzano `location_loot` e il POI primario, senza inventari paralleli. Le istanze non collocate devono essere collocate prima di aggiungere oggetti; modelli e duplicazioni non copiano contenuti specifici. Un POI associato a un contenitore interpreta il suo loot come contenuto; la proiezione server esclude i contenuti se `access=locked` o `integrity=destroyed`. Il prelievo usa la richiesta E18 e la conferma Master, con rivalutazione al momento dell'approvazione. Quantità intera della voce nella prima versione; le consegne restano nello storico esistente. Per scollegare, spostare o eliminare un contenitore con contenuto disponibile, spostare esplicitamente gli oggetti prima.

## Dieci mosse pilota (Corebook 3.0, pag. 442)

Fonte meccanica: Corebook 3.0, pagina 442 (tutte le dieci schede). I nomi italiani seguono la nomenclatura Pokémon e non sono fonte delle meccaniche; le descrizioni sono parafrasate. I nomi inglesi e le formule sono chiavi tecniche: mantenere gli identificatori già presenti nel progetto. `null` significa non applicabile, non potenza zero. Tutte le mosse hanno tipo `Bug` (Coleottero). Le categorie tecniche sono `Physical`, `Special`, `Support`. Gli attributi Special, Strength, Dexterity e Insight non corrispondono automaticamente alle statistiche dei videogiochi. Chance Die = dado probabilità; Flinch = tentennamento; Confuse = confusione; Blocks = condizione di blocco; Entry Hazard = pericolo all'ingresso; Shield Move = mossa scudo.

| Nome | Nome EN | Tipo | Categoria | Power | Accuracy | Damage Pool |
|---|---|---|---|---|---|---|
| Segnoraggio | Signal Beam | Bug | Special | 3 | Special + Channel | Special + 3 |
| Rulloduro | Steamroller | Bug | Physical | 2 | Dexterity + Brawl | Strength + 2 |
| Telatrappola | Silk Trap | Bug | Support | null | Insight + Stealth | null |
| Rete Vischiosa | Sticky Web | Bug | Support | null | Insight + Nature | null |
| Ventargenteo | Silver Wind | Bug | Special | 2 | Special + Channel | Special + 2 |
| Millebave | String Shot | Bug | Support | null | Dexterity + Channel | null |
| Strisciacolpo | Skitter Smack | Bug | Physical | 3 | Strength + Stealth | Strength + 3 |
| Entomoblocco | Struggle Bug | Bug | Special | 1 | Insight + Channel | Special + 1 |
| Ragnatela | Spider Web | Bug | Support | null | Insight + Stealth | null |
| Codadiluce | Tail Glow | Bug | Support | null | Insight + Nature | null |

Effetti meccanici:

- **Segnoraggio (Signal Beam)** — bersaglio singolo. Tira 1 dado probabilità per infliggere Confusione al nemico.
- **Rulloduro (Steamroller)** — bersaglio singolo. Tira 3 dadi probabilità per far tentennare il bersaglio.
- **Telatrappola (Silk Trap)** — bersaglio utilizzatore. Reaction 4. Shield Move. Riduce di 3 i danni che l'utilizzatore riceverebbe da una mossa che infligge danni. Se il nemico ha usato contro di lui una mossa fisica non a distanza (Non-Ranged), riduce di 2 la Dexterity di quel nemico.
- **Rete Vischiosa (Sticky Web)** — bersaglio lato nemico del campo. Entry Hazard. Riduce di 1 la Dexterity dei nemici che entrano sul campo. I Pokémon immuni al tipo Ground (Terra) non sono influenzati.
- **Ventargenteo (Silver Wind)** — bersaglio singolo. Tira 1 dado probabilità per aumentare di 1 ciascuna delle seguenti caratteristiche dell'utilizzatore: Strength, Dexterity, Special, Defense e Sp. Defense.
- **Millebave (String Shot)** — tutti i nemici entro portata. Riduce di 1 la Dexterity dei bersagli influenzati.
- **Strisciacolpo (Skitter Smack)** — bersaglio singolo. Riduce di 1 lo Special del bersaglio.
- **Entomoblocco (Struggle Bug)** — tutti i nemici entro portata. Riduce di 1 lo Special dei bersagli influenzati.
- **Ragnatela (Spider Web)** — bersaglio lato nemico del campo. Entry Hazard. Blocks. Durata: intera scena.
- **Codadiluce (Tail Glow)** — bersaglio utilizzatore. Aumenta di 3 lo Special dell'utilizzatore.

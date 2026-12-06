# Regole di campagna
Vedere DECISIONI.md per lo stato vincolante. Il supplemento sulle UT prevede 8 UT/giorno di gruppo, raccolta 1–3, recupero 1–4, mirata 2–4; nessuna equivalenza UT/ore definita. Queste sono regole di campagna, non regole ufficiali aggiuntive di Pokérole.

## Consolidate
- Un motore Crafting; categorie del ricettario; 12 nuovi materiali/ingredienti, prodotti dal catalogo esistente. Nessun prezzo/vendita ora, campi economici preservati.
- Sblocco tramite postazione, non apprendimento individuale. Livello superiore comprende inferiori della stessa specializzazione. L0 solo se esplicito. Ricette narrative private controllate dal Master, escluse dai seed generici.
- Foraging unico, nel luogo effettivo, 4 attività configurabili: raccolta, estrazione, recupero, riciclo ambientale. Riciclo inventario è una ricetta per oggetto con resa per soglia; loot fisso Master separato.
- D6: 4–6 successo. Automatico server, dadi manuali 1–6 in numero pari alla pool, successi manuali interi 0..pool. Master override motivato e auditato. D10 automatico server; input D10/override Master tracciato. Nessun reroll gratuito.

## Crafting (formalizzazione proposta)
1. Scegli ricetta e postazione accessibile e operativa, verifica capacità/livello e ingredienti; gruppi distinct_items richiedono slug distinti.
2. Pool attributo + skill + bonus approvati; breakdown e modificatori coerenti col sistema esistente. RICETTE.json contiene formule esplicite.
3. Se margine di fallimento >=3 applicare policy critica (casalinga); altrimenti scegliere soglia più alta <= successi effettivi. Output sotto difficoltà solo se indicato. Con output consumare tutti gli input. Senza output consumare secondo failure policy; riciclo inventario distrugge sorgente anche su fallimento. Zero successi non produce output.
4. Un batch per tiro. Costi e output interi; ogni batch addebita UT anche in fallimento. Creazione non attiva effetti item. Item a dosi integro; oggetti occupati/equipaggiati esclusi. Non usare input consumato come attrezzo.
5. Bonus modulo solo uno, +2 specifico/+1 indiretto/0 irrilevante, da slot e policy reali. MED e REPAIR +2 quando previsti, SCAN +1 opzionale nel ricettario. Pokémon: +1 oppure sostituzione requisito non critico, mai entrambi, autorizzata per mossa/abilità/contesto. Strumento appropriato +1 in Foraging, non cumulabile con sé stesso.

## Foraging (formalizzazione proposta)
- Una prova per attività/personaggio/blocco: raccolta INS+nature 1–3 UT, estrazione INS+science 1–4, recupero INS+alert 1–4, riciclo INS+science 1–4. Bonus tempo +0/+1/+2/+2 per 1/2/3/4 UT.
- A zero successi zero estrazioni. A 1–5 fascia esatta; >=6 fascia 6. Un D10 per UT; ogni estrazione dà quantità della riga, sommare duplicati. Gruppo whitelist: scegliere uniformemente un oggetto, senza ricorsione. Non moltiplicare ulteriormente per UT o successi.
- Abilitazione per luogo, profilo default ambiente + attività, possibilità profilo alternativo compatibile ed esclusioni/aggiunte Master. Nessuna quantità per singolo elemento obbligatoria. Esclusioni: scegliere uniformemente fra slot rimanenti e registrare slot effettivo (se tutti esclusi, attività non disponibile). Nessuna estrazione indiscriminata dal catalogo; oggetti riservati esclusi.
- Capacità aggregata proposta 4/8/16/32 UT o illimitata; decremento UT individuali anche a zero successi. Non contatore quantità. Luogo esaurito blocca ricerca, non loot fisso; rigenerazione manuale o politica esplicita naturale, mai automatica industriale di default.
- Mirata: 2–4 UT; target presente nel profilo effettivo. Soglia minima = prima fascia con target o gruppo che lo contiene. Se raggiunta, estrarre fra righe contenenti target nella fascia più alta <= successi che lo contiene; se gruppo scegliere target richiesto. Sotto soglia zero. Nessuna deroga di rarità. Da playtest.
- Moduli: SCAN +2 ricerca materiali pertinente, REPAIR +2 tecnico, MAP/MED +1 indiretto, nel contesto autorizzato; niente nuova sinergia. Esplorokit/Kit recupero/Valigetta +1 quando pertinenti, da verificare.

## UT e clock
Compatibilità tecnica: ledger separato, nessuna route attività modifica campaign_hour, fame, sazietà o eventi. Se clock nullo non inventare giorno. Proposta ledger giornaliero di gruppo, blocchi sequenziali sommano durata, paralleli impegnano max durata; capacità locale somma UT individuali. Intervallo esplicito [start_ut,end_ut), 0..8, nessuna sovrapposizione per personaggio; Master può ripianificare. Giorno da floor(campaign_hour/24), reset logico non cancella storico. Le durate del precedente ricettario in ore sono conservate numericamente come proposte UT (1–8), non equivalenza oraria. Rivedere ART-012, TEC-006, TEC-007 prima dell'attivazione.

## Da validare
Livelli esatti, durate, bonus tempo/doppia resa, profili e quantità, mirata e rigenerazione, portatili non mappate, prerequisiti/potenziamento, approvazioni e accessi. Bilanciare anti-loop e progressione senza introdurre economia. Danni/eventi, smontaggio entità specifiche e segreti sono regia Master.

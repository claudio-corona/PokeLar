# Registro delle decisioni — CF
Rif. [regia](../coordination/README.md). Le decisioni generali approvate non rendono automaticamente definitivi tutti i valori delle fixture.

| ID | Stato | Decisione / criterio |
|---|---|---|
| A01 | Approvata | Un motore Crafting suddiviso per categorie; pochi materiali (10 + 2 ingredienti), riuso catalogo e inventario. |
| A02 | Approvata | Baseline ricettario 126 ricette (compreso riciclo inventario), risultati secondo i successi; alternative separate. |
| A03 | Approvata | Postazione sblocca ricette; niente apprendimento individuale. Livelli superiori includono inferiori della stessa specializzazione; livello 0 solo esplicito. |
| A04 | Approvata | Foraging integrato nei Luoghi, quattro attività selezionabili; profili riutilizzabili ambientali, risultato casuale dipendente dal tempo e dal tiro, non stock per ogni oggetto. |
| A05 | Approvata | D6 automatico, dadi manuali o successi manuali; esiti e assegnazione a Borsa. |
| A06 | Approvata | Economia/vendita fuori scope; possibilità futura preservata. |
| A07 | Regola di campagna di riferimento | 8 UT giornaliere di gruppo, raccolta 1–3, recupero 1–4, ricerca mirata 2–4; D10 per fasce successo. Traduzione applicativa ancora da approvare. |
| P01 | Proposta | Sei specializzazioni e tre livelli; mapping dettagliato delle ricette, portatili e capacità cooling; costo/potenziamenti non inclusi nel seed. |
| P02 | Proposta | Estrazione e riciclo ambientale 1–4 UT, formule INS+science / INS+alert, bonus tempo 0/1/2/2 e un D10 per UT; quantità e rarità da playtest. |
| P03 | Proposta | Capacità aggregata per luogo 4/8/16/32 UT o illimitata, consumo individuale anche in fallimento, rigenerazione esplicita; niente rigenerazione industriale automatica. |
| P04 | Proposta | Ricerca mirata con whitelist, soglia minima e fascia più alta contenente target; eventi ambientali solo regia Master. |
| P05 | Proposta | Bonus di campagna per moduli e Pokémon, attrezzo +1, non cumulabilità; confermare con Moduli/Sinergie e strumenti reali. |
| P06 | Proposta | Regola critica margine >=3, soglie fallback esplicite, consumo parziale in fallimento, riciclo distrugge sorgente, un batch per operazione. |
| P07 | Proposta | Ledger UT a intervalli espliciti, giornaliero; parallelo max durata, capacità somma individuale; nessuna conversione 1 UT = 1 ora. |
| Q01 | Aperta — gate | CF-INT-01 / D04: POI/posizione/accesso e identità fisica Entità; niente FK autonoma finché contratto non chiuso. |
| Q02 | Aperta — gate | CF-INT-02: mapping ledger con giornata canonica, clock nullo, revisione e cambio giorno; 6/8 UT di TEC-006, TEC-007, ART-012 da convalidare. |
| Q03 | Aperta — gate | CF-INT-03 / D07/D09: audit completo lock order, factory inventario e sync stale, migrazione legacy loot coordinata. |
| Q04 | Aperta — gate | CF-INT-04 / D05: presenza narrativa e battaglia; nessuna attività dei partecipanti in battaglia attiva/sospesa nella prima versione. Eccezioni solo con regia. |
| Q05 | Aperta — gate | CF-INT-05: bonus per slot reali, nessuna nuova sinergia, convalida policy moduli. |
| Q06 | Aperta — gate | Preflight catalogo sul DB target, mapping slug/nome, collisioni, schema e seed idempotente; niente ID nuovi hardcoded. |
| Q07 | Aperta — playtest | Verifica consumi/resa medica, ricette potenziatori, cicli indiretti, capacità e rarità; prezzi rinviati. |
| Q08 | Aperta — UX | Autorizzazione Master/manuale, pericolo, postazioni portatili non mappate, accesso mobile e integrazione Console. |

Tutto ciò che è marcato proposta può essere sviluppato isolatamente ma non attivato prima della convalida. La chat di coordinamento decide ordine finale, contratti e risoluzione sovrapposizioni.

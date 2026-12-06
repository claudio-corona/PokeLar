# Specifiche e registro decisionale

Legenda: APPROVATO = richiesta/conferma esplicita nella chat; PROPOSTA = scelta tecnica/UX non autonomamente vincolante; APERTO = da risolvere con regia e collaudo.

| ID | Approvato | Proposto / aperto |
|---|---|---|
| MC-01 | Scheda rapida di Pokémon e Allenatore con possibilità di tiri, coordinata con lista e dashboard; mantenere editor distinto, accordo sul concetto nome/occhio vs modifica. | Drawer laterale, tab, più schede/focus, apertura da battaglia, controlli PS/Volontà, pubblicazione tiri; dettagli da collaudare. |
| MC-02 | Togliere Empatia e Medicina solo dalle competenze Pokémon: non esistono per loro. | Rimborso dei punti effettivi in pending.skills, stop su anomalie, procedura manutenzione; verificare dati e profili salvati. |
| MC-03 | Bonus: Poké Ball stilizzata si sgancia, curve ruotano, cerchi si separano fino al logo Silph; anteprima accettata. | SVG/CSS circa 3 s, skip, reduced motion, AccessGate, una volta per tab/sessione; verifica geometria e asset autorizzato. |
| MC-04 | Riorganizzare voci live, enciclopedie ultime; non stravolgere la console. | Raggruppamento sottostante, non un nuovo set di pagine. |
| MC-05 | Colonna specie per riconoscere Pokémon dal soprannome; ricerca già funziona e va preservata. | Mostrare anche forma e applicare alle squadre; nessuna modifica DB per la colonna. |
| MC-06 | Dashboard sessione con possibilità di scegliere e richiamare ciò che serve maggiormente. | Iniziale, riquadri ordinabili/nascondibili, preferiti, appunti privati, persistenza per account; non creare un secondo sistema di gioco. |

## Menu
Baseline: 14 voci Campagna + 6 Enciclopedie. Proposta coordinata già mostrata all'utente, 21 voci totali (20 conservate + Dashboard):
- Sessione live: Dashboard, Campagna, Allenatori, Pokémon, Pokémon Selvatici, Combattimenti, Moduli, COM, ARCHIVE, DEX, Luoghi, Magazzino, Mensa.
- Amministrazione: Regole, Account.
- Enciclopedie: Specie, Nature, Mosse, Abilità, Strumenti, Legenda mosse.
Conservare nav e grafica Silph, accessibilità, scroll su mobile. Combattimenti torna alla pagina di origine. Non introdurre voci separate per ogni nuovo dominio: adattare i link quando Luoghi/Entità/Moduli saranno integrati.

## Schede rapide e specie
Una vista condivisa si apre dal nome/occhio o preferito; Modifica continua ad aprire l'editor amministrativo preesistente. Non cambiare pagina per consultare. Lista Pokémon e Selvatici: Nome | Specie/forma | Dettagli (proprietario o Selvatico) | Azioni. Squadra/riserva: Pokémon | Specie | Posizione | TP | Azioni. Placeholder neutro per specie ignota, mai indovinare dal soprannome. Conservare query, filtro, ordine, Auto, Nuovo, progressione, cattura/trasferimento. Aggiornare specie dopo evoluzione.
Vista Pokémon: immagine autorizzata, nome, specie/forma, tipo, rango, natura, PS/Volontà, condizioni, difese derivate, attributi/competenze, mosse e abilità, strumenti tenuti, note autorizzate. Vista allenatore: dati generali, attributi, skill, PS/Volontà, squadra/riserva, inventario e note private. Usare componenti esistenti, aprire membri via ID persistente, non duplicare inventario. Una scheda almeno; più schede e ripristino focus sono ancora da definire. In combattimento usare la proiezione della scena (forma/effetti/PS), non scheda persistente fuori contesto.

## Dashboard
Home operativa, non sostituisce le pagine. Riquadri: Tempo (CampaignTimePanel: giorno/fase/effetti e controlli già autorizzati), Strumenti (link), Preferiti, Tiri, Appunti. Personalizzazione: ordine, nascondi/mostra, aggiungi/rimuovi scorciatoie e record, ricerca, ripristino default. Pin per ID e tipo (Allenatore, Pokémon, documento, luogo, modulo, specie, natura, mossa, abilità, strumento, legenda). Card mostra i dati aggiornati, non una copia. Record eliminato/non accessibile: indicare indisponibile e permettere rimozione. Non fissare contenuti segreti in storage client. Preferenze innocue locali per account è proposta; sincronizzazione fra dispositivi e profili per sessione sono aperte. Appunti per Master privati su server, salvataggio esplicito, protezione bozza e conflitto revisione; proposta non equivale ad archivio sessioni storico. Nessun contenuto reale come fixture.

## Tiri
Prova ordinaria: riserva attributo + skill e bonus/modificatori ammessi, difficoltà in successi, d6 4–6 successo; deficit >=3 fallimento critico (Corebook 3.0 p.35). Chance Dice: almeno un 6 attiva l'effetto, non ogni 6 come effetto ulteriore (p.76). Conteggio grezzo non è danno finale. Mostrare facce, calcolo, esito e storico. Tiro libero non attiva Moduli, non spende azioni, non cambia PS/Volontà né condizioni. Riutilizzare RNG server pokelar_roll_pool e resolver formule esistente; il prototipo consente riserva manuale/modificatore, 1–50 dadi (limite tecnico esistente), difficoltà 1–50 proposta da verificare. Mosse: anteprima di accuratezza/danno base, Chance Dice dai gruppi strutturati effectsJson; niente percentuali videogioco, niente formula inventata in assenza di dato. Danno, difese, STAB, effetti, bersagli, timing e azioni nel motore battaglia. Tiri privati di default; copia risultato disponibile; condivisione ai giocatori resta aperta, esplicita e autorizzata. Non registrare tiri liberi come tiri di modulo. I controlli PS/Will non devono bypassare guarigione, blocchi o stato della battaglia.

## Competenze
Rimuovere empathy/medicine dalle sole liste, generazione, validazione, progressione e proiezioni Pokémon. Allenatori e medicinali intatti. Riconoscere alias canonici/italiani. Non cancellare punti: proposta refund effettivo in pending.skills, rimuovere allocazione corrispondente senza doppio rimborso, nessun cambio TP o rango. Stop e riconciliazione se dati ambigui, Mega, forme temporanee, training o snapshot. Nessun cambiamento dello storico battaglia. Nessuna migrazione eseguita.

## Intro bonus
Prototipo approvato: sagoma Poké Ball, curve si staccano e ruotano, due cerchi inizialmente sovrapposti si separano, marchio finale. Il PNG non va pubblicato se non autorizzato. Demo generica nel dossier: geometria approssimata, non asset ufficiale. In implementazione utilizzare asset già autorizzati nel repo e confrontare finale. Durata, effetto luminoso, scelta AccessGate/sessionStorage, colore e sottotitolo sono scelte tecniche; skip immediato, prefers-reduced-motion, non bloccare login o accessibilità. Nessun vincolo per l'implementazione principale.

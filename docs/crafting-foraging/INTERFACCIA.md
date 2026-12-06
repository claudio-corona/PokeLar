# Interfaccia Silph
Seguire AGENTS.md e SILPH_UI_GUIDELINES.md. Riuso componenti Borsa, DEX, Status, menu Silph, DiceSimulatorModal come riferimento; niente editor JSON ai giocatori. Console Master distinta. Desktop/mobile verificati dopo implementazione.

## Giocatore
Menu Crafting: categorie, ricettario, filtri tutte/realizzabili/materiali mancanti/postazione insufficiente, dettaglio costi/risultati/UT. Indicare postazioni accessibili fisse e portatili. Selezione ingredienti a gruppi con quantità; strumenti riservati e parziali non selezionabili. Conferma preview, modo D6, esito/receipt e Borsa aggiornata. Ricette private non appaiono nemmeno nei filtri. Foraging raggiungibile da Luoghi (azione nel POI/luogo) e Crafting → risorse (scorciatoia alla stessa vista). Non consentire scelta luogo remoto. Mostrare attività autorizzate, UT, pool, strumenti e supporto; selezione più attività crea piano con una prova per attività. D10 e ritrovamenti dopo conferma; raggruppare quantità. Risorsa esaurita, inaccessibile, station down e inventario stale hanno motivi distinti. Storico receipt. Nessuna vista economica.

## Master
Editor Luoghi: sezione Foraging (ambiente, attività checkbox, profilo default, abbondanza, pericolo, stato; override opzionale per attività), sezione Postazioni (specializzazione, livello, riferimento fisico POI/Entità, capacità). Niente stock manuale obbligatorio per item; loot fisso separato. Catalogo centrale: editor ricette e profili strutturato con ricerca item, soglie, quantità, livelli, test preview senza assegnazione. Console live: piano UT, pending, autorizzazioni bonus, override auditato, reset capacità e motivo. Eventi pericolosi solo segnale/regia Master, nessun combattimento automatico aggiunto. Riparazione/energia rimanda alle Entità.

## Mobile
Crafting in More o nuovo accesso approvato, evidenziare stato attivo; Luoghi/Foraging non sottraggono Borsa o moduli. Test orientamento, overflow, target touch, focus, back, caricamento e doppio tap. Preservare tattica e Battle Organizer. Non introdurre nuovo sistema di navigazione o dashboard. Prototipi mostrati in chat sono esempi UX, non codice pronto da incorporare.

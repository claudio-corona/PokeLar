# Regressioni da presidiare

Eseguire suite attuali prima e dopo ciascuna fase. File confermati nell'audit: `tests/items_v5.php`, `tests/move_timing_v3.php`, `tests/moves_v6.php`, `tests/pokemon_mega.php`. Identificare script di test/build effettivi nel checkout; non inventare comandi. Usare fixture sintetiche e DB locale dedicato, mai produzione.

- Quote round e occasioni di turno; azioni multiple, successi automatici, dolore, Volontà; reazioni e priorità; Tentennamento; mosse doppie/triple/successive; azioni gratuite; charge/recharge, debito attraverso recall.
- Mosse d'area, rank, random, field/side, danno progressivo, protezioni e sostituti, vulnerabilità, contatto, immunità, status, precisione differita e aiuto; mantenere contratti di catalogo e override delle abilità.
- Switcher: gruppi budget, iniziativa condivisa, azioni residue, Pursuit, blocchi, forme Mega, Palafin, entrata a metà round, abilità ingresso/uscita, KO, strumenti tenuti.
- Medicina: dosi, ferite letali, limite 3 PS/round, cure bloccate, consumo inventario, berry, cattura e recupero sfere; modalità fisica/digitale, no consumo duplicato.
- Stato persistito, storico legacy, salvataggi e ricarica, revision/requestId, autorizzazioni Master e player, hidden/publicName, combattimenti ufficiali, chiusura scena, moduli Silph.
- Manovre: no duplicazione per round, opposizione in parità, precisione, stabilizzazione 1/ora, blocco e release, supporto con reazione 1, imboscata pre-iniziativa, fuga con più partecipanti.

Non aggiornare automaticamente aspettative dei test per far passare cambiamenti involontari. `items_v5.php` contiene aspettative del vecchio pagatore singolo: modificare solo i casi interessati da COM-05B, documentare differenze e aggiungere i due contatori. In caso di scoperta di una discrepanza normativa fuori perimetro, registrarla come finding e non cambiare comportamento senza approvazione.

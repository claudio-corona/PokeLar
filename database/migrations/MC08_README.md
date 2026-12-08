# MC08 — R02.2 Felicità percentuale: gate di compatibilità

La Felicità canonica resta 0–5 (zero distinto da null). Il campo legacy happiness_percent è conservato per l'audit; non alimenta la Felicità. Nessun aggiornamento SQL reale è stato eseguito. I client obsoleti possono ancora inviare la proprietà happinessPercent, che non cambia i valori correnti.

Prima del rilascio, verificare privatamente:
- conteggi per campagna di Pokémon con percentuale legacy e Felicità nulla/non numerica; nessuna conversione automatica;
- profili strumenti contenenti il vecchio effect.type=happiness, inclusi profili misti, copie, effetti di campagna già pianificati, seed e ricette; riconciliare ogni effetto con il Master, non cancellarlo o convertirlo automaticamente;
- backup e restore, upgrade ripetuto e installazione fresca. Conservare cronologia e ricevute. I nuovi utilizzi di profili incompatibili sono rifiutati prima del consumo, non applicare parti di uno stesso profilo;
- proiezioni/creazione/duplicazione/cattura/vitali, nuovi strumenti e vecchi client, test di zero e null, Sazietà e Affiatamento invariati.

Non eseguire il DROP della colonna finché tutti i consumer e gli script di upgrade (anche storici) non sono compatibili, la riconciliazione non è verificata e il Master non autorizza il rilascio. Nessun cambio a Magazzino o Mensa.

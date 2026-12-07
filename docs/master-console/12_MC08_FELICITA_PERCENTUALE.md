# MC-08 — Rimuovere Felicità percentuale da Condizioni Pokémon
Richiesta esplicita utente: togliere la Felicità percentuale da Condizioni per i Pokémon. Correzione di sola visualizzazione, non modifica alle regole o ai dati. Baseline main 3d1639b76ff0a2d1e677357e7620b6295a6f3456.

## Audit e patch prevista
src/components/CampaignTime.tsx, TrainerCampaignConditions, righe 96–111 (blob 7dcb92cf12b35cad30502820efbc1ebc9209269f): pannello Felicità e Affiatamento nel ramo pokemon. Riga 106 mostra happinessPercent come fallback quando happiness è null; riga 107 mostra Felicità percentuale quando entrambi sono presenti. Eliminare entrambe le rappresentazioni della percentuale nel pannello. Sostituire esclusivamente le righe 106–108 con:

```tsx
<p>Felicità · {pokemon.happiness ?? '—'}</p>
<p>Affiatamento · {pokemon.loyalty ?? '—'}</p>
```

Conservare il valore 0 se presente; nessuna conversione percentuale in punteggio. Il valore assente resta —. Non modificare layout, ordine, icona Heart, classi silph-container, silph-titolo-container, titolo text-xs font-mono font-bold uppercase text-amber-400 flex items-center gap-2 e corpo text-amber-400 font-bold text-xs. Sazietà percentuale, effetti, condizioni di stato e note rimangono invariati. Nessuna rimozione di happinessPercent dal DB, API, tipo PokemonMember, editor amministrativo o altri consumer. La richiesta non autorizza la bonifica globale del campo legacy. Nessuna nuova classe.

## Test di accettazione (pianificati)
- happiness=3, happinessPercent=80, loyalty=2: due righe Felicità · 3, Affiatamento · 2, nessuna Felicità percentuale.
- happiness=null, happinessPercent=80: Felicità · —, niente 80% in questo pannello.
- happiness=0, happinessPercent=0: Felicità · 0; nessun fallback.
- happinessPercent=null: normale Felicità/Affiatamento; nessuna regressione.
- Sazietà continua a mostrare il dato percentuale; Condizioni Allenatore e gli altri pannelli non cambiano. Verificare consumer del componente condiviso e screenshot desktop/mobile secondo gate 08.
Stato: audit statico verificato; patch non applicata, test runtime non eseguiti. La regia decide fase di integrazione (candidato R02 o correzione UI circoscritta).

# Interfaccia e testi

Mantenere tema Silph scuro, componenti React/TS e Tailwind esistenti, icone Lucide già disponibili. No nuove dipendenze, no redesign generale. Stesse informazioni essenziali lato Master e player, permessi diversi. Evitare tooltip come unico modo di leggere le regole (touch).

## Campo
Schema responsive: [Zona allenatori A] [Arena A | Arena B] [Zona allenatori B]. In mobile impilare; nessuna coordinata. Gruppi solo visivi, non modificano l'ordine di iniziativa o i team. Card trainer: `Zona allenatori · Protetto` oppure `In mischia · Esposto` oppure `In copertura · Zona provvisoria`; azioni `2/5 utilizzate`. Se in attesa di transizione: `Entra in mischia dal prossimo round` / `Rientra a fine round`. Tasto annulla. Master può confermare area disponibile o no. Controlli rapidi: fuori portata, rilascio presa, posizione. Non far sparire un allenatore protetto.

## Azioni
Ordine: categoria → pulsanti → descrizione della scelta → costo/condizioni → bersagli → tiro → invia. Descrizione breve sempre visibile, dettagli espandibili. Leggere label/descrizione/formula da 04, costo live dal server. Esempio: Lotta in presa — Blocca un avversario; non infligge danni; finché lo trattieni non agisci. Prova Forza + Atletica/Lotta; opposizione Forza o Destrezza; 1 azione; bersaglio 0/1. Nessuna selezione multipla. Mostrarne il limite a prescindere dal Rank.

## Menu Allenatore
Dai comando | Cattura Pokémon | Schiera Pokémon | Richiama Pokémon | Cambia Pokémon | Prova di abilità. In mischia aggiungere Cerca copertura, Raggiungi copertura (disabilitato finché non trovata), Torna nella zona allenatori; se coperto Abbandona copertura. Ritiro non è fuga. Fuggire rimane manovra. Dal pannello Pokémon richiamo/cambio precompilano soggetto, sempre esplicito. Selettore schieramento usa roster; distinguere riserva/KO/richiesta pendente. Cambio mostra due sezioni, non `0/2` su elenco indistinto.

## Anteprima costi
- `Comando gratuito — zona allenatori` oppure `Costo: 1 azione di Allenatore A`.
- `Cura: 1 azione di Allenatore A + 1 azione di Pokémon A per avvicinarsi`. Mostra difficoltà Medicina del trainer, saldo entrambi.
- `Cambio: 2 operazioni, 1 gratuita rimanente → 1 azione di Allenatore A`.
- Se non disponibile: ragione testuale (`Pokémon A ha esaurito le azioni`, `Attendi il turno del Pokémon da curare`, `Seleziona un Pokémon da richiamare`).

## Bersagli
Mostrare noti e compatibili; gli altri noti rimangono disabilitati con ragione. Gruppi self/alleati/nemici; non presentare roster non schierato come bersagli di mossa. Radio o bottoni aria-pressed per singolo; checkbox/multi per vero multi. Contatore esatto; nessun contatore ambiguo per self/field implicito. Separare motivi di portata, immunità, zona, restrizione mossa e KO. Eccezione Master su azione specifica, log e indicazione; non inviare info segrete. Sulla card `Fuori portata` manuale e `Fuori portata · [causa pubblica]` automatico possono coesistere. Usare nome pubblico per sconosciuti.

## Contatto
Indicatore `A contatto` (fisica non Ranged), `A distanza` (fisica Ranged o speciale), `Supporto` se categoria supporto. Per abilità che cambiano contatto, rendere visibile il risultato effettivo quando pubblico. Nessun numero in metri. Non cambiare risoluzione delle abilità per un indicatore grafico.


## Aggiornamento approvato COM-26–30
Per la vista giocatore, applicare le specifiche integrative in [13_INTERFACCIA_GIOCATORE.md](13_INTERFACCIA_GIOCATORE.md): card compatte, unico pannello inferiore e gestione selezione/reazioni/abilità. Questo documento conserva le specifiche dei contenuti delle azioni; la loro collocazione nella vista giocatore è aggiornata dal nuovo documento.

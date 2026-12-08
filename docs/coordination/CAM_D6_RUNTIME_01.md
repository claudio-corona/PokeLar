# CAM-D6 — identità Google, sessioni e selettore — 8 dicembre 2026

Ramo work/r00-r01. Commit implementazione 9dd5e953094961e6c353e31b899fbe0d2792d6a8; browser e protezione proiezioni d72ec76873db99da69587a6ff6490d867d2d8149; correzione invocazione fetch 346c494901d9cae9ef6efbf34ebfb4f54edfe91f. Main verificata invariata 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Nessun deploy o intervento DB reale.

## Backend
- POST /auth/google in scoped_preview: tokeninfo e userinfo Google su endpoint HTTPS fissi, Client ID esplicitamente autorizzato (aud/azp), scadenza, sub coerente e email verificata. Account già esistente, sub ed email entrambi coincidenti; nessuna auto-registrazione, riassegnazione identità, promozione o riattivazione via MASTER_EMAILS. Account pending/disabled/revoked negati. JWT firmato, durata 3600 secondi, uid/email/googleSub/authRevision, ruolo riletto dal DB. Sessione metadata separata dal trainer bundle.
- GET /auth/me: account metadata + platformRole + membership accessibili; richiesta con contesto esplicito verificata come prima. Nessun bundle legacy. Zero membership, una o molte distinte; Admin senza membership nessun diritto narrativo.
- Live Google OAuth non collaudato con account reali. Provider simulato esclusivamente in funzione PHP richiamata da CLI test; nessun bypass selezionabile via HTTP. Account senza sub già verificato e account sconosciuto restano chiusi; inviti e onboarding esplicito da realizzare in CAM-E. Verificare Client ID/redirect e provider dal vivo prima di cutover.

## Frontend
- CampaignSessionClient usa CampaignRequestContext per tab, token solo in memoria, selezione locale esplicita, scoped header/revisione, abort letture/scarto risposte stale e nessun reinvio automatico scritture. Metadata refresh controllato; revoca, cambio revisione o logout svuotano proiezioni e blob URL; refresh fallito chiude proiezione. Fetch no-store e redirect error; media solo route locale canonica.
- CampaignPreview: shell minima SILPH separata, non monta App legacy, non apre Console Master, Battle o gioco PG non convertito. Login, selettore, accesso diretto con una membership, stato zero membership, Admin indicato separatamente, directory di prova. Non è il selettore finale integrato nell'app completa. Flag build VITE_CAM_SCOPED_PREVIEW=1 e origine loopback senza SW controller; anteprima non pubblicabile. Non registrare SW nella shell. Usare origine/porta dedicata. Per prod mantenere App attuale e CAM activation gate.
- Il client legacy non deduce più Master dall'email, solo dal ruolo restituito dal server legacy. In legacy backend allowlist ancora invariata fino al cutover coordinato, non dichiarare revoca globale completa per versione corrente.
- Nessun redesign delle schermate esistenti. Browser test sintetico 1280/390 px; controllo funzionale/layout, non confronto screenshot approvati delle schermate complete, che restano invariate.

## Evidenze
- CAM-D5 CI 48044296853: 10/10 success.
- D6 48048574461 frontend e r00_integration success, annullato da commit successivo.
- D6 48048764095 frontend e r00_integration success: CAM-D6 client (selector/abort/stale write/media/logout) e OAuth fixture (audience/sub/disabled/unknown/signed claims + HTTP stesso account trainer A/master B) PASS. Browser test fallito con Illegal invocation di native fetch; corretto in 346c494901d9cae9ef6efbf34ebfb4f54edfe91f. Non equiparare test unitari a browser.
- [CI finale 48049005906](https://github.com/claudio-corona/PokeLar/actions/runs/48049005906): consultare risultati, in particolare CAM-D6 browser e regressioni. Nessuna certificazione live OAuth/produzione.

## Next
CAM-D7: migrare API effettive e client consumatori, partendo da trainer bundle e inventario/held/snapshot/receipt, poi ARCHIVE, DEX, battaglie, moduli, audit e tutti i fetch diretti/media/cache. Usare i servizi esistenti e contesto esplicito, niente doppi writer. Integrare UI approvate solo quando tutti i percorsi necessari sono isolati. CAM-E console Admin, inviti/account, cataloghi/lifecycle, CAM-F raccordo altri domini e CAM-G matrice completa. R01 attende CAM e COM-37/38. NO-GO produzione invariato.

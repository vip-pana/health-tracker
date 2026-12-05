# Registro dei trattamenti — NunMollapp

Registro delle attività di trattamento (art. 30 GDPR), tenuto dal titolare. Aggiornarlo quando cambia qualcosa di sostanziale (nuovi dati, nuovi fornitori, nuove finalità) insieme all'informativa (`src/web/routes/privacy.tsx`) e a `PRIVACY_VERSION` (`src/server/auth/privacy.ts`).

Ultimo aggiornamento: 3 dicembre 2026.

## Titolare

Vincenzo Ivan Panacciulli, Italia — privacy@nunmollapp.com (alias Cloudflare Email Routing verso la casella personale).

Progetto personale, gratuito, per persone invitate. Nessun responsabile della protezione dei dati (DPO): non obbligatorio (nessun trattamento su larga scala né monitoraggio sistematico).

## Trattamento: uso dell'app

| Voce | Contenuto |
|---|---|
| Finalità | Fornire l'app: calcolo dei target, diario alimentare, piani, lista della spesa, schede e sessioni di allenamento, coach AI, promemoria scelti dall'utente. |
| Base giuridica | Art. 6.1.b (servizio richiesto). Dati sulla salute: consenso esplicito, art. 9.2.a (dato all'iscrizione, con data e versione dell'informativa in `users.consent_at` / `consent_version`). |
| Interessati | Il titolare e le persone che invita (maggiorenni). |
| Dati | Account (email; nessuna password dal 2026-11-04: si entra con un codice via email o con Google). Salute e corpo: sesso, data di nascita, altezza, peso, misure, livello di attività, obiettivo, preferenze ed esclusioni alimentari, esperienza, attrezzatura, infortuni, note. Diario, piani, voci aggiunte alla lista della spesa, schede, sessioni, fatica, note, chat con il coach e proposte. Schede del personal trainer importate (dal 2026-11-30) e piani alimentari del nutrizionista importati (dal 2026-12-02, stesse modalità; possono contenere il nome del nutrizionista): il testo, estratto sul dispositivo da un PDF (il file non arriva al server), incollato, oppure letto dal modello da foto/screenshot/PDF scansionati (fino a 4 immagini, inoltrate a Regolo e non salvate); il testo è salvato nella bozza (`ai_proposals.sent`) e può contenere dati di terzi (nome del trainer, della palestra). Endpoint delle notifiche push e impostazioni dei promemoria (orari, lingua). Segnalazioni al team (dal 2026-12-05): testo scritto dall'utente (problema, idea, non mi piace), versione dell'app, tipo di dispositivo, pagina di provenienza (`feedback`); finalità accessoria: migliorare l'app; le leggono il titolare e i collaboratori (pagina Segnalazioni per gli amministratori, email settimanale agli amministratori via Resend). Analisi video della serie (dal 2026-12-05, solo se l'utente la usa): il video (può riprendere l'ambiente e altre persone), i punti del corpo per fotogramma, ripetizioni con tempi e angoli, osservazioni e risposte "Giusta? Sì/No" (`video_analyses`, `video_feedback`). Il video è analizzato da un worker con GPU su un PC del titolare o di un collaboratore (Italia), che lo scarica dal server via HTTPS con un token suo; nessun fornitore esterno. Finalità accessoria: misurare e migliorare l'accuratezza dell'analisi confrontando i risultati con il parere degli esperti (titolare e collaboratore) e degli utenti; nessun addestramento di modelli di terzi. |
| Destinatari (responsabili) | Resend, Inc. (USA) — invio delle email dell'app (codici per entrare, iscriversi, eliminare l'account o cambiare email; avvisi di nuovo accesso e di email cambiata): riceve indirizzo e testo; clausole contrattuali standard. Google (solo per chi sceglie "Continua con Google": verifica dell'identità, riceviamo email e identificativo dell'account, tabella `user_identities`). Cloudflare, Inc. — rete, HTTPS, protezione, tunnel, DNS; backup cifrati su R2 (cifrati prima dell'invio: Cloudflare non li legge). Regolo.ai — modello AI del coach, server UE, nessuna conservazione dopo la risposta; riceve anche il testo delle schede del PT e dei piani del nutrizionista importati e, se importati da immagini, le immagini (non conservate). |
| Trasferimenti extra-UE | Cloudflare (USA): EU-US Data Privacy Framework e clausole contrattuali standard (DPA incluso nei termini Cloudflare). |
| Conservazione | Finché l'account esiste. Eliminazione: subito dal database; dai backup entro 30 giorni (R2 30 giorni, locali 14). Sessioni: 180 giorni dall'ultimo uso. Video: cancellato appena analizzato (`VIDEO_KEEP=1`, solo in fase di prova, li tiene per l'archivio etichettato dagli esperti, finché l'account esiste); risultati e risposte finché l'account esiste; con l'account si cancellano anche i file. |
| Dove | Server domestico del titolare in Italia (`victus`, Docker), raggiungibile tramite Cloudflare Tunnel; amministrazione solo via Tailscale. Sul dispositivo dell'utente (dal 2026-11-16): una copia dei dati di allenamento, profilo e account e le modifiche all'allenamento non ancora inviate, per usare l'app senza connessione; la copia si cancella all'uscita dall'account. |

## Trattamento: sicurezza

| Voce | Contenuto |
|---|---|
| Finalità | Limitare gli accessi abusivi, proteggere il servizio, far vedere all'utente dove è connesso e avvisarlo dei nuovi accessi. |
| Base giuridica | Legittimo interesse, art. 6.1.f. |
| Dati | Indirizzo IP (da `CF-Connecting-IP`) ed email tentata, solo in memoria per 15 minuti. Per ogni sessione (dal 2026-12-03): tipo di dispositivo e browser ricavato dallo User-Agent (`sessions.device`, es. "iPhone · Safari"; l'intestazione non è salvata), data di accesso e ultimo uso; si cancella con la sessione (180 giorni dall'ultimo uso, o quando l'utente esce). A ogni nuovo accesso (non all'iscrizione) un'email all'account con dispositivo, ora e metodo (via Resend). |

## Misure di sicurezza (art. 32)

HTTPS ovunque (HSTS, TLS ≥ 1.2); nessuna password (codici via email da 6 cifre, 10 minuti, 5 tentativi); token di sessione, codici d'invito e codici via email salvati solo come SHA-256; ogni query filtra per utente (test `tests/isolation.test.ts`); iscrizione solo su invito; limiti ai tentativi (per indirizzo, per email+indirizzo, regola di rate limiting Cloudflare su `/api/auth/`); nessuna porta aperta sul router (tunnel in uscita); backup notturni cifrati (chiave nel password manager); segreti solo nel `.env` di victus; Content Security Policy bloccante sulle pagine (dal 2026-12-03: solo script del sito, così un XSS non legge il token); elenco dei dispositivi connessi con uscita da ciascuno (Impostazioni → Account → Dispositivi) ed email a ogni nuovo accesso.

## Diritti degli interessati

Accesso e portabilità: Impostazioni → Account → Scarica i miei dati (`GET /api/auth/export`). Cancellazione e revoca del consenso: Elimina account e dati (`POST /api/auth/delete-account`). Rettifica: dalle pagine dell'app. Altre richieste (limitazione, opposizione): email a privacy@nunmollapp.com, risposta entro 30 giorni. L'account del titolare non si elimina dall'app.

## Valutazione d'impatto (DPIA)

Non svolta: dati sulla salute ma di poche persone invitate, nessun trattamento su larga scala, nessuna decisione automatizzata con effetti giuridici. Da rivalutare se l'app si apre a un pubblico ampio. L'analisi video (dal 2026-12-05) riprende persone e ambienti: resta su poche persone invitate (fase di prova, circa 10) e su un worker del titolare; da rivalutare prima di aprirla a tutti o di tenere i video in modo sistematico.

## Violazione dei dati (data breach)

1. **Contenere**: spegnere il sito (`COMPOSE_PROFILES` senza `tunnel` e `docker compose -f docker-compose.prod.yml stop cloudflared`), revocare le sessioni (svuotare la tabella `sessions`), ruotare i segreti coinvolti (token del tunnel, chiave Regolo, chiave dei backup, chiavi VAPID).
2. **Valutare**: quali dati, di chi, da quando; rischio per le persone.
3. **Annotare** qui sotto la violazione (anche se non va notificata).
4. **Notificare al Garante entro 72 ore** dalla scoperta, se c'è un rischio per le persone: servizio online del Garante (garanteprivacy.it → Data breach).
5. **Avvisare gli interessati** senza ritardo se il rischio è elevato (dati sulla salute esposti: quasi sempre sì), dicendo cosa è successo e cosa fare (es. uscire da tutti i dispositivi).

### Registro delle violazioni

Nessuna.

// Italian texts of the auth area (see it.ts): sign-in, sign-up, consent, the guided setup and the privacy notice.
export const auth = {
  form: {
    email: 'Email',
    or: 'oppure',
    checkEmail: 'Controlla la tua email',
    enterCode: 'Inserisci il codice',
    // Rendered around the bold email address.
    codeSent: ['L’abbiamo mandato a ', '. Vale 10 minuti; dal computer puoi anche toccare il link nell’email.'] as [string, string],
    code: 'Codice',
    enter: 'Entra',
    changeEmail: 'Cambia email',
    resend: 'Invia di nuovo',
    resent: 'Inviato di nuovo',
    sendCode: 'Mandami il codice',
    noEmail: 'Scrivi la tua email',
    badEmail: 'Email incompleta o sbagliata: controllala (es. nome@dominio.it)',
  },
  setup: {
    kicker: 'Primo accesso',
    title: 'Crea il tuo account',
    intro: 'È l’account principale: tiene tutti i dati già salvati e può invitare altre persone. Poi entrerai con un codice mandato a questa email.',
    submit: 'Crea account',
  },
  login: {
    kicker: 'Bentornato',
    title: 'Accedi',
    intro: 'Ti mandiamo un codice via email: niente password da ricordare.',
    unreachable: 'Server non raggiungibile: controlla la connessione',
    noAccount: 'Non hai un account? Chiedi un invito a chi ti ha fatto conoscere l’app.',
  },
  invite: {
    invalidTitle: 'Invito non valido',
    invalidText: 'È già stato usato o è scaduto (vale 14 giorni). Chiedine uno nuovo.',
    haveAccount: 'Hai già un account? Accedi →',
    kicker: 'Sei stato invitato',
    title: 'Crea il tuo account',
    intro: 'Niente password: ti mandiamo un codice via email. I tuoi dati restano tuoi, nessun altro li vede.',
  },
  link: {
    invalidTitle: 'Link non valido',
    newCode: 'Chiedi un nuovo codice →',
  },
  google: {
    continue: 'Continua con Google',
    failedTitle: 'Accesso non riuscito',
    goBack: 'Torna indietro →',
    noToken: 'Google non ha restituito l’accesso: riprova',
    cancelled: 'Accesso con Google annullato',
    refused: 'Google ha rifiutato l’accesso',
    invalid: 'Accesso con Google non valido: riprova',
  },
  consent: {
    // Rendered around the link to the privacy notice.
    health: [
      'Acconsento al trattamento dei miei dati sulla salute (peso, misure, alimentazione, allenamento) per usare l’app, come descritto nell’',
      'informativa privacy',
      '. Posso revocarlo quando voglio eliminando l’account.',
    ] as [string, string, string],
    adult: 'Ho almeno 18 anni.',
    kicker: 'Privacy',
    title: 'Prima di continuare',
    intro:
      'NunMollapp tratta dati sulla tua salute: per usarla serve il tuo consenso esplicito. Lo chiediamo una volta, e di nuovo solo se l’informativa cambia.',
    continue: 'Continua',
  },
  // The guided setup (/benvenuto).
  onboarding: {
    steps: {
      welcome: 'Benvenuto',
      me: 'Chi sei',
      goal: 'Obiettivo',
      food: 'Alimentazione',
      training: 'Allenamento',
      why: 'Il tuo obiettivo',
      done: 'Il tuo piano',
    },
    stepOf: (n: number, total: number) => `Passo ${n} di ${total} · `,
    skip: 'Salta',
    start: 'Iniziamo',
    computing: 'Calcolo…',
    compute: 'Calcola il mio piano',
    welcome: {
      title: 'Ciao! Prepariamo l’app per te.',
      intro: 'Qualche domanda (2 minuti): l’app calcola i tuoi target e il coach costruisce piano e scheda.',
      food: { title: 'Alimentazione', text: 'Pasti rispetto al target, piano settimanale e lista della spesa.' },
      training: { title: 'Allenamento', text: 'Scheda corta, media o lunga, adatta a palestra, casa o corsa e all’attrezzatura che hai.' },
      coach: { title: 'Coach AI', text: 'Propone piano e scheda e li rivede ogni settimana. Niente cambia senza il tuo ok.' },
    },
    me: {
      title: 'Chi sei',
      sub: 'Servono per calcolare il tuo fabbisogno calorico.',
      man: 'Uomo',
      woman: 'Donna',
      birthDate: 'Data di nascita',
      birthDateCheck: 'Controlla la data di nascita: tocca il campo e scorri fino al tuo anno.',
      height: 'Altezza',
      weight: 'Peso di oggi',
      day: 'Giornata tipo',
      dayHint: 'senza contare l’allenamento',
    },
    goal: {
      title: 'Qual è il tuo obiettivo?',
      hints: {
        dimagrire: 'Perdere grasso con un deficit calorico moderato.',
        mantenere: 'Restare al peso attuale, migliorando forma e abitudini.',
        massa: 'Aumentare muscoli con un piccolo surplus.',
        ricomposizione: 'Meno grasso e più muscolo restando circa allo stesso peso.',
      },
      rate: 'Ritmo',
      rateUnit: 'kg/sett.',
      target: 'Peso obiettivo',
      optional: 'facoltativo',
      advice: (min: string, max: string) => `Consigliato ${min}–${max} kg a settimana. L’app non scende mai sotto il tuo metabolismo basale.`,
    },
    food: {
      title: 'Cosa mangi volentieri?',
      sub: 'Il coach ne tiene conto quando ti propone i pasti.',
      excluded: 'Cosa non mangi',
      excludedHint: 'allergie, intolleranze, cibi che non ti piacciono',
      excludedPlaceholder: 'es. lattosio, frutti di mare, coriandolo',
      preferences: 'Preferenze e abitudini',
      preferencesPlaceholder: 'es. colazione dolce, pranzo veloce in ufficio, cucino la sera',
      notes: 'Note',
      notesPlaceholder: 'es. mangio fuori il venerdì, non faccio spuntini',
    },
    training: {
      title: 'Come vuoi allenarti?',
      experience: 'Esperienza',
      days: 'Giorni a settimana',
      minutes: 'Minuti a sessione',
      versions: (short: number, medium: number, long: number) => `Ogni allenamento in tre versioni: corta ~${short}', media ~${medium}', lunga ~${long}'.`,
      places: 'Dove ti alleni',
      placesHint: 'anche più di uno; la corsa è all’aperto',
      gym: 'In palestra c’è tutto: non serve indicare l’attrezzatura.',
    },
    why: {
      title: 'Cosa vuoi ottenere?',
      sub: 'Il coach costruisce la scheda su questo.',
      goal: 'Il tuo obiettivo',
      goalPlaceholder: "es. correre una 10 km sotto i 50' a marzo, fare 10 trazioni, tornare in forma",
      injuries: 'Infortuni o limitazioni',
      injuriesPlaceholder: 'es. spalla destra, niente salti',
    },
    done: {
      noWeight: 'Profilo salvato. Manca il peso per calcolare i target.',
      title: 'Ecco i tuoi numeri',
      sub: 'Calcolati dall’app con formule standard e limiti di sicurezza.',
      bmr: 'Metabolismo basale',
      tdee: 'Fabbisogno',
      target: 'Target giornaliero',
      protein: 'Proteine',
      carbs: 'Carboidrati',
      fat: 'Grassi',
      nextTitle: 'Prossimo passo',
      next: 'Questi target sono già attivi in tutta l’app. Ora chiedo al coach una scheda di allenamento su misura: in 1–2 minuti avrai una bozza da approvare.',
      createProgram: 'Crea la mia scheda con il coach',
      later: 'Più tardi, vado all’app',
    },
  },
  // The privacy notice (/privacy). Changing its substance means bumping PRIVACY_VERSION on the server.
  privacy: {
    title: 'Informativa privacy',
    updated: (date: string) => `Ultimo aggiornamento: ${date}`,
    who: {
      title: 'Chi tratta i tuoi dati',
      // Rendered as: before + <b>controller</b> + middle + <a>email</a> + after.
      before: 'Il titolare del trattamento è ',
      middle:
        ' (Italia), che gestisce NunMollapp come progetto personale, offerto a titolo gratuito a persone invitate. Per qualsiasi domanda o richiesta sui tuoi dati scrivi a ',
      after: '.',
    },
    data: {
      title: 'Quali dati',
      items: [
        { b: 'Account', text: ': email, data del consenso; se usi “Continua con Google”, l’identificativo del tuo account Google.' },
        {
          b: 'Dati sulla salute e sul corpo',
          text: ': sesso, data di nascita, altezza, peso, misure, livello di attività, obiettivo, preferenze ed esclusioni alimentari, esperienza di allenamento, attrezzatura, infortuni e note che scrivi tu.',
        },
        {
          b: 'Quello che registri',
          text: ': diario dei pasti, piani alimentari e lista della spesa, schede e sessioni di allenamento, fatica e note, messaggi scambiati con il coach e le sue proposte; se importi la scheda del tuo personal trainer o il piano del tuo nutrizionista, il loro testo (letto dal PDF, dalle foto o incollato da te; può contenere anche il nome del trainer o del nutrizionista), salvato con la bozza. Le foto non vengono salvate.',
        },
        {
          b: 'Segnalazioni',
          text: ': se segnali un problema, un’idea o qualcosa che non ti piace (da Impostazioni o confermando la proposta del coach in chat), il testo che scrivi, con la versione dell’app, il tipo di dispositivo e la pagina da cui la mandi. La leggono il titolare e i suoi collaboratori, solo per migliorare l’app.',
        },
        {
          b: 'Video degli esercizi',
          text: ': se usi l’analisi video, il video della serie che filmi (ci sei tu e ciò che inquadri) e quello che se ne ricava: i punti del corpo fotogramma per fotogramma, le ripetizioni con tempi e angoli, le osservazioni sull’esecuzione e le tue risposte “Giusta? Sì/No”. Il video lo analizza un computer del titolare o di un suo collaboratore, che lo riceve dal server con una connessione cifrata; nessun fornitore esterno lo vede.',
        },
        {
          b: 'Dati tecnici',
          text: ': l’indirizzo IP, usato solo per limitare i tentativi di accesso sbagliati (tenuto in memoria 15 minuti); la sessione di accesso (salvata cifrata), con il tipo di dispositivo e browser (per esempio «iPhone · Safari», niente di più preciso), per mostrarti in Impostazioni dove sei connesso e avvisarti via email a ogni nuovo accesso; se attivi le notifiche, l’indirizzo del servizio di notifica del tuo dispositivo e gli orari dei promemoria che scegli.',
        },
      ],
      note: 'Non ci sono pubblicità, statistiche di navigazione, tracciamento né cookie di profilazione: l’app salva nel tuo dispositivo solo la sessione, le preferenze (tema, suoni) e una copia dei dati di allenamento e del profilo, per funzionare anche senza connessione; la copia sparisce quando esci dall’account.',
    },
    why: {
      title: 'Perché e su che base',
      // Rendered as: <b>b</b> + text + <b>consent</b> + after.
      service: {
        b: 'Farti usare l’app',
        text: ' (calcolo dei tuoi obiettivi, diario, piani, schede, coach, analisi video): è il servizio che chiedi iscrivendoti (art. 6.1.b GDPR). Per i dati sulla salute la base è il tuo ',
        consent: 'consenso esplicito',
        after: ' (art. 9.2.a GDPR), che dai all’iscrizione.',
      },
      security: { b: 'Sicurezza', text: ' (limitare gli accessi abusivi, proteggere l’app): legittimo interesse (art. 6.1.f GDPR).' },
      note: 'I tuoi dati non vengono venduti, ceduti né usati per pubblicità o per addestrare modelli di intelligenza artificiale di altri. I risultati dell’analisi video e le tue risposte servono anche a misurare e migliorare l’accuratezza dell’analisi, confrontandoli con il parere degli esperti che seguono il progetto.',
    },
    others: {
      title: 'Chi altro li vede',
      intro:
        'L’app gira su un server in Italia gestito dal titolare. Per farla funzionare ci si appoggia ad alcuni fornitori, che trattano i dati solo per conto del titolare:',
      items: [
        {
          b: 'Cloudflare, Inc.',
          text: ' (USA): porta il traffico tra il tuo dispositivo e il server, con la connessione cifrata (HTTPS) e la protezione dagli attacchi; conserva anche le copie di sicurezza, cifrate prima dell’invio, che Cloudflare non può leggere. Il trasferimento verso gli USA è coperto dal Data Privacy Framework UE-USA e dalle clausole contrattuali standard.',
        },
        {
          b: 'Google',
          text: ', solo se scegli “Continua con Google”: Google ci conferma la tua email e un identificativo del tuo account Google (niente password, contatti o altri dati). Google sa che hai usato questo accesso; vale anche la sua informativa. Puoi scollegarlo da Impostazioni.',
        },
        {
          b: 'Resend, Inc.',
          text: ' (USA): invia le email dell’app (i codici per entrare, iscriversi o eliminare l’account e gli avvisi di nuovo accesso). Riceve solo il tuo indirizzo email e il testo del messaggio. Trasferimento coperto dalle clausole contrattuali standard.',
        },
        {
          b: 'Regolo.ai',
          text: ' (fornitore europeo, server nell’UE): il modello di intelligenza artificiale del coach. Quando usi il coach gli arrivano i dati che servono a rispondere (profilo, obiettivi, ultime settimane di diario e allenamenti, i tuoi messaggi) e, se importi la scheda del tuo personal trainer o il piano del tuo nutrizionista, il loro testo; se li importi da foto, screenshot o PDF scansionato, anche quelle immagini, perché il modello le legga (un PDF con testo invece lo legge il tuo dispositivo e non viene inviato). Regolo non conserva nulla dopo la risposta.',
        },
      ],
    },
    retention: {
      title: 'Per quanto tempo',
      text: 'Finché hai l’account. Se lo elimini, i dati spariscono subito dall’app e dalle copie di sicurezza entro 30 giorni. La sessione di accesso scade dopo 180 giorni senza uso. Il video di una serie si cancella appena analizzato; durante la fase di prova il titolare può tenerne una parte, per verificare l’accuratezza con gli esperti, finché hai l’account.',
    },
    rights: {
      title: 'I tuoi diritti',
      items: [
        { b: 'Vedere e portare via i tuoi dati', text: ': Impostazioni → Account → Scarica i miei dati (un file con tutto).' },
        { b: 'Correggerli', text: ': dalle pagine dell’app (profilo, diario, misure…).' },
        { b: 'Cancellarli e revocare il consenso', text: ': Impostazioni → Account → Elimina account e dati.' },
        { b: 'Limitare o opporti', text: ' a un trattamento, o qualsiasi altra richiesta: scrivi a privacy@nunmollapp.com, rispondo entro 30 giorni.' },
      ],
      // Rendered as: <b>b</b> + text + (<a>garanteprivacy.it</a>).
      complaint: { b: 'Reclamo', text: ' al Garante per la protezione dei dati personali (', after: ').' },
    },
    security: {
      title: 'Sicurezza',
      text: 'Connessione sempre cifrata, nessuna password (si entra con un codice via email o con Google), sessioni, inviti e codici salvati solo come impronte, copie di sicurezza cifrate, iscrizione solo su invito e limiti ai tentativi di accesso. In caso di violazione dei dati che ti riguardi, te lo comunico e, quando serve, lo segnalo al Garante entro 72 ore.',
    },
    medical: {
      title: 'Non è un parere medico',
      text: 'NunMollapp e il suo coach (un’intelligenza artificiale che può sbagliare) danno indicazioni generali su alimentazione e allenamento: non sono un dispositivo medico e non sostituiscono medico, dietologo o fisioterapista. Con patologie, gravidanza, disturbi alimentari o dolori che non passano, chiedi a un professionista.',
    },
    age: { title: 'Età', text: 'L’app è riservata a chi ha almeno 18 anni.' },
    changes: {
      title: 'Modifiche',
      text: 'Se questa informativa cambia in modo sostanziale, l’app te lo dice al primo accesso e ti chiede di nuovo il consenso.',
    },
  },
}

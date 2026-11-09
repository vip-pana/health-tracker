// Italian texts of the web app, the reference dictionary: en.ts must have the same keys (its type is
// Messages). Grouped by screen; texts with values are functions. Pages read them through `t` (lib/i18n.ts).
export const it = {
  app: {
    crashed: 'Qualcosa è andato storto',
    reload: 'Ricarica',
  },
  // Server error codes ({ error: 'code' }) shown to the user, see unwrap() in lib/api.ts.
  errors: {
    status: (status: number) => `Errore ${status}`,
    codes: {
      barcode_exists: 'Esiste già un prodotto con questo barcode',
      label_reader_disabled: 'Lettura etichetta non configurata (manca REGOLO_API_KEY)',
      image_too_large: 'Immagine troppo grande',
      not_found: 'Non trovato',
      exercise_exists: 'Esiste già un esercizio con questo nome',
      exercise_not_found: 'Esercizio non trovato',
      profile_invalid: 'Alcuni dati del profilo non sono validi: torna indietro e controllali',
      coach_disabled: 'Coach non configurato (manca REGOLO_API_KEY)',
      coach_busy: 'Il coach sta già preparando una proposta: aspetta che finisca',
      coach_daily_limit: 'Limite di proposte del coach raggiunto per oggi: riprova domani',
      coach_app_limit: 'Il coach ha raggiunto il limite giornaliero dell’app: riprova domani',
      too_large: 'Richiesta troppo grande',
      coach_chat_limit: 'Limite di messaggi al coach raggiunto per oggi: riprova domani',
      not_a_draft: 'La proposta non è più una bozza',
      not_failed: 'Questa proposta non è in errore',
      empty_measurements: 'Inserisci almeno una misura',
      profile_incomplete: 'Completa il profilo e registra almeno una pesata',
      unauthorized: 'Sessione scaduta: accedi di nuovo',
      too_many_attempts: 'Troppi tentativi: riprova tra un quarto d’ora',
      invite_invalid: 'Invito non valido: è già stato usato o è scaduto',
      email_taken: 'Esiste già un account con questa email',
      already_set_up: 'L’account principale esiste già: accedi',
      forbidden: 'Non hai i permessi per farlo',
      code_invalid: 'Codice sbagliato o scaduto: controlla l’email più recente, o chiedine uno nuovo',
      too_many_emails: 'Ti abbiamo già mandato diverse email: riprova tra un’ora',
      owner_cannot_delete: 'L’account principale non si può eliminare da qui',
      google_invalid: 'Accesso con Google non valido: riprova',
      google_not_registered:
        'Nessun account con questo Google: iscriviti con un invito, oppure accedi con email e password e collega Google dalle Impostazioni',
      google_taken: 'Questo account Google è già collegato a un altro utente',
      setup_tailnet_only: 'L’account principale si crea solo dalla rete di casa (Tailscale)',
    },
  },
  install: {
    title: 'Aggiungi alla Home',
    intro:
      'NunMollapp funziona meglio come app: si apre a tutto schermo dalla sua icona, senza le barre del browser, e può mandarti i promemoria e la notifica di fine recupero.',
    button: 'Installa l’app',
    installed: 'Fatto: trovi NunMollapp tra le tue app.',
    steps: {
      iosSafari: [
        { icon: 'share', text: 'Tocca Condividi, il quadrato con la freccia in su. Su iOS 26 è nel menu ··· accanto all’indirizzo.' },
        { icon: 'add', text: 'Scorri l’elenco e scegli “Aggiungi alla schermata Home”.' },
        { icon: '', text: 'Lascia attivo “Apri come app web” e tocca Aggiungi.' },
      ],
      iosOther: [
        {
          icon: 'share',
          text: 'Tocca Condividi, il quadrato con la freccia in su (in Chrome è accanto all’indirizzo; se non lo vedi, cercalo nel menu del browser).',
        },
        { icon: 'add', text: 'Scegli “Aggiungi alla schermata Home” e tocca Aggiungi.' },
        { icon: '', text: 'Se la voce non c’è, apri nunmollapp.com in Safari e fai lo stesso da lì.' },
      ],
      inApp: [
        { icon: 'menu', text: 'Sei nel browser interno di un’altra app: apri il suo menu (··· o ⋮) e scegli “Apri nel browser”.' },
        { icon: '', text: 'Da lì l’app ti mostra di nuovo come aggiungerla alla Home.' },
      ],
      android: [
        { icon: 'menu', text: 'Apri il menu del browser: i tre puntini ⋮ in alto a destra.' },
        { icon: 'add', text: 'Scegli “Installa app” oppure “Aggiungi a schermata Home”.' },
        { icon: '', text: 'Conferma: l’icona di NunMollapp compare tra le tue app.' },
      ],
      desktop: [
        { icon: '', text: 'Chrome o Edge: tocca l’icona di installazione nella barra dell’indirizzo, oppure dal menu ⋮ scegli “Installa NunMollapp”.' },
        { icon: '', text: 'Safari su Mac: menu File → “Aggiungi al Dock”.' },
      ],
    },
    iosLogin: 'Poi apri l’app dall’icona e accedi di nuovo con il codice via email: Safari e l’app non condividono l’accesso.',
    later: 'Lo ritrovi in Impostazioni → Aggiungi alla Home.',
    row: 'Aggiungi alla Home',
    rowHint: 'Usa NunMollapp come un’app, con i promemoria',
  },
  whatsNew: {
    title: 'Novità',
    items: {
      reminders: {
        title: 'Promemoria',
        body: 'Ora l’app può ricordarti di pesarti, di segnare i pasti, di allenarti nei giorni della scheda e di fare la revisione della domenica. Arrivano solo se la cosa è ancora da fare, all’ora che scegli tu.',
        action: 'Attiva i promemoria',
      },
    },
  },
  reminders: {
    title: 'Promemoria',
    kinds: {
      weigh: { label: 'Pesata', hint: 'Se oggi non ti sei ancora pesato' },
      meals: { label: 'Pasti da segnare', hint: 'Se mancano pasti del piano nel diario' },
      workout: { label: 'Allenamento', hint: 'Nei giorni della scheda, se non l’hai fatto' },
      review: { label: 'Revisione settimanale', hint: 'La domenica, se non l’hai ancora fatta' },
    },
    time: (label: string) => `Ora del promemoria: ${label}`,
    homeOnly: 'Arrivano solo sull’app aggiunta alla schermata Home',
    nativeOnly: 'Nell’app iOS non arrivano ancora: attivali dalla web app aggiunta alla Home',
    denied: 'Permesso negato: abilita le notifiche nelle impostazioni del telefono',
    failed: 'Non riuscito: riprova',
  },
  settings: {
    language: 'Lingua',
    languages: { it: 'Italiano', en: 'English', auto: 'Sistema' },
  },
}

export type Messages = typeof it

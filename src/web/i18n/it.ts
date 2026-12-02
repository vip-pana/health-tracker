import { auth } from './it/auth'
import { coach } from './it/coach'
import { nutrition } from './it/nutrition'
import { progress } from './it/progress'
import { shell } from './it/shell'
import { training } from './it/training'

// Italian texts of the web app, the reference dictionary: en.ts must have the same keys (its type is
// Messages). One file per area in it/ (and en/), shared words and labels of the shared codes here; texts
// with values are functions. Pages read them through `t` (lib/i18n.ts).
export const it = {
  auth,
  nutrition,
  progress,
  training,
  coach,
  shell,
  // Words used on many screens.
  common: {
    save: 'Salva',
    saving: 'Salvo…',
    cancel: 'Annulla',
    close: 'Chiudi',
    delete: 'Elimina',
    edit: 'Modifica',
    add: 'Aggiungi',
    back: 'Indietro',
    next: 'Avanti',
    done: 'Fatto',
    confirm: 'Conferma',
    retry: 'Riprova',
    yes: 'Sì',
    no: 'No',
    today: 'Oggi',
    yesterday: 'Ieri',
    tomorrow: 'Domani',
    none: 'Nessuno',
    loadError: 'Non riesco a caricare i dati',
  },
  // Names of the codes in src/shared (the server keeps its own Italian copy for the coach's prompts).
  labels: {
    slots: { colazione: 'Colazione', spuntino: 'Spuntino', pranzo: 'Pranzo', merenda: 'Merenda', cena: 'Cena' },
    goals: { dimagrire: 'Dimagrire', mantenere: 'Mantenere', massa: 'Aumentare massa', ricomposizione: 'Ricomposizione' },
    activityLevels: {
      sedentario: { label: 'Sedentario', hint: 'scrivania, pochi passi' },
      leggero: { label: 'Leggero', hint: 'in piedi spesso, 6–8k passi' },
      moderato: { label: 'Moderato', hint: '10k passi, lavoro attivo' },
      attivo: { label: 'Attivo', hint: 'lavoro fisico' },
      molto_attivo: { label: 'Molto attivo', hint: 'lavoro fisico pesante' },
    },
    kinds: { pesi: 'Pesi', corpo_libero: 'Corpo libero', cardio: 'Cardio' },
    places: { palestra: 'Palestra', casa: 'Casa', aperto: 'All’aperto' },
    levels: { 1: 'Corto', 2: 'Medio', 3: 'Lungo' },
    // Which versions of a program day include a row, keyed `${min}-${max}`.
    levelRanges: {
      '1-3': 'Tutte le versioni',
      '2-3': 'Medio e lungo',
      '3-3': 'Solo lungo',
      '1-1': 'Solo corto',
      '2-2': 'Solo medio',
      '1-2': 'Corto e medio',
    },
    levelRangeOther: (min: number, max: number) => `livelli ${min}–${max}`,
    activities: {
      corsa: 'Corsa',
      camminata: 'Camminata',
      bici: 'Bici',
    },
    // Perceived effort, RPE 1 to 10.
    effort: [
      { label: 'Molto facile', hint: 'Potresti andare avanti per ore' },
      { label: 'Facile', hint: 'Respiro tranquillo, parli senza fatica' },
      { label: 'Leggera', hint: 'Ti sei scaldato, chiacchieri ancora bene' },
      { label: 'Moderata', hint: 'Respiro più profondo, frasi intere' },
      { label: 'Moderata', hint: 'La senti, ma la reggi a lungo' },
      { label: 'Impegnativa', hint: 'Respiro affannoso, poche parole' },
      { label: 'Dura', hint: 'Parlare costa fatica, ancora sotto controllo' },
      { label: 'Molto dura', hint: 'Al limite di quello che puoi sostenere' },
      { label: 'Estrema', hint: 'Quasi al massimo, qualche parola a fatica' },
      { label: 'Massimale', hint: 'Hai dato tutto quello che avevi' },
    ],
  },
  app: {
    crashed: 'Qualcosa è andato storto',
    reload: 'Ricarica',
  },
  // Server error codes ({ error: 'code' }) shown to the user, see unwrap() in lib/api.ts.
  errors: {
    // 400 = the server refused what was typed (a field it checks): say so instead of a bare number.
    status: (status: number) => (status === 400 ? 'Controlla i dati inseriti: qualcosa non va' : `Errore ${status}`),
    offline: 'Nessuna connessione: riprova quando sei online',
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
  // How far the active program (feminine: la scheda, `f`) or meal plan (il piano) is, and when to change it.
  duration: {
    weekOf: (week: number, weeks: number) => `Settimana ${week} di ${weeks}`,
    until: (date: string) => `fino al ${date}`,
    left: (weeks: number, f: boolean) => `Ancora ${weeks === 1 ? '1 settimana' : `${weeks} settimane`}, poi conviene ${f ? 'cambiarla' : 'cambiarlo'}.`,
    endsOn: (day: string, f: boolean) => `Finisce ${day}: poi conviene ${f ? 'cambiarla' : 'cambiarlo'}.`,
    endedOn: (date: string, f: boolean) => `${f ? 'Finita' : 'Finito'} il ${date}`,
    pastWeek: (week: number, weeks: number) => `settimana ${week} di ${weeks}`,
    change: (f: boolean) => `È ora di ${f ? 'cambiarla' : 'cambiarlo'}, oppure di ${f ? 'allungarla' : 'allungarlo'} se va ancora bene.`,
    changeShort: (f: boolean) => `È ora di ${f ? 'cambiarla' : 'cambiarlo'}.`,
    extend: '+2 settimane',
    askCoach: 'Chiedi al coach',
    askProgram: 'La mia scheda è finita: preparamene una nuova.',
    askPlan: 'Il mio piano alimentare è finito: preparamene uno nuovo.',
    since: (date: string, f: boolean) => `${f ? 'Attiva' : 'Attivo'} dal ${date}`,
    weeks: (n: number) => (n === 1 ? '1 settimana' : `${n} settimane`),
    noEnd: 'Nessuna scadenza.',
    setWeeks: 'Imposta la durata',
    setWeeksIntro: (f: boolean) => `Per quante settimane seguir${f ? 'la' : 'lo'}, da quando è ${f ? 'attiva' : 'attivo'}.`,
    usedFromTo: (from: string, to: string) => `dal ${from} al ${to}`,
    today: 'oggi',
    tomorrow: 'domani',
    onDay: (weekday: string) => weekday.toLowerCase(),
    // On Oggi: the program or plan in its last week, or over.
    notice: (f: boolean, over: boolean, day: string) =>
      over ? `${f ? 'La scheda è finita' : 'Il piano è finito'}: è ora di ${f ? 'cambiarla' : 'cambiarlo'}` : `${f ? 'La scheda' : 'Il piano'} finisce ${day}`,
  },
  whatsNew: {
    title: 'Novità',
    items: {
      reminders: {
        title: 'Promemoria',
        body: 'Ora l’app può ricordarti di pesarti, di segnare i pasti, di allenarti nei giorni della scheda e di fare la revisione della domenica. Arrivano solo se la cosa è ancora da fare, all’ora che scegli tu.',
        action: 'Attiva i promemoria',
      },
      trainerProgram: {
        title: 'La scheda del tuo PT',
        body: 'Porta nell’app la scheda del tuo personal trainer senza ricopiarla: da un PDF, da una foto o incollando il testo. Il coach la trascrive com’è e ti chiede se l’ha capita bene. Riconosce le abbreviazioni dei PT (man., bil., p.30°, mtp…) e i nomi in inglese, e il catalogo ora ha 100 esercizi: macchine, cavi, curl, addome e cardio in palestra. Se l’avevi già provata, riprova.',
        action: 'Importa la scheda',
      },
      moreExercises: {
        title: 'Più esercizi',
        body: 'Nel catalogo ci sono 22 esercizi in più, con foto e consigli: front squat, hack squat, stacco sumo, panca declinata e presa stretta, rematore T-bar e alla macchina, pullover, scrollate, Arnold press, tirate al mento, curl alla panca Scott, French press con EZ, ab wheel, Pallof press, farmer walk e altri. Li puoi mettere nelle tue schede, e il coach li usa quando ti prepara o ti importa una scheda.',
        action: 'Vai alle schede',
      },
      pyramids: {
        title: 'Piramidi e avvicinamento',
        body: 'Le schede ora possono avere ripetizioni diverse a ogni serie, come 12-10-8: durante l’allenamento ogni serie ti propone le sue ripetizioni e il carico che avevi usato in quella serie, e quando le chiudi tutte l’app ti fa salire su ognuna. Le serie di avvicinamento che scrive il PT compaiono sulla card prima della prima serie, con i carichi già calcolati. Le schede importate le prendono da sole; a mano: tocca le ripetizioni di un esercizio → Serie per serie.',
        action: 'Vai alle schede',
      },
      supersets: {
        title: 'Superserie',
        body: 'Gli esercizi in superserie ora si fanno come li scrive il PT: dopo una serie passi subito all’altro esercizio, senza recupero, e il recupero parte solo a fine giro. Vale anche per triserie e circuiti. Le schede importate le riconoscono da sole; a mano: apri un esercizio e scegli “In superserie con l’esercizio dopo”.',
        action: 'Vai alle schede',
      },
      cleanerSession: {
        title: 'Allenamento più leggibile',
        body: 'La schermata dell’esercizio mostra solo quello che serve mentre ti alleni: la foto più grande con scritto sopra come metterti, una casella per ogni serie con quello che hai fatto e i numeri da fare in grande. Sotto ogni serie da fare vedi quanto avevi fatto la volta scorsa, e una ↑ quando la superi. Sulla foto una piccola figura del corpo ti mostra quali muscoli stai allenando: toccala per vederla in grande. “Cambia” mostra le alternative con la foto e l’attrezzatura che serve.',
        action: 'Vai all’allenamento',
      },
      cleanerToday: {
        title: 'Oggi più chiaro',
        body: 'In Alimentazione il pasto di adesso è aperto con ogni alimento e le sue kcal: lo tocchi per aggiungere o segnare quello suggerito; gli altri pasti stanno su una riga con ✓, quanti alimenti e le kcal. Il tipo di giorno è una pastiglia piccola sotto le kcal mangiate. Nel pasto vedi il totale, tocchi un alimento per cambiarne la quantità o toglierlo, e "Aggiungi" mette in fila le opzioni del piano, la ricerca di un alimento e Descrivi.',
        action: 'Vai a Oggi',
      },
      plansList: {
        title: 'Tutti i tuoi piani',
        body: 'Piani è fatta come Schede: in alto il piano che segui, sotto quelli di prima, da riaprire o rimettere attivi con un tocco. Dentro un piano trovi la panoramica della settimana (media, macro, ogni giorno contro l’obiettivo) e i giorni uno per uno: tocca un pasto per scegliere cosa suggerire quel giorno.',
        action: 'Vai ai piani',
      },
      whenToChange: {
        title: 'Quando cambiare scheda e piano',
        body: 'La scheda e il piano alimentare attivi dicono a che settimana sei e fino a quando seguirli; nell’ultima settimana te lo ricorda anche Oggi. Quando finiscono puoi allungarli di 2 settimane o chiederne uno nuovo al coach, che ora dice lui per quante settimane seguire un piano. Nelle schede e nei piani di prima vedi da quando a quando li hai usati.',
        action: 'Vai alle schede',
      },
      nutritionInsights: {
        title: 'Cosa dice il tuo diario',
        body: 'Lo Storico ora si sfoglia: oltre alla settimana, le ultime 4 settimane ti dicono quanto mangi in più nel weekend, quale pasto esce più spesso dal piano e quanti giorni raggiungi le proteine. In Andamento, con 3 settimane di diario e 2 pesate a settimana, vedi quanto consumi davvero.',
        action: 'Vai allo Storico',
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
    // iOS app: scheduled on the phone (lib/reminders.ts), so what is done elsewhere counts once the app is opened.
    nativeNote: 'Li programma il telefono: se fai qualcosa da un altro dispositivo, apri l’app perché se ne accorga',
    denied: 'Permesso negato: abilita le notifiche nelle impostazioni del telefono',
    failed: 'Non riuscito: riprova',
  },
  settings: {
    language: 'Lingua',
    languages: { it: 'Italiano', en: 'English', auto: 'Sistema' },
  },
}

export type Messages = typeof it

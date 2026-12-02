import type { MealSlot } from '@/shared/nutrition'

// Italian texts of the nutrition area (see it.ts).

// "a colazione", "a pranzo"…: the slot inside a sentence.
const fromSlot: Record<MealSlot, string> = {
  colazione: 'dalla colazione',
  spuntino: 'dallo spuntino',
  pranzo: 'dal pranzo',
  merenda: 'dalla merenda',
  cena: 'dalla cena',
}

const atSlot: Record<MealSlot, string> = {
  colazione: 'a colazione',
  spuntino: 'allo spuntino',
  pranzo: 'a pranzo',
  merenda: 'a merenda',
  cena: 'a cena',
}

export const nutrition = {
  error: 'Errore',
  target: 'Obiettivo',
  macros: { protein: 'Proteine', carbs: 'Carboidrati', fat: 'Grassi' },
  name: 'Nome',
  remove: 'Togli',
  removeItem: (name: string) => `Togli ${name}`,
  removeAsk: (name: string) => `Togliere "${name}"?`,
  deleteAsk: (name: string) => `Eliminare "${name}"?`,
  // Units of a quantity: pieces when the food has no piece name, packages.
  pieceShort: 'pz',
  packageShort: 'conf.',
  quantity: 'Quantità',
  quantityIn: (unit: string) => `Quantità (${unit})`,

  // Oggi (diary of a day).
  today: {
    diary: 'Diario',
    prevDay: 'Giorno precedente',
    nextDay: 'Giorno successivo',
    dayTypes: { normale: 'Normale', allenamento: 'Allenamento' },
    dayType: 'Tipo di giorno',
    dayTypeLong: { normale: 'Giorno normale', allenamento: 'Giorno di allenamento' },
    eatenOf: (target: number) => `di ${target} kcal`,
    over: 'in più',
    left: 'rimaste',
    eaten: 'Mangiate',
    kcalEaten: 'Kcal mangiate',
    noTargetLink: 'Completa il profilo e pesati',
    noTargetRest: ' per avere il tuo target.',
    reviewBefore: 'Domenica: fai la ',
    reviewBold: 'revisione settimanale',
    reviewAfter: ' →',
    ofGrams: (g: number) => ` di ${g} g`,
  },

  // A meal of the day (MealCard) and what can be logged in it.
  meal: {
    now: 'Adesso',
    skipped: 'Saltato',
    suggestedName: (name: string) => `Suggerita: ${name}`,
    nothingPlanned: 'Niente in piano',
    alreadyLoggedAsk: (name: string, slot: MealSlot) => `"${name}" è già inserita ${atSlot[slot]}. Inserirla un’altra volta?`,
    alreadyLoggedConfirm: 'Sì, di nuovo',
    skippedHint: 'Saltato: le sue kcal vanno agli altri pasti.',
    restore: 'Ripristina',
    catchUp: (percent: number) => `Porzioni +${percent}%: recuperi quello che hai saltato`,
    options: 'Opzioni',
    offPlan: '+ Fuori piano',
    alreadyLogged: 'Già inserita',
    suggested: 'Suggerita',
    exceeds: 'Sfora il target',
    ate: 'Mangiato',
    estimate: 'stima',
    fields: { kcal: 'Calorie (kcal)', protein: 'Proteine (g)', carbs: 'Carboidrati (g)', fat: 'Grassi (g)' },
    emptyOption: 'vuota',
    foods: (n: number) => (n === 1 ? '1 alimento' : `${n} alimenti`),
    add: '+ Aggiungi',
    otherChoice: 'Altro',
    addTo: (slot: MealSlot) => `Aggiungi ${atSlot[slot]}`,
    removeFrom: (slot: MealSlot) => `Togli ${fromSlot[slot]}`,
    fromPlan: 'Dal piano',
    offPlanTitle: 'Fuori piano',
    searchFood: 'Cerca un alimento',
    searchFoodHint: 'Tra gli alimenti del supermercato, con la quantità',
    describe: 'Descrivi cosa hai mangiato',
    describeHint: 'L’AI stima piatto per piatto',
    otherOptions: 'Altre opzioni',
    skipMeal: 'Salto questo pasto',
  },

  // "Descrivi": a meal described in words, estimated by the AI.
  describe: {
    placeholder: 'es. antipasto di crudi, spaghetti alle vongole, frittura mista, due fette di pane, un calice di bianco',
    hint: 'L’AI stima porzioni da ristorante, olio compreso: poi controlli ogni piatto.',
    estimate: 'Stima',
    noDishes: 'Nessun piatto riconosciuto: riscrivi la descrizione.',
    kcalOf: (name: string) => `kcal di ${name}`,
    warning: 'È una stima dell’AI: al ristorante può sbagliare del 20–30%.',
    rewrite: 'Riscrivi',
  },

  picker: {
    placeholder: 'Aggiungi un alimento',
    none: 'Nessun alimento: prova con “Descrivi”, stima l’AI.',
  },

  prep: {
    title: 'Preparazione · indicazione del coach',
    disclaimer: 'Suggerita dall’AI, non è una ricetta verificata: adatta tempi e cotture, le dosi restano quelle sopra.',
  },

  // Piano: the plan, its options and the week.
  // Piani: the list of plans, as Schede in Allenamento.
  plans: {
    title: 'Piani',
    new: 'Nuovo',
    newTitle: 'Nuovo piano',
    fromCoachOption: { label: 'Chiedi al coach', hint: 'Te lo prepara su misura: obiettivo, gusti, quanto cucini' },
    blankOption: { label: 'Vuoto', hint: 'Gli dai un nome e scrivi tu le opzioni dei pasti' },
    askText: 'Preparami un nuovo piano alimentare.',
    empty: 'Nessun piano: tocca “Nuovo” per farne preparare uno al coach o partire da uno vuoto.',
    kcalDay: (min: number, max: number) => `${min === max ? min : `${min}–${max}`} kcal al giorno`,
    active: 'Attivo',
    notActive: 'Non attivo',
    activate: 'Attiva',
    makeActive: 'Attiva questo piano',
    others: 'Altri piani',
    all: 'I tuoi piani',
    open: 'Apri il piano',
    back: '← Piani',
    notFound: 'Piano non trovato.',
  },

  plan: {
    planChip: 'Piano',
    overview: 'Panoramica',
    meals: (n: number) => (n === 1 ? '1 pasto' : `${n} pasti`),
    goal: 'Obiettivo',
    average: 'media',
    delta: (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)} kcal`,
    today: 'oggi',
    todayCap: 'Oggi',
    noSuggestion: 'Nessun suggerimento',
    dayNote: 'È il suggerimento del giorno: in Oggi puoi sempre mangiare un’altra opzione dello stesso pasto.',
    mealOn: (slot: string, day: string) => `${slot} · ${day.toLowerCase()}`,
    pickIntro: (day: string) => `Le opzioni di questo pasto valgono tutti i giorni: tocca quella da suggerire ${day.toLowerCase()}.`,
    rename: 'Rinomina',
    back: '← Piano',
    manage: 'Gestisci piano',
    noTarget: 'Completa il profilo per avere l’obiettivo',
    shoppingList: 'Lista della spesa',
    optionCount: (n: number) => (n === 1 ? '1 opzione' : `${n} opzioni`),
    noOptions: 'Nessuna opzione',
    noOptionsForSlot: 'Nessuna opzione per questo pasto.',
    suggestedEveryDay: 'Suggerita tutti i giorni',
    suggestedOn: (days: string) => `Suggerita: ${days}`,
    neverSuggested: 'Mai suggerita in settimana',
    newOption: '+ Nuova opzione',
    deleteAsk: (name: string) => `Eliminare il piano "${name}"?`,
    deleteMessage: 'Con tutte le sue opzioni.',
    delete: 'Elimina piano',
    formPlaceholder: 'es. Menu autunno',
    formHint: 'Calorie e macro arrivano dal tuo profilo: il piano raccoglie le opzioni dei pasti.',
    optionNotFound: 'Opzione non trovata.',
    optionName: 'Nome opzione',
    duplicate: 'Duplica',
  },

  // Spesa: the shopping list of the active plan.
  shopping: {
    title: 'Spesa',
    noPlan: 'Con un piano alimentare attivo, qui trovi anche tutto quello che serve per i suoi pasti.',
    wholeWeek: 'Tutta la settimana',
    rest: 'Da oggi a domenica',
    noMeals: 'Il piano non ha pasti assegnati ai giorni.',
    assign: 'Scegli i pasti di ogni giorno nel piano',
    summary: (meals: number, products: number) =>
      `${meals === 1 ? '1 pasto' : `${meals} pasti`} del piano · ${products === 1 ? '1 prodotto' : `${products} prodotti`}. Quantità arrotondate per eccesso: spunta quello che hai già o che hai preso.`,
    clear: 'Azzera spunte',
    // Items added by hand, outside the plan.
    extras: 'Altro da comprare',
    extrasHint: 'Quello che non è nel piano: detersivo, caffè, la cena con gli amici. Quando azzeri le spunte, le voci prese spariscono.',
    addPlaceholder: 'Aggiungi alla lista…',
    add: 'Aggiungi',
    remove: (name: string) => `Togli ${name}`,
    copied: 'Copiata ✓',
    share: 'Condividi lista',
    // Supermarket aisles, by the name the server sends (server/coach/foods.ts); unknown names are shown as they are.
    aisles: {
      Frutta: 'Frutta',
      Verdura: 'Verdura',
      'Pane, pasta e cereali': 'Pane, pasta e cereali',
      'Legumi e tofu': 'Legumi e tofu',
      'Carne e pesce': 'Carne e pesce',
      'Latticini e uova': 'Latticini e uova',
      'Olio, frutta secca e semi': 'Olio, frutta secca e semi',
      Altro: 'Altro',
    },
  },

  // Storico: a week of kcal against the target.
  history: {
    week: 'Settimana',
    title: 'Storico',
    prevWeek: 'Settimana precedente',
    nextWeek: 'Settimana successiva',
    days: 'giorni',
    onTarget: 'in target',
    dailyAverage: 'Media al giorno',
    note: 'In target = entro ±10%. Oggi conta da domani.',
    nothingLogged: 'niente registrato',
  },
}

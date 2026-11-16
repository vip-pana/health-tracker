import type { MealSlot } from '@/shared/nutrition'

// Italian texts of the nutrition area (see it.ts).

// "a colazione", "a pranzo"…: the slot inside a sentence.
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
  // Short macro names on one line: P 20 · C 40 · G 10.
  macroLine: (protein: number, carbs: number, fat: number) => `P ${protein} · C ${carbs} · G ${fat}`,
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
    over: 'in più',
    left: 'rimaste',
    eaten: 'Mangiate',
    kcalEaten: 'Kcal mangiate',
    noTargetLink: 'Completa il profilo e pesati',
    noTargetRest: ' per avere il tuo target.',
    reviewBefore: 'È domenica: fai la ',
    reviewBold: 'revisione settimanale',
    reviewAfter: ' con il coach →',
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
    logged: 'Inserita:',
    skippedHint: 'Saltato: le sue kcal vanno agli altri pasti.',
    restore: 'Ripristina',
    eatenMore: 'Mangiato altro?',
    catchUp: (percent: number) => `Porzioni +${percent}%: recuperi quello che hai saltato`,
    others: 'Altre',
    options: 'Opzioni',
    skip: 'Salto',
    offPlan: '+ Fuori piano',
    alreadyLogged: 'Già inserita',
    suggested: 'Suggerita',
    exceeds: 'Sfora il target',
    again: 'Di nuovo',
    ate: 'Mangiato',
    estimate: 'stima',
    fields: { kcal: 'Calorie (kcal)', protein: 'Proteine (g)', carbs: 'Carboidrati (g)', fat: 'Grassi (g)' },
    emptyOption: 'vuota',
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
  plan: {
    title: 'Piano',
    back: '← Piano',
    newTitle: 'Nuovo piano',
    manage: 'Gestisci piano',
    perDay: 'Al giorno, secondo le opzioni',
    inRange: '· ✓ ci rientra',
    outOfRange: '· fuori range',
    noTarget: 'Completa il profilo per avere l’obiettivo',
    week: 'Settimana',
    shoppingList: 'Lista della spesa',
    optionsHeading: 'Opzioni per ogni pasto · tutti i giorni',
    optionCount: (n: number) => (n === 1 ? '1 opzione' : `${n} opzioni`),
    noOptions: 'Nessuna opzione',
    noOptionsForSlot: 'Nessuna opzione per questo pasto.',
    optionsIntro: (slot: MealSlot) => `Le alternative tra cui scegliere ${atSlot[slot]}, valide tutti i giorni. La settimana ne suggerisce una per giorno.`,
    suggestedEveryDay: 'Suggerita tutti i giorni',
    suggestedOn: (days: string) => `Suggerita: ${days}`,
    neverSuggested: 'Mai suggerita in settimana',
    newOption: '+ Nuova opzione',
    otherPlans: 'Altri piani',
    activate: 'Attiva',
    newPlan: '+ Nuovo piano',
    deleteAsk: (name: string) => `Eliminare il piano "${name}"?`,
    deleteMessage: 'Con tutte le sue opzioni.',
    delete: 'Elimina piano',
    formPlaceholder: 'es. Menu autunno',
    formHint: 'Calorie e macro arrivano dal tuo profilo: il piano raccoglie le opzioni dei pasti.',
    noActive: 'Nessun piano attivo.',
    weekIntro: 'Il suggerimento è solo il default della giornata: in Oggi puoi sempre scegliere un’altra opzione.',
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
    assign: 'Assegnali in Settimana',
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

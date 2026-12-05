import type { Locale } from '../../shared/i18n'
import type { MealSlot } from '../../shared/nutrition'
import type { Level } from '../../shared/training'
import { locale } from '../i18n'

/*
  What the coach writes itself (not the model) and the user reads: chat messages, warnings, review
  notes, errors. Picked with locale() when they are created, so a row keeps the language of whoever
  made it. The prompts stay in English; replyLanguage() tells the model which language to answer in.
*/

// What the validators find wrong in a draft: `fix` goes back to the model (English, precise ids),
// `note` is what the user reads if the retries don't fix it.
export type Problem = { fix: string; note: string }

export const replyLanguage = () => (locale() === 'en' ? 'English' : 'Italian')

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const sign = (n: number) => `${n > 0 ? '+' : ''}${n}`

const it = {
  kinds: { piano_alimentare: 'Piano alimentare', scheda: 'Scheda di allenamento' },
  actions: { revisione: 'Revisione settimanale', piano_alimentare: 'Nuovo piano alimentare', scheda: 'Nuova scheda di allenamento' },
  started: (kind: string) => `Ho avviato la bozza: ${kind}.`,
  // The trainer's program from a PDF (coach/import.ts), as it shows in the chat.
  importAction: 'Importa la scheda del PT',
  importStarted: 'Copio la scheda del tuo PT: quando è pronta controlla che l’abbia capita bene.',
  importCorrection: (text: string) => `Correggi la scheda: ${text}`,
  planImportAction: 'Importa il piano del nutrizionista',
  planImportStarted: 'Copio il piano del tuo nutrizionista: quando è pronto controlla che l’abbia capito bene.',
  planImportCorrection: (text: string) => `Correggi il piano: ${text}`,
  dietitianNote: (date: string, kcal: number) => `Piano del nutrizionista importato il ${date}: ${sign(kcal)} kcal`,
  // In an imported row's notes: the reps are one side's, on an exercise the app does not count per side.
  importPerSide: 'per lato',
  suggestion: (kind: string, request: string) => `Proposta: ${kind} (${request}).`,
  // A meal the user told the chat about, estimated and waiting for "Aggiungi" (or already logged).
  meal: (what: string, kcal: number) => `Pasto da aggiungere: ${what} (~${kcal} kcal).`,
  mealLogged: (what: string, kcal: number) => `Pasto aggiunto al diario: ${what} (~${kcal} kcal).`,
  // Something else the coach offered to do from the chat (coach/actions.ts), waiting for the user's ok, or done.
  confirm: {
    pending: (what: string) => `Da confermare: ${what}.`,
    done: (what: string) => `Fatto: ${what}.`,
    memory: (field: string, text: string) => `nel profilo (${field}) «${text}»`,
    weight: (kg: number, date: string) => `peso ${kg} kg del ${date}`,
    activity: (label: string, minutes: number, km: number | null) => `${label}, ${minutes} min${km ? `, ${km} km` : ''}`,
    report: (type: string, text: string) => `segnalazione al team (${type}) «${text}»`,
    fields: {
      excludedFoods: 'cibi esclusi',
      foodPreferences: 'preferenze',
      nutritionNotes: 'note alimentazione',
      injuries: 'infortuni',
      trainingNotes: 'note allenamento',
    },
    reportTypes: { problema: 'problema', idea: 'idea', non_mi_piace: 'non mi piace' },
    activities: { corsa: 'Corsa', camminata: 'Camminata', bici: 'Bici' },
  },
  // The reply ended with an AZIONE line the app could not read (a bad date, a weight out of range): no card.
  actionFailed: 'Non sono riuscito a prepararlo: riprova a chiedermelo, magari con qualche dettaglio in più.',
  // A change for one workout only, offered by the coach during the session ("Panca piana → Piegamenti").
  swaps: (list: string) => `Cambi proposti per oggi: ${list}.`,
  reviewMessage: (notes: string) => `I numeri della settimana: ${notes}`,
  // A problem the coach could not fix in its retries, as the user reads it in the draft's Avvisi.
  // **…** marks the words the page highlights (dish, food, the number that is off).
  problems: {
    unknownFoods: (n: number) => `${n === 1 ? 'Un alimento sconosciuto è stato tolto' : `${n} alimenti sconosciuti sono stati tolti`} dal piano.`,
    offSeason: (list: string) => `Fuori stagione: **${list}**.`,
    slotEmpty: (slot: string) => `**${capital(slot)}** non ha piatti.`,
    slotUnused: (dish: string) => `**${dish}** è in un pasto non previsto ed è stato tolto.`,
    excluded: (dish: string, food: string) => `**${dish}** contiene **${food}**, che hai escluso.`,
    offBudget: (dish: string, slot: string, kcal: number, budget: number) => `**${dish}** (${slot}): **${kcal} kcal** invece di ${budget}.`,
    aisle: (aisle: string, n: number, max: number) => `Troppi alimenti diversi in **${aisle}**: ${n}, al massimo ${max}.`,
    sameKind: (names: string) => `Due versioni dello stesso alimento: **${names}**.`,
    fewOptions: (slot: string, n: number, min: number) =>
      `**${capital(slot)}**: ${n === 1 ? 'un solo piatto' : `solo ${n} piatti`}, ne servono almeno ${min} per variare.`,
    lowProtein: (avg: number, target: number) => `Proteine medie **${avg} g** contro ${target} g di target.`,
    repeats: (list: string) => `Stesso alimento in due pasti dello stesso giorno. ${list}.`,
    repeat: (day: string, foods: string) => `**${day}**: ${foods}`,
    weekdays: ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'],
    unusable: "L'ultima correzione del coach non era leggibile: resta la bozza precedente.",
    unknownExercises: (n: number) => `${n === 1 ? 'Un esercizio sconosciuto è stato tolto' : `${n} esercizi sconosciuti sono stati tolti`} dalla scheda.`,
    notDoable: (name: string) => `**${name}** non si può fare in nessuno dei tuoi luoghi.`,
    tooManyDays: (n: number, max: number) => `**${n} giorni**, ma ti alleni al massimo ${max} giorni a settimana.`,
    levelsSwapped: (day: string) => `**${day}**: una riga ha le versioni invertite.`,
    twice: (day: string, level: string, name: string) => `**${day}** ${level}: **${name}** compare due volte.`,
    emptyLevel: (day: string, level: string) => `**${day}**: la versione ${level} non ha esercizi.`,
    tooShort: (day: string, level: string, min: number, budget: number) => `**${day}** ${level}: solo circa **${min} min** sui ${budget} previsti.`,
    tooLong: (day: string, level: string, min: number, budget: number) => `**${day}** ${level}: circa **${min} min**, oltre i ${budget} previsti.`,
    notNested: (day: string, a: number, b: number, c: number) => `**${day}**: una versione più lunga dura meno di una più corta (${a}/${b}/${c} min).`,
    importEmptyDay: 'Un giorno della scheda è rimasto senza esercizi.',
    planEmptyOption: 'Un pasto del piano è rimasto senza alimenti.',
  },
  avgDayOff: (kcal: number, target: number) => `In media una giornata vale **${kcal} kcal** contro ${target} di target.`,
  // Version names inside a sentence ("medio").
  levels: { 1: 'corto', 2: 'medio', 3: 'lungo' } as Record<Level, string>,
  overBudget: (day: string, level: string, minutes: number, budget: number) =>
    `**${day}** ${level}: circa **${minutes} minuti**, poco sopra i ${budget} previsti.`,
  adjustmentNote: (date: string, kcal: number) => `Revisione del coach del ${date}: ${sign(kcal)} kcal`,
  // Skipped meals in the review notes: the codes are already Italian words.
  slots: { colazione: 'colazione', spuntino: 'spuntino', pranzo: 'pranzo', merenda: 'merenda', cena: 'cena' } as Record<MealSlot, string>,
  review: {
    lowAdherence: 'Aderenza al target insufficiente o pochi giorni registrati: prima di cambiare il target conviene rispettare quello attuale.',
    offPace: (change: number, expected: number, step: number) =>
      `Peso ${sign(change)} kg/settimana contro ${sign(expected)} attesi con buona aderenza: target ${sign(step)} kcal.`,
    onPace: "Andamento del peso in linea con l'obiettivo: il target resta invariato.",
    needWeights: "Servono pesate in entrambe le ultime due settimane per valutare l'andamento del peso.",
    lowProtein: (avg: number, target: number) => `Proteine medie ${avg} g contro ${target} g di target.`,
    estimated: (n: number) => `${n} ${n === 1 ? 'pasto stimato' : 'pasti stimati'} dall'AI (ristorante o simili): le kcal di quei pasti sono approssimate.`,
    skippedShort: (which: string, kcal: number, target: number) =>
      `Pasti saltati (${which}): in quei giorni ${kcal} kcal contro ${target} di target, le kcal non vengono recuperate: pasti rimanenti più abbondanti, proteine prima di tutto.`,
    skippedOk: (which: string) => `Pasti saltati (${which}), ma le kcal di quei giorni sono state recuperate: va bene così.`,
    sessions: (done: number, planned: number) => `${done} sessioni fatte su ${planned} previste.`,
    highRpe: (rpe: number) => `Fatica media alta (RPE ${rpe}): valutare uno scarico.`,
    running: (km: number, prev: number) => `Corsa: ${km} km contro ${prev} della settimana prima (oltre +10%).`,
  },
  errors: {
    timeout: (s: number) => `Il servizio AI non ha risposto entro ${s} s`,
    status: (status: number, hint: string) => `Il servizio AI ha risposto con un errore (${status})${hint ? `: ${hint}` : ''}`,
    noJson: 'Nessun JSON nella risposta del modello',
    badJson: 'JSON non valido nella risposta del modello',
    incompleteJson: 'JSON incompleto nella risposta del modello',
    noProfile: 'Profilo o peso mancanti',
    noDraft: 'Il modello non ha prodotto una proposta valida',
    late: 'Il servizio AI non ha risposto in tempo',
    badEstimate: 'Stima non valida dal modello: riprova',
    generic: 'Qualcosa è andato storto: riprova',
    noProgramInImages: 'Nelle foto non ho trovato una scheda di allenamento leggibile: prova con una foto più nitida, dritta e con tutta la pagina.',
    noPlanInImages: 'Nelle foto non ho trovato un piano alimentare leggibile: prova con una foto più nitida, dritta e con tutta la pagina.',
  },
}

const en: typeof it = {
  kinds: { piano_alimentare: 'Meal plan', scheda: 'Training program' },
  actions: { revisione: 'Weekly review', piano_alimentare: 'New meal plan', scheda: 'New training program' },
  started: (kind) => `Draft started: ${kind}.`,
  importAction: 'Import my trainer’s program',
  importStarted: 'I am copying your trainer’s program: when it is ready, check that I got it right.',
  importCorrection: (text) => `Fix the program: ${text}`,
  planImportAction: 'Import my nutritionist’s meal plan',
  planImportStarted: 'I am copying your nutritionist’s meal plan: when it is ready, check that I got it right.',
  planImportCorrection: (text) => `Fix the meal plan: ${text}`,
  dietitianNote: (date, kcal) => `Nutritionist’s plan imported on ${date}: ${sign(kcal)} kcal`,
  importPerSide: 'per side',
  suggestion: (kind, request) => `Suggestion: ${kind} (${request}).`,
  meal: (what, kcal) => `Meal to add: ${what} (~${kcal} kcal).`,
  mealLogged: (what, kcal) => `Meal added to the diary: ${what} (~${kcal} kcal).`,
  confirm: {
    pending: (what) => `To confirm: ${what}.`,
    done: (what) => `Done: ${what}.`,
    memory: (field, text) => `in the profile (${field}) “${text}”`,
    weight: (kg, date) => `weight ${kg} kg on ${date}`,
    activity: (label, minutes, km) => `${label}, ${minutes} min${km ? `, ${km} km` : ''}`,
    report: (type, text) => `report to the team (${type}) “${text}”`,
    fields: {
      excludedFoods: 'excluded foods',
      foodPreferences: 'preferences',
      nutritionNotes: 'nutrition notes',
      injuries: 'injuries',
      trainingNotes: 'training notes',
    },
    reportTypes: { problema: 'problem', idea: 'idea', non_mi_piace: 'dislike' },
    activities: { corsa: 'Running', camminata: 'Walking', bici: 'Cycling' },
  },
  actionFailed: 'I could not prepare it: ask me again, maybe with a few more details.',
  swaps: (list) => `Changes offered for today: ${list}.`,
  reviewMessage: (notes) => `This week's numbers: ${notes}`,
  problems: {
    unknownFoods: (n) => `${n === 1 ? 'An unknown food was' : `${n} unknown foods were`} removed from the plan.`,
    offSeason: (list) => `Out of season: **${list}**.`,
    slotEmpty: (slot) => `**${capital(slot)}** has no dishes.`,
    slotUnused: (dish) => `**${dish}** is in a meal you don't have and was removed.`,
    excluded: (dish, food) => `**${dish}** contains **${food}**, which you excluded.`,
    offBudget: (dish, slot, kcal, budget) => `**${dish}** (${slot}): **${kcal} kcal** instead of ${budget}.`,
    aisle: (aisle, n, max) => `Too many different foods in **${aisle}**: ${n}, at most ${max}.`,
    sameKind: (names) => `Two versions of the same food: **${names}**.`,
    fewOptions: (slot, n, min) => `**${capital(slot)}**: ${n === 1 ? 'only one dish' : `only ${n} dishes`}, at least ${min} are needed for variety.`,
    lowProtein: (avg, target) => `Average protein **${avg} g** against a target of ${target} g.`,
    repeats: (list) => `Same food in two meals of the same day. ${list}.`,
    repeat: (day, foods) => `**${day}**: ${foods}`,
    weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    unusable: "The coach's last correction could not be read: the previous draft stays.",
    unknownExercises: (n) => `${n === 1 ? 'An unknown exercise was' : `${n} unknown exercises were`} removed from the program.`,
    notDoable: (name) => `**${name}** can't be done in any of your places.`,
    tooManyDays: (n, max) => `**${n} days**, but you train at most ${max} days a week.`,
    levelsSwapped: (day) => `**${day}**: a row has its versions swapped.`,
    twice: (day, level, name) => `**${day}** ${level}: **${name}** appears twice.`,
    emptyLevel: (day, level) => `**${day}**: the ${level} version has no exercises.`,
    tooShort: (day, level, min, budget) => `**${day}** ${level}: only about **${min} min** of the ${budget} planned.`,
    tooLong: (day, level, min, budget) => `**${day}** ${level}: about **${min} min**, over the ${budget} planned.`,
    notNested: (day, a, b, c) => `**${day}**: a longer version is shorter than a shorter one (${a}/${b}/${c} min).`,
    importEmptyDay: 'A day of the program was left with no exercises.',
    planEmptyOption: 'A meal of the plan was left with no foods.',
  },
  avgDayOff: (kcal, target) => `On average a day comes to **${kcal} kcal** against a target of ${target}.`,
  levels: { 1: 'short', 2: 'medium', 3: 'long' },
  overBudget: (day, level, minutes, budget) => `**${day}** ${level}: about **${minutes} minutes**, a little over the ${budget} planned.`,
  adjustmentNote: (date, kcal) => `Coach review of ${date}: ${sign(kcal)} kcal`,
  slots: { colazione: 'breakfast', spuntino: 'morning snack', pranzo: 'lunch', merenda: 'afternoon snack', cena: 'dinner' },
  review: {
    lowAdherence: 'Target not followed closely enough, or too few days logged: stick to the current target before changing it.',
    offPace: (change, expected, step) => `Weight ${sign(change)} kg/week against ${sign(expected)} expected, with good adherence: target ${sign(step)} kcal.`,
    onPace: 'Weight trend in line with the goal: the target stays the same.',
    needWeights: 'Weigh-ins in both of the last two weeks are needed to judge the weight trend.',
    lowProtein: (avg, target) => `Average protein ${avg} g against a target of ${target} g.`,
    estimated: (n) => `${n} ${n === 1 ? 'meal' : 'meals'} estimated by the AI (restaurant or similar): their kcal are approximate.`,
    skippedShort: (which, kcal, target) =>
      `Skipped meals (${which}): on those days ${kcal} kcal against a target of ${target}, the kcal are not made up: make the remaining meals bigger, protein first.`,
    skippedOk: (which) => `Skipped meals (${which}), but those days' kcal were made up: that's fine.`,
    sessions: (done, planned) => `${done} of ${planned} planned sessions done.`,
    highRpe: (rpe) => `High average effort (RPE ${rpe}): consider a deload.`,
    running: (km, prev) => `Running: ${km} km against ${prev} the week before (over +10%).`,
  },
  errors: {
    timeout: (s) => `The AI service did not answer within ${s} s`,
    status: (status, hint) => `The AI service answered with an error (${status})${hint ? `: ${hint}` : ''}`,
    noJson: 'No JSON in the model’s reply',
    badJson: 'Invalid JSON in the model’s reply',
    incompleteJson: 'Incomplete JSON in the model’s reply',
    noProfile: 'Profile or weight missing',
    noDraft: 'The model did not produce a valid proposal',
    late: 'The AI service did not answer in time',
    badEstimate: 'Invalid estimate from the model: try again',
    generic: 'Something went wrong: try again',
    noProgramInImages: 'I could not find a readable training program in the photos: try a sharper, straight photo with the whole page.',
    noPlanInImages: 'I could not find a readable meal plan in the photos: try a sharper, straight photo with the whole page.',
  },
}

const TEXTS: Record<Locale, typeof it> = { it, en }

/** The coach's own texts in the request's language. */
export const coachText = () => TEXTS[locale()]

// A draft that never came back, marked failed by expireStale() for every user at once: stored as this
// code and worded by the app in the user's language.
export const EXPIRED = 'expired'

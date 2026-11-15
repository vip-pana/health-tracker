import type { Locale } from '../../shared/i18n'
import type { MealSlot } from '../../shared/nutrition'
import type { Level } from '../../shared/training'
import { locale } from '../i18n'

/*
  What the coach writes itself (not the model) and the user reads: chat messages, warnings, review
  notes, errors. Picked with locale() when they are created, so a row keeps the language of whoever
  made it. The prompts stay in English; replyLanguage() tells the model which language to answer in.
*/

export const replyLanguage = () => (locale() === 'en' ? 'English' : 'Italian')

const sign = (n: number) => `${n > 0 ? '+' : ''}${n}`

const it = {
  kinds: { piano_alimentare: 'Piano alimentare', scheda: 'Scheda di allenamento' },
  actions: { revisione: 'Revisione settimanale', piano_alimentare: 'Nuovo piano alimentare', scheda: 'Nuova scheda di allenamento' },
  started: (kind: string) => `Ho avviato la bozza: ${kind}.`,
  suggestion: (kind: string, request: string) => `Proposta: ${kind} (${request}).`,
  // A change for one workout only, offered by the coach during the session ("Panca piana → Piegamenti").
  swaps: (list: string) => `Cambi proposti per oggi: ${list}.`,
  reviewMessage: (notes: string) => `I numeri della settimana: ${notes}`,
  unresolved: (problem: string) => `Non risolto: ${problem}`,
  avgDayOff: (kcal: number, target: number) => `In media una giornata vale ${kcal} kcal contro ${target} di target.`,
  // Version names inside a sentence ("medio").
  levels: { 1: 'corto', 2: 'medio', 3: 'lungo' } as Record<Level, string>,
  overBudget: (day: string, level: string, minutes: number, budget: number) => `"${day}" ${level}: circa ${minutes} minuti, poco sopra i ${budget} previsti.`,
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
  },
}

const en: typeof it = {
  kinds: { piano_alimentare: 'Meal plan', scheda: 'Training program' },
  actions: { revisione: 'Weekly review', piano_alimentare: 'New meal plan', scheda: 'New training program' },
  started: (kind) => `Draft started: ${kind}.`,
  suggestion: (kind, request) => `Suggestion: ${kind} (${request}).`,
  swaps: (list) => `Changes offered for today: ${list}.`,
  reviewMessage: (notes) => `This week's numbers: ${notes}`,
  unresolved: (problem) => `Unresolved: ${problem}`,
  avgDayOff: (kcal, target) => `On average a day comes to ${kcal} kcal against a target of ${target}.`,
  levels: { 1: 'short', 2: 'medium', 3: 'long' },
  overBudget: (day, level, minutes, budget) => `"${day}" ${level}: about ${minutes} minutes, a little over the ${budget} planned.`,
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
  },
}

const TEXTS: Record<Locale, typeof it> = { it, en }

/** The coach's own texts in the request's language. */
export const coachText = () => TEXTS[locale()]

// A draft that never came back, marked failed by expireStale() for every user at once: stored as this
// code and worded by the app in the user's language.
export const EXPIRED = 'expired'

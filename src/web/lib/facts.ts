import { t } from '@/web/lib/i18n'

// "Lo sapevi?": short, well-established facts shown while the coach is working. Written by hand
// (no AI call, no cost); keep them prudent and verifiable, no miracle claims. The texts are in
// t.coach.facts, by topic.

export type FactTopic = 'cibo' | 'allenamento'

// A shuffled order of the facts for the given topics, different on every wait.
export function factDeck(topics: readonly FactTopic[]) {
  const deck = topics.flatMap((topic) => Object.values(t.coach.facts[topic]))
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j]!, deck[i]!]
  }
  return deck
}

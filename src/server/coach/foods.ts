// Everyday supermarket foods the coach builds meal plans from, independent of the user's catalog.
// Values per 100 g (or ml) of the food as weighed when cooking: pasta, rice and grains raw/dry,
// legumes cooked (or canned, drained), meat and fish raw. Approximate averages from public food
// composition tables (CREA, USDA); the model picks ids, it never supplies nutrition values.
// On approval, the foods a plan uses become products (see applyNutrition).

export type Food = {
  id: string
  name: string
  unit: 'g' | 'ml'
  kcal: number
  protein: number
  carbs: number
  fat: number
  // Counted in pieces in the kitchen (an egg, a slice, a pot): label and weight of one.
  piece?: { label: string; size: number }
  // Fresh produce: months (1-12) when it is in season in Italy. Absent = all year (staples, imports, frozen).
  months?: number[]
  aisle: Aisle
}

// Month ranges, wrapping over the new year: m(10, 3) = October → March.
const m = (from: number, to: number) => Array.from({ length: ((to - from + 12) % 12) + 1 }, (_, i) => ((from - 1 + i) % 12) + 1)

const f = (id: string, name: string, kcal: number, protein: number, carbs: number, fat: number, extra: Partial<Food> = {}): Omit<Food, 'aisle'> => ({
  id,
  name,
  unit: 'g',
  kcal,
  protein,
  carbs,
  fat,
  ...extra,
})

// Supermarket aisles, in walking order: the shopping list groups by them.
export const AISLES = [
  'Frutta',
  'Verdura',
  'Pane, pasta e cereali',
  'Legumi e tofu',
  'Carne e pesce',
  'Latticini e uova',
  'Olio, frutta secca e semi',
  'Altro',
] as const
export type Aisle = (typeof AISLES)[number]
const aisle = (name: Aisle, foods: Omit<Food, 'aisle'>[]): Food[] => foods.map((x) => ({ ...x, aisle: name }))

export const FOODS: Food[] = [
  // Grains, bread, potatoes (dry/raw)
  ...aisle('Pane, pasta e cereali', [
    f('pasta', 'Pasta di semola', 353, 12.5, 72, 1.5),
    f('pasta-integrale', 'Pasta integrale', 340, 13, 64, 2.5),
    f('riso', 'Riso', 332, 6.7, 80, 0.4),
    f('riso-basmati', 'Riso basmati', 350, 8, 78, 0.6),
    f('riso-integrale', 'Riso integrale', 337, 7.5, 72, 2.5),
    f('farro', 'Farro', 335, 15, 67, 2.5),
    f('orzo', 'Orzo perlato', 320, 9.4, 70, 1.5),
    f('quinoa', 'Quinoa', 368, 14, 64, 6),
    f('couscous', 'Couscous', 356, 12.8, 72, 1.9),
    f('gnocchi', 'Gnocchi di patate', 150, 4, 33, 0.3),
    f('polenta', 'Farina di mais (polenta)', 360, 8.7, 79, 2.7),
    f('pane', 'Pane comune', 270, 8.5, 55, 1.5, { piece: { label: 'fetta', size: 40 } }),
    f('pane-integrale', 'Pane integrale', 240, 9, 45, 2.5, { piece: { label: 'fetta', size: 40 } }),
    f('piadina', 'Piadina', 310, 8, 50, 9, { piece: { label: 'piadina', size: 100 } }),
    f('wrap', 'Tortilla wrap', 300, 8, 50, 7, { piece: { label: 'wrap', size: 60 } }),
    f('gallette', 'Gallette di riso', 380, 8, 80, 2.8, { piece: { label: 'galletta', size: 8 } }),
    f('fette-biscottate', 'Fette biscottate', 410, 11, 73, 6, { piece: { label: 'fetta', size: 10 } }),
    f('avena', 'Fiocchi d’avena', 370, 13, 58, 7),
    f('muesli', 'Muesli senza zucchero', 360, 10, 62, 6),
    f('patate', 'Patate', 77, 2, 17, 0.1),
    f('patate-dolci', 'Patate dolci', 86, 1.6, 20, 0.1, { months: m(9, 3) }),
    f('pizza', 'Pizza margherita', 250, 10, 32, 9),
  ]),
  // Legumes (cooked or canned, drained), soy
  ...aisle('Legumi e tofu', [
    f('ceci', 'Ceci (cotti o in scatola)', 130, 7, 17, 2.5),
    f('lenticchie', 'Lenticchie (cotte)', 116, 9, 20, 0.4),
    f('fagioli', 'Fagioli (cotti o in scatola)', 100, 7, 15, 0.5),
    f('piselli', 'Piselli', 76, 5.5, 12, 0.4),
    f('edamame', 'Edamame', 120, 11, 9, 5),
    f('tofu', 'Tofu', 145, 15, 3, 8.5),
    f('hummus', 'Hummus', 250, 7, 14, 18),
  ]),
  // Meat and fish (raw)
  ...aisle('Carne e pesce', [
    f('pollo', 'Petto di pollo', 100, 23, 0, 1),
    f('tacchino', 'Fesa di tacchino', 107, 24, 0, 1.2),
    f('manzo', 'Manzo magro', 140, 21, 0, 6),
    f('macinato', 'Macinato di manzo magro', 150, 20, 0, 8),
    f('maiale', 'Lonza di maiale', 146, 21, 0, 7),
    f('salmone', 'Salmone', 185, 20, 0, 12),
    f('merluzzo', 'Merluzzo', 82, 17, 0, 0.7),
    f('orata', 'Orata', 120, 20, 0, 4),
    f('gamberi', 'Gamberi', 85, 18, 0, 1),
    f('tonno-naturale', 'Tonno al naturale', 103, 24, 0, 1),
    f('tonno-olio', 'Tonno sott’olio sgocciolato', 190, 25, 0, 10),
    f('salmone-affumicato', 'Salmone affumicato', 147, 25, 0, 4.5),
    f('prosciutto-crudo', 'Prosciutto crudo', 230, 26, 0, 14),
    f('prosciutto-cotto', 'Prosciutto cotto', 140, 19, 1, 6.5),
    f('bresaola', 'Bresaola', 151, 32, 0.5, 2),
  ]),
  // Dairy
  ...aisle('Latticini e uova', [
    f('uova', 'Uova', 128, 12.4, 0.7, 8.7, { piece: { label: 'uovo', size: 55 } }),
    f('albume', 'Albume', 45, 11, 0.7, 0.2),
    f('latte', 'Latte parzialmente scremato', 46, 3.3, 5, 1.6, { unit: 'ml' }),
    f('latte-vegetale', 'Bevanda di soia', 40, 3.3, 2.5, 1.8, { unit: 'ml' }),
    f('yogurt-greco', 'Yogurt greco 0%', 57, 10, 4, 0, { piece: { label: 'vasetto', size: 170 } }),
    f('yogurt-bianco', 'Yogurt bianco', 61, 3.5, 4.7, 3.3, { piece: { label: 'vasetto', size: 125 } }),
    f('skyr', 'Skyr', 63, 11, 4, 0.2, { piece: { label: 'vasetto', size: 150 } }),
    f('mozzarella', 'Mozzarella', 250, 18.7, 0.7, 19.5, { piece: { label: 'mozzarella', size: 125 } }),
    f('mozzarella-light', 'Mozzarella light', 165, 20, 1.5, 9, { piece: { label: 'mozzarella', size: 125 } }),
    f('ricotta', 'Ricotta', 146, 8.8, 3.5, 10.9),
    f('fiocchi-latte', 'Fiocchi di latte', 100, 12, 3, 4.5),
    f('parmigiano', 'Parmigiano Reggiano', 392, 33, 0, 28),
    f('feta', 'Feta', 264, 14, 4, 21),
  ]),
  // Fats, nuts, seeds
  ...aisle('Olio, frutta secca e semi', [
    f('olio', 'Olio extravergine d’oliva', 899, 0, 0, 99.9, { piece: { label: 'cucchiaio', size: 10 } }),
    f('burro-arachidi', 'Burro di arachidi', 590, 25, 20, 50, { piece: { label: 'cucchiaio', size: 15 } }),
    f('mandorle', 'Mandorle', 590, 22, 9, 52),
    f('noci', 'Noci', 654, 15, 7, 65),
    f('semi-chia', 'Semi di chia', 490, 17, 8, 31),
    f('avocado', 'Avocado', 160, 2, 2, 15),
  ]),
  // Fruit
  ...aisle('Frutta', [
    f('mela', 'Mela', 52, 0.3, 14, 0.2, { piece: { label: 'mela', size: 180 }, months: m(8, 4) }),
    f('banana', 'Banana', 89, 1.1, 23, 0.3, { piece: { label: 'banana', size: 120 } }),
    f('arancia', 'Arancia', 47, 0.9, 12, 0.1, { piece: { label: 'arancia', size: 180 }, months: m(11, 4) }),
    f('pera', 'Pera', 57, 0.4, 15, 0.1, { piece: { label: 'pera', size: 170 }, months: m(8, 3) }),
    f('kiwi', 'Kiwi', 61, 1.1, 15, 0.5, { piece: { label: 'kiwi', size: 75 }, months: m(11, 4) }),
    f('fragole', 'Fragole', 32, 0.7, 7.7, 0.3, { months: m(4, 6) }),
    f('frutti-bosco', 'Frutti di bosco (anche surgelati)', 50, 1, 10, 0.3),
    f('uva', 'Uva', 69, 0.7, 18, 0.2, { months: m(8, 10) }),
    f('ananas', 'Ananas', 50, 0.5, 13, 0.1),
    f('mandarini', 'Mandarini', 53, 0.8, 13, 0.3, { piece: { label: 'mandarino', size: 70 }, months: m(11, 2) }),
    f('cachi', 'Cachi', 70, 0.6, 18.6, 0.2, { piece: { label: 'caco', size: 200 }, months: m(10, 12) }),
    f('pesche', 'Pesche', 39, 0.9, 10, 0.3, { piece: { label: 'pesca', size: 150 }, months: m(6, 9) }),
    f('albicocche', 'Albicocche', 48, 1.4, 11, 0.4, { piece: { label: 'albicocca', size: 40 }, months: m(5, 7) }),
    f('ciliegie', 'Ciliegie', 63, 1, 16, 0.2, { months: m(5, 7) }),
    f('anguria', 'Anguria', 30, 0.6, 7.6, 0.2, { months: m(6, 8) }),
    f('melone', 'Melone', 34, 0.8, 8.2, 0.2, { months: m(6, 9) }),
  ]),
  // Vegetables
  ...aisle('Verdura', [
    f('zucchine', 'Zucchine', 17, 1.2, 3.1, 0.3, { months: m(5, 9) }),
    f('pomodori', 'Pomodori', 18, 0.9, 3.9, 0.2, { months: m(6, 9) }),
    f('passata', 'Passata di pomodoro', 32, 1.4, 6, 0.2),
    f('insalata', 'Insalata mista', 15, 1.4, 2.9, 0.2),
    f('rucola', 'Rucola', 25, 2.6, 3.7, 0.7, { months: m(3, 11) }),
    f('spinaci', 'Spinaci', 23, 2.9, 3.6, 0.4, { months: m(10, 5) }),
    f('broccoli', 'Broccoli', 34, 2.8, 7, 0.4, { months: m(10, 3) }),
    f('cavolfiore', 'Cavolfiore', 25, 1.9, 5, 0.3, { months: m(10, 4) }),
    f('carote', 'Carote', 41, 0.9, 10, 0.2),
    f('peperoni', 'Peperoni', 26, 1, 6, 0.3, { months: m(6, 9) }),
    f('melanzane', 'Melanzane', 25, 1, 6, 0.2, { months: m(6, 9) }),
    f('funghi', 'Funghi champignon', 22, 3.1, 3.3, 0.3),
    f('fagiolini', 'Fagiolini', 31, 1.8, 7, 0.2, { months: m(6, 9) }),
    f('asparagi', 'Asparagi', 20, 2.2, 3.9, 0.1, { months: m(4, 6) }),
    f('cetrioli', 'Cetrioli', 15, 0.7, 3.6, 0.1, { months: m(6, 9) }),
    f('cipolla', 'Cipolla', 40, 1.1, 9, 0.1),
    f('zucca', 'Zucca', 26, 1, 6.5, 0.1, { months: m(9, 1) }),
    f('cavolo-nero', 'Cavolo nero', 35, 3, 5, 0.6, { months: m(10, 3) }),
    f('verza', 'Verza', 25, 2.1, 5, 0.1, { months: m(10, 3) }),
    f('finocchi', 'Finocchi', 20, 1.2, 3.5, 0.2, { months: m(10, 4) }),
    f('carciofi', 'Carciofi', 47, 3.3, 10.5, 0.2, { months: m(11, 4) }),
    f('radicchio', 'Radicchio', 23, 1.4, 4.5, 0.3, { months: m(10, 3) }),
    f('porri', 'Porri', 40, 1.5, 8, 0.3, { months: m(10, 3) }),
    f('minestrone', 'Minestrone di verdure (surgelato)', 35, 2, 6, 0.3),
  ]),
  // Extras
  ...aisle('Altro', [
    f('miele', 'Miele', 304, 0.3, 82, 0, { piece: { label: 'cucchiaino', size: 10 } }),
    f('marmellata', 'Marmellata', 260, 0.5, 64, 0.1, { piece: { label: 'cucchiaino', size: 10 } }),
    f('cioccolato-fondente', 'Cioccolato fondente 70%', 598, 7.8, 46, 43),
    f('proteine-whey', 'Proteine in polvere (whey)', 375, 78, 6, 5, { piece: { label: 'misurino', size: 30 } }),
  ]),
]

export const FOOD_BY_ID = new Map(FOODS.map((x) => [x.id, x]))

// Versions of the same product: a plan picks one of each group, so the shopping list has one rice,
// one pasta, one yogurt instead of three of each.
export const SAME_KIND: string[][] = [
  ['pasta', 'pasta-integrale'],
  ['riso', 'riso-basmati', 'riso-integrale'],
  ['pane', 'pane-integrale'],
  ['piadina', 'wrap'],
  ['tonno-naturale', 'tonno-olio'],
  ['prosciutto-crudo', 'prosciutto-cotto'],
  ['manzo', 'macinato'],
  ['latte', 'latte-vegetale'],
  ['yogurt-greco', 'yogurt-bianco', 'skyr'],
  ['mozzarella', 'mozzarella-light'],
  ['uova', 'albume'],
]
export const FOOD_BY_NAME = new Map(FOODS.map((x) => [x.name, x]))

// Shopping lines grouped by aisle, in walking order (unknown aisles last).
export function byAisle<L extends { aisle: string }>(lines: L[]) {
  const names = [...new Set<string>([...AISLES, ...lines.map((l) => l.aisle)])]
  return names.map((name) => ({ name, lines: lines.filter((l) => l.aisle === name) })).filter((a) => a.lines.length)
}

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
export const monthName = (month: number) => MONTHS[month - 1]!
export const seasonOf = (month: number) => (month === 12 || month <= 2 ? 'inverno' : month <= 5 ? 'primavera' : month <= 8 ? 'estate' : 'autunno')
export const currentMonth = () => new Date().getMonth() + 1
export const inSeason = (food: Food, month: number) => !food.months || food.months.includes(month)

// For the prompt: one compact line per food in season this month (id | name | per 100: kcal P C F | piece).
export const foodsForCoach = (month = currentMonth()) =>
  FOODS.filter((x) => inSeason(x, month))
    .map(
      (x) =>
        `${x.id} | ${x.name} | ${x.kcal} kcal P${x.protein} C${x.carbs} F${x.fat} per 100${x.unit}${x.piece ? ` | 1 ${x.piece.label} = ${x.piece.size}${x.unit}` : ''}`,
    )
    .join('\n')

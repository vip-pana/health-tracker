/*
  How to do each catalog exercise well: the key cue, the steps and the mistakes to avoid.
  Reference data like the exercise names (Italian only until SPEC §10 phase 5), keyed by the catalog name;
  exercises the person made themselves have none.
*/
export type ExerciseTips = {
  // The one thing to keep in mind during the set.
  cue: string
  // Execution, step by step.
  how: string[]
  // What not to do, each with why.
  mistakes: string[]
}

export const EXERCISE_TIPS: Record<string, ExerciseTips> = {
  'Squat con bilanciere': {
    cue: 'Petto alto e ginocchia che seguono le punte dei piedi.',
    how: [
      'Bilanciere sui trapezi, mani appena più larghe delle spalle, scapole strette.',
      'Piedi alla larghezza delle spalle, punte leggermente in fuori.',
      'Scendi spingendo indietro le anche e piegando le ginocchia insieme, fino a cosce almeno parallele.',
      'Risali spingendo con tutto il piede, busto e anche che salgono insieme.',
    ],
    mistakes: [
      'Ginocchia che cadono verso l’interno: carico sulle ginocchia invece che su glutei e cosce.',
      'Talloni che si alzano: il peso va sulle punte e perdi equilibrio.',
      'Schiena che si arrotonda in basso: fermati prima, dove riesci a tenerla dritta.',
    ],
  },
  'Panca piana con bilanciere': {
    cue: 'Scapole strette e basse, piedi piantati a terra.',
    how: [
      'Sdraiato con gli occhi sotto il bilanciere, glutei e scapole appoggiati alla panca.',
      'Presa poco più larga delle spalle, polsi dritti sopra i gomiti.',
      'Scendi in 2–3 secondi fino a sfiorare il petto, all’altezza dei capezzoli.',
      'Spingi su e leggermente indietro, verso la posizione di partenza.',
    ],
    mistakes: [
      'Gomiti aperti a 90°: stressi le spalle. Tienili a 45–70° dal busto.',
      'Far rimbalzare il bilanciere sul petto: perdi il controllo e il lavoro del petto.',
      'Sollevare i glutei dalla panca per spingere di più.',
    ],
  },
  'Military press': {
    cue: 'Glutei e addome contratti: il busto non si inarca.',
    how: [
      'In piedi, bilanciere appoggiato sulle clavicole, presa alla larghezza delle spalle.',
      'Stringi glutei e addome, gomiti appena davanti al bilanciere.',
      'Spingi il bilanciere in verticale, spostando la testa indietro per farlo passare.',
      'In cima la testa torna sotto il bilanciere, braccia tese. Scendi controllando.',
    ],
    mistakes: [
      'Inarcare la schiena per spingere: carico sulla zona lombare.',
      'Spingere il bilanciere in avanti invece che in verticale.',
      'Usare le gambe per dare slancio: diventa un altro esercizio.',
    ],
  },
  Plank: {
    cue: 'Una linea dritta dalla testa ai talloni.',
    how: [
      'Avambracci a terra, gomiti sotto le spalle.',
      'Gambe tese, appoggio sulle punte dei piedi.',
      'Stringi glutei e addome, come se dovessi ricevere un pugno sulla pancia.',
      'Respira in modo regolare e tieni la posizione.',
    ],
    mistakes: ['Anche che cedono verso il basso: carico sulla schiena.', 'Sedere troppo alto: l’addome lavora poco.', 'Trattenere il respiro.'],
  },
  'Stacco rumeno': {
    cue: 'Le anche vanno indietro, non giù.',
    how: [
      'In piedi, bilanciere davanti alle cosce, presa alla larghezza delle spalle.',
      'Ginocchia leggermente piegate e ferme per tutta la ripetizione.',
      'Spingi le anche indietro e fai scendere il bilanciere lungo le cosce, schiena dritta.',
      'Scendi finché senti tirare i femorali, di solito sotto le ginocchia, poi risali spingendo le anche avanti.',
    ],
    mistakes: [
      'Schiena che si arrotonda per scendere di più.',
      'Bilanciere che si allontana dalle gambe: il peso tira sulla schiena.',
      'Piegare troppo le ginocchia: diventa uno stacco normale.',
    ],
  },
  'Rematore con bilanciere': {
    cue: 'Tira con i gomiti verso i fianchi.',
    how: [
      'Busto inclinato in avanti a circa 45°, schiena dritta, ginocchia leggermente piegate.',
      'Presa poco più larga delle spalle, braccia tese verso il basso.',
      'Tira il bilanciere verso la parte bassa del petto, stringendo le scapole.',
      'Scendi controllando fino a braccia tese.',
    ],
    mistakes: ['Alzare il busto a ogni ripetizione per aiutarsi.', 'Schiena arrotondata.', 'Tirare solo con le braccia, senza stringere le scapole.'],
  },
  'Lat machine': {
    cue: 'Petto verso la sbarra, scapole giù.',
    how: [
      'Seduto con le cosce bloccate sotto i rulli, presa più larga delle spalle.',
      'Busto appena inclinato indietro, petto in fuori.',
      'Porta la sbarra al petto alto abbassando le scapole e i gomiti.',
      'Risali controllando fino a braccia tese.',
    ],
    mistakes: [
      'Portare la sbarra dietro la nuca: stress per le spalle.',
      'Dondolare il busto per tirare giù il peso.',
      'Fermarsi a metà: le braccia devono tornare tese.',
    ],
  },
  'Curl con manubri': {
    cue: 'Gomiti fermi ai fianchi.',
    how: [
      'In piedi, manubri lungo i fianchi, palmi in avanti.',
      'Piega i gomiti e porta i manubri verso le spalle.',
      'Stringi i bicipiti in cima per un istante.',
      'Scendi in 2–3 secondi fino a braccia tese.',
    ],
    mistakes: ['Dondolare il busto per dare slancio.', 'Gomiti che vanno avanti mentre sali: lavorano le spalle.', 'Scendere a metà: il bicipite lavora meno.'],
  },
  'Hip thrust': {
    cue: 'Spingi con i talloni e stringi i glutei in cima.',
    how: [
      'Parte alta della schiena appoggiata alla panca, bilanciere sulle anche (con un cuscinetto).',
      'Piedi a terra alla larghezza delle anche, tibie verticali in cima.',
      'Spingi con i talloni e solleva le anche fino ad allineare spalle, anche e ginocchia.',
      'Tieni un istante stringendo i glutei, poi scendi controllando.',
    ],
    mistakes: [
      'Inarcare la schiena in cima invece di estendere le anche.',
      'Piedi troppo lontani: lavorano i femorali più dei glutei.',
      'Mento in alto: guarda avanti, la testa segue il busto.',
    ],
  },
  'Stacco da terra': {
    cue: 'Bilanciere vicino alle gambe, schiena dritta dall’inizio alla fine.',
    how: [
      'Piedi alla larghezza delle anche, bilanciere sopra la metà del piede.',
      'Afferra il bilanciere appena fuori dalle gambe, anche più alte delle ginocchia, schiena dritta.',
      'Spingi il pavimento con le gambe e porta il bilanciere su lungo tibie e cosce.',
      'In cima anche e ginocchia tese insieme; scendi rifacendo lo stesso percorso.',
    ],
    mistakes: [
      'Schiena che si arrotonda per staccare il peso: carico sui dischi della colonna.',
      'Bilanciere lontano dalle gambe: il peso tira sulla schiena.',
      'Inarcarsi all’indietro in cima: basta stare dritti.',
    ],
  },
  'Goblet squat': {
    cue: 'Manubrio stretto al petto, gomiti tra le ginocchia.',
    how: [
      'Tieni un manubrio o un kettlebell in verticale contro il petto.',
      'Piedi poco più larghi delle spalle, punte leggermente in fuori.',
      'Scendi tra le gambe tenendo il busto dritto, finché i gomiti sfiorano le ginocchia.',
      'Risali spingendo con tutto il piede.',
    ],
    mistakes: ['Peso che si allontana dal petto: il busto cade in avanti.', 'Ginocchia che cadono verso l’interno.', 'Talloni che si alzano in fondo.'],
  },
  'Affondi con manubri': {
    cue: 'Busto dritto e passo lungo abbastanza.',
    how: [
      'In piedi con un manubrio per mano lungo i fianchi.',
      'Fai un passo avanti e scendi finché entrambe le ginocchia sono piegate a circa 90°.',
      'Il ginocchio dietro arriva vicino a terra senza toccarla.',
      'Spingi con il piede davanti per tornare in piedi, poi cambia gamba.',
    ],
    mistakes: [
      'Passo troppo corto: il ginocchio davanti va molto oltre la punta del piede.',
      'Ginocchio davanti che cade verso l’interno.',
      'Busto che si piega in avanti.',
    ],
  },
  'Stacco rumeno con manubri': {
    cue: 'Le anche vanno indietro, i manubri restano vicini alle gambe.',
    how: [
      'In piedi, manubri davanti alle cosce, ginocchia leggermente piegate.',
      'Spingi le anche indietro e fai scorrere i manubri lungo le gambe.',
      'Scendi finché senti tirare i femorali, schiena sempre dritta.',
      'Risali spingendo le anche avanti e stringendo i glutei.',
    ],
    mistakes: ['Schiena arrotondata per scendere di più.', 'Manubri che si allontanano dalle gambe.', 'Piegare troppo le ginocchia.'],
  },
  'Panca con manubri': {
    cue: 'Scapole strette, manubri che scendono ai lati del petto.',
    how: [
      'Sdraiato sulla panca, piedi a terra, manubri sopra il petto.',
      'Scendi in 2–3 secondi con i gomiti a 45–70° dal busto.',
      'Fermati quando i manubri arrivano ai lati del petto.',
      'Spingi su avvicinando i manubri, senza farli sbattere.',
    ],
    mistakes: ['Gomiti aperti a 90°: stress per le spalle.', 'Scendere a metà: il petto lavora meno.', 'Polsi piegati all’indietro sotto il peso.'],
  },
  'Panca inclinata con manubri': {
    cue: 'Gomiti a 45° dal busto, non aperti.',
    how: [
      'Schienale inclinato, glutei e scapole appoggiati, piedi a terra.',
      'Manubri sopra le spalle, gomiti a 45–60° dal busto.',
      'Scendi in 2–3 secondi fino ai lati del petto alto, avambracci verticali.',
      'Spingi su e leggermente verso l’interno.',
    ],
    mistakes: ['Gomiti troppo aperti: carico sulla spalla invece che sul petto.', 'Perdere le scapole strette in cima.', 'Rimbalzare in basso.'],
  },
  'Lento avanti con manubri': {
    cue: 'Addome contratto, i manubri salgono in verticale.',
    how: [
      'Seduto o in piedi, manubri all’altezza delle spalle, palmi in avanti.',
      'Stringi addome e glutei, schiena dritta.',
      'Spingi i manubri sopra la testa fino a braccia quasi tese.',
      'Scendi controllando fino all’altezza delle orecchie.',
    ],
    mistakes: ['Inarcare la schiena per spingere.', 'Manubri che vanno in avanti invece che in alto.', 'Scendere troppo poco: la spalla lavora a metà.'],
  },
  'Rematore con manubrio': {
    cue: 'Tira il gomito verso il fianco, non verso l’alto.',
    how: [
      'Una mano e un ginocchio sulla panca, schiena dritta e parallela a terra.',
      'Manubrio a braccio teso sotto la spalla.',
      'Tira il manubrio verso il fianco, stringendo la scapola.',
      'Scendi controllando fino a braccio teso.',
    ],
    mistakes: ['Ruotare il busto per sollevare il peso.', 'Tirare con il bicipite invece che con la schiena.', 'Schiena che si arrotonda.'],
  },
  'Alzate laterali': {
    cue: 'Sali con i gomiti, fino all’altezza delle spalle.',
    how: [
      'In piedi, manubri lungo i fianchi, gomiti appena piegati.',
      'Solleva le braccia di lato guidando con i gomiti.',
      'Fermati quando le braccia sono parallele a terra.',
      'Scendi lentamente, in 2–3 secondi.',
    ],
    mistakes: ['Dare slancio con il busto.', 'Salire oltre le spalle: lavorano i trapezi più delle spalle.', 'Peso troppo alto: si perde il controllo.'],
  },
  'French press': {
    cue: 'Gomiti fermi, si muovono solo gli avambracci.',
    how: [
      'Sdraiato sulla panca, manubri sopra il petto a braccia tese.',
      'Piega solo i gomiti e porta i manubri ai lati della testa.',
      'Gomiti che puntano verso il soffitto per tutta la ripetizione.',
      'Torna su stendendo le braccia.',
    ],
    mistakes: ['Gomiti che si aprono verso l’esterno.', 'Muovere le spalle: lavorano meno i tricipiti.', 'Scendere di colpo verso la testa.'],
  },
  'Kettlebell swing': {
    cue: 'È una spinta di anche, non un’alzata con le braccia.',
    how: [
      'Piedi poco più larghi delle spalle, kettlebell davanti a te.',
      'Spingi le anche indietro e porta il kettlebell tra le gambe, schiena dritta.',
      'Spingi le anche avanti con forza: il kettlebell sale fino all’altezza del petto.',
      'Lascialo ricadere e accompagnalo tra le gambe per la ripetizione dopo.',
    ],
    mistakes: ['Sollevare il peso con le braccia o le spalle.', 'Piegare le ginocchia come in uno squat.', 'Schiena arrotondata quando il peso scende.'],
  },
  'Pulley basso': {
    cue: 'Petto in fuori, tira verso l’ombelico.',
    how: [
      'Seduto con i piedi sulla pedana, ginocchia leggermente piegate.',
      'Busto dritto, braccia tese verso la maniglia.',
      'Tira la maniglia verso l’ombelico stringendo le scapole.',
      'Torna avanti allungando le braccia, senza piegare la schiena.',
    ],
    mistakes: ['Dondolare il busto avanti e indietro.', 'Schiena che si arrotonda in avanti.', 'Spalle che salgono verso le orecchie.'],
  },
  'Leg press': {
    cue: 'Ginocchia nella direzione dei piedi, schiena incollata allo schienale.',
    how: [
      'Piedi sulla pedana alla larghezza delle spalle.',
      'Sblocca la pedana e scendi piegando le ginocchia verso il petto.',
      'Fermati prima che il bacino si stacchi dallo schienale.',
      'Spingi con tutto il piede fino a gambe quasi tese.',
    ],
    mistakes: ['Bloccare le ginocchia a gambe tese in cima.', 'Bacino che si solleva in basso: carico sulla schiena.', 'Ginocchia che cadono verso l’interno.'],
  },
  'Leg curl': {
    cue: 'Movimento lento, soprattutto quando torni.',
    how: [
      'Regola la macchina con il rullo sopra le caviglie.',
      'Anche ferme sul sedile o sulla panca.',
      'Piega le ginocchia portando il rullo verso i glutei.',
      'Torna in 2–3 secondi fino a gambe quasi tese.',
    ],
    mistakes: ['Sollevare le anche per aiutarsi.', 'Lasciar cadere il peso al ritorno.', 'Fare solo metà movimento.'],
  },
  'Leg extension': {
    cue: 'Stringi le cosce in cima per un istante.',
    how: [
      'Schiena appoggiata, ginocchia allineate al perno della macchina.',
      'Rullo sopra le caviglie.',
      'Stendi le gambe fino in fondo, tieni un istante.',
      'Scendi controllando in 2–3 secondi.',
    ],
    mistakes: ['Dare slancio: il peso sale da solo.', 'Staccare i glutei dal sedile.', 'Peso troppo alto: le ginocchia soffrono.'],
  },
  'Croci ai cavi': {
    cue: 'Braccia leggermente piegate e ferme, come ad abbracciare un albero.',
    how: [
      'In piedi al centro dei cavi, un passo avanti, busto appena inclinato.',
      'Maniglie in mano, gomiti leggermente piegati.',
      'Porta le mani davanti al petto con un arco ampio.',
      'Torna indietro lentamente finché senti allungare il petto.',
    ],
    mistakes: ['Piegare e stendere i gomiti: diventa una spinta.', 'Andare troppo indietro: stress per le spalle.', 'Usare il busto per tirare.'],
  },
  'Pushdown ai cavi': {
    cue: 'Gomiti incollati ai fianchi.',
    how: [
      'In piedi davanti al cavo alto, presa sulla barra o sulla corda.',
      'Gomiti piegati ai fianchi, busto appena inclinato.',
      'Spingi verso il basso fino a braccia tese.',
      'Torna su controllando, senza muovere i gomiti.',
    ],
    mistakes: ['Gomiti che si alzano e vanno avanti.', 'Usare il peso del corpo per spingere.', 'Tornare su di colpo.'],
  },
  'Face pull': {
    cue: 'Tira la corda verso la fronte, gomiti alti.',
    how: [
      'Cavo all’altezza della testa, corda con i pollici verso di te.',
      'Fai un passo indietro, braccia tese.',
      'Tira la corda verso la fronte aprendo le mani ai lati del viso.',
      'Stringi le scapole un istante, poi torna controllando.',
    ],
    mistakes: [
      'Gomiti bassi: lavora il dorso invece delle spalle posteriori.',
      'Inclinarsi all’indietro per tirare.',
      'Peso troppo alto: il movimento si accorcia.',
    ],
  },
  'Calf raise': {
    cue: 'Sali più in alto che puoi e scendi lento.',
    how: [
      'In piedi con le punte su un gradino, talloni fuori, manubri in mano.',
      'Sali sulle punte più in alto che puoi.',
      'Tieni un istante in cima.',
      'Scendi lentamente sotto il livello del gradino.',
    ],
    mistakes: ['Rimbalzare in basso.', 'Piegare le ginocchia per aiutarsi.', 'Fare solo metà movimento.'],
  },
  Piegamenti: {
    cue: 'Corpo dritto come una tavola dalla testa ai talloni.',
    how: [
      'Mani a terra poco più larghe delle spalle, gambe tese.',
      'Stringi glutei e addome.',
      'Scendi con il petto verso il pavimento, gomiti a circa 45° dal busto.',
      'Spingi fino a braccia tese, mantenendo il corpo dritto.',
    ],
    mistakes: ['Anche che cedono o sedere in alto.', 'Gomiti aperti a 90°: stress per le spalle.', 'Scendere a metà.'],
  },
  'Piegamenti inclinati': {
    cue: 'Corpo dritto, più è alto l’appoggio più è facile.',
    how: [
      'Mani su una panca, un tavolo o un muretto, poco più larghe delle spalle.',
      'Piedi indietro, corpo dritto dalla testa ai talloni.',
      'Scendi con il petto verso il bordo, gomiti a 45°.',
      'Spingi fino a braccia tese.',
    ],
    mistakes: ['Anche che cedono.', 'Testa che va avanti prima del petto.', 'Appoggio instabile che si sposta.'],
  },
  'Piegamenti a braccia larghe': {
    cue: 'Mani larghe ma gomiti sopra i polsi in basso.',
    how: [
      'Mani a terra a circa una volta e mezza la larghezza delle spalle.',
      'Corpo dritto, addome contratto.',
      'Scendi finché il petto è vicino al pavimento.',
      'Spingi fino a braccia tese.',
    ],
    mistakes: ['Mani troppo larghe: stress per le spalle.', 'Anche che cedono.', 'Scendere a metà.'],
  },
  'Piegamenti a diamante': {
    cue: 'Gomiti stretti lungo i fianchi.',
    how: [
      'Mani vicine sotto il petto, pollici e indici a formare un rombo.',
      'Corpo dritto, gambe tese.',
      'Scendi con il petto verso le mani, gomiti che sfiorano i fianchi.',
      'Spingi fino a braccia tese.',
    ],
    mistakes: ['Gomiti che si aprono di lato.', 'Anche che cedono.', 'Polsi doloranti: allarga un po’ le mani.'],
  },
  'Piegamenti con piedi rialzati': {
    cue: 'Addome contratto: la schiena non deve cedere.',
    how: [
      'Piedi su una sedia o un gradino, mani a terra alla larghezza delle spalle.',
      'Corpo dritto dai talloni alla testa.',
      'Scendi con il petto verso il pavimento, gomiti a 45°.',
      'Spingi fino a braccia tese.',
    ],
    mistakes: ['Anche che cedono verso il basso.', 'Testa che va verso terra prima del petto.', 'Appoggio dei piedi instabile.'],
  },
  Trazioni: {
    cue: 'Petto verso la sbarra, scapole giù.',
    how: [
      'Appeso alla sbarra, presa poco più larga delle spalle, palmi in avanti.',
      'Abbassa le scapole prima di piegare le braccia.',
      'Tira fino a portare il mento sopra la sbarra.',
      'Scendi controllando fino a braccia tese.',
    ],
    mistakes: ['Dondolare o calciare con le gambe.', 'Fermarsi a metà discesa.', 'Spalle che salgono verso le orecchie.'],
  },
  'Trazioni assistite con elastico': {
    cue: 'Stessa tecnica delle trazioni, l’elastico aiuta solo in basso.',
    how: [
      'Aggancia l’elastico alla sbarra e appoggiaci un piede o un ginocchio.',
      'Presa poco più larga delle spalle.',
      'Abbassa le scapole e tira fino al mento sopra la sbarra.',
      'Scendi lentamente fino a braccia tese.',
    ],
    mistakes: ['Rimbalzare sull’elastico in basso.', 'Fare solo la metà alta del movimento.', 'Elastico troppo forte: lavori poco.'],
  },
  'Rematore inverso': {
    cue: 'Corpo dritto, tira il petto verso la sbarra.',
    how: [
      'Sotto una sbarra bassa o un tavolo robusto, presa alla larghezza delle spalle.',
      'Corpo dritto dai talloni alle spalle, talloni a terra.',
      'Tira il petto verso la sbarra stringendo le scapole.',
      'Scendi controllando fino a braccia tese.',
    ],
    mistakes: ['Anche che cedono verso terra.', 'Tirare solo con le braccia.', 'Mento in avanti invece del petto.'],
  },
  'Dip alla sedia': {
    cue: 'Spalle basse, gomiti che puntano indietro.',
    how: [
      'Mani sul bordo di una sedia stabile dietro di te, dita in avanti.',
      'Gambe davanti, glutei vicino alla sedia.',
      'Scendi piegando i gomiti fino a circa 90°.',
      'Spingi fino a braccia tese.',
    ],
    mistakes: ['Scendere troppo: stress per le spalle.', 'Gomiti che si aprono di lato.', 'Sedia che scivola: appoggiala a un muro.'],
  },
  'Squat a corpo libero': {
    cue: 'Siediti indietro, petto alto.',
    how: [
      'Piedi alla larghezza delle spalle, punte leggermente in fuori.',
      'Braccia avanti per l’equilibrio.',
      'Scendi spingendo indietro le anche, fino a cosce almeno parallele.',
      'Risali spingendo con tutto il piede.',
    ],
    mistakes: ['Ginocchia che cadono verso l’interno.', 'Talloni che si alzano.', 'Busto che crolla in avanti.'],
  },
  Affondi: {
    cue: 'Busto dritto, scendi in verticale.',
    how: [
      'In piedi, mani sui fianchi.',
      'Fai un passo avanti e scendi finché entrambe le ginocchia sono a circa 90°.',
      'Il ginocchio dietro arriva vicino a terra.',
      'Spingi con il piede davanti e torna in piedi; alterna le gambe.',
    ],
    mistakes: ['Passo troppo corto.', 'Ginocchio davanti che cade verso l’interno.', 'Busto che si piega in avanti.'],
  },
  'Squat bulgaro': {
    cue: 'Il peso sta sulla gamba davanti.',
    how: [
      'Piede dietro appoggiato su una panca o una sedia, collo del piede in giù.',
      'Piede davanti abbastanza lontano da scendere dritto.',
      'Scendi in verticale finché la coscia davanti è parallela a terra.',
      'Spingi con il tallone davanti per risalire.',
    ],
    mistakes: ['Spingere con la gamba dietro.', 'Ginocchio davanti che cade verso l’interno.', 'Piede davanti troppo vicino alla panca.'],
  },
  'Ponte glutei': {
    cue: 'Spingi con i talloni e stringi i glutei in cima.',
    how: [
      'Sdraiato sulla schiena, ginocchia piegate, piedi a terra alla larghezza delle anche.',
      'Braccia lungo i fianchi.',
      'Solleva il bacino fino ad allineare spalle, anche e ginocchia.',
      'Tieni un istante, poi scendi controllando.',
    ],
    mistakes: ['Inarcare la schiena in cima.', 'Spingere con le punte invece che con i talloni.', 'Ginocchia che si aprono o si chiudono.'],
  },
  'Plank laterale': {
    cue: 'Anche alte, corpo dritto di lato.',
    how: [
      'Sdraiato su un fianco, avambraccio a terra con il gomito sotto la spalla.',
      'Gambe tese una sopra l’altra.',
      'Solleva le anche finché il corpo è dritto dalla testa ai piedi.',
      'Tieni la posizione respirando, poi cambia lato.',
    ],
    mistakes: ['Anche che cedono verso il basso.', 'Spalla che sprofonda: spingi via il pavimento.', 'Busto che ruota in avanti.'],
  },
  'Hollow hold': {
    cue: 'Zona lombare premuta a terra, sempre.',
    how: [
      'Sdraiato sulla schiena, braccia oltre la testa.',
      'Premi la zona lombare contro il pavimento.',
      'Solleva spalle e gambe tese di pochi centimetri.',
      'Tieni la posizione respirando.',
    ],
    mistakes: ['Schiena che si stacca da terra: alza un po’ le gambe.', 'Trattenere il respiro.', 'Collo teso: guarda verso le gambe.'],
  },
  'Dead bug': {
    cue: 'Schiena ferma a terra mentre braccia e gambe si muovono.',
    how: [
      'Sdraiato sulla schiena, braccia verso il soffitto, ginocchia a 90° sopra le anche.',
      'Premi la zona lombare a terra.',
      'Allunga insieme il braccio destro dietro la testa e la gamba sinistra.',
      'Torna al centro e ripeti dall’altro lato.',
    ],
    mistakes: ['Schiena che si inarca quando allunghi.', 'Muoversi troppo in fretta.', 'Trattenere il respiro.'],
  },
  'Mountain climber': {
    cue: 'Spalle sopra le mani e anche basse.',
    how: [
      'Posizione di piegamento a braccia tese.',
      'Porta un ginocchio verso il petto.',
      'Cambia gamba in modo rapido, come se corressi.',
      'Mantieni le anche all’altezza delle spalle.',
    ],
    mistakes: ['Sedere troppo alto.', 'Spalle che vanno dietro le mani.', 'Piedi che toccano appena: porta davvero il ginocchio al petto.'],
  },
  Burpees: {
    cue: 'Ritmo costante, schiena dritta quando scendi.',
    how: [
      'In piedi, accosciati e appoggia le mani a terra.',
      'Salta con i piedi indietro in posizione di piegamento e fai un piegamento.',
      'Riporta i piedi vicino alle mani con un saltello.',
      'Salta in alto con le braccia sopra la testa.',
    ],
    mistakes: [
      'Anche che cedono nella posizione di piegamento.',
      'Atterrare rigidi: piega le ginocchia.',
      'Partire troppo forte e fermarsi dopo poche ripetizioni.',
    ],
  },
  'Rematore con elastico': {
    cue: 'Stringi le scapole alla fine di ogni tirata.',
    how: [
      'Elastico fissato davanti a te all’altezza del petto, o sotto i piedi da seduto.',
      'Busto dritto, braccia tese.',
      'Tira verso l’ombelico portando i gomiti indietro.',
      'Torna avanti controllando la tensione.',
    ],
    mistakes: ['Inclinarsi all’indietro per tirare.', 'Spalle che salgono.', 'Lasciare andare l’elastico di colpo.'],
  },
  'Pike push-up': {
    cue: 'La testa scende davanti alle mani.',
    how: [
      'Mani a terra, anche in alto: il corpo forma una V rovesciata.',
      'Gambe tese o leggermente piegate.',
      'Piega i gomiti e porta la testa verso terra davanti alle mani.',
      'Spingi fino a braccia tese.',
    ],
    mistakes: ['Anche che scendono: diventa un piegamento normale.', 'Gomiti che si aprono di lato.', 'Testa che scende tra le mani invece che davanti.'],
  },
  'Lat pulldown con elastico': {
    cue: 'Porta i gomiti verso i fianchi.',
    how: [
      'Elastico fissato in alto, inginocchiato o seduto sotto.',
      'Braccia tese sopra la testa.',
      'Tira verso il petto abbassando scapole e gomiti.',
      'Torna su controllando.',
    ],
    mistakes: ['Inclinarsi troppo all’indietro.', 'Spalle che salgono.', 'Lasciare andare l’elastico di colpo.'],
  },
  'Alzate laterali con elastico': {
    cue: 'Sali con i gomiti, fino all’altezza delle spalle.',
    how: [
      'Elastico sotto i piedi, estremità in mano.',
      'Gomiti appena piegati.',
      'Solleva le braccia di lato fino all’altezza delle spalle.',
      'Scendi lentamente.',
    ],
    mistakes: ['Slancio con il busto.', 'Salire oltre le spalle.', 'Spalle che salgono verso le orecchie.'],
  },
  'Curl con elastico': {
    cue: 'Gomiti fermi ai fianchi.',
    how: [
      'Elastico sotto i piedi, estremità in mano, palmi in avanti.',
      'Gomiti vicini ai fianchi.',
      'Piega i gomiti portando le mani verso le spalle.',
      'Scendi lentamente fino a braccia tese.',
    ],
    mistakes: ['Dondolare il busto.', 'Gomiti che vanno avanti.', 'Lasciare andare l’elastico di colpo.'],
  },
  'Calf raise a corpo libero': {
    cue: 'Sali più in alto che puoi e scendi lento.',
    how: [
      'Punte su un gradino, talloni fuori, una mano al muro per l’equilibrio.',
      'Sali sulle punte più in alto che puoi.',
      'Tieni un istante in cima.',
      'Scendi lentamente sotto il livello del gradino.',
    ],
    mistakes: ['Rimbalzare in basso.', 'Piegare le ginocchia per aiutarsi.', 'Fare solo metà movimento.'],
  },
  'Hip thrust monopodalico': {
    cue: 'Bacino dritto: le anche non ruotano.',
    how: [
      'Parte alta della schiena sulla panca, un piede a terra, l’altra gamba sollevata.',
      'Piede a terra sotto il ginocchio.',
      'Spingi con il tallone e solleva il bacino fino ad allinearlo alle spalle.',
      'Tieni un istante, scendi controllando; poi cambia gamba.',
    ],
    mistakes: ['Bacino che si inclina da un lato.', 'Inarcare la schiena in cima.', 'Spingere con le punte.'],
  },
  'Stacco rumeno monopodalico': {
    cue: 'Bacino parallelo al pavimento, gamba dietro in linea con il busto.',
    how: [
      'In piedi su una gamba, ginocchio d’appoggio leggermente piegato.',
      'Piegati in avanti dalle anche allungando l’altra gamba indietro.',
      'Scendi finché il busto è quasi parallelo a terra, schiena dritta.',
      'Torna su spingendo l’anca avanti; poi cambia gamba.',
    ],
    mistakes: ['Anca della gamba sollevata che si apre verso l’alto.', 'Schiena che si arrotonda.', 'Perdere l’equilibrio: guarda un punto fisso a terra.'],
  },
  'Good morning con elastico': {
    cue: 'Le anche vanno indietro, schiena dritta.',
    how: [
      'Elastico sotto i piedi e dietro il collo, sulle spalle.',
      'Piedi alla larghezza delle anche, ginocchia leggermente piegate.',
      'Piegati in avanti spingendo le anche indietro, schiena dritta.',
      'Risali spingendo le anche avanti.',
    ],
    mistakes: ['Schiena arrotondata.', 'Piegare troppo le ginocchia.', 'Scendere oltre dove riesci a tenere la schiena dritta.'],
  },
  'Croci con manubri': {
    cue: 'Gomiti appena piegati e fermi: si apre e si chiude dalle spalle.',
    how: [
      'Sdraiato sulla panca piana, manubri sopra il petto, palmi che si guardano.',
      'Gomiti leggermente piegati, scapole strette contro la panca.',
      'Apri le braccia ad arco finché senti allungare il petto, all’altezza delle spalle.',
      'Richiudi lo stesso arco fino sopra il petto, senza far battere i manubri.',
    ],
    mistakes: [
      'Piegare e stendere i gomiti a ogni ripetizione: diventa una spinta e il petto lavora meno.',
      'Scendere sotto la linea delle spalle: carico eccessivo sull’articolazione.',
      'Carico troppo alto: si perde l’arco e si rischia la spalla.',
    ],
  },
  'Croci su panca inclinata con manubri': {
    cue: 'Arco ampio e controllato, gomiti morbidi e fermi.',
    how: [
      'Schienale inclinato, sdraiato con i manubri sopra il petto alto, palmi che si guardano.',
      'Gomiti leggermente piegati, scapole strette.',
      'Apri le braccia ad arco fino all’altezza delle spalle.',
      'Richiudi sopra il petto spingendo con i pettorali.',
    ],
    mistakes: [
      'Schienale troppo alto: lavorano le spalle più del petto.',
      'Gomiti che si piegano e si stendono: diventa una spinta.',
      'Scendere troppo in basso con un carico pesante.',
    ],
  },
  'Pectoral machine': {
    cue: 'Chiudi stringendo il petto, non tirando con le mani.',
    how: [
      'Sedile regolato in modo che le maniglie siano all’altezza del petto.',
      'Schiena appoggiata, braccia aperte e gomiti appena piegati.',
      'Chiudi le braccia davanti al petto e stringi un istante.',
      'Riapri lentamente fino a sentire allungare il petto.',
    ],
    mistakes: ['Staccare la schiena dallo schienale per aiutarsi.', 'Lasciar tornare le maniglie di colpo.', 'Sedile troppo basso o alto: lavorano le spalle.'],
  },
  'Chest press alla macchina': {
    cue: 'Spingi in avanti con il petto, scapole ferme sullo schienale.',
    how: [
      'Sedile regolato con le maniglie all’altezza del petto.',
      'Schiena e scapole appoggiate, piedi a terra.',
      'Spingi le maniglie in avanti fino a braccia quasi tese.',
      'Torna indietro lentamente finché le mani arrivano vicino al petto.',
    ],
    mistakes: ['Bloccare i gomiti in fondo alla spinta.', 'Spalle che salgono verso le orecchie.', 'Ritorno veloce che fa sbattere i pesi.'],
  },
  'Spinte ai cavi': {
    cue: 'Un passo avanti, busto fermo: spingono solo le braccia.',
    how: [
      'Cavi all’altezza del petto, una maniglia per mano, un passo avanti dalla macchina.',
      'Piedi sfalsati, busto leggermente inclinato in avanti, gomiti all’altezza del petto.',
      'Spingi le maniglie in avanti e un po’ verso il centro fino a braccia quasi tese.',
      'Torna indietro lentamente fino ad avere le mani accanto al petto.',
    ],
    mistakes: ['Ruotare o piegare il busto per spingere.', 'Lasciarsi tirare indietro dai cavi.', 'Gomiti troppo alti: stress sulle spalle.'],
  },
  'Panca inclinata con bilanciere': {
    cue: 'Bilanciere verso il petto alto, scapole strette.',
    how: [
      'Schienale inclinato di circa 30°, occhi sotto il bilanciere.',
      'Presa poco più larga delle spalle, scapole strette e basse.',
      'Scendi lentamente fino a sfiorare la parte alta del petto.',
      'Spingi su fino a braccia tese sopra le spalle.',
    ],
    mistakes: ['Schienale troppo alto: diventa una spinta per le spalle.', 'Glutei che si staccano dalla panca.', 'Bilanciere che scende verso la pancia.'],
  },
  'Shoulder press alla macchina': {
    cue: 'Schiena incollata allo schienale, spingi in verticale.',
    how: [
      'Sedile regolato con le maniglie all’altezza delle spalle.',
      'Schiena appoggiata, addome contratto, piedi a terra.',
      'Spingi le maniglie verso l’alto fino a braccia quasi tese.',
      'Torna giù lentamente fino all’altezza delle spalle.',
    ],
    mistakes: ['Inarcare la schiena per spingere di più.', 'Bloccare i gomiti in cima.', 'Scendere troppo in basso con le spalle che si chiudono.'],
  },
  'Alzate frontali': {
    cue: 'Sali fino agli occhi, senza slancio.',
    how: [
      'In piedi, manubri davanti alle cosce, palmi verso il corpo.',
      'Gomiti appena piegati, addome contratto.',
      'Solleva le braccia davanti a te fino all’altezza delle spalle o degli occhi.',
      'Scendi lentamente.',
    ],
    mistakes: ['Dondolare il busto per dare slancio.', 'Salire oltre la testa: lavora la parte sbagliata.', 'Spalle che salgono verso le orecchie.'],
  },
  'Alzate posteriori': {
    cue: 'Apri le braccia di lato tenendo il busto fermo e piegato.',
    how: [
      'Seduto o in piedi, busto piegato in avanti quasi parallelo a terra, schiena dritta.',
      'Manubri sotto le spalle, palmi che si guardano, gomiti appena piegati.',
      'Apri le braccia di lato fino all’altezza delle spalle.',
      'Scendi lentamente.',
    ],
    mistakes: [
      'Alzare il busto mentre sali.',
      'Stringere troppo le scapole: lavorano i romboidi più dei deltoidi posteriori.',
      'Carico troppo alto, con lo slancio.',
    ],
  },
  'Lat machine a un braccio': {
    cue: 'Tira il gomito verso il fianco, busto fermo.',
    how: [
      'Seduto alla lat machine con una maniglia singola, cosce bloccate sotto i rulli.',
      'Braccio teso in alto, spalla che si allunga verso la maniglia.',
      'Tira portando il gomito giù verso il fianco.',
      'Risali lentamente fino a braccio teso; finite le ripetizioni, cambia braccio.',
    ],
    mistakes: ['Ruotare il busto per tirare.', 'Tirare con il bicipite invece che con il gomito.', 'Lasciar risalire la maniglia di colpo.'],
  },
  'Squat al multipower': {
    cue: 'Piedi un po’ avanti, scendi seduto all’indietro.',
    how: [
      'Bilanciere del multipower sui trapezi, piedi leggermente avanti rispetto al bilanciere.',
      'Sblocca il bilanciere ruotandolo, addome contratto.',
      'Scendi piegando anche e ginocchia fino a cosce almeno parallele.',
      'Risali spingendo con tutto il piede, poi blocca il bilanciere ai ganci.',
    ],
    mistakes: ['Piedi sotto il bilanciere: troppo carico sulle ginocchia.', 'Talloni che si staccano.', 'Schiena che si arrotonda in basso.'],
  },
  'Calf raise alla macchina': {
    cue: 'Su più in alto che puoi, giù lento fino in fondo.',
    how: [
      'Spalle sotto i cuscinetti, punte sul gradino, talloni fuori.',
      'Gambe tese ma ginocchia non bloccate.',
      'Sali sulle punte più in alto che puoi e tieni un istante.',
      'Scendi lentamente sotto il livello del gradino.',
    ],
    mistakes: ['Rimbalzare in basso.', 'Piegare le ginocchia per aiutarsi.', 'Movimenti corti e veloci.'],
  },
  'Calf raise seduto': {
    cue: 'Movimento completo, pausa in alto.',
    how: [
      'Seduto alla macchina, cuscinetto sopra le ginocchia, punte sulla pedana.',
      'Sblocca il fermo e lascia scendere i talloni.',
      'Sali sulle punte più in alto che puoi e tieni un istante.',
      'Scendi lentamente fino a sentire allungare il polpaccio.',
    ],
    mistakes: ['Rimbalzare in basso.', 'Fare solo metà movimento.', 'Spingere con le mani sul cuscinetto.'],
  },
  'Adductor machine': {
    cue: 'Chiudi le gambe lentamente e controlla anche il ritorno.',
    how: [
      'Seduto con la schiena appoggiata, cuscinetti all’interno delle ginocchia.',
      'Parti con le gambe aperte quanto ti è comodo.',
      'Chiudi le gambe stringendo l’interno coscia.',
      'Riapri lentamente senza far sbattere i pesi.',
    ],
    mistakes: ['Aprire troppo all’inizio: stiramento dell’inguine.', 'Movimento veloce a scatti.', 'Staccare la schiena dallo schienale.'],
  },
  'Abductor machine': {
    cue: 'Apri le gambe con i glutei, busto fermo.',
    how: [
      'Seduto con la schiena appoggiata, cuscinetti all’esterno delle ginocchia.',
      'Gambe chiuse, mani sulle maniglie.',
      'Apri le gambe più che puoi e tieni un istante.',
      'Richiudi lentamente.',
    ],
    mistakes: ['Dondolare il busto avanti e indietro.', 'Lasciar richiudere i pesi di colpo.', 'Carico troppo alto con movimento corto.'],
  },
  'Glute kickback ai cavi': {
    cue: 'Spingi il tallone indietro con il gluteo, schiena ferma.',
    how: [
      'Cavigliera agganciata al cavo basso, di fronte alla macchina, mani appoggiate.',
      'Busto leggermente inclinato in avanti, gamba d’appoggio appena piegata.',
      'Porta la gamba indietro e un po’ in alto stringendo il gluteo.',
      'Torna lentamente; finite le ripetizioni, cambia gamba.',
    ],
    mistakes: ['Inarcare la zona lombare per salire di più.', 'Slanciare la gamba invece di controllarla.', 'Ruotare il bacino.'],
  },
  'Curl con bilanciere EZ': {
    cue: 'Gomiti fermi ai fianchi, sale solo l’avambraccio.',
    how: [
      'In piedi, bilanciere EZ nelle parti inclinate, braccia tese.',
      'Gomiti vicini ai fianchi, addome contratto.',
      'Piega i gomiti portando il bilanciere verso le spalle.',
      'Scendi lentamente fino a braccia tese.',
    ],
    mistakes: ['Dondolare il busto per dare slancio.', 'Gomiti che vanno avanti.', 'Scendere solo a metà.'],
  },
  'Curl a martello': {
    cue: 'Palmi che si guardano per tutto il movimento.',
    how: [
      'In piedi, manubri lungo i fianchi, palmi rivolti verso il corpo.',
      'Gomiti vicini ai fianchi.',
      'Piega i gomiti portando i manubri verso le spalle senza ruotare i polsi.',
      'Scendi lentamente.',
    ],
    mistakes: ['Slancio con il busto.', 'Gomiti che si staccano dai fianchi.', 'Ruotare i polsi: diventa un curl normale.'],
  },
  'Curl concentrato': {
    cue: 'Gomito appoggiato all’interno coscia, sempre fermo.',
    how: [
      'Seduto sulla panca, gambe aperte, manubrio in una mano.',
      'Gomito appoggiato all’interno della coscia, braccio teso.',
      'Piega il gomito portando il manubrio verso la spalla e stringi un istante.',
      'Scendi lentamente; finite le ripetizioni, cambia braccio.',
    ],
    mistakes: ['Staccare il gomito dalla coscia.', 'Aiutarsi con la spalla o il busto.', 'Scendere solo a metà.'],
  },
  'Curl ai cavi': {
    cue: 'Gomiti fermi: il cavo tiene la tensione anche in basso.',
    how: [
      'In piedi davanti al cavo basso, barra o maniglia con i palmi in alto.',
      'Gomiti vicini ai fianchi, un piccolo passo indietro.',
      'Piega i gomiti portando la barra verso le spalle.',
      'Scendi lentamente fino a braccia tese.',
    ],
    mistakes: ['Inclinarsi indietro per tirare.', 'Gomiti che vanno avanti.', 'Lasciar scendere di colpo.'],
  },
  'Bayesian curl': {
    cue: 'Il braccio parte un po’ dietro il corpo e il gomito non va avanti.',
    how: [
      'Di spalle al cavo basso, maniglia in una mano, un passo avanti.',
      'Braccio teso e leggermente dietro il busto.',
      'Piega il gomito portando la maniglia verso la spalla, senza spostare il gomito in avanti.',
      'Torna giù lentamente; finite le ripetizioni, cambia braccio.',
    ],
    mistakes: ['Portare il gomito in avanti: si perde l’allungamento del bicipite.', 'Ruotare il busto.', 'Carico troppo alto, con lo slancio.'],
  },
  'Kickback ai cavi': {
    cue: 'Gomito fermo vicino al fianco, si muove solo l’avambraccio.',
    how: [
      'Di fronte al cavo basso, maniglia in una mano, busto inclinato in avanti.',
      'Braccio parallelo al busto, gomito piegato a 90°.',
      'Distendi il braccio all’indietro fino a tenderlo.',
      'Torna lentamente a 90°; finite le ripetizioni, cambia braccio.',
    ],
    mistakes: ['Gomito che si abbassa e si alza.', 'Slancio con la spalla.', 'Busto che si raddrizza.'],
  },
  'Kickback con manubrio': {
    cue: 'Braccio fermo parallelo al busto, distendi solo il gomito.',
    how: [
      'Un ginocchio e una mano sulla panca, schiena dritta, manubrio nell’altra mano.',
      'Braccio lungo il fianco, gomito piegato a 90°.',
      'Distendi il gomito portando il manubrio indietro fino a braccio teso.',
      'Torna lentamente; finite le ripetizioni, cambia braccio.',
    ],
    mistakes: ['Gomito che scende.', 'Dondolare il manubrio.', 'Schiena che si arrotonda.'],
  },
  'Estensioni sopra la testa ai cavi': {
    cue: 'Gomiti vicini alla testa e fermi.',
    how: [
      'Corda al cavo, di spalle alla macchina, corda dietro la testa.',
      'Un passo avanti, busto leggermente inclinato, gomiti in alto vicino alle orecchie.',
      'Distendi le braccia in avanti e in alto.',
      'Torna lentamente piegando i gomiti.',
    ],
    mistakes: ['Gomiti che si aprono.', 'Inarcare la schiena.', 'Muovere le spalle invece dei gomiti.'],
  },
  'Crunch ai cavi': {
    cue: 'Arrotonda la schiena con gli addominali, non tirare con le braccia.',
    how: [
      'In ginocchio davanti al cavo alto, corda tenuta ai lati della testa.',
      'Anche ferme, busto leggermente inclinato in avanti.',
      'Arrotonda la schiena portando i gomiti verso le ginocchia.',
      'Risali lentamente.',
    ],
    mistakes: ['Sedersi sui talloni: lavorano le anche.', 'Tirare con le braccia.', 'Movimento veloce senza controllo.'],
  },
  'Dip alle parallele': {
    cue: 'Spalle basse, scendi controllando.',
    how: [
      'Sostieniti alle parallele a braccia tese, spalle lontane dalle orecchie.',
      'Busto dritto per i tricipiti, un po’ in avanti per il petto.',
      'Scendi piegando i gomiti fino a circa 90°.',
      'Spingi su fino a braccia tese.',
    ],
    mistakes: ['Scendere troppo: stress sulle spalle.', 'Spalle che salgono verso le orecchie.', 'Dondolare le gambe.'],
  },
  'Affondi indietro': {
    cue: 'Il peso resta sulla gamba davanti.',
    how: [
      'In piedi, piedi alla larghezza delle anche.',
      'Fai un passo lungo all’indietro.',
      'Scendi finché il ginocchio dietro sfiora il pavimento, busto dritto.',
      'Spingi con il tallone davanti e torna in piedi; alterna le gambe.',
    ],
    mistakes: ['Passo troppo corto: ginocchio davanti oltre la punta.', 'Busto che cade in avanti.', 'Ginocchio che cade verso l’interno.'],
  },
  'Step-up': {
    cue: 'Sali spingendo con la gamba sul gradino, non con quella a terra.',
    how: [
      'Davanti a un gradino o una panca bassa, un piede tutto appoggiato sopra.',
      'Busto dritto, leggermente in avanti.',
      'Spingi con il tallone sul gradino e sali fino a gamba tesa.',
      'Scendi lentamente con la stessa gamba; poi cambia gamba.',
    ],
    mistakes: ['Darsi la spinta con il piede a terra.', 'Ginocchio che cade verso l’interno.', 'Gradino troppo alto: schiena che si arrotonda.'],
  },
  'Wall sit': {
    cue: 'Cosce parallele a terra, schiena tutta contro il muro.',
    how: [
      'Schiena appoggiata al muro, piedi a circa mezzo metro dal muro.',
      'Scivola giù finché le cosce sono parallele a terra.',
      'Ginocchia sopra le caviglie, peso sui talloni.',
      'Tieni la posizione respirando.',
    ],
    mistakes: ['Ginocchia oltre le punte: troppo carico sulle ginocchia.', 'Mani sulle cosce per aiutarsi.', 'Trattenere il respiro.'],
  },
  'Estensioni sopra la testa con elastico': {
    cue: 'Gomiti vicini alla testa e fermi.',
    how: [
      'Elastico fermato sotto un piede o dietro la schiena, mani sopra la testa.',
      'Gomiti piegati e vicini alle orecchie.',
      'Distendi le braccia verso l’alto.',
      'Torna giù lentamente.',
    ],
    mistakes: ['Gomiti che si aprono.', 'Inarcare la schiena.', 'Lasciar tornare l’elastico di colpo.'],
  },
  Crunch: {
    cue: 'Solleva le spalle, la zona lombare resta a terra.',
    how: [
      'Sdraiato sulla schiena, ginocchia piegate, piedi a terra.',
      'Mani dietro la testa senza tirare o incrociate sul petto.',
      'Solleva testa e spalle arrotolando la parte alta della schiena.',
      'Scendi lentamente.',
    ],
    mistakes: ['Tirare il collo con le mani.', 'Salire con lo slancio.', 'Staccare la zona lombare.'],
  },
  'Crunch inverso': {
    cue: 'Arrotola il bacino verso il petto, senza slancio.',
    how: [
      'Sdraiato sulla schiena, braccia lungo i fianchi, gambe piegate in alto.',
      'Contrai gli addominali.',
      'Solleva il bacino da terra portando le ginocchia verso il petto.',
      'Scendi lentamente fino a sfiorare il pavimento.',
    ],
    mistakes: ['Dondolare le gambe per salire.', 'Spingere con le mani a terra.', 'Lasciar cadere il bacino.'],
  },
  'V-up': {
    cue: 'Busto e gambe salgono insieme a formare una V.',
    how: [
      'Sdraiato, braccia tese oltre la testa, gambe tese.',
      'Contrai gli addominali.',
      'Solleva insieme busto e gambe tese, mani verso i piedi.',
      'Scendi lentamente senza appoggiare del tutto.',
    ],
    mistakes: ['Slancio con le braccia.', 'Gambe che si piegano molto: diventa un altro esercizio.', 'Zona lombare che si inarca in discesa.'],
  },
  'Russian twist': {
    cue: 'Ruota il busto, non solo le braccia.',
    how: [
      'Seduto, ginocchia piegate, busto inclinato indietro con la schiena dritta.',
      'Mani unite o un peso davanti al petto; piedi a terra o sollevati.',
      'Ruota il busto da un lato portando le mani accanto al fianco.',
      'Ruota dall’altro lato.',
    ],
    mistakes: ['Schiena che si arrotonda.', 'Muovere solo le braccia.', 'Andare veloce perdendo il controllo.'],
  },
  'Sollevamento gambe alla sbarra': {
    cue: 'Corpo fermo, sali con gli addominali.',
    how: [
      'Appeso alla sbarra, braccia tese, spalle attive.',
      'Gambe unite, corpo fermo.',
      'Solleva le gambe (piegate o tese) fino all’altezza delle anche o più su.',
      'Scendi lentamente senza dondolare.',
    ],
    mistakes: ['Dondolare per prendere slancio.', 'Scendere di colpo.', 'Spalle passive, appeso solo alle articolazioni.'],
  },
  'Front squat': {
    cue: 'Gomiti alti, busto dritto.',
    how: [
      'Bilanciere appoggiato sulla parte davanti delle spalle, gomiti in avanti e in alto.',
      'Piedi alla larghezza delle spalle, punte leggermente in fuori.',
      'Scendi tenendo il busto dritto fino a cosce almeno parallele.',
      'Risali spingendo con tutto il piede, gomiti sempre alti.',
    ],
    mistakes: ['Gomiti che cadono: il bilanciere scivola in avanti.', 'Busto che si piega in avanti.', 'Talloni che si staccano.'],
  },
  'Hack squat': {
    cue: 'Schiena incollata allo schienale, scendi profondo.',
    how: [
      'Spalle sotto i cuscinetti, schiena appoggiata, piedi a metà pedana alla larghezza delle spalle.',
      'Sblocca le sicure.',
      'Scendi piegando le ginocchia fino a cosce almeno parallele.',
      'Risali spingendo con tutto il piede, senza bloccare le ginocchia in cima.',
    ],
    mistakes: ['Talloni che si staccano dalla pedana.', 'Ginocchia che cadono verso l’interno.', 'Bloccare di colpo le ginocchia in alto.'],
  },
  'Stacco sumo': {
    cue: 'Ginocchia aperte sopra i piedi, petto alto.',
    how: [
      'Piedi molto larghi, punte in fuori, bilanciere sopra la metà del piede.',
      'Presa stretta tra le gambe, braccia tese, schiena dritta.',
      'Spingi il pavimento con i piedi aprendo le ginocchia e sollevi il bilanciere vicino al corpo.',
      'In piedi, anche avanti; poi riscendi controllando.',
    ],
    mistakes: ['Ginocchia che si chiudono verso l’interno.', 'Schiena che si arrotonda alla partenza.', 'Bilanciere che si allontana dalle gambe.'],
  },
  'Good morning con bilanciere': {
    cue: 'Anche indietro, schiena dritta: è un inchino.',
    how: [
      'Bilanciere sui trapezi come per lo squat, piedi alla larghezza delle anche.',
      'Ginocchia leggermente piegate e ferme.',
      'Piegati in avanti spingendo le anche indietro, schiena dritta, fino a sentire tirare dietro le cosce.',
      'Risali spingendo le anche avanti.',
    ],
    mistakes: ['Schiena che si arrotonda.', 'Scendere troppo con un carico pesante.', 'Piegare le ginocchia e trasformarlo in uno squat.'],
  },
  Iperestensioni: {
    cue: 'Sali fino a corpo dritto, non oltre.',
    how: [
      'Sulla panca romana, cuscinetto sotto le anche, talloni bloccati.',
      'Braccia incrociate sul petto o dietro la testa.',
      'Scendi piegandoti dalle anche, schiena dritta.',
      'Risali stringendo glutei e schiena fino a corpo in linea.',
    ],
    mistakes: ['Inarcare la schiena oltre la linea del corpo.', 'Salire di scatto.', 'Cuscinetto troppo alto: blocca il movimento delle anche.'],
  },
  'Panca declinata con bilanciere': {
    cue: 'Bilanciere verso la parte bassa del petto.',
    how: [
      'Sulla panca declinata con le gambe bloccate, occhi sotto il bilanciere.',
      'Presa poco più larga delle spalle, scapole strette.',
      'Scendi lentamente fino a sfiorare la parte bassa del petto.',
      'Spingi su fino a braccia tese.',
    ],
    mistakes: [
      'Far rimbalzare il bilanciere sul petto.',
      'Gomiti troppo aperti.',
      'Allenarsi senza chi assiste: a testa in giù è difficile uscire da una ripetizione mancata.',
    ],
  },
  'Panca piana al multipower': {
    cue: 'Panca sistemata perché il bilanciere scenda sul petto.',
    how: [
      'Panca sotto il multipower, bilanciere sopra la linea dei capezzoli.',
      'Presa poco più larga delle spalle, scapole strette, piedi a terra.',
      'Sblocca ruotando il bilanciere e scendi lentamente fino a sfiorare il petto.',
      'Spingi su e, finite le ripetizioni, blocca il bilanciere ai ganci.',
    ],
    mistakes: ['Panca nel punto sbagliato: il bilanciere scende sul collo o sulla pancia.', 'Gomiti aperti a 90°.', 'Glutei che si staccano dalla panca.'],
  },
  'Panca presa stretta': {
    cue: 'Gomiti vicini al busto: spingono i tricipiti.',
    how: [
      'Sdraiato sulla panca, mani alla larghezza delle spalle.',
      'Scapole strette, piedi a terra.',
      'Scendi tenendo i gomiti vicini al corpo fino a sfiorare la parte bassa del petto.',
      'Spingi su fino a braccia tese.',
    ],
    mistakes: ['Mani troppo vicine: polsi in sofferenza.', 'Gomiti che si aprono.', 'Rimbalzare sul petto.'],
  },
  'Rematore T-bar': {
    cue: 'Schiena dritta e ferma, tira verso la pancia.',
    how: [
      'A cavalcioni del bilanciere, maniglia in mano, ginocchia piegate.',
      'Busto inclinato in avanti a circa 45°, schiena dritta.',
      'Tira la maniglia verso la pancia stringendo le scapole.',
      'Scendi lentamente fino a braccia tese.',
    ],
    mistakes: ['Schiena che si arrotonda.', 'Alzare il busto per aiutarsi.', 'Tirare solo con le braccia.'],
  },
  'Rematore alla macchina': {
    cue: 'Petto sul cuscinetto, tira i gomiti indietro.',
    how: [
      'Seduto con il petto appoggiato al cuscinetto, maniglie a braccia tese.',
      'Spalle basse, schiena dritta.',
      'Tira portando i gomiti indietro e stringi le scapole.',
      'Torna lentamente a braccia tese.',
    ],
    mistakes: ['Staccare il petto dal cuscinetto.', 'Spalle che salgono verso le orecchie.', 'Lasciar tornare i pesi di colpo.'],
  },
  'Pullover con manubrio': {
    cue: 'Braccia quasi tese, il movimento parte dalle spalle.',
    how: [
      'Spalle appoggiate sulla panca, manubrio tenuto con due mani sopra il petto.',
      'Gomiti appena piegati e fermi, addome contratto.',
      'Porta il manubrio indietro oltre la testa fino a sentire allungare dorso e petto.',
      'Riporta il manubrio sopra il petto.',
    ],
    mistakes: ['Piegare e stendere i gomiti.', 'Scendere troppo dietro la testa.', 'Inarcare la schiena.'],
  },
  'Pulldown a braccia tese': {
    cue: 'Braccia tese, spingi la barra verso le cosce con il dorso.',
    how: [
      'In piedi davanti al cavo alto, barra o corda in mano, braccia tese.',
      'Busto leggermente inclinato in avanti, addome contratto.',
      'Porta la barra verso le cosce tenendo le braccia tese.',
      'Risali lentamente fino all’altezza degli occhi.',
    ],
    mistakes: ['Piegare i gomiti: diventa un pushdown.', 'Muovere il busto per aiutarsi.', 'Spalle che salgono.'],
  },
  'Scrollate con manubri': {
    cue: 'Su verso le orecchie, giù lento.',
    how: ['In piedi, manubri lungo i fianchi, braccia tese.', 'Solleva le spalle dritte verso le orecchie.', 'Tieni un istante in cima.', 'Scendi lentamente.'],
    mistakes: ['Ruotare le spalle: non serve e le stressa.', 'Piegare i gomiti.', 'Movimenti corti e veloci.'],
  },
  'Arnold press': {
    cue: 'Ruota i palmi mentre sali.',
    how: [
      'Seduto, manubri davanti alle spalle, palmi verso di te.',
      'Schiena appoggiata, addome contratto.',
      'Spingi in alto ruotando i palmi fino a guardare in avanti a braccia tese.',
      'Scendi ruotando al contrario.',
    ],
    mistakes: ['Inarcare la schiena.', 'Ruotare tutto in fondo invece che durante la salita.', 'Scendere troppo veloce.'],
  },
  'Tirate al mento': {
    cue: 'Gomiti che guidano, non oltre l’altezza delle spalle.',
    how: [
      'In piedi, bilanciere davanti alle cosce, presa poco più larga delle spalle.',
      'Tira il bilanciere verso l’alto vicino al corpo, gomiti in fuori.',
      'Fermati quando i gomiti arrivano all’altezza delle spalle.',
      'Scendi lentamente.',
    ],
    mistakes: ['Presa troppo stretta e gomiti sopra le spalle: le spalle soffrono.', 'Dondolare il busto.', 'Bilanciere che si allontana dal corpo.'],
  },
  'Alzate laterali ai cavi': {
    cue: 'Sali di lato fino alle spalle, il cavo tiene la tensione.',
    how: [
      'Di fianco al cavo basso, maniglia nella mano lontana dalla macchina.',
      'Gomito appena piegato, busto fermo.',
      'Solleva il braccio di lato fino all’altezza della spalla.',
      'Scendi lentamente; finite le ripetizioni, cambia lato.',
    ],
    mistakes: ['Inclinarsi lontano dal cavo per aiutarsi.', 'Salire oltre la spalla.', 'Spalla che sale verso l’orecchio.'],
  },
  'Curl alla panca Scott': {
    cue: 'Braccia ferme sul cuscinetto, non stendere del tutto di colpo.',
    how: [
      'Seduto alla panca Scott, parte dietro delle braccia appoggiata al cuscinetto.',
      'Bilanciere o EZ in mano, braccia quasi tese.',
      'Piega i gomiti portando il bilanciere verso le spalle.',
      'Scendi lentamente fino a braccia quasi tese.',
    ],
    mistakes: ['Lasciar cadere il bilanciere in basso: stress sul gomito.', 'Staccare le braccia dal cuscinetto.', 'Alzarsi con le spalle.'],
  },
  'French press con bilanciere EZ': {
    cue: 'Gomiti fermi e stretti, si muovono solo gli avambracci.',
    how: [
      'Sdraiato sulla panca, bilanciere EZ sopra il petto a braccia tese.',
      'Gomiti puntati verso il soffitto, stretti.',
      'Piega i gomiti portando il bilanciere verso la fronte o appena dietro la testa.',
      'Distendi le braccia tornando su.',
    ],
    mistakes: ['Gomiti che si aprono.', 'Muovere le braccia oltre ai gomiti.', 'Scendere veloce verso la testa.'],
  },
  'Pallof press': {
    cue: 'Non lasciarti ruotare: il busto resta fermo.',
    how: [
      'Di fianco al cavo all’altezza del petto, maniglia con due mani davanti allo sterno.',
      'Piedi alla larghezza delle spalle, ginocchia appena piegate, addome contratto.',
      'Spingi le mani in avanti fino a braccia tese, resistendo alla rotazione.',
      'Riporta le mani al petto; finite le ripetizioni, cambia lato.',
    ],
    mistakes: ['Ruotare il busto verso il cavo.', 'Stare troppo vicino alla macchina: troppo facile.', 'Trattenere il respiro.'],
  },
  'Farmer walk': {
    cue: 'Alto e fermo: cammina senza dondolare.',
    how: [
      'Un manubrio pesante per mano, in piedi, braccia lungo i fianchi.',
      'Spalle basse e indietro, addome contratto.',
      'Cammina a passi corti e regolari per il tempo indicato.',
      'Appoggia i pesi piegando le ginocchia, schiena dritta.',
    ],
    mistakes: ['Busto che si inclina da un lato.', 'Spalle che salgono.', 'Raccogliere i pesi con la schiena arrotondata.'],
  },
  'Ab wheel': {
    cue: 'Bacino in dentro, la schiena non si incurva.',
    how: [
      'In ginocchio, ruota a terra sotto le spalle, braccia tese.',
      'Contrai gli addominali e i glutei.',
      'Fai rotolare la ruota in avanti finché riesci a tenere la schiena dritta.',
      'Torna indietro tirando con gli addominali.',
    ],
    mistakes: ['Schiena che si inarca in fondo.', 'Andare troppo lontano all’inizio.', 'Tornare spingendo il bacino indietro invece che con l’addome.'],
  },
  'Sollevamento gambe a terra': {
    cue: 'La zona lombare resta schiacciata a terra.',
    how: [
      'Sdraiato sulla schiena, gambe tese, mani sotto i glutei o lungo i fianchi.',
      'Premi la zona lombare a terra.',
      'Solleva le gambe tese fino a verticale.',
      'Scendi lentamente senza appoggiare i talloni.',
    ],
    mistakes: ['Schiena che si inarca in discesa.', 'Slancio per salire.', 'Lasciar cadere le gambe.'],
  },
}

export function exerciseTips(name: string): ExerciseTips | null {
  return EXERCISE_TIPS[name] ?? null
}

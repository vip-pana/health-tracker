# Health Tracker — Modulo Nutrizione (MVP)

> Stato: MVP (M0–M5) e fase 2 (M6–M9) completi · 2026-10-31

## 1. Obiettivo

Web app personale, self-hosted su un server di casa raggiungibile via Tailscale, per:

1. definire un **piano alimentare settimanale** con più opzioni intercambiabili per ogni pasto, costruito sul target calorico del profilo;
2. usare **alimenti comuni da supermercato** con valori nutrizionali di riferimento (niente catalogo da gestire);
3. fare la **lista della spesa** dalla settimana del piano;
4. registrare **cosa si è mangiato davvero** e riadattare il resto della giornata dopo uno sgarro.

Utente unico. Lo schema prevede comunque `user_id` sulle tabelle, così la futura distribuzione non richiede di riscrivere tutto.

### Fuori scope MVP

- Inserimento pasti da foto del piatto (la descrizione a parole c'è, vedi "Descrivi" in §5.3)
- Ricette composte
- App mobile nativa (si usa la PWA dal browser)
- Altri moduli: abitudini, salute (l'allenamento entra nella fase 2, §9)

## 2. Stack e deploy

Tutto TypeScript, runtime **Bun**:

- **Server**: Bun + Hono (API JSON sotto `/api`), che in produzione serve anche la SPA già buildata. Un processo solo.
- **DB**: SQLite tramite `bun:sqlite` + Drizzle ORM (schema e migrazioni in TS). File su bind mount. Backup ogni notte: copia locale (ultime 14) e copia cifrata su Cloudflare R2 (30 giorni).
- **Web**: React + Vite, TanStack Router e Query, Tailwind con componenti propri leggeri (`src/web/components/ui.tsx`).
- **Tipi condivisi** tra server e client (Hono RPC client), quindi niente contratti duplicati.
- **Deploy**: Docker Compose su `victus` (server di casa) con un nodo Tailscale dedicato, `https://health-tracker.tail134f9a.ts.net` (l'HTTPS serve per la PWA). Rilasci con Release Please: il merge della PR di release costruisce l'immagine e la mette in produzione da solo (backup, verifica, rollback in `scripts/deploy-release.sh`). I giorni sono quelli di Europe/Rome (`TZ`), anche per i limiti giornalieri del coach.
- PWA installabile sulla home del telefono.

## 3. Concetti

| Concetto | Significato |
| --- | --- |
| **Prodotto** | *Cosa è* un alimento: valori per 100 g/ml, barcode, formato. |
| **Piano** | *Cosa dovrei mangiare*: pasti e opzioni (il target arriva dal profilo). |
| **Diario** | *Cosa ho mangiato davvero*, giorno per giorno. |

## 4. Modello dati

### products
| Campo | Note |
| --- | --- |
| `name`, `brand` | |
| `barcode` | nullable, unique |
| `source` | `openfoodfacts` \| `manual` |
| `base_unit` | `g` \| `ml` |
| `kcal`, `protein`, `carbs`, `fat` | per 100 base_unit |
| `fiber`, `sugar`, `salt` | per 100, nullable |
| `piece_label`, `piece_size` | es. "vasetto" = 125 g, "uovo" = 60 g; nullable |
| `package_size` | quantità di una confezione in base_unit, nullable |
| `image_url` | da Open Food Facts, nullable |

**Frigo e scorte rimossi** (2026-11-01): le tabelle `stock_items` e `stock_movements` e il campo `diary_entries.stock_shortfall` sono stati eliminati (migrazione 0017) perché non servivano; mangiare non scala più nulla.

### plans
| Campo | Note |
| --- | --- |
| `name` | es. "Dieta autunno" |
| `is_active` | un solo piano attivo |

Dal 2026-10-31 il piano non ha più target suoi: c'è **un solo target**, quello del profilo (§9.1).

### meal_slots
Pasti **fissi** nell'MVP, in quest'ordine: colazione, spuntino, pranzo, merenda, cena. Sono un enum nel codice, non una tabella; diventeranno configurabili in futuro.

### meal_options
Appartengono a un piano (`plan_id`). Opzioni **intercambiabili** di uno slot, valide per qualsiasi giorno della settimana (es. "Pranzo A — pasta e tonno"). I totali di kcal e macro sono calcolati dagli item.

### meal_option_items
`meal_option_id`, `product_id`, `quantity` (in base_unit; la UI accetta anche "2 uova", convertito tramite `piece_size`).

### plan_schedule
Suggerimento settimanale: `plan_id`, `weekday` (1–7), `meal_slot`, `meal_option_id`. Indica l'opzione proposta di default (es. "lunedì pranzo = A") ma **non vincola**: nella giornata si può sempre scegliere un'altra opzione. Una cella vuota significa nessun suggerimento.

### body_weights
`date` (unique), `weight_kg`, `note` nullable. Al massimo una pesata al giorno: se ne inserisci un'altra, sovrascrive.

### diary_days
`date`, `day_type` (`normale` \| `allenamento`), che determina il target del giorno. `kcal_target` è uno snapshot del target del giorno (dal profilo), aggiornato a ogni modifica della giornata: lo storico resta corretto anche se il piano cambia dopo.

### diary_entries
| Campo | Note |
| --- | --- |
| `date`, `meal_slot_id` | |
| `kind` | `product` \| `quick` |
| `product_id`, `quantity` | per `kind = product` |
| `label` | per `quick`, es. "Pizza margherita fuori" |
| `meal_option_id` | se l'entry viene da un'opzione del piano, nullable |
| `kcal`, `protein`, `carbs`, `fat` | **snapshot** al momento dell'inserimento: correggere un prodotto in seguito non riscrive lo storico |
| `label` | per `product` è lo snapshot del nome del prodotto |

## 5. Flussi principali

### 5.1 Alimenti e prodotti (dal 2026-11-01, niente catalogo)
Non c'è più un catalogo da gestire: niente pagina Catalogo, scanner di barcode, Open Food Facts né lettura dell'etichetta (rimossi perché non servivano). Gli alimenti si scelgono dalla tabella di riferimento `server/coach/foods.ts` (~110 alimenti da supermercato con valori per 100 g); la prima volta che un alimento entra in un piano o in un pasto diventa un `product` (riusato poi per nome), perché piano e diario sono fatti di prodotti. Ricerca: `GET /api/foods?q=` (senza maiuscole e accenti); `POST /api/foods/:id/product` restituisce il prodotto. I 13 prodotti di prova importati da Open Food Facts sono stati cancellati.

### 5.2 Costruzione del piano
1. Il target calorico e i macro arrivano dal profilo (§9.1): il piano non li imposta.
2. Per ogni slot crea N opzioni, aggiungendo alimenti con le quantità.
3. Ogni opzione mostra kcal e macro. La vista del piano mostra il **range giornaliero** possibile (combinazione minima e massima delle opzioni) rispetto al target.
4. Si possono duplicare opzioni.
5. Griglia settimanale (giorni × pasti) per assegnare l'opzione suggerita a ogni cella. Il totale kcal di ogni giorno si confronta con il target.
6. **Lista della spesa** (scheda Spesa nella barra in basso): somma gli ingredienti dei pasti della griglia settimanale (tutta la settimana oppure da oggi a domenica) e raggruppa per reparto del supermercato (Frutta, Verdura, Pane e cereali, Legumi, Carne e pesce, Latticini e uova, Olio e frutta secca, Altro). Quantità arrotondate per eccesso: a pezzi per ciò che si compra a pezzi ("6 uova", "4 mele"), altrimenti in g/kg. Si spunta quello che si ha già o che si è preso (spunte salvate sul telefono) e si condivide come testo.

### 5.3 Giornata ("Oggi") — la schermata principale
- In alto, in una card compatta (i pasti sono il contenuto principale): anello piccolo con le kcal rimanenti, kcal consumate / target, tre barre sottili dei macro, toggle normale/allenamento.
- Pesata del giorno: input rapido in alto, se oggi non c'è ancora.
- I pasti sono card a fisarmonica: chiuse mostrano una riga (cosa hai mangiato con le kcal, o il suggerimento). Oggi si apre da sola quella dell'orario (colazione 5–10, spuntino 10–12, pranzo 12–15, merenda 15–18, cena dopo le 18); negli altri giorni sono tutte chiuse.
- Per ogni slot: in evidenza l'opzione suggerita da `plan_schedule`, le altre si aprono a tendina. Un tap su "Mangiato" e l'opzione si espande in `diary_entries`.
  - Prima di confermare si possono modificare le quantità o togliere/aggiungere prodotti (es. 100 g invece di 80 g).
- **Fuori piano / sgarro**: tre modi. **Alimento** (ricerca tra gli alimenti da supermercato); **Descrivi** (pasti senza etichetta, es. al ristorante: si scrive cosa si è mangiato, l'AI stima piatto per piatto porzione, kcal e macro, si correggono o tolgono le righe e si confermano come voci rapide con `estimated = true`, mostrate con l'etichetta "stima"); **Veloce** (nome + kcal, macro facoltativi).
  - La stima usa Regolo senza ragionamento (~2–3 s, una chiamata breve), porzioni e cotture da ristorante, nel dubbio per eccesso; le quantità condivise si dividono ("mezzo litro in due" = 250 ml). Conta nel tetto giornaliero dei messaggi al coach (50, tabella `ai_calls`). Il coach vede quanti pasti della settimana sono stime e tratta quelle kcal come approssimate.
- **Pasto saltato**: ogni pasto ancora vuoto ha "Salto" (`diary_days.skipped_slots`; registrare qualcosa in quel pasto lo toglie). Le kcal del pasto saltato vanno ai pasti rimasti: le porzioni del piano crescono in proporzione (kcal rimaste / kcal dei piatti suggeriti rimasti), al massimo +40% per pasto, e "Mangiato" parte dalle quantità già aumentate (arrotondate a 5 g). Il coach vede i pasti saltati: nella revisione settimanale quanti e quali, e se nei giorni con un salto le kcal sono state recuperate (entro il 10% del target) oppure no; non critica mai il salto in sé, giudica il totale della giornata e, se manca, suggerisce pasti rimasti più abbondanti partendo dalle proteine.
- **Riadattamento**: dopo ogni inserimento le kcal rimanenti si ricalcolano. Per gli slot non ancora consumati, le opzioni sono ordinate per quanto si adattano al rimanente, e quelle che sforano sono evidenziate.
- Le entry si possono modificare o cancellare.

## 6. Schermate

1. **Oggi**: diario + piano del giorno (home)
2. **Piano**: target, slot, opzioni
3. **Spesa**: lista della spesa della settimana del piano
4. **Storico**: calendario/settimana con kcal reali vs target, grafico del peso (media mobile a 7 giorni)

### Struttura (dal 2026-10-31)
L'app è divisa in tre aree, con tre schede a tutta larghezza in alto (sinistra → destra) e una barra in basso propria per ciascuna:
- **Alimentazione** (arancio): Oggi · Piano · Spesa · Storico (kcal).
- **Progressi** (azzurro), al centro: Andamento · Misure · Profilo.
- **Allenamento** (volt): Oggi · Schede · Statistiche.
- L'app riapre l'ultima area usata (`/` reindirizza); la prima volta parte da Progressi.
- **Chat con il coach sempre a portata di pollice**: una bolla rialzata all'estremità destra della barra in basso, in tutte e tre le aree. La chat resta nell'area da cui la apri (colore e barra) e "Indietro" riporta dove eri.
- **Tutto il coach sta nella chat** (non c'è più una pagina Coach). La chat è a schermo intero (niente barre dell'app) e segue lo spazio visibile: con la tastiera aperta si alza solo il campo di scrittura. Campo a una riga che cresce fino a ~5, invio con la freccia; il **+** apre le tre azioni **Revisione settimanale · Nuovo piano · Nuova scheda** (ciò che è scritto nel campo diventa la richiesta). Risposte del coach in testo pieno, messaggi dell'utente in fumetto; chat vuota con saluto e domande d'esempio. La revisione risponde con una card dei numeri calcolati e poi una card per la bozza del piano e una per la scheda; ogni card segue la bozza da "in preparazione" a "da approvare" (o errore) e apre la bozza. Lo storico delle proposte si apre da "Proposte" in un pannello dal basso. Le azioni rapide contano come proposte, non come messaggi.
- Stile scuro e sportivo: sfondo nero, titoli e numeri grandi in carattere condensato maiuscolo (Barlow Condensed, testo in Inter, entrambi locali), bottoni a pillola, anelli di avanzamento.

### Impostazioni e tema
Ingranaggio accanto alle linguette delle aree (raggiungibile da tutte, non cambia area). Una schermata: **Tema** (Scuro / Chiaro / Sistema = segue il telefono, anche al cambio), **Suoni dei timer** e **Vibrazione** on/off, scorciatoie a "Dati, obiettivo e preferenze" e alla configurazione guidata, **Aggiorna l'app** (toglie service worker e cache e ricarica: rimedio quando il telefono mostra una versione vecchia), data della versione e crediti delle immagini. Sono preferenze del dispositivo (localStorage), non del profilo. Il tema chiaro usa gli stessi ruoli di colore con valori chiari; i colori delle aree hanno tonalità scure per il testo; i disegni Everkinetic restano neri su bianco.

### Progressi
- **Andamento**: obiettivo con anello di avanzamento (partenza = prima pesata, adesso = media 7 giorni, obiettivo = peso obiettivo del profilo); tendenza reale = pendenza ai minimi quadrati delle pesate delle ultime 4 settimane (serve almeno una settimana di dati) contro il ritmo previsto dai target; stima delle settimane all'obiettivo solo se la tendenza va nella direzione giusta; grafico del peso con la linea dell'obiettivo (se entro 8 kg); misure con la variazione dall'inizio; costanza (giorni in target e allenamenti fatti nelle ultime 4 settimane); forza (massimale stimato migliore delle ultime 4 settimane contro le 8 precedenti).
- **Misure** (`body_measurements`, una serie al giorno, tutte facoltative): vita, fianchi, petto, braccio, coscia, % grasso. Per la ricomposizione dicono più del peso.
- **Progressi senza scroll verticale**: Andamento, Misure e Profilo stanno in una schermata; i contenuti sono card a tutta larghezza che si scorrono di lato una alla volta (schede in alto, o frecce quando le card sono più di 4). Andamento: Obiettivo · Corpo (peso e misure insieme) · Costanza. Profilo: Tu (target e dati) · Cibo · Allenamento; "Come è calcolato" si apre in un pannello dal basso. I testi lunghi stanno su due righe (una sugli schermi bassi): il testo completo è in Modifica. Misure: una card per data, dalla più recente, con la variazione dalla volta prima e dall'inizio.
- **L'area Progressi è in sola lettura**: Andamento, Misure e Profilo mostrano i dati; per cambiarli si apre una pagina dedicata ("Modifica profilo", "Aggiungi o correggi misure", con scelta della data ed eliminazione).
- Foto del fisico: non ancora (archiviazione e privacy da decidere).

## 7. Milestone

| # | Contenuto | Risultato |
| --- | --- | --- |
| M0 ✅ | Scaffold progetto, Docker, Tailscale, PWA shell | App vuota raggiungibile dal telefono |
| M1 ✅ | Catalogo + integrazione Open Food Facts + scanner (rimossi il 2026-11-01) | Scansiono un prodotto e lo salvo |
| M2 ✅ | Stock + flusso spesa + movimenti (rimosso il 2026-11-01) | Il frigo è in app |
| M3 ✅ | Piano: target, opzioni, griglia settimanale dei suggerimenti | La dieta è in app |
| M4 ✅ | Oggi: diario, consumo opzioni, sgarri, riadattamento, pesata | Uso quotidiano |
| M5 ✅ | Storico settimanale + grafico del peso | Vedo l'aderenza al piano |
| M6 ✅ | Profilo, obiettivo e fabbisogno calcolato (§9.1) | L'app sa chi sono e cosa voglio |
| M7 ✅ | Allenamento: esercizi, schede, registro sessioni, progressione (§9.2) | Mi alleno con l'app |
| M8 ✅ | Coach AI: generazione di piano alimentare e scheda come bozze da approvare (§9.3) | L'AI mi costruisce il piano |
| M9 ✅ | Coach AI: revisione settimanale e chat con il contesto dei miei dati (§9.4) | Il piano si adatta a come va |

## 8. Decisioni

- Pasti fissi (5) nell'MVP, configurabili in futuro.
- Suggerimento settimanale (`plan_schedule`) non vincolante.
- Peso corporeo nell'MVP. La tabella `body_weights` appartiene al core, perché la useranno anche gli altri moduli.
- Stack TS + Bun. In futuro anche `wealth-tracker` migrerà a TS.
- Le quantità si inseriscono in confezioni, pezzi o g/ml.
- Riadattamento: le kcal rimanenti si dividono tra gli slot ancora vuoti in proporzione alla media delle loro opzioni; le opzioni si ordinano per distanza da quella quota. Un'opzione "sfora" se, anche scegliendo l'opzione più leggera in tutti gli altri slot ancora vuoti, si supera il target. In evidenza resta l'opzione suggerita dalla griglia (o, se manca, la più adatta).
- Modificare la quantità di un'entry di prodotto riscala lo snapshot in proporzione.
- Storico: un giorno è "in target" se le kcal stanno entro ±10% del target; il giorno in corso non conta nell'aderenza. La media mobile del peso è su 7 giorni di calendario (non 7 pesate), quindi i buchi pesano meno.
- Il primo piano creato diventa attivo; eliminando il piano attivo diventa attivo quello aggiornato più di recente.
- Nella griglia settimanale un giorno è "in linea" se il totale sta entro ±5% del target.

## 9. Fase 2: profilo, allenamento, coach AI

Obiettivo: l'app non registra soltanto, ma **costruisce e adatta** il piano alimentare e quello di allenamento a partire da chi sono e da come va. Principio: **i numeri li calcola il codice, l'AI propone e motiva, io approvo**.

### 9.1 Profilo (M6)
Tabella `user_profile` (core, una riga per utente):
- dati: data di nascita, sesso, altezza; il peso viene da `body_weights` (media mobile);
- livello di attività fuori dall'allenamento (sedentario … molto attivo);
- obiettivo: `dimagrire` \| `mantenere` \| `massa` \| `ricomposizione`, con ritmo desiderato (kg/settimana) ed eventuale peso obiettivo;
- alimentazione: pasti al giorno, cibi esclusi (allergie, intolleranze, non graditi), preferenze, note libere;
- allenamento: esperienza (principiante/intermedio/avanzato), giorni a settimana, minuti per sessione, dove (palestra, casa, all'aperto), attrezzatura disponibile, infortuni e limitazioni, note libere.

Calcoli deterministici, mostrati con la formula:
- metabolismo basale con Mifflin-St Jeor, TDEE = BMR × fattore di attività;
- target kcal dall'obiettivo e dal ritmo (≈ 7700 kcal per kg), con **limiti di sicurezza nel codice**: mai sotto il BMR, perdita massima ~1% del peso a settimana, surplus massimo +15%;
- macro di default: proteine in base all'obiettivo (dimagrire 2,0 · mantenere 1,6 · massa 1,8 · ricomposizione 2,2 g/kg), grassi almeno 0,8 g/kg o il 25% delle kcal, il resto carboidrati;
- ricomposizione = deficit fisso del 10% sul fabbisogno; ritmi di default: dimagrire 0,5 kg/sett., massa 0,25 kg/sett.;
- peso usato nei calcoli: media delle pesate nei 7 giorni fino all'ultima;
- **Un solo target in tutta l'app** (Oggi, Piano, settimana, coach, storico): quello calcolato dal profilo, che si aggiorna da solo quando cambiano peso o profilo. Si somma l'eventuale **aggiustamento del coach** (`kcal_adjustment` sul profilo, con la nota che lo spiega), annullabile da "Modifica profilo"; mai sotto il basale; carboidrati che assorbono la differenza.
- Giorni di allenamento: si aggiunge la stima delle sessioni concluse; se non ce ne sono, quella di una sessione tipica del profilo (pesi per i minuti a sessione).

### 9.0 Configurazione guidata (wizard)
Alla prima apertura (profilo vuoto) parte un percorso a passi, riapribile da Profilo: chi sei (sesso, nascita, altezza, peso di oggi, giornata tipo) → obiettivo → alimentazione (cibi esclusi, preferenze, note) → allenamento (esperienza, giorni, minuti, luoghi, attrezzatura per luogo) → cosa vuoi ottenere e infortuni → i tuoi numeri. Cinque passi, ognuno pieno ma senza scroll. Ogni passo sta in uno schermo senza scroll verticale (verificato da 375×667 in su); le scelte multiple (luoghi, attrezzatura) sono righe di chip che scorrono in orizzontale. L'ultimo passo applica i target al piano e, con un tocco, chiede al coach la prima scheda. "Salta" non lo ripropone più su quel dispositivo.

### 9.2 Allenamento (M7)
Tre tipi: **pesi**, **corpo libero**, **cardio** (corsa e simili).

Modello:
- `exercises`: nome, tipo (`pesi` \| `corpo_libero` \| `cardio`), gruppi muscolari, attrezzatura richiesta, note tecniche. Catalogo iniziale precaricato (seed), estendibile.
- `training_programs`: nome, obiettivo, durata in settimane, `is_active` (una attiva), origine (`manuale` \| `ai`).
- `program_days`: giorni della scheda (es. "A — Spinta"), con giorno della settimana suggerito (non vincolante, come `plan_schedule`).
- `program_exercises`: per pesi e corpo libero serie, range di ripetizioni, carico o RPE target, recupero; per il cardio durata, distanza, passo o zona di frequenza cardiaca, tipo (fondo lento, ripetute…).
- `workout_sessions`: data, giorno della scheda (nullable per sessioni libere), durata, fatica percepita (RPE 1–10), note.
- `workout_sets`: esercizio, numero serie, ripetizioni, carico kg; per il cardio distanza, tempo, FC media.

Flussi:
- **Allenati oggi**: apro il giorno suggerito, vedo i target e l'ultima volta (carichi e ripetizioni), segno le serie una per una con il timer di recupero.
- **Progressione** (calcolata dal codice): doppia progressione per i pesi (tutte le serie al massimo del range → carico +2,5 kg, o +5% sui multiarticolari, alla volta successiva); per il corpo libero più ripetizioni, poi una variante più difficile; per il cardio volume settimanale +10% al massimo.
- **La fatica (RPE di sessione) entra nei calcoli**:
  - *progressione*: conta la fatica dell'ultima sessione in cui si è fatto quell'esercizio. Serie tutte al massimo ma fatica ≥ 9 → stesso carico/ripetizioni/secondi, "consolida"; fatica ≤ 5 → passo doppio (+5 kg o +10% sui multiarticolari, +4 ripetizioni, +10 s). È la fatica della sessione intera, non del singolo esercizio.
  - *avviso di sovraccarico* (`fatigueAlert`): ultime due sessioni valutate a 9–10, o ultime tre tutte a 8+ → in Oggi una riga ambra "Fatica alta di recente" e la versione preselezionata è Corto.
  - *kcal*: i MET fissi sono scalati per 0,7 + 0,06 × fatica (5 = invariato, 10 ≈ +30%, 1 ≈ −25%); non per la corsa con distanza, dove la velocità dice già l'intensità.
- Una sessione registrata rende automaticamente il giorno del diario un giorno di `allenamento`.
- **Storico**: volume settimanale per gruppo muscolare, record personali, km a settimana e passo medio.

Versioni e luoghi (dal 2026-10-31):
- **Ogni giorno della scheda ha tre versioni annidate**: corto ⊂ medio ⊂ lungo. Ogni riga ha `min_level`/`max_level` (1 corto, 2 medio, 3 lungo); la stessa riga può ripetersi con valori diversi per versione (es. corsa 15'/25'/35') purché gli intervalli non si sovrappongano. Tempi: medio = minuti a sessione del profilo, corto = 60% (min 20'), lungo = 150%. Si sceglie la versione quando si inizia la sessione.
- **Attrezzatura per luogo**: la palestra ha tutto; per casa e all'aperto si indica cosa c'è (`equipment_by_place`).
- **Una scheda sola per tutti i luoghi**: il coach sceglie gli esercizi per il luogo principale (il primo del profilo); per gli altri l'app sostituisce. Nella bozza e in Allenamento → Oggi si sceglie il luogo e si vede la giornata come sarà lì ("al posto di …", oppure "da saltare" se non c'è alternativa). In una stessa giornata un sostituto non si ripete se ne esiste un altro. Il tappetino non è un requisito (plank, dead bug, ponte glutei si fanno anche senza).
- **Alternative calcolate dal codice**: ogni esercizio ha uno schema di movimento (`pattern`: squat, hinge, affondo, glutei, spinta/tirata orizzontale e verticale, spalle, bicipiti, tricipiti, polpacci, core, condizionamento, corsa, cardio). All'inizio della sessione si sceglie il luogo e ogni esercizio non fattibile lì viene sostituito dal primo dello stesso schema fattibile (stesso tipo, poi stessa natura multi/monoarticolare); "Cambia esercizio" mostra tutte le alternative. Le sostituzioni manuali sono salvate nella sessione (`swaps`).
- Il coach costruisce le tre versioni; il codice rifiuta versioni sovrapposte, non annidate, troppo corte (< 60% del tempo) o troppo lunghe (> 125%), ed esercizi non fattibili in nessun luogo; segnala i luoghi in cui un esercizio non ha alternative.

**Allenamento → Oggi** (una schermata, dal 2026-11-01) mostra uno solo di tre stati:
- *nulla fatto oggi*: tempo (Corto/Medio/Lungo con i minuti) e luogo, una card grande con la giornata con gli esercizi del luogo e "Inizia"; "Sessione libera" come link. Sotto, la settimana intera (Lun–Dom, oggi = "Oggi"): i giorni in cui la scheda prevede allenamento sono nel colore dell'area, gli altri neutri ma sempre toccabili (dal 2026-11-04). Un giorno previsto apre il suo allenamento; un giorno senza allenamento mostra "Riposo" con l'elenco dei giorni della scheda (prima il prossimo della rotazione) da fare lo stesso. Se nessun giorno della scheda ha un giorno della settimana, i chip restano G1, G2… a rotazione;
- *sessione in corso*: solo "Riprendi" (con versione, luogo e serie fatte) e "Annulla sessione";
- *fatto oggi*: riepilogo (durata, fatica, kcal), "Vedi la sessione" e un discreto "Allenati di nuovo".
**La fatica si legge sempre in parole** (`shared/effort.ts`, componente `Effort`): numero, nome del livello ("9 · Estrema"), barra a 10 tacche (colore dell'area fino a 6, ambra 7–8, rosso 9–10) e, dove c'è spazio, la descrizione ("Quasi al massimo, qualche parola a fatica"). In Statistiche ogni sessione recente è una card: nome, data, versione e luogo, durata · esercizi · serie · kg sollevati · km · kcal, fatica e nota. Una sessione conclusa si apre su un riepilogo: durata, serie, volume (o km), kcal, fatica (tocco = modifica), nota ed elenco degli esercizi fatti con le serie ("10 · 10 · 10 × 14 kg", "30 · 30 · 25 s") e quanti sono stati saltati. Anche "Fatto oggi" in Oggi mostra la fatica in parole.
**Schede** (`/allenamento/schede/:id`): la scheda si legge, non è un modulo. Una card per giorno (di lato, linguette con il giorno della settimana), ogni esercizio una riga toccabile (prescrizione compatta e versioni). Ogni modifica avviene in un foglio dedicato e si salva subito: esercizio (serie, ripetizioni o secondi, kg, recupero; per il cardio minuti, km, passo, zona, tipo; versioni; note; "Togli dalla scheda"), giorno ("Modifica": nome, giorno suggerito, "Elimina giorno"), scheda ("Dettagli": nome, obiettivo, settimane, note, "Rendi attiva", "Elimina scheda"); "+ Esercizio" su ogni giorno e una card "+" per aggiungere un giorno. Ogni rimozione chiede conferma. Una nuova scheda parte dal solo nome e da un giorno vuoto. Le etichette dei campi stanno su una riga (allineati anche affiancati).
**Sessione libera = scegli l'attività** (foglio "Cosa fai oggi?", `ACTIVITIES` in `shared/training.ts`, colonna `workout_sessions.activity`): corsa, camminata, bici, corda (aprono la card dell'esercizio cardio corrispondente: minuti — vuoti = tempo trascorso —, km, FC); nuoto, HIIT, padel/tennis, calcetto, basket/volley, arrampicata, yoga/mobilità (una card sola con l'icona, il cronometro grande e "Termina"); pesi a scelta (card "Da cosa parti?" con la ricerca del primo esercizio). Il nome dell'attività diventa il nome della sessione. Kcal: senza dati più precisi (nessuna serie, o cardio senza km) si usa il MET dell'attività, scalato dalla fatica.
**Registra attività** (dal 2026-11-03): per un'attività fatta fuori dall'app (una corsa con il Watch, una partita di padel). Link "Registra attività" in Allenamento → Oggi (accanto a "Sessione libera", e nei riepiloghi "Fatto oggi" e "Nessuna scheda"). Si sceglie l'attività dallo stesso elenco della sessione libera, poi il giorno (Oggi, Ieri o un altro giorno passato, mai futuro), i minuti e, per corsa, camminata, bici e corda, km e FC media facoltativi (il passo si vede mentre si scrive), più la nota per il coach. `POST /api/training/sessions/log` crea una sessione già conclusa con la serie cardio dell'esercizio dell'attività (così i km contano nelle statistiche e nel tetto settimanale), stima le kcal come per le sessioni dell'app e rende quel giorno un giorno di allenamento. Dopo si apre la schermata della fatica (✕ la salta).
Il server non apre una seconda sessione se quella di oggi è ancora aperta: "Inizia" riapre quella. Le ultime sessioni stanno in Statistiche. Prescrizione compatta ovunque: "3×8–12 · 90″", "3 serie · 45″".

**Sessione in corso — a storie** (schermo intero, senza barre dell'app; ✕ esce e la sessione resta aperta). In alto un segmento per esercizio, riempito dalle serie fatte, più il segmento "Fine"; cronometro della sessione. Una card per esercizio, si scorre di lato o con i pulsanti:
- nome, "al posto di …" e "Cambia" (alternative in un foglio), prescrizione **per esteso** ("3 serie × 10–12 rip · rec 90″", nelle liste compatte resta "3×10–12 · 90″") con una ⓘ che apre "Cosa significa" con i numeri dell'esercizio (serie, ripetizioni e doppia progressione, secondi di tenuta, carico, RPE, recupero; per il cardio durata, distanza, passo, zona), ultima volta, suggerimento di progressione;
- pallini delle serie previste accanto alla prescrizione, le serie fatte come pastiglie (tocco = elimina); la testata è compatta ("Cambia" sulla riga del titoletto) perché lo spazio libero va alle foto;
- ripetizioni e kg con − / + (kg a passi di 2,5 per i pesi), precompilati da serie precedente → suggerimento → target; un pulsante "Serie 2 di 3 fatta ✓";
- dopo ogni serie il recupero prende il posto degli input (conto alla rovescia, +15″, Salta, vibrazione);
- raggiunte le serie previste niente recupero: "Esercizio completato — basta così" e il pulsante principale diventa "Prossimo esercizio →"; "+ Serie extra" resta possibile ma discreto. Il cardio si salva in un colpo (minuti, km, FC).
- **Immagini dell'esercizio**: tra le informazioni e gli input, due immagini (posizione iniziale e finale) che si alternano in dissolvenza come un'animazione lenta; un tocco le ferma. Due fonti, scaricate nell'app (`public/exercises/<media>/`, 600 px) e tenute in cache dal service worker dopo la prima volta: **Everkinetic** (disegni anatomici a tratto, [CC BY-SA 4.0](https://github.com/everkinetic/data), mostrati invertiti — tratto bianco su nero — con il credito "Everkinetic · CC BY-SA"), preferita quando il disegno corrisponde davvero all'esercizio (23 esercizi); altrimenti foto di [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (pubblico dominio). `exercises.media` = `ek-NNNN` o l'id free-exercise-db, impostato dal seed; `bun scripts/exercise-images.ts` scarica le mancanti e toglie le cartelle non più usate. Senza corrispondenza (Hollow hold, Burpees, Pike push-up, quasi tutti gli elastici, corsa all'aperto, esercizi creati a mano) niente immagine.
- **Esercizi a tenuta** (`exercises.timed`: Plank, Plank laterale, Hollow hold): niente ripetizioni da contare. Si sceglie quanti secondi tenere (−/+ 5 s, precompilati dalla progressione), "▶ Via" fa partire un 3-2-1 e poi il cronometro, che al raggiungimento dell'obiettivo **si ferma da solo**, salva la serie e fa partire il recupero ("Stop" prima salva i secondi tenuti; Impostazioni → "Plank oltre il tempo" lo fa continuare fino a Stop). Per questi esercizi `reps_min`/`reps_max` della scheda e `reps` della serie sono **secondi** (fino a 600); progressione: tutte le serie al massimo → +5 s. Etichetta "3×30–45 s · rec 45″".
- **Esercizi per lato** (`exercises.sided`, dal 2026-11-02: Plank laterale, Affondi, Affondi con manubri, Squat bulgaro, Hip thrust e Stacco rumeno monopodalici, Rematore con manubrio): ripetizioni e secondi sono il **totale** dei due lati, metà per lato ("12 rip. · 6 per lato", etichetta "metà per lato"). A tempo: primo lato, 5 s di conto alla rovescia "Cambia lato", secondo lato, poi si salva il totale (−/+ 10 s). Il coach lo sa (flag `sided` nella lista esercizi e regola nel prompt).
- **Durante la sessione** (dal 2026-11-02): ripetizioni e carico si vedono come riepilogo grande ("12 rip. · 20 kg"), i selettori si aprono solo con "Modifica" (ripetizioni più grandi del carico). Dopo l'ultima serie prevista si passa **da soli** all'esercizio successivo, con il recupero (quello dell'esercizio appena finito) che parte lì prima della prima serie; tornando indietro su un esercizio finito restano possibili le serie extra. Il recupero in corso resta salvato sul dispositivo anche se l'app viene chiusa. "Cambia" c'è sempre: alternative con lo stesso movimento e in più la ricerca in tutto il catalogo. Ogni serie ricorda lo slot della scheda (`workout_sets.planned_exercise_id`: id dell'esercizio previsto, 0 = fuori scheda, null = serie precedenti, assegnate per esercizio), così un esercizio fatto due volte nella stessa sessione (fuori scheda e come sostituto) ha due card distinte. Esercizi senza foto mostrano "Come si fa" (`exercises.notes`). Varianti aggiunte: piegamenti a braccia larghe, a diamante, con piedi rialzati (foto free-exercise-db); pike push-up, hollow hold e burpees con la descrizione.
- **Notifica a fine recupero** (Web Push): quando l'app va in background durante un recupero, chiede al server di notificare alla fine (`POST /api/push/timer`, timer in memoria nel server) e annulla quando torna in primo piano. Su iPhone solo con l'app aggiunta alla schermata Home e dopo il permesso (Impostazioni → "Notifica a fine recupero", oppure "Avvisami anche quando sono in un'altra app" sotto il recupero). Chiavi VAPID generate una volta in `vapid.json` accanto al database; il subject è l'origine https dell'app. Tabella `push_subscriptions`.
- **Riscaldamento e defaticamento** (dal 2026-11-03, `shared/routines.ts`): li calcola l'app dagli esercizi della giornata, non il coach, quindi valgono per ogni scheda e senza chiamate AI. Riscaldamento: un minuto o due per alzare i battiti (marcia o jumping jack; nei giorni di corsa camminata veloce e corsa lentissima) e poi esercizi dinamici per i movimenti del giorno, nell'ordine degli esercizi (squat lenti, good morning, gatto-mucca, Y-T-W…), più il consiglio di 1–2 serie leggere del primo esercizio con i pesi. Defaticamento: camminata lenta e respiro, poi allungamenti statici dei muscoli lavorati (30″ per lato). Durata secondo la versione (circa 4/5/6 minuti il riscaldamento, 4–5 il defaticamento); niente attrezzatura, quindi vanno bene in ogni luogo. Nella sessione sono la prima storia e quella prima di "Fine": "▶ Inizia" li guida uno dopo l'altro con il timer (bip negli ultimi 3 secondi, "cambia lato" a metà degli esercizi per lato, Pausa, Avanti); finiti si segnano fatti (`workout_sessions.warmup_done`/`cooldown_done`) e si passa oltre da soli, "Salta" va avanti senza segnarli. La sessione si apre sul riscaldamento finché non c'è nessuna serie. In Oggi la card della giornata li mostra in cima e in fondo con i minuti; il riepilogo dice se sono stati fatti o saltati. Il coach non mette righe di riscaldamento o stretching nelle schede; la stima dei minuti di una giornata conta 10 minuti per entrambi.
- **Nota per il coach** a fine allenamento (schermata della fatica): il coach legge le note delle ultime sessioni (`sessionNotes`) in chat e quando prepara la scheda (un esercizio saltato o da cambiare non deve tornare uguale).
- card finale: esercizi fatti, serie, minuti trascorsi e "Termina allenamento", che chiude subito la sessione (il cronometro si ferma, durata = tempo trascorso); da qui anche "+ Esercizio fuori scheda" ed "Elimina".
- **Fatica, fuori dalla sessione** (`/allenamento/fatica/:id`, schermo intero come Nike Run Club): numero grande, nome del livello e descrizione (1 molto facile … 6 impegnativa "respiro affannoso, poche parole" … 10 massimale), slider a tutta larghezza in basso da trascinare o toccare; durata e nota in un foglio; ✕ salta, ✓ salva e torna a Oggi. "Modifica fatica e note" di una sessione conclusa riapre questa schermata. All'apertura si parte dal primo esercizio non ancora completato. Lo schermo resta acceso (Wake Lock) durante la sessione. **Suoni** (Web Audio, nessun file): bip negli ultimi 3 secondi di ogni timer — 3-2-1 prima della tenuta, fine del recupero, ultimi secondi prima dell'obiettivo della tenuta — e un bip lungo allo scadere; i numeri "battono" negli stessi secondi. Interruttore audio nella testata della sessione (ricordato sul dispositivo). Su iPhone l'interruttore silenzioso li spegne.

Decisioni M7:
- Giorno suggerito: quello assegnato al giorno della settimana; altrimenti il successivo all'ultimo giorno fatto (rotazione); altrimenti il primo.
- Una sessione si crea quando la inizio e le serie si salvano una per una (niente perso se il telefono si blocca). La durata vuota = tempo trascorso dall'inizio.
- Kcal della sessione stimate con i MET al netto del riposo (pesi 5, corpo libero 4, cardio 8; per la corsa dalla velocità, 6–14). Nei giorni con sessioni concluse la stima **sostituisce** il delta fisso del piano.
- Eliminare l'unica sessione di un giorno lo riporta a giorno `normale`.
- Recupero tra le serie: timer con vibrazione, default 90 s se la scheda non lo specifica.
- Catalogo esercizi precaricato all'avvio (~50, nomi in italiano); l'attrezzatura usa gli stessi nomi del profilo.

### 9.3 Coach AI: generazione (M8)

**Piano alimentare = una settimana varia** (dal 2026-10-31): il coach deve dare almeno 4 opzioni diverse per ogni pasto principale (colazione, pranzo, cena; idealmente una per giorno) e 2–4 per gli spuntini, e un calendario lunedì→domenica che le usa tutte, senza lo stesso pranzo o cena due giorni di fila; con meno opzioni la bozza torna al modello (fino a 2 tentativi), e il codice sposta comunque un pranzo/cena ripetuto il giorno dopo. La bozza si sfoglia per giorno (Sintesi, Lun … Dom): ogni pasto con l'opzione di quel giorno, ingredienti per intero e totali della giornata. Approvando, il calendario diventa la settimana del piano (Piano → Settimana). Ogni opzione è un **piatto** con un nome da piatto e una fonte proteica e di carboidrati diverse dalle altre dello stesso pasto; **lo stesso alimento non compare in due pasti dello stesso giorno** (condimenti sotto i 20 g esclusi; controllato dal codice, altrimenti la bozza torna al modello); uova al massimo una volta al giorno. Ogni pasto del giorno è una card (piatto previsto e ingredienti, "+N piatti ›"): toccandola si apre il pasto con il piatto del giorno e tutti gli altri piatti con i loro ingredienti, intercambiabili (stesse calorie). **Il coach non usa più il catalogo** (dal 2026-10-31): costruisce il piano con alimenti comuni da supermercato presi da una tabella di riferimento nel codice (`server/coach/foods.ts`, ~95 alimenti con valori per 100 g da tabelle pubbliche CREA/USDA: cereali, pane, legumi, carni, pesce, latticini, frutta, verdura, frutta secca, condimenti); il modello sceglie gli id e le quantità, i valori nutrizionali vengono sempre dalla tabella. Il calendario lo sistema anche l'app: per ogni giorno sceglie, a partire dalla scelta del modello, l'opzione che non ripete alimenti già nella giornata. Approvando, gli alimenti usati diventano prodotti (riusando quelli con lo stesso nome), così il diario funziona come prima. Le bozze precedenti (fatte sul catalogo) restano approvabili. **Preparazione**: ogni piatto ha 2–4 passaggi scritti dal coach (solo con i suoi ingredienti più sale, spezie, erbe, limone, aceto; niente quantità, che l'app riproporziona), mostrati nel foglio del pasto e nella pagina dell'opzione del piano (`meal_options.prep`) sempre con la dicitura "indicazione del coach — suggerita dall'AI, non è una ricetta verificata". **Stagionalità**: frutta e verdura in `foods.ts` hanno i mesi di stagione in Italia (zucca, cavolo nero, verza, radicchio, finocchi, carciofi, agrumi, cachi d'inverno/autunno; pomodori, zucchine, peperoni, melanzane, pesche, albicocche, anguria, melone d'estate…); al coach si passano il mese e la stagione e solo gli alimenti di stagione, con l'indicazione di piatti adatti (caldi, zuppe, legumi, forno in autunno/inverno; insalate, piatti freddi, grigliati in primavera/estate). Un alimento fuori stagione rimanda la bozza al modello. La sintesi della bozza dice per quale stagione è ("di stagione: autunno · ottobre"). I piani alimentari si generano **senza "thinking"** del modello: con le preparazioni il ragionamento esauriva da solo il limite di token; così ~30 s e ~5k token a tentativo, e gli errori li prende il ciclo di verifica.
- Provider: **Regolo** (UE, zero data retention), stesso client OpenAI-compatibile della lettura etichette. Modello da scegliere con un benchmark su casi reali (qualità del piano, rispetto dei vincoli, tempi); per la pianificazione il ragionamento può restare attivo, perché non serve una risposta immediata.
- I dati partono **solo quando lo chiedo io** (pulsante); ogni invio è registrato.
- Input: profilo, target calcolati (§9.1), catalogo prodotti con valori, storico recente (aderenza, peso), catalogo esercizi, sessioni recenti.
- Output: **JSON strutturato** validato con zod, che riferisce **solo ID esistenti** (prodotti, esercizi), più una spiegazione in italiano. Il server poi:
  - ricalcola kcal e macro dai dati veri (non si fida dei numeri del modello);
  - verifica i vincoli: target e limiti di sicurezza, cibi esclusi, attrezzatura, giorni e minuti disponibili, infortuni dichiarati;
  - se qualcosa non torna, richiede una correzione al modello (massimo 2 tentativi), altrimenti mostra la bozza con gli avvisi.
- Se servono prodotti che non ho in catalogo, la proposta li elenca come "da aggiungere" invece di inventare valori nutrizionali.
- **Kcal giuste per costruzione**: il codice divide il target tra i pasti usati (colazione 20%, spuntino 10%, pranzo 30%, merenda 10%, cena 30%, rinormalizzati) e riscala le porzioni di ogni opzione sul suo budget (fattore 0,5–2; pezzi interi se il prodotto ha un pezzo, altrimenti multipli di 5 g). Il modello sceglie gli abbinamenti, non i numeri finali.
- Validazione: id esistenti, cibi esclusi (match sul nome), budget del pasto ±15% dopo la riscalatura, proteine medie ≥ 85% del target; per la scheda attrezzatura disponibile (in palestra non è un vincolo), giorni ≤ disponibili, durata stimata ≤ minuti +25%. Ciò che resta irrisolto dopo 2 correzioni compare come avviso sulla bozza.
- **Tempo massimo** (dal 2026-11-03, dopo una scheda rimasta "in preparazione" oltre 10 minuti): una bozza ha al massimo 6 minuti per tutti i suoi tentativi insieme (di solito ~150 s), e ogni chiamata all'AI si interrompe se non risponde entro il tempo rimasto (anche a risposta iniziata). Se scade una correzione resta la bozza precedente, con i problemi non risolti come avvisi; se scade il primo tentativo la bozza va in errore e la card offre "Riprova". Una bozza rimasta `in_corso` (per esempio dopo un riavvio del server) passa in errore un minuto dopo la scadenza, anche solo riaprendo la chat. Chat e stima "Descrivi" restano a 120 s e 60 s.
- **Limiti di costo** (lato server, `coach/limits.ts`): una sola generazione alla volta (le nuove richieste, anche quelle nate dalla chat, sono rifiutate finché una è `in_corso`); al massimo 10 proposte e 50 messaggi in chat al giorno. L'app disattiva i pulsanti mentre il coach lavora e avvisa quando restano poche proposte.
- La generazione è asincrona (1–2 minuti): la richiesta crea la proposta `in_corso`, il client la interroga; dopo 15 minuti senza risposta va in `errore`.
- **Benchmark del 2026-10-31** sul catalogo reale (13 prodotti, molto povero di basi) e un profilo di prova (dimagrire, casa + aperto, spalla dolorante, 10 km a marzo): la chiave Regolo accede solo a `qwen3.5-122b` (gli altri modelli rispondono 401). Scheda: valida in 1–2 tentativi, 40–85 s, rispetta attrezzatura, spalla e tempi; prudente sul volume di corsa. Piano: in budget dopo 3 tentativi, 85–105 s; con un catalogo così povero gli abbinamenti sono a volte strani, ma elenca correttamente cosa manca (cereali, verdure, frutta, proteine magre). Ragionamento attivo per la generazione. Il modello si cambia con `COACH_MODEL`.
- **Cambio modello del 2026-11-01**: chiave Regolo dedicata a Health Tracker (separata da Wealth Tracker), con abilitato solo `glm5.2`, il modello più forte del listino (€2,00 input / €5,20 output per milione di token, contro €1,00 / €4,20 di `qwen3.5-122b`). Confronto sullo stesso profilo, piano alimentare: GLM valido al primo tentativo e senza avvisi (Qwen ne usava 3), ~150 s (Qwen ~90–100 s), più varietà (fino a 10 cene), proteine medie uguali (~145 g/giorno), ~€0,04 a piano (Qwen ~€0,05 con i 3 tentativi). Stima "Descrivi": stessa qualità ma ~16 s invece di ~2,5 s (GLM scrive più lento; il ragionamento resta spento con `enable_thinking: false`, verificato: 0 token di ragionamento). Uso realistico stimato ~€1–2/mese. Configurazione: `COACH_MODEL` (chat, revisione, stime) e `COACH_PLAN_MODEL` (piani e schede), entrambi `glm5.2`.
- **Attese più leggere** (componente `Waiting`): mentre l'AI lavora (bozza in chat e nella sua pagina, stima "Descrivi"; non la risposta in chat, che dal 2026-11-03 arriva in streaming e fino alle prime parole mostra solo tre puntini) si vedono una barra di avanzamento stimata dalla durata tipica (piani e schede ~150 s, stima ~16 s; non arriva mai al 100% da sola e oltre il tempo tipico dice "quasi pronto"), la fase probabile ("Sceglie gli alimenti di stagione"…) e un "Lo sapevi?" che cambia ogni 10 s (tocco = il successivo). Le curiosità sono scritte a mano in `web/lib/facts.ts` (alimentazione e allenamento, solo fatti consolidati): nessuna chiamata AI, nessun costo.
- **Pagina della bozza su una schermata**: card "Sintesi" (nome, obiettivo, spiegazione che occupa tutto lo spazio libero e sfuma con "Leggi tutto" solo se non ci sta, avvisi raggruppati per luogo, prodotti da aggiungere, cosa cambia rispetto ad ora) e una card per giorno di allenamento (scelta Corto/Medio/Lungo con i minuti, solo gli esercizi di quella versione, prescrizione compatta tipo "3×8–12 · 90″", note ridondanti nascoste) o per pasto (opzioni con kcal, macro e ingredienti in 2 righe). Approva/Scarta sempre visibili in fondo. Sugli schermi molto bassi una giornata lunga scorre dentro la sua card.
- Le proposte sono salvate in `ai_proposals` (tipo, input inviato, output, stato `bozza` \| `approvata` \| `scartata`). Approvare crea un nuovo piano alimentare e/o una nuova scheda e li rende attivi; quelli vecchi restano consultabili.

### 9.4 Coach AI: revisione e chat (M9)

**Bozza in errore → Riprova** (servizio AI giù, tempo scaduto, risposta inutilizzabile): la pagina della bozza dice cosa è andato storto e cosa si era chiesto, con "Riprova" e "Lascia perdere"; nella chat la card mostra l'errore con "Riprova". Riprovare (`POST /api/coach/proposals/:id/retry`, solo per bozze in errore) avvia una nuova generazione con lo stesso tipo, richiesta e origine (una revisione ricalcola i suoi dati), rispetta i limiti (una alla volta, conta nelle 10 del giorno), segna la vecchia come scartata e sposta su quella nuova la card della chat.
- **Revisione settimanale** (la lancio io, con promemoria in Oggi la domenica): legge aderenza, andamento del peso rispetto al ritmo atteso, sessioni fatte e saltate, progressione dei carichi, RPE. Propone modifiche puntuali (target, opzioni da sostituire, esercizi, volumi) come diff da approvare, con la motivazione.
- **Chat** con il contesto dei miei dati (es. "stasera sono fuori a cena, come sistemo la giornata?", "mi fa male la spalla, cosa cambio?"): risponde e, se serve, prepara una proposta approvabile con lo stesso flusso.
- **Fatti della revisione calcolati dal codice** (ultime due settimane complete, oggi escluso): variazione di peso settimanale (media 7 giorni vs 7 precedenti) contro quella attesa dall'obiettivo, giorni registrati, kcal e proteine medie, sessioni fatte/previste, RPE, km. Il fabbisogno reale si stima solo con ≥ 5 giorni registrati in entrambe le settimane: kcal medie − Δpeso × 7700 / 7.
- **Adattamento del target**: solo se l'aderenza è buona (≥ 5 giorni registrati e media entro ±10% del target) e lo scarto dal ritmo atteso è ≥ 0,2 kg/settimana; correzione = scarto × 7700 / 7, al massimo ±200 kcal per revisione e mai sotto il basale. Con aderenza scarsa il target non cambia e lo dice. Approvando la bozza, la correzione diventa l'aggiustamento del coach nel profilo (non un numero del piano); la bozza usa il target adattato (le proteine e i grassi restano, cambiano i carboidrati).
- La pagina della bozza mostra "Cosa cambia rispetto a ora" (target, opzioni nuove e tolte; esercizi aggiunti e tolti per giorno).
- Promemoria in Oggi la domenica, se non c'è una revisione negli ultimi 6 giorni.
- Chat: risposta in streaming (dal 2026-11-03; ragionamento disattivato), testo semplice. `POST /api/coach/chat` risponde con server-sent events: `delta` con ogni pezzo del testo mentre il modello lo scrive, poi `done` con la risposta salvata (o `error`). Le prime parole compaiono in meno di un secondo (misurato: 0,6 s, risposta completa in 5 s); la riga `AZIONE` non si vede mentre arriva. La risposta si salva anche se si chiude l'app a metà. Riceve contesto e fatti della revisione e le ultime 20 battute. Se serve una modifica duratura, la risposta chiude con `AZIONE: {kind, request}`: dal 2026-11-03 il server non avvia più la bozza da solo (una domanda di informazioni faceva partire una scheda nuova). Sotto la risposta compare una card con la modifica proposta e "Prepara la bozza"; solo quel tocco (`POST /api/coach/chat/:id/accept`, con gli stessi limiti dei pulsanti) avvia la bozza, e la card diventa quella che la segue fino a "da approvare". Il prompt chiede al coach di rispondere e basta alle domande di informazioni e di offrire la bozza ("se vuoi te la preparo") senza dire di averla avviata.
- L'app non è un consulto medico: con condizioni mediche, infortuni seri o obiettivi estremi l'AI lo dice e i limiti di sicurezza del codice restano comunque attivi.

## 10. Prossime attività (da riprendere)

- **Battito cardiaco e dati da Apple Watch / AirPods** (richiesto il 2026-10-31, rimandato perché impegnativo). Una web app non può leggere HealthKit né, su iPhone, collegarsi al Watch via Bluetooth. Strade possibili, dalla più semplice:
  1. **Comando Rapido iOS** (Shortcuts) lanciato a fine allenamento o da un'automazione "quando termina un allenamento sul Watch": legge da Salute l'ultimo allenamento (durata, kcal attive, FC media/max, distanza) e lo invia con una POST a un endpoint dell'app (`/api/training/import`, protetto da un token). Nessuna app da installare; un'ora o due di lavoro più la configurazione del comando.
  2. **App "Health Auto Export"** (a pagamento) che invia automaticamente i dati di Salute in JSON a un webhook dell'app: più completo (anche FC minuto per minuto, VO2max, passi, sonno), meno lavoro sul comando.
  3. **App iOS nativa** con HealthKit (ed eventualmente un'app per Watch): accesso completo e in tempo reale, ma è un progetto a parte (Xcode, account sviluppatore).
  Cosa ci faremmo: FC media e massima e grafico della sessione, zone cardio per la corsa, kcal del Watch al posto della stima a MET, collegamento automatico all'allenamento del giorno.
  **Perché conta (2026-10-31)**: senza questi dati le sessioni libere di corsa/camminata/bici registrano poco (solo tempo, km a mano, fatica). Obiettivo: per ogni corsa velocità/passo (medio e per km), FC media/max e zone, dislivello positivo, distanza, kcal reali — presi dal Watch dopo l'allenamento, collegati alla sessione dell'app.
  **Scartato per ora — tracciamento dal vivo nella web app**: il GPS del browser (`watchPosition`) darebbe distanza, passo e quota in tempo reale, ma su iPhone si ferma appena lo schermo si blocca o l'app va in secondo piano, e il battito dal vivo è impossibile (niente Web Bluetooth su iOS, niente HealthKit dal browser). Il Watch mostra già tutto durante la corsa: il valore dell'app è raccogliere i dati dopo.
  **Da verificare prima di iniziare**: se un Comando Rapido riesce a leggere l'ultimo allenamento con FC e dislivello (le azioni Salute di Comandi espongono campioni come FC e distanza; l'allenamento come oggetto con dislivello forse no). Se non basta, Health Auto Export.

- **Segnalazione bug dall'app** (richiesto il 2026-10-31, da fare più avanti). Una voce "Segnala un problema" in Impostazioni → Altro (e magari nella schermata d'errore): descrizione libera, foto/screenshot facoltativo, e in automatico pagina in cui ci si trovava, data e ora, versione dell'app (`__BUILD_TIME__`), tema, dimensioni dello schermo, ultimo errore JavaScript. Salvate in una tabella `bug_reports` (con `user_id`) e visibili in un elenco con stato aperta/risolta; più avanti eventualmente inoltrate altrove (email, issue GitHub). Lavoro contenuto: una tabella, un endpoint, un foglio e una pagina elenco.
- **Account, un utente per persona** (dal 2026-11-03, per far provare l'app ad amici): accesso con email e password, iscrizione **solo su invito**. Il primo account creato sul server (pagina `/accedi` finché non ce n'è nessuno) è il proprietario: prende l'id 1, quindi tiene tutti i dati già salvati, ed è l'unico che crea inviti (Impostazioni → Account → "Invita un amico": un link `/invito/<codice>` da condividere, vale una volta per 14 giorni). Chi si iscrive ha dati tutti suoi (profilo, piani, schede, diario, chat e limiti del coach) e il proprio catalogo esercizi, e parte dalla configurazione guidata. Sessione di 180 giorni che si rinnova usandola; il token sta sul dispositivo e va nell'header `Authorization` (non un cookie, perché l'app iOS chiama da un'altra origine); sul server solo hash SHA-256 di token e inviti, password con argon2. Dopo 10 password sbagliate per la stessa email in 15 minuti si aspetta. "Esci" in Impostazioni chiude la sessione di quel dispositivo e dimentica le preferenze legate all'account (area, configurazione saltata, spunte della spesa, timer). Ogni query per id controlla anche l'utente: l'id di un altro utente si comporta come uno che non esiste. Per ora il server resta raggiungibile solo dalla tailnet; aprirlo agli amici (Tailscale Funnel o Cloudflare Tunnel) è il passo successivo.
- **Sito pubblico** (dal 2026-11-04): NunMollapp online come un sito normale, su un dominio proprio, senza Tailscale. Resta su victus: un Cloudflare Tunnel (container `cloudflared`, profilo `tunnel` del compose di produzione) collega il dominio all'app senza aprire porte; HTTPS e protezione dagli abusi li fa Cloudflare. L'indirizzo `…ts.net` resta attivo sulla tailnet. Protezioni aggiunte per l'esposizione: tentativi sbagliati limitati anche per indirizzo (30 in 15 minuti tra password e codici d'invito, oltre ai 10 per email), richieste fino a 1 MB, header di sicurezza (HSTS, `X-Frame-Options`, `nosniff`, referrer). Dominio e configurazione su Cloudflare nel README. App iOS e login con Google vengono dopo, sul dominio nuovo.
- **Controllo di sicurezza** (2026-11-04, dopo l'apertura al pubblico; esame del codice e prove da fuori su nunmollapp.com). Sistemato:
  - **Limiti del coach**: le chiamate brevi (chat, stima "Descrivi") si contano in `ai_calls`, non nei messaggi della chat (svuotare la chat azzerava il conto: chiamate AI illimitate). Più un tetto per tutta l'app: 400 chiamate brevi e 60 proposte al giorno, tutti gli utenti insieme (errore `coach_app_limit`).
  - **Accesso**: tentativi contati prima di verificare la password (una raffica in parallelo non passa); al massimo 4 verifiche argon2 alla volta, le altre ricevono 429; l'invito si controlla prima di calcolare l'hash. Blocco per email *e* indirizzo insieme (10), per indirizzo (30) e per email solo da internet (50): chi conosce la tua email non può chiuderti fuori, e dalla tailnet si entra sempre. Memoria dei tentativi ripulita da sola.
  - **Primo account** (`/auth/setup`) solo dalla tailnet: se il database tornasse senza utenti, nessuno da internet diventerebbe il proprietario.
  - **Notifiche**: solo endpoint dei servizi push veri (Apple, Google, Mozilla, Microsoft), al massimo 10 dispositivi e 10 timer per utente, "Prova" ogni 10 s.
  - `/api/health` pubblico solo con stato e versione; i dettagli dei backup solo al proprietario.
  - **Account**: cambio password (chiude le altre sessioni) ed "Esci dagli altri dispositivi" in Impostazioni.
  - Workflow di rilascio: il tag passa da una variabile d'ambiente (niente codice iniettabile); `HT_TEST_USER` ignorato in produzione; gli errori interni della chat non arrivano all'utente.
  - Da fare su Cloudflare: TLS minimo 1.2 e una regola di rate limiting su `/api/auth/*`. Rimandato: CSP (va provata pagina per pagina, lo script del tema in `index.html` è inline).
- **Privacy e GDPR** (dal 2026-11-04, con amici iscritti l'app tratta dati sulla salute di altre persone; titolare Vincenzo Ivan Panacciulli, privacy@nunmollapp.com). Informativa pubblica su `/privacy` (fornitori: Cloudflare per rete e backup cifrati, Regolo per il coach; conservazione; diritti; avviso che non è un parere medico; solo maggiorenni). All'iscrizione (e per il primo account) due caselle obbligatorie, mai pre-spuntate: consenso esplicito ai dati sulla salute (art. 9.2.a) e "ho almeno 18 anni"; si salvano data e versione dell'informativa (`users.consent_at`, `consent_version`). Chi non l'ha dato, o l'ha dato per un'informativa più vecchia (`PRIVACY_VERSION` in `server/auth/privacy.ts`), al primo accesso vede solo la richiesta di consenso. In Impostazioni → Account: **Scarica i miei dati** (JSON con tutto, senza segreti) ed **Elimina account e dati** (con la password; tutte le tabelle con `user_id`, lette dallo schema; dai backup entro 30 giorni; non per l'account principale). Avviso nel coach: è un'AI, può sbagliare, non è un parere medico. Registro dei trattamenti e procedura per le violazioni in `docs/privacy/registro-trattamenti.md`.
- **App vera (iOS/Android)** (decisa la strada il 2026-11-03; **iniziata lo stesso giorno, prima iOS**: si chiama **NunMollapp**, bundle id `it.panacciulli.nunmollapp`, progetto in `ios/`, istruzioni nel README; Android più avanti, sul Mac manca l'SDK). Nell'app: niente service worker (build `vite --mode native` in `dist-native`), notifica del timer di recupero locale sul telefono (`@capacitor/local-notifications`), vibrazione con `@capacitor/haptics` (un colpo per impulso: iOS non vibra per una durata), schermo acceso con keep-awake, condivisione della spesa con il foglio di sistema, barra di stato che segue il tema, solo verticale e solo iPhone; "Aggiorna l'app" non c'è (una versione nuova arriva con una nuova build). Anche la PWA si chiama NunMollapp. **Dal 2026-11-03 (sera) l'app carica le pagine dal server** invece di tenerne una copia: un rilascio aggiorna anche l'app senza Xcode (si reinstalla solo se cambiano le parti native), e se il server non risponde compare "Server non raggiungibile" con Riprova; il server manda `no-cache` per le pagine e `immutable` per i file con hash. Contro accettati: senza rete l'app non si apre (senza server comunque non aveva dati) e per l'App Store potrebbe servire tornare alla copia interna (`vite --mode native` è rimasto pronto). Dal 2026-11-04 l'app carica da `https://nunmollapp.com` (il sito pubblico), non più dall'indirizzo della tailnet: niente Tailscale sul telefono. Per sviluppare, `bun run app:dev` fa caricare all'app le pagine da Vite sul Mac, con ricarica automatica. Decisione originale: **Capacitor**, cioè la stessa SPA dentro un'app nativa, non una riscrittura in React Native (~9.300 righe di interfaccia DOM/Tailwind su 24 pagine). Accesso: **per ora con Tailscale attivo sul telefono** come la PWA; **poi il login**, che serve anche per usare il server fuori dalla tailnet. Già pronto nella web app: indirizzo del server configurabile (`VITE_API_URL` in `web/lib/api.ts`, vuoto nella PWA; ogni chiamata passa da `api`, dove andrà l'header di autenticazione), CORS sul server per le origini di Capacitor (`capacitor://localhost`, `https://localhost`; `CORS_ORIGINS` per cambiarle), schermo acceso dietro `web/lib/wake-lock.ts` (vibrazione e suoni erano già in `lib/haptics.ts` e `lib/sound.ts`). Da fare quando si parte: notifica del timer di recupero come notifica locale programmata sul telefono (`@capacitor/local-notifications`) al posto di Web Push, che dentro l'app nativa non funziona (vantaggio: niente più timer in memoria sul server, persi a ogni riavvio); niente service worker nella build nativa; rilascio esteso alla build dell'app (o aggiornamenti live con Capgo/Appflow); verificare chat e tastiera (`visualViewport`), bip con l'app in background, schermo acceso, condivisione della spesa. iOS: Apple Developer Program (99 $/anno) per TestFlight; Android: APK installato a mano. Stima: Android personale 1–2 giorni, iOS con notifiche qualche giorno in più.
- **Lingua inglese** (richiesto il 2026-10-31, da fare più avanti; per ora solo inglese oltre all'italiano). Scelta in Impostazioni (Italiano / English / Sistema), preferenza del dispositivo come il tema. Lavoro: estrarre i testi dell'interfaccia (oggi scritti direttamente nei componenti, in decine di file) in dizionari `it`/`en` con una piccola funzione `t()`; date e numeri con `Intl` secondo la lingua (già usato `it-IT` in vari punti); etichette condivise (pasti, livelli, luoghi, attività, fatica, muscoli) nei dizionari; nomi degli esercizi del catalogo con una colonna `name_en` (le foto free-exercise-db hanno già il nome inglese). Il coach AI risponde nella lingua scelta (istruzione nel prompt di sistema). I dati inseriti dall'utente (prodotti, note) restano come sono. Regola di CLAUDE.md da aggiornare ("UI text in Italian").
- **Notifiche** (richiesto il 2026-10-31; la base Web Push c'è dal 2026-11-02 per la fine del recupero, il resto da fare). Promemoria: pesata (es. ogni mattina, o se non ti pesi da N giorni), allenamento nei giorni della scheda (all'ora scelta; niente se l'hai già fatto), e altri possibili: pasti non segnati la sera, misure settimanali, bozza del coach pronta, revisione settimanale. Fattibile senza app nativa: su iPhone le **Web Push** funzionano per le PWA aggiunte alla schermata Home (iOS 16.4+). Lavoro: chiavi VAPID, iscrizione dal service worker (gestore `push` e `notificationclick` che apre la schermata giusta), tabella `push_subscriptions`, un piccolo pianificatore nel server (controllo ogni minuto o cron) che invia secondo regole, e in Impostazioni una sezione Notifiche con interruttore e orario per ogni tipo. Da verificare: che il permesso si possa chiedere solo dopo un tocco e solo con l'app aperta dalla Home.

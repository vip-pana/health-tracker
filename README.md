# Health Tracker

Piano di salute personale, self-hosted. Alimentazione (piano settimanale, lista della spesa, diario), allenamento (schede e sessioni), progressi e un coach AI. Spec: [SPEC.md](SPEC.md).

Stack: Bun · Hono · Drizzle + SQLite · React + Vite · TanStack Router/Query · Tailwind · PWA.

## Sviluppo

```sh
bun install
bun run dev        # API su :3000, web su :5173 (proxy /api → :3000)
```

| Script | Cosa fa |
| --- | --- |
| `bun run verify` | tutti i controlli della CI: `bun fmt --check`, ESLint, build, `bun check`, Knip, test |
| `bun run dev:seed` | riempie l'account locale (user 1) con dati finti credibili: profilo, 8 settimane di peso e misure, piano, diario, scheda e sessioni (`scripts/seed-dev.ts`; `scripts/import-export.ts` carica invece un tuo export "Scarica i miei dati") |
| `bun run format` | formatta il codice (`bun fmt`, regole di Prettier) |
| `bun run lint` | ESLint |
| `bun run knip` | file, export e dipendenze non usati |
| `bun run typecheck` | `bun check` (il type checker di Bun) |
| `bun test` | test |
| `bun run db:generate` | genera migrazione da `src/server/db/schema.ts` (applicata all'avvio) |
| `bun run db:studio` | Drizzle Studio |

Il DB è in `./data/health.sqlite` (override con `DATA_DIR`).

Configurazione in `.env` (vedi `.env.example`, Bun lo carica da solo). `REGOLO_API_KEY` abilita il coach.

## App iOS (NunMollapp)

La stessa SPA dentro un'app nativa con [Capacitor](https://capacitorjs.com) (progetto Xcode in `ios/`, plugin con CocoaPods presi da `node_modules`: con Swift Package Manager il download dei framework di Capacitor si bloccava). **L'app carica le pagine dal server**, come la PWA: un rilascio aggiorna anche l'app (chiudila e riaprila, o Impostazioni → Aggiorna l'app). Da Xcode si reinstalla solo quando cambiano le parti native (plugin, icona, permessi, `capacitor.config.ts`). Carica da `https://nunmollapp.com` (il sito pubblico), quindi non serve Tailscale; se il server non risponde l'app mostra "Server non raggiungibile" con Riprova (`public/offline.html`), ma solo finché il service worker non c'è: dal 2026-11-16 l'app usa il service worker della PWA (App-Bound Domains, `WKAppBoundDomains` in Info.plist + `ios.limitsNavigationsToAppBoundDomains`), così si apre e fa l'allenamento anche senza rete (SPEC §9.2). Con gli App-Bound Domains il bridge di Capacitor funziona solo sui domini della lista: `bun run app:dev` va usato con il nome Tailscale del Mac (il suo default), non con l'IP della wifi.

```bash
bun run app:build   # app normale: pagine dal server di produzione (+ cap sync ios)
bun run app:dev     # app in sviluppo: pagine da Vite su questo Mac, con ricarica automatica
bun run app:install # app normale compilata e installata sull'iPhone (cavo o wifi), senza Xcode, con un profilo di firma nuovo
bun run app:autorenew # rinnovo automatico: questo Mac la reinstalla da solo via wifi ogni 3 giorni (off per spegnerlo)
bun run app:open    # apre Xcode: scegli il telefono o un simulatore e premi Run
```

- **Sviluppo sul telefono**: `bun run app:dev` (usa il nome Tailscale del Mac, `…tail134f9a.ts.net`, altrimenti l'IP del wifi; o passalo: `bun run app:dev 192.168.1.14`. Non l'IP Tailscale `100.x`: iOS rifiuta `http` verso un IP fuori dalla rete di casa, e `Info.plist` permette `http` solo verso la tailnet e la rete locale), poi Run in Xcode una volta sola. Da lì ogni modifica salvata compare sul telefono in un secondo. Le API sono quelle del server locale (`bun run dev`, database locale). Per tornare all'app normale: `bun run app:build` e di nuovo Run.
- Firma: in Xcode, target App → Signing & Capabilities, scegli il tuo team. Con un account Apple gratuito (quello in uso: l'app è solo per me) l'app installata scade dopo 7 giorni: `bun run app:install` la rinnova (Xcode riusa il profilo finché non scade, quindi il comando lo cancella e ne fa fare uno nuovo) e `bun run app:autorenew` lo fa da solo: un LaunchAgent prova ogni 3 ore e reinstalla quando l'ultimo rinnovo ha 3 giorni, via wifi (una volta sola, col cavo: Xcode → Window → Devices and Simulators → "Connect via network"); se l'iPhone non si trova arriva una notifica sul Mac e riprova. Log in `~/Library/Logs/nunmollapp-renew.log`; con l'Apple Developer Program (99 $/anno) dura un anno e si può usare TestFlight.
- Icona e schermata di avvio si rigenerano da `public/icon*.svg` con `scripts/icons.sh`.

## Produzione (victus)

L'app gira su `victus` in `~/health-tracker`. Il compose di produzione (`docker-compose.prod.yml`) affianca all'app:
- un container **Tailscale**, che le dà un nodo e un certificato propri: `https://health-tracker.tail134f9a.ts.net`, solo dalla tailnet;
- un container **Cloudflare Tunnel** (`cloudflared`, profilo `tunnel`), per il **sito pubblico** sul tuo dominio.

Sull'host non è pubblicata nessuna porta e sul router non se ne apre nessuna: il tunnel esce verso Cloudflare, che serve il dominio in HTTPS e passa le richieste all'app. Dati in `~/health-tracker-data` (`health.sqlite`, `vapid.json`, `backups/`).

### Sito pubblico (Cloudflare Tunnel)

Una volta sola:
1. Su Cloudflare: il dominio (Domain Registration, oppure un dominio comprato altrove aggiunto a Cloudflare), poi **Zero Trust → Networks → Tunnels → Create a tunnel** (Cloudflared). Copia il token, non installare niente. **Public hostname**: il dominio → `HTTP` `localhost:3000`.
2. Su victus, in `~/health-tracker/.env`:
   ```
   COMPOSE_PROFILES=tunnel
   CLOUDFLARE_TUNNEL_TOKEN=<token>
   ```
3. Avvia il tunnel: `docker compose -f docker-compose.prod.yml up -d cloudflared` (da lì lo riavvia ogni deploy). In Cloudflare il tunnel passa a **Healthy** e il dominio risponde.

Protezioni per il sito pubblico: login obbligatorio su tutte le API, iscrizione solo su invito, tentativi sbagliati limitati per email (10) e per indirizzo (30 tra password e codici d'invito, in 15 minuti; l'indirizzo vero arriva da Cloudflare in `CF-Connecting-IP`), richieste fino a 1 MB, header di sicurezza (HSTS, niente iframe da altri siti). Spegnere il sito: togli `tunnel` da `COMPOSE_PROFILES` e `docker compose -f docker-compose.prod.yml stop cloudflared`.

### Account

Si entra con email e password. Al primo avvio dopo l'aggiornamento che li ha introdotti, `/accedi` chiede di creare l'account principale: crealo subito, perché prende l'id 1 e quindi tutti i dati già salvati. Gli altri si iscrivono solo con un link d'invito (Impostazioni → Account → Invita un amico). **Continua con Google**: si attiva con due variabili nel `.env` del server (`GOOGLE_WEB_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID`), prese da Google Cloud → API e servizi → Credenziali:
1. Schermata di consenso OAuth: tipo Esterno, nome NunMollapp; pubblicala (per email e profilo Google non chiede verifiche), altrimenti entrano solo gli utenti di test.
2. ID client OAuth tipo **Applicazione web**: origini JavaScript `https://nunmollapp.com` e `http://localhost:5173`; URI di reindirizzamento le stesse con `/accedi/google` in fondo. Nel Branding: home page `https://nunmollapp.com`, norme sulla privacy `https://nunmollapp.com/privacy`, dominio autorizzato `nunmollapp.com`.
3. ID client OAuth tipo **iOS**: bundle id `it.panacciulli.nunmollapp`. Poi `bash scripts/ios-google.sh <id client iOS>` (scrive lo schema URL in `Info.plist`) e reinstalla l'app da Xcode.

Password dimenticata: per ora non c'è un reset; si può cambiare a mano l'hash nella tabella `users` (`bun -e "console.log(await Bun.password.hash('nuova'))"`).

### Rilasci

Lo schema è lo stesso di Wealth Tracker:

1. A ogni push su main la CI (`ci.yml`) esegue build, typecheck e test.
2. Release Please (`release.yml`) tiene aperta una PR di release con la nuova versione e il `CHANGELOG.md`, calcolati dai commit convenzionali (`feat:` alza la minor, `fix:` la patch). La PR la apre il token personale nel secret `RELEASE_PLEASE_TOKEN` (fine-grained, solo questo repo, Contents e Pull requests in scrittura): con il `GITHUB_TOKEN` la CI sulla PR restava in attesa di approvazione. Quando il token scade, rigeneralo e aggiorna il secret.
3. Il merge di quella PR crea il tag. Nello stesso workflow l'immagine viene costruita (dopo build, typecheck e test), pubblicata su `ghcr.io/vip-pana/health-tracker` (privato) e victus la mette in produzione.
4. Il runner entra nel tailnet come `tag:ci` ed esegue `deploy health-tracker <versione>` con l'utente `deploy`, che ha come shell il wrapper `/usr/local/sbin/deploy-shell` (`scripts/deploy-shell.sh`, identico in wealth-tracker e funeral-docs).
5. Il wrapper esegue `scripts/deploy-release.sh`, che fa checkout del tag, rifiuta la release se servono chiavi `.env` nuove che victus non ha, fa il backup, scarica l'immagine, la avvia e controlla che `/api/health` risponda con la nuova versione. Altrimenti torna alla precedente.

A mano, su victus:

```sh
./scripts/deploy-release.sh 1.2.0                     # una release (anche per tornare indietro)
APP_VERSION=hotfix docker compose -f docker-compose.prod.yml -f docker-compose.build.yml up -d --build app   # codice non rilasciato
```

Per rifare il deploy di un tag da GitHub: Actions → Release → Run workflow con il tag.

### Backup

- Ogni notte dalle 3 (`BACKUP_HOUR`) l'app fa una copia coerente del DB in `backups/` (`VACUUM INTO`) e tiene le ultime 14.
- Con `BACKUP_S3_*` e `BACKUP_ENCRYPTION_KEY` la stessa copia va anche su Cloudflare R2, compressa e cifrata (AES-256-GCM), sotto `health-tracker/`, e resta 30 giorni.
- `BACKUP_ENCRYPTION_KEY` va conservata anche in un password manager: senza, le copie su R2 non si possono leggere.

```sh
docker compose -f docker-compose.prod.yml exec app bun scripts/backup.ts                # backup adesso
docker compose -f docker-compose.prod.yml exec app bun scripts/backup.ts list           # copie su R2
docker compose -f docker-compose.prod.yml exec app bun scripts/backup.ts restore KEY /data/ripristino.sqlite
```

Per ripristinare: fermare l'app, mettere il file al posto di `health.sqlite` togliendo `-wal` e `-shm`, riavviare.

### In locale (Mac)

`docker compose up -d --build` e `tailscale serve --bg 3000` avviano la versione semplice, senza nodo Tailscale dedicato.

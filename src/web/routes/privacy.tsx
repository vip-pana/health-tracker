import { Link, createFileRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { sessionToken } from '@/web/lib/session'

export const Route = createFileRoute('/privacy')({ component: Privacy })

/*
  The privacy notice (GDPR art. 13), public: linked from sign-up, the consent screen and Impostazioni.
  Keep it true to what the code does; when it changes in substance, bump PRIVACY_VERSION
  (server/auth/privacy.ts) and the date below, so everyone is asked for consent again.
*/
function Privacy() {
  return (
    <div className="mx-auto max-w-xl space-y-6 bg-white px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] text-[15px] leading-relaxed text-neutral-700">
      <Link to={sessionToken() ? '/impostazioni' : '/accedi'} className="text-sm font-semibold text-accent-700">
        ← Indietro
      </Link>
      <div className="space-y-2">
        <p className="font-display text-2xl font-extrabold text-accent-600 uppercase">NunMollapp</p>
        <h1>Informativa privacy</h1>
        <p className="text-sm text-neutral-500">Ultimo aggiornamento: 4 novembre 2026</p>
      </div>

      <Section title="Chi tratta i tuoi dati">
        <p>
          Il titolare del trattamento è <b>Vincenzo Ivan Panacciulli</b> (Italia), che gestisce NunMollapp come progetto personale, offerto a titolo gratuito a
          persone invitate. Per qualsiasi domanda o richiesta sui tuoi dati scrivi a{' '}
          <a href="mailto:privacy@nunmollapp.com" className="font-semibold text-accent-700 underline">
            privacy@nunmollapp.com
          </a>
          .
        </p>
      </Section>

      <Section title="Quali dati">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Account</b>: email, data del consenso; se usi “Continua con Google”, l’identificativo del tuo account Google.
          </li>
          <li>
            <b>Dati sulla salute e sul corpo</b>: sesso, data di nascita, altezza, peso, misure, livello di attività, obiettivo, preferenze ed esclusioni
            alimentari, esperienza di allenamento, attrezzatura, infortuni e note che scrivi tu.
          </li>
          <li>
            <b>Quello che registri</b>: diario dei pasti, piani alimentari e lista della spesa, schede e sessioni di allenamento, fatica e note, messaggi
            scambiati con il coach e le sue proposte.
          </li>
          <li>
            <b>Dati tecnici</b>: l’indirizzo IP, usato solo per limitare i tentativi di accesso sbagliati (tenuto in memoria 15 minuti); la sessione di accesso
            (salvata cifrata); se attivi le notifiche, l’indirizzo del servizio di notifica del tuo dispositivo e gli orari dei promemoria che scegli.
          </li>
        </ul>
        <p>
          Non ci sono pubblicità, statistiche di navigazione, tracciamento né cookie di profilazione: l’app salva nel tuo dispositivo solo la sessione, le
          preferenze (tema, suoni) e una copia degli ultimi dati che ti ha mostrato (per aprirsi subito, anche con la rete lenta), che servono a farla
          funzionare. La copia resta al massimo un giorno e si cancella quando esci dall’account.
        </p>
      </Section>

      <Section title="Perché e su che base">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Farti usare l’app</b> (calcolo dei tuoi obiettivi, diario, piani, schede, coach): è il servizio che chiedi iscrivendoti (art. 6.1.b GDPR). Per i
            dati sulla salute la base è il tuo <b>consenso esplicito</b> (art. 9.2.a GDPR), che dai all’iscrizione.
          </li>
          <li>
            <b>Sicurezza</b> (limitare gli accessi abusivi, proteggere l’app): legittimo interesse (art. 6.1.f GDPR).
          </li>
        </ul>
        <p>I tuoi dati non vengono venduti, ceduti né usati per pubblicità o per addestrare modelli di intelligenza artificiale.</p>
      </Section>

      <Section title="Chi altro li vede">
        <p>
          L’app gira su un server in Italia gestito dal titolare. Per farla funzionare ci si appoggia ad alcuni fornitori, che trattano i dati solo per conto
          del titolare:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Cloudflare, Inc.</b> (USA): porta il traffico tra il tuo dispositivo e il server, con la connessione cifrata (HTTPS) e la protezione dagli
            attacchi; conserva anche le copie di sicurezza, cifrate prima dell’invio, che Cloudflare non può leggere. Il trasferimento verso gli USA è coperto
            dal Data Privacy Framework UE-USA e dalle clausole contrattuali standard.
          </li>
          <li>
            <b>Google</b>, solo se scegli “Continua con Google”: Google ci conferma la tua email e un identificativo del tuo account Google (niente password,
            contatti o altri dati). Google sa che hai usato questo accesso; vale anche la sua informativa. Puoi scollegarlo da Impostazioni.
          </li>
          <li>
            <b>Resend, Inc.</b> (USA): invia le email dell’app (i codici per entrare, iscriversi o eliminare l’account). Riceve solo il tuo indirizzo email e il
            testo del messaggio. Trasferimento coperto dalle clausole contrattuali standard.
          </li>
          <li>
            <b>Regolo.ai</b> (fornitore europeo, server nell’UE): il modello di intelligenza artificiale del coach. Quando usi il coach gli arrivano i dati che
            servono a rispondere (profilo, obiettivi, ultime settimane di diario e allenamenti, i tuoi messaggi); non li conserva dopo la risposta.
          </li>
        </ul>
      </Section>

      <Section title="Per quanto tempo">
        <p>
          Finché hai l’account. Se lo elimini, i dati spariscono subito dall’app e dalle copie di sicurezza entro 30 giorni. La sessione di accesso scade dopo
          180 giorni senza uso.
        </p>
      </Section>

      <Section title="I tuoi diritti">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Vedere e portare via i tuoi dati</b>: Impostazioni → Account → Scarica i miei dati (un file con tutto).
          </li>
          <li>
            <b>Correggerli</b>: dalle pagine dell’app (profilo, diario, misure…).
          </li>
          <li>
            <b>Cancellarli e revocare il consenso</b>: Impostazioni → Account → Elimina account e dati.
          </li>
          <li>
            <b>Limitare o opporti</b> a un trattamento, o qualsiasi altra richiesta: scrivi a privacy@nunmollapp.com, rispondo entro 30 giorni.
          </li>
          <li>
            <b>Reclamo</b> al Garante per la protezione dei dati personali (
            <a href="https://www.garanteprivacy.it" target="_blank" rel="noreferrer" className="underline">
              garanteprivacy.it
            </a>
            ).
          </li>
        </ul>
      </Section>

      <Section title="Sicurezza">
        <p>
          Connessione sempre cifrata, nessuna password (si entra con un codice via email o con Google), sessioni, inviti e codici salvati solo come impronte,
          copie di sicurezza cifrate, iscrizione solo su invito e limiti ai tentativi di accesso. In caso di violazione dei dati che ti riguardi, te lo comunico
          e, quando serve, lo segnalo al Garante entro 72 ore.
        </p>
      </Section>

      <Section title="Non è un parere medico">
        <p>
          NunMollapp e il suo coach (un’intelligenza artificiale che può sbagliare) danno indicazioni generali su alimentazione e allenamento: non sono un
          dispositivo medico e non sostituiscono medico, dietologo o fisioterapista. Con patologie, gravidanza, disturbi alimentari o dolori che non passano,
          chiedi a un professionista.
        </p>
      </Section>

      <Section title="Età">
        <p>L’app è riservata a chi ha almeno 18 anni.</p>
      </Section>

      <Section title="Modifiche">
        <p>Se questa informativa cambia in modo sostanziale, l’app te lo dice al primo accesso e ti chiede di nuovo il consenso.</p>
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-neutral-900">{title}</h2>
      {children}
    </section>
  )
}

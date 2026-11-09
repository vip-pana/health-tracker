// The script of offline.html (see there). The language the way the app picks it (web/lib/i18n.ts): the
// one chosen in Impostazioni (ht.lang), else the phone's, English when it is neither Italian nor English.
// The bundled page runs on the app's own origin, so ht.lang is usually not there: the phone's language decides.
;(function () {
  var TEXT = {
    it: {
      title: 'Server non raggiungibile',
      text: 'NunMollapp ha bisogno del server. Controlla la connessione a internet e riprova.',
      retry: 'Riprova',
    },
    en: {
      title: 'Server unreachable',
      text: 'NunMollapp needs its server. Check your internet connection and try again.',
      retry: 'Try again',
    },
  }
  var lang = null
  try {
    lang = localStorage.getItem('ht.lang')
  } catch (e) {}
  if (lang !== 'it' && lang !== 'en') {
    var tags = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']
    lang = 'en'
    for (var i = 0; i < tags.length; i++) {
      var base = String(tags[i]).toLowerCase().split('-')[0]
      if (base === 'it' || base === 'en') {
        lang = base
        break
      }
    }
  }
  var t = TEXT[lang]
  document.documentElement.lang = lang
  document.getElementById('title').textContent = t.title
  document.getElementById('text').textContent = t.text
  var retry = document.getElementById('retry')
  retry.textContent = t.retry
  retry.addEventListener('click', function () {
    location.replace('https://nunmollapp.com/')
  })
})()

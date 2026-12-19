// Botó "Demana ja!" que canvia segons l'hora (carta.html i menu.html).
//  · Dv/Dg abans de les 20:00 → "Demana per a avui"
//  · Dv/Dg de 20:00 a 22:15   → "Demana ja!"
//  · Tancat o esgotat avui    → "Reserva per <proper dia de pase>"
// Els dies de pase els diu dies-pase.js (divendres/diumenge + els que obri cuina).
// Si el dia té text especial (cuina l'escriu, p. ex. "Especial Barça") surt
// entre parèntesis: "Demana per a avui (Especial Barça) →".
// L'estat de pizzes el dona pizza-counter.js (event "micsas:pizza-status").
(function () {
  var TXT = {
    ca: { now: 'Demana ja! →', today: 'Demana per a avui →', reserve: 'Reserva per {d} →', days: ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'] },
    es: { now: '¡Pide ya! →', today: 'Pide para hoy →', reserve: 'Reserva para el {d} →', days: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] },
  };
  var OPEN = 20 * 60, CUTOFF = 22 * 60 + 15;   // mateix tall que pizza-counter.js
  var soldOutDate = null;                       // 'AAAA-MM-DD' esgotat
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function isService(d) { return window.MicsasDies ? window.MicsasDies.isService(d) : (d.getDay() === 5 || d.getDay() === 0); }
  function nextServiceAfterToday() {
    var d = new Date(); d.setDate(d.getDate() + 1);
    for (var i = 0; i < 60 && !isService(d); i++) d.setDate(d.getDate() + 1);
    return d;
  }
  function special(d) { var t = window.MicsasDies && window.MicsasDies.label ? window.MicsasDies.label(d) : null; return t ? ' (' + t + ')' : ''; }
  // short: botons de la barra de dalt (no hi cap el text especial).
  function withSpecial(text, d, short) { var s = short ? '' : special(d); return s ? text.replace(/ →$/, s + ' →') : text; }
  function label(short) {
    var lang = (localStorage.getItem('micsas_lang') || document.documentElement.lang || 'ca') === 'es' ? 'es' : 'ca';
    var T = TXT[lang], now = new Date(), min = now.getHours() * 60 + now.getMinutes();
    if (isService(now) && min < CUTOFF && soldOutDate !== iso(now)) return withSpecial(min >= OPEN ? T.now : T.today, now, short);
    var next = nextServiceAfterToday();
    return withSpecial(T.reserve.replace('{d}', T.days[next.getDay()]), next, short);
  }
  function paint() {
    var full = label(false), short = label(true);
    document.querySelectorAll('[data-i18n="demana"]').forEach(function (el) {
      var text = el.closest('nav') ? short : full;
      var arrow = el.querySelector('.arrow');
      if (arrow) {   // conserva la fletxa animada
        el.firstChild.nodeType === 3 ? (el.firstChild.nodeValue = text.replace(/ →$/, ' ')) : el.insertBefore(document.createTextNode(text.replace(/ →$/, ' ')), arrow);
      } else el.textContent = text;
    });
  }
  // Després de canviar d'idioma (i18n.js reescriu el text), es torna a pintar.
  var orig = window.applyLang;
  if (typeof orig === 'function') window.applyLang = function () { var r = orig.apply(this, arguments); paint(); return r; };
  document.addEventListener('micsas:pizza-status', function (e) {
    var st = e.detail && e.detail.status;
    soldOutDate = st && st.status === 'soldout' ? e.detail.date : null;
    paint();
  });
  document.addEventListener('micsas:dies-pase', paint);
  // i18n.js posa el text fix ("Demana ja!") en DOMContentLoaded; aquest
  // listener va després (aquest script es carrega després d'i18n.js).
  document.addEventListener('DOMContentLoaded', paint);
  paint();
  setInterval(paint, 60000);
})();

/* Dies de pase (dies amb servei de pizzes).

   Per defecte: divendres i diumenge. Cuina pot obrir un dia concret que no
   en té (p. ex. un dissabte especial) o tancar-ne un des de cocina.html; les
   excepcions viuen a Supabase (service_day_overrides) i place-order les
   torna a comprovar sempre amb is_service_day.

   window.MicsasDies
     .isService(data | 'AAAA-MM-DD') → bool   (síncron; abans de carregar les
                                               excepcions fa servir la regla
                                               per defecte)
     .nextFrom(data, incloentAquell)  → Date   proper dia de servei
     .label(data)                     → string|null  text especial del dia
                                               (p. ex. "Especial Barça")
     .ready                           → Promise (es resol encara que falli)
     .reload()                        → Promise
   Quan arriben (o canvien) les excepcions es dispara l'event
   "micsas:dies-pase" a document. */
(function () {
  if (window.MicsasDies) return;
  var URL = 'https://mbcssuvitqgrdqahqomc.supabase.co';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1iY3NzdXZpdHFncmRxYWhxb21jIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk4OTc1MTIsImV4cCI6MjA5NTQ3MzUxMn0.LkVkXzKjTgLYZSpxWLcdA4-COdDoAnWrSqnwAbtmTaU';
  // Ha de coincidir amb is_default_service_day (Supabase). 0 = diumenge.
  var DEFAULT_DAYS = [5, 0];
  var overrides = {};   // 'AAAA-MM-DD' → true (obert) / false (tancat)
  var labels = {};      // 'AAAA-MM-DD' → text especial (només dies oberts)

  function iso(d) {
    if (typeof d === 'string') return d.slice(0, 10);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function toDate(d) { return typeof d === 'string' ? new Date(d.slice(0, 10) + 'T00:00:00') : new Date(d); }

  function isDefault(d) { return DEFAULT_DAYS.indexOf(toDate(d).getDay()) !== -1; }
  function isService(d) {
    var k = iso(d);
    return Object.prototype.hasOwnProperty.call(overrides, k) ? overrides[k] : isDefault(d);
  }
  function nextFrom(d, inclusive) {
    var c = toDate(d);
    if (!inclusive) c.setDate(c.getDate() + 1);
    for (var i = 0; i < 120; i++) {
      if (isService(c)) return c;
      c.setDate(c.getDate() + 1);
    }
    return c;
  }

  function load() {
    var from = new Date(); from.setDate(from.getDate() - 1);
    return fetch(URL + '/rest/v1/rpc/get_service_overrides', {
      method: 'POST',
      headers: { 'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_from: iso(from) })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (rows) {
      if (!Array.isArray(rows)) return;
      var next = {}, nextLabels = {};
      rows.forEach(function (r) {
        var k = String(r.day).slice(0, 10);
        next[k] = !!r.open;
        if (r.open && r.label) nextLabels[k] = String(r.label);
      });
      var changed = JSON.stringify([next, nextLabels]) !== JSON.stringify([overrides, labels]);
      overrides = next;
      labels = nextLabels;
      api.loaded = true;
      if (changed || !api._fired) {
        api._fired = true;
        document.dispatchEvent(new CustomEvent('micsas:dies-pase', { detail: { overrides: next } }));
      }
    }).catch(function () {});
  }

  var api = {
    DEFAULT_DAYS: DEFAULT_DAYS,
    loaded: false,
    isService: isService,
    isDefault: isDefault,
    nextFrom: nextFrom,
    label: function (d) { var k = iso(d); return isService(d) && labels[k] ? labels[k] : null; },
    overrides: function () { return Object.assign({}, overrides); },
    labels: function () { return Object.assign({}, labels); },
    reload: function () { return load(); }
  };
  api.ready = load();
  window.MicsasDies = api;
  // Si cuina obre/tanca un dia mentre la pàgina és oberta, es nota en tornar-hi.
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
  setInterval(load, 5 * 60 * 1000);
})();

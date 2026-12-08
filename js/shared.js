/* Shared by the studio (index.html) and the stream graphics (overlay.html). */
(function () {
  'use strict';

  const SERVER = 'https://ntfy.sh';
  const MAX_BYTES = 3900; // ntfy turns messages over 4096 bytes into files

  /* "program" is everything that is on air. It is the only thing sent to the stream. */
  function defaultProgram() {
    return {
      s: 2,
      look: { color: '#c33535', pos: 'tr', size: 190 },
      logo: { on: true },
      live: { on: true },
      lt: { on: false, name: '', title: '', t: 0, sec: 0 },
      br: { on: false, label: 'BREAKING NEWS', text: '' },
      tk: { on: false, label: 'ޚަބަރު', items: [], speed: 110 },
      ad: { on: false, items: [], sec: 10, full: false },
      sc: { on: false, a: '', b: '', as: 0, bs: 0, period: '', clock: { on: false, run: false, base: 0, at: 0 } },
      card: { on: false, title: '', sub: '', until: 0 }
    };
  }

  const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

  // Keep only known fields of the right type, so a bad message cannot break the screen.
  function fill(base, raw) {
    if (!isObject(raw)) return base;
    Object.keys(base).forEach(k => {
      const b = base[k], r = raw[k];
      if (Array.isArray(b)) { if (Array.isArray(r)) base[k] = r.slice(0, 60); }
      else if (isObject(b)) fill(b, r);
      else if (typeof r === typeof b) base[k] = r;
    });
    return base;
  }

  function normalize(raw) {
    const p = fill(defaultProgram(), raw);
    if (!/^#[0-9a-f]{6}$/i.test(p.look.color)) p.look.color = '#c33535';
    p.look.size = Math.min(320, Math.max(100, p.look.size));
    p.tk.items = p.tk.items.filter(t => typeof t === 'string' && t.trim());
    p.ad.items = p.ad.items.filter(a => isObject(a) &&
      ((typeof a.x === 'string' && a.x) || (typeof a.i === 'string' && /^(https:\/\/|data:image\/)/.test(a.i))));
    return p;
  }

  function readText(name) { try { return localStorage.getItem(name); } catch (e) { return null; } }
  function writeText(name, value) { try { localStorage.setItem(name, value); return true; } catch (e) { return false; } }
  function read(name) { try { return JSON.parse(readText(name)); } catch (e) { return null; } }
  function write(name, value) { return writeText(name, JSON.stringify(value)); }

  function parse(line) {
    try {
      const m = JSON.parse(line);
      if (m.event !== 'message') return null;
      const body = JSON.parse(m.message);
      if (!body || body.s !== 2) return null;
      return { id: m.id, time: m.time || 0, program: normalize(body) };
    } catch (e) { return null; }
  }

  /* Follow a channel. The server's order decides which message is newest,
     never a phone's clock. Reconnects by itself, waiting longer each time. */
  function follow(key, onMessage, onLink) {
    const url = SERVER + '/' + key;
    let lastId = '', wait = 3000, source = null, timer = 0;

    function deliver(m) {
      if (!m || m.id === lastId) return;
      lastId = m.id;
      onMessage(m);
    }
    function again() {
      if (source) { source.close(); source = null; }
      onLink(false);
      clearTimeout(timer);
      timer = setTimeout(start, wait);
      wait = Math.min(wait * 2, 30000);
    }
    function start() {
      fetch(url + '/json?poll=1&since=' + (lastId || '12h'), { cache: 'no-store' })
        .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(text => {
          const found = text.split('\n').map(parse).filter(Boolean);
          deliver(found[found.length - 1]);
          onLink(true);
          source = new EventSource(url + '/sse?since=' + (lastId || '12h'));
          source.onopen = () => { wait = 3000; };
          source.onmessage = e => deliver(parse(e.data));
          source.onerror = again;
        })
        .catch(again);
    }
    start();
  }

  function check(response) {
    if (!response.ok) throw new Error(response.status);
    return response.json();
  }

  window.KHO = {
    MAX_BYTES,
    THAANA: /[ހ-޿]/,
    defaultProgram,
    normalize,
    readText, writeText, read, write,
    follow,
    cleanKey: s => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 50),
    publish: (key, program) => fetch(SERVER + '/' + key, { method: 'POST', body: JSON.stringify(program) }).then(check),
    upload: (key, blob) => fetch(SERVER + '/' + key + '-img?filename=advert.jpg', { method: 'PUT', body: blob })
      .then(check).then(m => m.attachment.url)
  };
})();

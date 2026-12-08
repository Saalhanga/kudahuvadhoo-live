/* Draws "program" on top of the camera picture. */
(function () {
  'use strict';

  const K = window.KHO;
  const params = new URLSearchParams(location.search);
  const isMonitor = params.get('preview') === '1'; // a monitor inside the studio
  const key = K.cleanKey(params.get('k'));
  const $ = id => document.getElementById(id);

  let program = K.defaultProgram();

  const show = (id, on) => $(id).classList.toggle('off', !on);
  const text = (id, value) => { $(id).textContent = value; $(id).hidden = !value; };
  const time = ms => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };

  function scale() {
    const u = Math.min(innerWidth / 1280, innerHeight / 720);
    document.documentElement.style.setProperty('--u', u + 'px');
    return u;
  }

  /* lower third that hides itself */
  let take = 0, expired = false, hideTimer = 0;
  function watchLowerThird(lt, age) {
    if (lt.t === take) return;
    take = lt.t;
    expired = false;
    clearTimeout(hideTimer);
    if (!lt.sec) return;
    const left = lt.sec - Math.max(0, age);
    if (left <= 0) expired = true;
    else hideTimer = setTimeout(() => { expired = true; render(); }, left * 1000);
  }

  /* adverts */
  let adSignature = '', adTimer = 0, adIndex = 0;
  const adverts = () => program.ad.items.filter(a => a.x || isMonitor || a.i.startsWith('https://'));
  function drawAdvert() {
    const items = adverts(), box = $('g-ad');
    box.textContent = '';
    if (!items.length) return;
    const item = items[adIndex % items.length];
    const el = document.createElement(item.i ? 'img' : 'p');
    if (item.i) { el.src = item.i; el.alt = ''; } else el.textContent = item.x;
    const tag = document.createElement('small');
    tag.textContent = 'ADVERTISEMENT';
    box.append(el, tag);
  }

  /* scrolling news: restarted only when something about it changes */
  let tickerSignature = '', tickerAnimation = null;
  function ticker() {
    const t = program.tk, u = scale();
    const signature = JSON.stringify([t, innerWidth, innerHeight]);
    if (signature === tickerSignature) return;
    tickerSignature = signature;
    const rtl = K.THAANA.test(t.items.join(' '));
    const run = $('g-tk-run');
    $('g-tk').classList.toggle('rtl', rtl);
    text('g-tk-label', t.label);
    if (tickerAnimation) { tickerAnimation.cancel(); tickerAnimation = null; }
    run.textContent = '';
    run.dir = rtl ? 'rtl' : 'ltr';
    t.items.forEach(item => {
      const span = document.createElement('span');
      span.dir = 'auto';
      span.textContent = item;
      run.append(span, document.createElement('i'));
    });
    if (!t.on || !t.items.length) return;
    const view = $('g-tk-view').clientWidth, width = run.scrollWidth;
    // Not sized yet (a hidden or still-loading box): try again on the next draw.
    if (!u || !(view + width)) { tickerSignature = ''; return; }
    const from = rtl ? -width : view, to = rtl ? view : -width;
    tickerAnimation = run.animate(
      [{ transform: 'translateX(' + from + 'px)' }, { transform: 'translateX(' + to + 'px)' }],
      { duration: (view + width) / ((t.speed || 110) * u) * 1000, iterations: Infinity });
  }

  function tick() {
    $('g-clock').textContent = new Intl.DateTimeFormat('en-GB',
      { timeZone: 'Indian/Maldives', hour: '2-digit', minute: '2-digit' }).format(new Date());
    const c = program.sc.clock;
    text('g-match', c.on ? time(c.base + (c.run ? Date.now() - c.at : 0)) : '');
    const left = program.card.until - Date.now();
    text('g-card-count', left > 0 ? time(left + 999) : '');
  }

  function render() {
    const p = program;
    document.documentElement.style.setProperty('--accent', p.look.color);
    const u = scale();

    const logo = $('g-logo');
    logo.style.width = p.look.size * u + 'px';
    logo.classList.toggle('tl', p.look.pos === 'tl');
    logo.classList.toggle('tr', p.look.pos !== 'tl');
    show('g-logo', p.logo.on);
    $('g-top').className = p.look.pos === 'tl' ? 'right' : 'left';
    show('g-live', p.live.on);

    $('g-sa').textContent = p.sc.a || 'Team A';
    $('g-sb').textContent = p.sc.b || 'Team B';
    $('g-sn').textContent = p.sc.as + ' - ' + p.sc.bs;
    text('g-period', p.sc.period);
    document.querySelector('#g-score .match').hidden = !p.sc.period && !p.sc.clock.on;
    show('g-score', p.sc.on);

    text('g-lt-name', p.lt.name);
    text('g-lt-title', p.lt.title);
    show('g-lt', p.lt.on && !expired && (p.lt.name || p.lt.title));

    text('g-br-label', p.br.label);
    $('g-br-text').textContent = p.br.text;
    $('g-br').classList.toggle('rtl', K.THAANA.test(p.br.text));
    show('g-br', p.br.on && p.br.text);

    $('g-ad').classList.toggle('full', p.ad.full);
    const signature = JSON.stringify(p.ad);
    if (signature !== adSignature) {
      adSignature = signature;
      adIndex = 0;
      clearInterval(adTimer);
      drawAdvert();
      if (p.ad.on && adverts().length > 1) {
        adTimer = setInterval(() => { adIndex++; drawAdvert(); }, (p.ad.sec || 10) * 1000);
      }
    }
    show('g-ad', p.ad.on && adverts().length);

    show('g-tk', p.tk.on && p.tk.items.length);
    ticker();

    $('g-card-title').textContent = p.card.title;
    text('g-card-sub', p.card.sub);
    show('g-card', p.card.on);
    tick();
  }

  addEventListener('resize', render);
  setInterval(tick, 250);
  // The Dhivehi fonts can arrive after the first draw: measure the scrolling news again.
  if (document.fonts) {
    document.fonts.addEventListener('loadingdone', () => { tickerSignature = ''; ticker(); });
    ['400 20px Thaana', '700 20px Thaana'].forEach(f => document.fonts.load(f, '\u0780').catch(() => {}));
  }

  if (isMonitor) {
    addEventListener('message', e => {
      if (e.origin !== location.origin || !e.data || !e.data.kho) return;
      program = K.normalize(e.data.kho);
      render();
    });
    render();
    parent.postMessage({ khoReady: true }, location.origin);
    return;
  }

  // Show the last known screen at once, then follow the studio.
  const saved = K.read('kho-air-' + key);
  if (saved) {
    program = K.normalize(saved);
    if (program.lt.sec) program.lt.on = false;
  }
  render();
  if (key) {
    K.follow(key, m => {
      program = m.program;
      watchLowerThird(program.lt, Date.now() / 1000 - m.time);
      K.write('kho-air-' + key, program);
      render();
    }, () => {});
  }
})();

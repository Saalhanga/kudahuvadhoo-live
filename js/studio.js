/* The studio: saved content, preview, and what goes on air. */
(function () {
  'use strict';

  const K = window.KHO;
  const $ = id => document.getElementById(id);
  const clone = o => JSON.parse(JSON.stringify(o));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const str = v => (typeof v === 'string' ? v : '');

  /* ---------- channel ---------- */
  function newKey() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return 'kho-' + Array.from(crypto.getRandomValues(new Uint8Array(20)), b => chars[b % 36]).join('');
  }
  // Same storage name as the first version, so links made with it keep working.
  const key = K.cleanKey(new URLSearchParams(location.search).get('k')) || K.cleanKey(K.readText('kho-key')) || newKey();
  K.writeText('kho-key', key);
  history.replaceState(null, '', '?k=' + key);

  /* ---------- saved content ---------- */
  function cleanLibrary(raw) {
    const lib = {
      people: [], headlines: [], ticker: [], ads: [],
      opts: { brLabel: 'BREAKING NEWS', tkLabel: 'ޚަބަރު', speed: 110, ltSec: 0, adSec: 10, adFull: false, countdown: 0 }
    };
    if (!raw || typeof raw !== 'object') return lib;
    const list = (name, shape) => {
      if (Array.isArray(raw[name])) lib[name] = raw[name].filter(x => x && typeof x === 'object').map(x => Object.assign({ id: str(x.id) || uid() }, shape(x)));
    };
    list('people', x => ({ name: str(x.name), title: str(x.title) }));
    list('headlines', x => ({ text: str(x.text) }));
    list('ticker', x => ({ text: str(x.text), use: x.use !== false }));
    list('ads', x => ({
      name: str(x.name), text: str(x.text), use: x.use !== false,
      pic: str(x.pic).startsWith('data:image/') ? x.pic : '',
      url: str(x.url).startsWith('https://') ? x.url : '', upAt: Number(x.upAt) || 0
    }));
    Object.keys(lib.opts).forEach(k => {
      if (raw.opts && typeof raw.opts[k] === typeof lib.opts[k]) lib.opts[k] = raw.opts[k];
    });
    return lib;
  }
  let lib = cleanLibrary(K.read('kho-lib'));
  function saveLibrary() {
    if (K.write('kho-lib', lib)) return true;
    say('No space left in this browser. Delete some advert pictures.', true);
    return false;
  }

  /* ---------- on air ---------- */
  let air = K.normalize(K.read('kho-air-' + key));
  if (air.lt.sec) air.lt.on = false;
  let draft = null;           // unsent change, shown on the preview monitor only
  let revision = 0, sent = 0; // revision > sent means something is still going out
  let sending = false, sendTimer = 0;

  function say(message, bad) {
    $('status').textContent = message;
    $('status').classList.toggle('bad', !!bad);
  }
  const remember = () => K.write('kho-air-' + key, air);

  const hide = { take: 0, done: false, timer: 0 };
  function autoHide(age) {
    const lt = air.lt;
    if (lt.t !== hide.take) {
      clearTimeout(hide.timer);
      hide.take = lt.t;
      hide.done = false;
      if (lt.sec) {
        const left = lt.sec - Math.max(0, age || 0);
        if (left <= 0) hide.done = true;
        else hide.timer = setTimeout(() => { hide.done = true; air.lt.on = false; remember(); paint(); }, left * 1000);
      }
    }
    if (hide.done) air.lt.on = false;
  }

  // The only way anything reaches the stream.
  function change(mutate) {
    const next = clone(air);
    mutate(next);
    if (new TextEncoder().encode(JSON.stringify(next)).length > K.MAX_BYTES) {
      say('Too much text at once. Tick fewer or shorter items.', true);
      return false;
    }
    air = next;
    draft = null;
    autoHide(0);
    remember();
    paint();
    revision++;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(send, 300);
    return true;
  }

  function send() {
    if (sending) return; // the running request sends again when it finishes
    const rev = revision;
    sending = true;
    say('Sending…');
    K.publish(key, air).then(() => {
      sending = false;
      sent = rev;
      if (revision > sent) send();
      else say('Sent ✓ ' + new Date().toLocaleTimeString());
    }).catch(error => {
      sending = false;
      say(error.message === '429' ? 'Free service limit reached. Wait, then tap here.' : 'NOT SENT. Check internet, then tap here.', true);
    });
  }
  $('status').onclick = () => { if (revision > sent) send(); };

  /* ---------- monitors ---------- */
  function post(frame, program) {
    if (frame.contentWindow) frame.contentWindow.postMessage({ kho: program }, location.origin);
  }
  function monitors() {
    const preview = clone(air);
    if (draft) draft(preview);
    post($('mon-pv'), preview);
    post($('mon-air'), air);
  }
  function previewing(mutate) { draft = mutate; monitors(); }

  /* ---------- what each button puts on air ---------- */
  const lowerThird = (name, title) => ({ on: true, name, title, t: Date.now(), sec: lib.opts.ltSec });
  const headline = text => ({ on: true, label: lib.opts.brLabel, text });
  const tickedNews = () => lib.ticker.filter(t => t.use && t.text).map(t => t.text);
  const tickerData = () => ({ on: true, label: lib.opts.tkLabel, speed: lib.opts.speed, items: tickedNews() });
  const tickedAds = () => lib.ads.filter(a => a.use);
  const advertData = items => ({ on: true, items, sec: lib.opts.adSec, full: lib.opts.adFull });
  const previewAds = list => previewing(p => { p.ad = advertData(list.map(a => (a.pic ? { i: a.pic } : { x: a.text }))); });

  function takeTicker() {
    if (!tickedNews().length) return say('Add and tick a news item first.', true);
    change(p => { p.tk = tickerData(); });
  }

  async function takeAds(list) {
    if (!list.length) return say('Save and tick an advert first.', true);
    try {
      const items = [];
      for (const ad of list) {
        if (!ad.pic) { items.push({ x: ad.text }); continue; }
        // Uploaded pictures expire after about 3 hours, so upload again when old.
        if (!ad.url || Date.now() - ad.upAt > 2.5 * 3600e3) {
          say('Uploading picture…');
          ad.url = await K.upload(key, await (await fetch(ad.pic)).blob());
          ad.upAt = Date.now();
          saveLibrary();
        }
        items.push({ i: ad.url });
      }
      change(p => { p.ad = advertData(items); });
    } catch (e) {
      say('Picture upload failed. Try again.', true);
    }
  }

  function showCard(title, sub) {
    const minutes = lib.opts.countdown;
    change(p => { p.card = { on: true, title, sub, until: minutes ? Date.now() + minutes * 60000 : 0 }; });
  }

  /* ---------- drawing the controls ---------- */
  function h(tag, props, ...children) {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children.filter(Boolean));
    return el;
  }
  const button = (label, onclick, className) => h('button', { type: 'button', textContent: label, onclick, className: className || '' });
  const what = (main, extra, onclick) => h('div', { className: 'what', textContent: main, onclick }, extra && h('small', { textContent: extra }));

  function removeItem(list, item) {
    if (!confirm('Delete this saved item?')) return;
    list.splice(list.indexOf(item), 1);
    saveLibrary();
    paint();
  }

  function drawSwitches() {
    const switches = [
      ['Logo', '', air.logo.on, () => change(p => { p.logo.on = !p.logo.on; })],
      ['LIVE + clock', '', air.live.on, () => change(p => { p.live.on = !p.live.on; })],
      ['Lower third', air.lt.name || air.lt.title || 'Pick in People', air.lt.on, () => {
        if (air.lt.on) change(p => { p.lt.on = false; });
        else if (air.lt.name || air.lt.title) change(p => { p.lt = lowerThird(p.lt.name, p.lt.title); });
        else openTab('people');
      }],
      ['Breaking news', air.br.text || 'Write in News', air.br.on, () => {
        if (air.br.text) change(p => { p.br.on = !p.br.on; });
        else openTab('news');
      }],
      ['Scrolling news', 'Ticked: ' + tickedNews().length, air.tk.on, () => {
        if (air.tk.on) change(p => { p.tk.on = false; });
        else if (tickedNews().length) takeTicker();
        else openTab('news');
      }],
      ['Adverts', 'Ticked: ' + tickedAds().length, air.ad.on, () => {
        if (air.ad.on) change(p => { p.ad.on = false; });
        else if (tickedAds().length) takeAds(tickedAds());
        else openTab('ads');
      }],
      ['Scoreboard', (air.sc.a || 'Team A') + ' ' + air.sc.as + ' - ' + air.sc.bs + ' ' + (air.sc.b || 'Team B'), air.sc.on,
        () => change(p => { p.sc.on = !p.sc.on; })],
      ['Full-screen card', air.card.title || 'Choose below', air.card.on, () => {
        if (air.card.title) change(p => { p.card.on = !p.card.on; p.card.until = 0; });
      }]
    ];
    $('switches').replaceChildren(...switches.map(([label, hint, on, click]) => {
      const b = h('button', { type: 'button', className: on ? 'on' : '', onclick: click },
        h('span', { textContent: label + (on ? ' · ON' : '') }), hint && h('small', { textContent: hint, dir: 'auto' }));
      b.setAttribute('aria-pressed', on);
      return b;
    }));
  }

  function drawPeople() {
    $('people').replaceChildren(...lib.people.map(person => {
      const on = air.lt.on && air.lt.name === person.name && air.lt.title === person.title;
      return h('li', {},
        what(person.name || person.title, person.name ? person.title : '', () => {
          $('lt-name').value = person.name;
          $('lt-title').value = person.title;
          previewing(p => { p.lt = lowerThird(person.name, person.title); });
        }),
        button('✕', () => removeItem(lib.people, person)),
        button(on ? 'ON AIR' : 'Show', () => change(p => {
          if (on) p.lt.on = false; else p.lt = lowerThird(person.name, person.title);
        }), on ? 'on' : 'primary'));
    }));
  }

  function drawHeadlines() {
    $('headlines').replaceChildren(...lib.headlines.map(item => {
      const on = air.br.on && air.br.text === item.text;
      return h('li', {},
        what(item.text, '', () => { $('br-text').value = item.text; previewing(p => { p.br = headline(item.text); }); }),
        button('✕', () => removeItem(lib.headlines, item)),
        button(on ? 'ON AIR' : 'Show', () => change(p => {
          if (on) p.br.on = false; else p.br = headline(item.text);
        }), on ? 'on' : 'primary'));
    }));
  }

  function drawTicker() {
    $('ticker').replaceChildren(...lib.ticker.map((item, i) => {
      const tick = h('input', { type: 'checkbox', checked: item.use, ariaLabel: 'Use this item' });
      tick.onchange = () => { item.use = tick.checked; saveLibrary(); paint(); previewing(p => { p.tk = tickerData(); }); };
      const up = button('↑', () => {
        lib.ticker.splice(i - 1, 0, lib.ticker.splice(i, 1)[0]);
        saveLibrary(); paint(); previewing(p => { p.tk = tickerData(); });
      });
      up.disabled = i === 0;
      return h('li', {}, tick,
        what(item.text, '', () => {
          const text = prompt('Edit news item', item.text);
          if (text === null || !text.trim()) return;
          item.text = text.trim();
          saveLibrary(); paint(); previewing(p => { p.tk = tickerData(); });
        }),
        up, button('✕', () => removeItem(lib.ticker, item)));
    }));
    $('tk-take').textContent = air.tk.on ? 'Update on air' : 'Show ticked news';
  }

  let editingAd = null, adPicture = '';
  function fillAdForm(ad) {
    editingAd = ad;
    adPicture = ad ? ad.pic : '';
    $('ad-name').value = ad ? ad.name : '';
    $('ad-text').value = ad ? ad.text : '';
    $('ad-file').value = '';
    $('ad-thumb').hidden = !adPicture;
    if (adPicture) $('ad-thumb').src = adPicture;
  }

  function drawAds() {
    $('ads').replaceChildren(...lib.ads.map(ad => {
      const tick = h('input', { type: 'checkbox', checked: ad.use, ariaLabel: 'Use this advert' });
      tick.onchange = () => { ad.use = tick.checked; saveLibrary(); paint(); previewAds(tickedAds()); };
      return h('li', {}, tick, ad.pic && h('img', { src: ad.pic, alt: '' }),
        what(ad.name || ad.text || 'Picture advert', ad.name ? ad.text : '', () => { fillAdForm(ad); previewAds([ad]); }),
        button('✕', () => removeItem(lib.ads, ad)),
        button('Only this', () => takeAds([ad]), 'primary'));
    }));
    $('ad-take').textContent = air.ad.on ? 'Update on air' : 'Show ticked adverts';
  }

  let scoreEdited = false;
  const idle = id => document.activeElement !== $(id);
  function drawScore() {
    if (!scoreEdited) {
      $('sc-a').value = air.sc.a;
      $('sc-b').value = air.sc.b;
      $('sc-period').value = air.sc.period;
    }
    $('sc-as').value = air.sc.as;
    $('sc-bs').value = air.sc.bs;
    $('clock-run').textContent = air.sc.clock.run ? 'Pause' : 'Start';
    $('clock-hide').disabled = !air.sc.clock.on;
    drawClock();
  }
  function drawClock() {
    const c = air.sc.clock;
    const s = Math.max(0, Math.floor((c.base + (c.run ? Date.now() - c.at : 0)) / 1000));
    $('clock-now').value = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  setInterval(drawClock, 250);

  function paint() {
    drawSwitches();
    drawPeople();
    drawHeadlines();
    drawTicker();
    drawAds();
    drawScore();
    $('card-hide').disabled = !air.card.on;
    if (idle('look-color')) $('look-color').value = air.look.color;
    if (idle('look-pos')) $('look-pos').value = air.look.pos;
    if (idle('look-size')) $('look-size').value = air.look.size;
    monitors();
  }

  /* ---------- tabs ---------- */
  function openTab(name) {
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('[data-panel]').forEach(s => s.classList.toggle('on', s.dataset.panel === name));
    scrollTo(0, 0);
  }
  document.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => openTab(b.dataset.tab); });

  /* ---------- live tab ---------- */
  $('countdown').value = lib.opts.countdown;
  $('countdown').onchange = e => { lib.opts.countdown = Number(e.target.value); saveLibrary(); };
  document.querySelectorAll('[data-card]').forEach(b => { b.onclick = () => showCard(b.dataset.card, 'Kudahuvadhoo Online'); });
  const cardPreview = () => previewing(p => { p.card = { on: true, title: $('card-title').value, sub: $('card-sub').value, until: 0 }; });
  $('card-title').oninput = cardPreview;
  $('card-sub').oninput = cardPreview;
  $('card-show').onclick = () => {
    const title = $('card-title').value.trim();
    if (!title) return say('Write a card title first.', true);
    showCard(title, $('card-sub').value.trim());
  };
  $('card-hide').onclick = () => change(p => { p.card.on = false; });

  /* ---------- news tab ---------- */
  $('br-label').value = lib.opts.brLabel;
  $('br-label').oninput = e => { lib.opts.brLabel = e.target.value; saveLibrary(); previewing(p => { p.br = headline($('br-text').value); }); };
  $('br-text').oninput = e => previewing(p => { p.br = headline(e.target.value); });
  $('br-save').onclick = () => {
    const text = $('br-text').value.trim();
    if (!text) return say('Write a headline first.', true);
    if (!lib.headlines.some(x => x.text === text)) lib.headlines.unshift({ id: uid(), text });
    saveLibrary();
    paint();
  };
  $('br-take').onclick = () => {
    const text = $('br-text').value.trim();
    if (!text) return say('Write a headline first.', true);
    change(p => { p.br = headline(text); });
  };

  function addNews() {
    const text = $('tk-new').value.trim();
    if (!text) return;
    lib.ticker.push({ id: uid(), text, use: true });
    saveLibrary();
    $('tk-new').value = '';
    paint();
    previewing(p => { p.tk = tickerData(); });
  }
  $('tk-add').onclick = addNews;
  $('tk-new').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) addNews(); };
  $('tk-label').value = lib.opts.tkLabel;
  $('tk-label').oninput = e => { lib.opts.tkLabel = e.target.value; saveLibrary(); previewing(p => { p.tk = tickerData(); }); };
  $('tk-speed').value = lib.opts.speed;
  $('tk-speed').onchange = e => { lib.opts.speed = Number(e.target.value); saveLibrary(); previewing(p => { p.tk = tickerData(); }); };
  $('tk-take').onclick = takeTicker;
  $('tk-hide').onclick = () => change(p => { p.tk.on = false; });

  /* ---------- people tab ---------- */
  const typedPerson = () => ({ name: $('lt-name').value.trim(), title: $('lt-title').value.trim() });
  const personPreview = () => previewing(p => { p.lt = lowerThird(typedPerson().name, typedPerson().title); });
  $('lt-name').oninput = personPreview;
  $('lt-title').oninput = personPreview;
  $('lt-sec').value = lib.opts.ltSec;
  $('lt-sec').onchange = e => { lib.opts.ltSec = Number(e.target.value); saveLibrary(); };
  $('lt-save').onclick = () => {
    const person = typedPerson();
    if (!person.name && !person.title) return say('Write a name first.', true);
    const same = lib.people.find(x => x.name === person.name);
    if (same) same.title = person.title; else lib.people.unshift(Object.assign({ id: uid() }, person));
    saveLibrary();
    paint();
  };
  $('lt-take').onclick = () => {
    const person = typedPerson();
    if (!person.name && !person.title) return say('Write a name first.', true);
    change(p => { p.lt = lowerThird(person.name, person.title); });
  };

  /* ---------- adverts tab ---------- */
  $('ad-file').onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    const img = new Image(), url = URL.createObjectURL(file);
    img.onerror = () => say('That file is not a picture.', true);
    img.onload = () => {
      const ratio = Math.min(1, 960 / Math.max(img.width, img.height));
      const canvas = h('canvas', { width: Math.round(img.width * ratio), height: Math.round(img.height * ratio) });
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      adPicture = canvas.toDataURL('image/jpeg', 0.8);
      $('ad-thumb').src = adPicture;
      $('ad-thumb').hidden = false;
      previewAds([{ pic: adPicture }]);
    };
    img.src = url;
  };
  $('ad-text').oninput = () => previewAds([{ pic: adPicture, text: $('ad-text').value }]);
  $('ad-save').onclick = () => {
    const name = $('ad-name').value.trim(), text = $('ad-text').value.trim();
    if (!text && !adPicture) return say('Add words or a picture first.', true);
    const ad = editingAd && lib.ads.includes(editingAd) ? editingAd : { id: uid(), use: true, url: '', upAt: 0 };
    const before = clone(lib.ads);
    if (ad.pic !== adPicture) { ad.url = ''; ad.upAt = 0; }
    Object.assign(ad, { name, text, pic: adPicture });
    if (!lib.ads.includes(ad)) lib.ads.push(ad);
    if (!saveLibrary()) { lib.ads = before; return; }
    fillAdForm(null);
    paint();
  };
  $('ad-clear').onclick = () => { fillAdForm(null); previewing(null); };
  $('ad-sec').value = lib.opts.adSec;
  $('ad-sec').onchange = e => { lib.opts.adSec = Number(e.target.value); saveLibrary(); };
  $('ad-full').value = lib.opts.adFull ? 'full' : 'box';
  $('ad-full').onchange = e => { lib.opts.adFull = e.target.value === 'full'; saveLibrary(); previewAds(tickedAds()); };
  $('ad-take').onclick = () => takeAds(tickedAds());
  $('ad-hide').onclick = () => change(p => { p.ad.on = false; });

  /* ---------- score tab ---------- */
  const typedTeams = () => ({ a: $('sc-a').value.trim(), b: $('sc-b').value.trim(), period: $('sc-period').value.trim() });
  ['sc-a', 'sc-b', 'sc-period'].forEach(id => {
    $(id).oninput = () => { scoreEdited = true; previewing(p => { Object.assign(p.sc, typedTeams(), { on: true }); }); };
  });
  $('sc-take').onclick = () => {
    const teams = typedTeams();
    scoreEdited = false;
    change(p => { Object.assign(p.sc, teams, { on: true }); });
  };
  $('sc-hide').onclick = () => change(p => { p.sc.on = false; });
  document.querySelectorAll('[data-score]').forEach(b => {
    b.onclick = () => {
      const [team, step] = b.dataset.score.split(':');
      change(p => { p.sc[team] = Math.max(0, p.sc[team] + Number(step)); });
    };
  });
  $('sc-zero').onclick = () => change(p => { p.sc.as = 0; p.sc.bs = 0; });
  $('clock-run').onclick = () => change(p => {
    const c = p.sc.clock;
    if (c.run) { c.base += Date.now() - c.at; c.run = false; }
    else { c.on = true; c.run = true; c.at = Date.now(); }
  });
  $('clock-reset').onclick = () => change(p => { p.sc.clock = { on: p.sc.clock.on, run: false, base: 0, at: 0 }; });
  $('clock-hide').onclick = () => change(p => { p.sc.clock.on = false; });

  /* ---------- setup tab ---------- */
  $('u-overlay').value = new URL('overlay.html?k=' + key, location.href).href;
  $('u-control').value = location.href;
  document.querySelectorAll('[data-copy]').forEach(b => {
    b.onclick = () => {
      const input = $(b.dataset.copy);
      input.select();
      const done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); };
      const old = () => { document.execCommand('copy'); done(); };
      if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, old);
      else old();
    };
  });
  $('join-go').onclick = () => {
    const match = $('join').value.match(/[?&]k=([A-Za-z0-9_-]+)/);
    if (!match) return say('Paste a full studio link.', true);
    location.href = '?k=' + match[1];
  };
  $('look-color').onchange = e => change(p => { p.look.color = e.target.value; });
  $('look-pos').onchange = e => change(p => { p.look.pos = e.target.value; });
  $('look-size').onchange = e => change(p => { p.look.size = Number(e.target.value); });

  $('backup').onclick = () => {
    const link = h('a', {
      href: URL.createObjectURL(new Blob([JSON.stringify(lib)], { type: 'application/json' })),
      download: 'kudahuvadhoo-studio-backup.json'
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
  $('restore').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.people)) throw new Error('not a backup');
      if (!confirm('Replace all saved items with this backup?')) return;
      const before = lib;
      lib = cleanLibrary(data);
      if (!saveLibrary()) { lib = before; return; }
      location.reload();
    } catch (error) {
      say('That is not a studio backup file.', true);
    }
  };
  $('rekey').onclick = () => {
    if (!confirm('The old links will stop working. You must paste the new overlay link into PRISM. Continue?')) return;
    location.href = '?k=' + newKey();
  };

  /* ---------- bottom bar ---------- */
  $('clear').onclick = () => change(p => {
    ['lt', 'br', 'tk', 'ad', 'sc', 'card'].forEach(layer => { p[layer].on = false; });
  });

  /* ---------- start ---------- */
  addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.khoReady) monitors(); });
  $('mon-pv').onload = monitors;
  $('mon-air').onload = monitors;
  $('mon-pv').src = 'overlay.html?preview=1';
  $('mon-air').src = 'overlay.html?preview=1';
  openTab('live');
  paint();

  K.follow(key, m => {
    if (revision > sent) return; // never overwrite changes that are still going out
    air = m.program;
    autoHide(Date.now() / 1000 - m.time);
    remember();
    paint();
  }, ok => {
    if (revision === sent) say(ok ? 'Connected' : 'Reconnecting…', !ok);
  });
})();

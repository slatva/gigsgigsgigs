/* GigsGigsGigs: shows the events you're going to or interested in on Facebook.
   The feed address is stored only on this phone (localStorage) and sent only to the helper. */
(function () {
  'use strict';
  var React = window.React, SDS = window.SDS, I = SDS.Icons;
  var html = window.htm.bind(React.createElement);
  var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef;

  var HELPER = 'https://fb-events-helper.slatva.workers.dev';
  var STALE_MS = 60 * 60 * 1000;
  var FEED_RE = /^https:\/\/(www\.)?facebook\.com\/events\/ical\/upcoming\/?\?(?=.*\buid=\d+)(?=.*\bkey=[\w-]+)/;
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function load(key, fallback) { try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }
  function store(key, v) { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }

  // ── dates ──
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toDate(s, allDay) {
    if (allDay || /^\d{4}-\d{2}-\d{2}$/.test(s)) { var p = s.slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
    return new Date(s); // with Z: UTC; without: local time
  }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function daysBetween(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / 86400000); }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function longDate(d) { return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); }
  function shortDate(d) { return DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3); }
  function dayLabel(d) {
    var n = daysBetween(new Date(), d);
    return (n === 0 ? 'Today · ' : n === 1 ? 'Tomorrow · ' : '') + longDate(d);
  }
  // noDay: leave out the end day of an event that ends after midnight (list cards).
  function timeRange(e, noDay) {
    if (e.allDay) {
      var last = new Date(e.endD.getTime() - 1); // iCal all-day end is exclusive
      return daysBetween(e.startD, last) > 0 ? 'All day, until ' + shortDate(last) : 'All day';
    }
    var span = daysBetween(e.startD, e.endD);
    if (e.endD <= e.startD) return hm(e.startD);
    if (span === 0) return hm(e.startD) + '–' + hm(e.endD);
    if (span === 1) return hm(e.startD) + '–' + hm(e.endD) + (noDay ? '' : ' (' + DAYS[e.endD.getDay()] + ')');
    return hm(e.startD) + ' – ' + shortDate(e.endD) + ' ' + hm(e.endD);
  }
  function updatedText(iso) {
    if (!iso) return 'Not yet';
    var d = new Date(iso), n = daysBetween(d, new Date());
    return (n === 0 ? 'Today' : n === 1 ? 'Yesterday' : longDate(d)) + ' at ' + hm(d);
  }

  function prepare(events) {
    var now = new Date();
    return (events || []).map(function (e) {
      var startD = toDate(e.start, e.allDay);
      var endD = e.end ? toDate(e.end, e.allDay) : startD;
      if (e.allDay && endD <= startD) endD = new Date(startD.getTime() + 86400000);
      return Object.assign({}, e, { startD: startD, endD: endD });
    }).filter(function (e) {
      // An event stays on the list until 05:00 the morning after the day it starts,
      // or until it ends if that is later (events running over several days).
      if (isNaN(e.startD)) return false;
      var cutoff = new Date(e.startD.getFullYear(), e.startD.getMonth(), e.startD.getDate() + 1, 5, 0, 0);
      return now < Math.max(cutoff.getTime(), e.endD.getTime());
    }).sort(function (a, b) { return a.startD - b.startD; });
  }

  // ── helper ──
  function fetchFeed(feedUrl) {
    return fetch(HELPER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ feedUrl: feedUrl }),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (res.ok && body.events) return body;
        var err = new Error(body.error || 'http_' + res.status);
        err.kind = res.status === 422 || body.error === 'not_facebook_feed' ? 'rejected' : 'error';
        throw err;
      });
    }, function () { var err = new Error('network'); err.kind = 'error'; throw err; });
  }

  var RESPONSE_LABELS = { going: 'Going', interested: 'Interested', invited: 'Invited', declined: 'Not going' };
  function responseLabel(e) { return RESPONSE_LABELS[e.response] || ''; }

  function Lines() { return html`<div class="lines" aria-hidden="true"><i></i><i></i><i></i></div>`; }

  // The app name always fits its line: it grows or shrinks with the screen width, keeping a clear gap
  // before the icons. It ignores the phone's text size, so it never runs into the icons.
  var TITLE_GAP = 16, TITLE_MAX = 48;
  function fitTitle() {
    var t = document.querySelector('.app-title');
    if (!t || !t.parentElement) return;
    var room = t.parentElement.clientWidth - TITLE_GAP;
    if (room <= 0) return;
    t.style.setProperty('font-size', '100px', 'important');
    var size = Math.min(TITLE_MAX, Math.floor(100 * room / t.scrollWidth * 10) / 10);
    t.style.setProperty('font-size', size + 'px', 'important');
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTitle);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', fitTitle);
  window.addEventListener('resize', fitTitle);

  // Web addresses in event details become links. Only http(s) and www. addresses; trailing punctuation stays text.
  var URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  function linkParts(text) {
    var parts = [], last = 0, m;
    URL_RE.lastIndex = 0;
    while ((m = URL_RE.exec(text))) {
      var url = m[0], tail = '';
      while (/[.,;:!?)\]]$/.test(url) && !(url.slice(-1) === ')' && (url.split('(').length > url.split(')').length - 1))) { tail = url.slice(-1) + tail; url = url.slice(0, -1); }
      if (m.index > last) parts.push(text.slice(last, m.index));
      parts.push({ href: /^www\./i.test(url) ? 'https://' + url : url, text: url });
      if (tail) parts.push(tail);
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  }

  // Appearance: a theme ('plain' or one of the cassette themes) and, for Plain only, a mode:
  // 'light', 'dark' or 'auto' (follows the phone). Cassette themes have one fixed look. Both are saved on this phone.
  var PALETTES = {"ux": {"name": "UX", "mode": "light", "head": "#b5480e", "surface": "#efe6dc", "accent": "#b5480e"}, "hf-s": {"name": "HF-S", "mode": "light", "head": "#13804a", "surface": "#e6e9f2", "accent": "#13804a"}, "hf-es": {"name": "HF-ES", "mode": "light", "head": "#2b3a9e", "surface": "#e4e6e8", "accent": "#2b3a9e"}, "ux-s": {"name": "UX-S", "mode": "light", "head": "#c9ae7a", "surface": "#ebe6dc", "accent": "#a8204a"}, "ux-pro": {"name": "UX-PRO", "mode": "dark", "head": "#f2f2f2", "surface": "#0d0d0d", "accent": "#ff5a5f"}, "hf-x": {"name": "HF-X", "mode": "light", "head": "#4a33a8", "surface": "#e6eef3", "accent": "#4a33a8"}, "hf-pro": {"name": "HF-PRO", "mode": "light", "head": "#2230a6", "surface": "#ececf0", "accent": "#2230a6"}, "ucx-s": {"name": "UCX-S", "mode": "dark", "head": "#7a5837", "surface": "#141313", "accent": "#c49a62"}, "metal-es": {"name": "Metal-ES", "mode": "dark", "head": "#d8bf94", "surface": "#16151a", "accent": "#d8bf94"}};
  var THEME_CLASS = { light: 'tape-light', dark: 'tape-dark', auto: 'tape-system' };
  var BAR = { light: '#ffffff', dark: '#242424' };
  function applyTheme(mode, palette) {
    var el = document.documentElement, p = PALETTES[palette];
    el.classList.remove('tape-light', 'tape-dark', 'tape-system');
    el.classList.add(p ? (p.mode === 'dark' ? 'tape-dark' : 'tape-light') : (THEME_CLASS[mode] || 'tape-system'));
    if (p) el.setAttribute('data-gg', palette); else el.removeAttribute('data-gg');
    // The browser bar colour follows the list header: the theme's head colour, or Plain's light/dark/auto.
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      var own = /dark/.test(m.media) ? BAR.dark : BAR.light;
      m.content = p ? p.head : mode === 'light' || mode === 'dark' ? BAR[mode] : own;
    });
  }
  applyTheme(load('fbev.theme', 'auto'), load('fbev.palette', 'plain'));

  function App() {
    var _feed = useState(load('fbev.feedUrl', null)), feedUrl = _feed[0], setFeedUrl = _feed[1];
    var _cache = useState(load('fbev.cache', null)), cache = _cache[0], setCache = _cache[1];
    var _theme = useState(load('fbev.theme', 'auto')), theme = _theme[0], setTheme = _theme[1];
    var _pal = useState(load('fbev.palette', 'plain')), palette = PALETTES[_pal[0]] ? _pal[0] : 'plain', setPalette = _pal[1];
    function chooseTheme(t) { setTheme(t); store('fbev.theme', t === 'auto' ? null : t); applyTheme(t, palette); }
    function choosePalette(k) { setPalette(k); store('fbev.palette', k === 'plain' ? null : k); applyTheme(theme, k); }
    // status: ok | loading | error | rejected
    var _status = useState('ok'), status = _status[0], setStatus = _status[1];
    var _busy = useState(false), busy = _busy[0], setBusy = _busy[1];
    var _screen = useState('list'), screen = _screen[0], setScreen = _screen[1];
    var _sel = useState(null), selId = _sel[0], setSelId = _sel[1];
    var _open = useState(false), detailsOpen = _open[0], setDetailsOpen = _open[1];
    var _editing = useState(false), editing = _editing[0], setEditing = _editing[1];
    var _draft = useState(''), draft = _draft[0], setDraft = _draft[1];
    var _aerr = useState(''), addrError = _aerr[0], setAddrError = _aerr[1];
    var _toast = useState(null), toast = _toast[0], setToast = _toast[1];
    var _tick = useState(0), setTick = _tick[1];
    var toastTimer = useRef(null), scrollRef = useRef(null), busyRef = useRef(false), swipeRef = useRef(null);
    var dirRef = useRef(1); // 1 = forward, -1 = back: which way the next page shifts in

    function flash(msg) { setToast(msg); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(function () { setToast(null); }, 2600); }

    function refresh(url, quiet) {
      url = url || feedUrl;
      if (!url || busyRef.current) return;
      busyRef.current = true; setBusy(true);
      if (!cache) setStatus('loading');
      fetchFeed(url).then(function (body) {
        var next = { fetchedAt: body.fetchedAt || new Date().toISOString(), events: body.events };
        setCache(next); store('fbev.cache', next); setStatus('ok');
        if (!quiet) flash('Events updated.');
      }, function (err) {
        setStatus(err.kind);
      }).then(function () { busyRef.current = false; setBusy(false); });
    }

    // On opening the app, and when it comes back to the front: refresh if the list is over an hour old.
    useEffect(function () {
      function check() {
        setTick(function (t) { return t + 1; }); // re-evaluates "Today" and hides events that have ended
        var c = load('fbev.cache', null);
        if (feedUrl && (!c || Date.now() - new Date(c.fetchedAt).getTime() > STALE_MS)) refresh(feedUrl, true);
      }
      check();
      function onVis() { if (document.visibilityState === 'visible') check(); }
      document.addEventListener('visibilitychange', onVis);
      return function () { document.removeEventListener('visibilitychange', onVis); };
    }, [feedUrl]);

    useEffect(function () { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [screen, selId]);
    useEffect(function () {
      history.replaceState({ gg: 'list' }, '', location.pathname + location.search);
      function onPop(ev) {
        var st = ev.state || { gg: 'list' }, name = st.gg === 'detail' || st.gg === 'settings' ? st.gg : 'list';
        dirRef.current = name === 'list' ? -1 : 1;
        if (name === 'detail' && st.id) { setSelId(st.id); setDetailsOpen(false); }
        setToast(null); setScreen(name);
      }
      window.addEventListener('popstate', onPop);
      return function () { window.removeEventListener('popstate', onPop); };
    }, []);
    useEffect(fitTitle);

    // Pages are browser history entries, so the browser's back (button or edge swipe) works like the app's own back.
    // The list is the bottom entry; the event page and Settings sit on top of it. Back always lands on the list.
    function go(name, id) {
      setToast(null);
      var st = history.state || {};
      if (name === 'list') {
        if (st.gg === 'detail' || st.gg === 'settings') { history.back(); return; } // popstate shows the list
        dirRef.current = -1; setScreen('list'); return;
      }
      dirRef.current = 1;
      var entry = { gg: name, id: id || null }, hash = name === 'detail' ? '#event' : '#settings';
      if (st.gg === 'detail' || st.gg === 'settings') history.replaceState(entry, '', hash);
      else history.pushState(entry, '', hash);
      if (id) setSelId(id);
      setScreen(name);
    }
    function startEdit() { setEditing(true); setDraft(''); setAddrError(''); go('settings'); }
    function saveAddress(ev) {
      ev.preventDefault();
      var v = draft.trim().replace(/^webcal:\/\//i, 'https://'); // Facebook often gives webcal:// links
      if (!v) { setAddrError('Paste the feed address.'); return; }
      if (!FEED_RE.test(v)) { setAddrError("This isn't a Facebook calendar address. Those start with facebook.com/events/ical."); return; }
      store('fbev.feedUrl', v); store('fbev.cache', null);
      setFeedUrl(v); setCache(null); setEditing(false); setDraft(''); setAddrError(''); setStatus('loading');
      flash('Address saved.');
      busyRef.current = false;
      setTimeout(function () { refresh(v, true); }, 0);
    }
    function removeAddress() {
      store('fbev.feedUrl', null); store('fbev.cache', null);
      setFeedUrl(null); setCache(null); setStatus('ok'); setEditing(true); setDraft(''); setAddrError('');
      flash('Address removed from this phone.');
    }

    // The back button, floating over the page as it scrolls. It gets a thin outline once content passes under it.
    function markScrolled(ev) { ev.currentTarget.classList.toggle('scrolled', ev.currentTarget.scrollTop > 8); }
    var backFloat = html`<div class="back-float"><div class="back-btn">
      <${SDS.IconButton} variant="subtle" aria-label="Back to events" onPress=${function () { go('list'); }}><${I.IconArrowLeft} size="24" /></${SDS.IconButton}>
    </div></div>`;

    var events = prepare(cache && cache.events);
    var hasAddress = !!feedUrl;
    var body;

    if (screen === 'detail') {
      var sel = events.find(function (e) { return e.id === selId; });
      if (!sel) { body = null; setTimeout(function () { go('list'); }, 0); }
      else {
        var long = (sel.details || '').length > 160 || (sel.details || '').split('\n').length > 3;
        var idx = events.indexOf(sel), prevEv = events[idx - 1], nextEv = events[idx + 1];
        var openEv = function (e, dir) { dirRef.current = dir; history.replaceState({ gg: 'detail', id: e.id }, '', '#event'); setSelId(e.id); setDetailsOpen(false); };
        var goPrev = function () { if (prevEv) openEv(prevEv, -1); else go('list'); };
        var goNext = function () { if (nextEv) openEv(nextEv, 1); };
        // Swipe left for the next event. Swipe right always goes back to the list, like the back arrow.
        var onTouchStart = function (ev) { var t = ev.touches[0]; swipeRef.current = (!window.navigator.standalone && t.clientX < 30) ? null : { x: t.clientX, y: t.clientY, at: Date.now() }; };
        var onTouchEnd = function (ev) {
          var s0 = swipeRef.current; swipeRef.current = null;
          if (!s0) return;
          var t = ev.changedTouches[0], dx = t.clientX - s0.x, dy = t.clientY - s0.y;
          if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - s0.at > 800) return;
          if (dx < 0) goNext(); else go('list');
        };
        body = html`<div class="scroll" ref=${scrollRef} onScroll=${markScrolled} onTouchStart=${onTouchStart} onTouchEnd=${onTouchEnd}>
          ${backFloat}
          <header class="cover safe-top" style=${{ padding: '40px var(--sds-size-space-400) var(--sds-size-space-600)', display: 'flex', flexDirection: 'column', gap: '40px' }}>
            <div class="tape-lockup">
              <span class="tagline-row"><span class="tape-tagline">${shortDate(sel.startD) + (sel.allDay ? '' : ' · ' + hm(sel.startD))}</span>${responseLabel(sel) ? html`<span class="tape-tagline">${responseLabel(sel)}</span>` : null}</span>
              <h1 class="text-title-page" style=${{ margin: 0 }}>${sel.title}</h1>
            </div>
          </header>
          <div class="stack" style=${{ padding: 'var(--sds-size-space-400) var(--sds-size-space-400) var(--sds-size-space-800)', gap: 'var(--sds-size-space-600)' }}>
            <dl class="stack" style=${{ margin: 0, gap: 'var(--sds-size-space-400)' }}>
              <div class="stack" style=${{ gap: '2px' }}>
                <dt class="tape-label muted">When</dt>
                <dd class="text-body-base" style=${{ margin: 0, whiteSpace: 'pre-line' }}>${longDate(sel.startD) + '\n' + timeRange(sel)}</dd>
              </div>
              ${sel.place ? html`<div class="stack" style=${{ gap: '2px' }}>
                <dt class="tape-label muted">Where</dt>
                <dd class="text-body-base" style=${{ margin: 0 }}>${sel.place}</dd>
              </div>` : null}
              ${sel.organizer ? html`<div class="stack" style=${{ gap: '2px' }}>
                <dt class="tape-label muted">Organiser</dt>
                <dd class="text-body-base" style=${{ margin: 0 }}>${sel.organizer}</dd>
              </div>` : null}
              ${sel.details ? html`<div class="stack" style=${{ gap: '2px' }}>
                <dt class="tape-label muted">Details</dt>
                <dd class="text-body-base" style=${{ margin: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                  <span id="ev-details" class=${long && !detailsOpen ? 'clamp' : ''} style=${{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>${linkParts(sel.details).map(function (p, i) {
                    return typeof p === 'string' ? p : html`<a key=${i} class="detail-link" href=${p.href} target="_blank" rel="noopener noreferrer">${p.text}</a>`;
                  })}</span>
                  ${long ? html`<button class="link-btn" type="button" aria-expanded=${detailsOpen} aria-controls="ev-details" onClick=${function () { setDetailsOpen(!detailsOpen); }}>${detailsOpen ? 'Show less' : 'Show more'}</button>` : null}
                </dd>
              </div>` : null}
            </dl>
            ${sel.url ? html`<div>
              <${SDS.Button} variant="neutral" onPress=${function () { window.open(sel.url, '_blank', 'noopener'); }}><${I.IconExternalLink} size="20" />Open in Facebook</${SDS.Button}>
            </div>` : null}
            ${prevEv || nextEv ? html`<nav class="ev-nav" aria-label="Other events">
              ${prevEv ? html`<${SDS.Button} variant="subtle" aria-label=${'Previous event: ' + prevEv.title} onPress=${goPrev}><${I.IconArrowLeft} size="20" />Previous</${SDS.Button}>` : html`<span></span>`}
              ${nextEv ? html`<${SDS.Button} variant="subtle" aria-label=${'Next event: ' + nextEv.title} onPress=${goNext}>Next<${I.IconArrowRight} size="20" /></${SDS.Button}>` : null}
            </nav>` : null}
          </div>
        </div>`;
      }
    } else if (screen === 'settings') {
      var showForm = editing || !hasAddress;
      // Swipe right to go back to the list. Not from inside a text field, where a sideways drag moves through the text.
      var setStart = function (ev) {
        var inField = ev.target && ev.target.closest && ev.target.closest('input, textarea');
        var t = ev.touches[0]; swipeRef.current = inField || (!window.navigator.standalone && t.clientX < 30) ? null : { x: t.clientX, y: t.clientY, at: Date.now() };
      };
      var setEnd = function (ev) {
        var s0 = swipeRef.current; swipeRef.current = null;
        if (!s0) return;
        var t = ev.changedTouches[0], dx = t.clientX - s0.x, dy = t.clientY - s0.y;
        if (dx >= 60 && dx >= Math.abs(dy) * 1.5 && Date.now() - s0.at <= 800) go('list');
      };
      body = html`<div class="scroll" ref=${scrollRef} onScroll=${markScrolled} onTouchStart=${setStart} onTouchEnd=${setEnd}>
        ${backFloat}
        <header class="safe-top stack" style=${{ padding: '40px var(--sds-size-space-400) var(--sds-size-space-400)', gap: 'var(--sds-size-space-300)' }}>
          <h1 class="text-title-page" style=${{ margin: 0 }}>Settings</h1>
        </header>
        <div class="stack" style=${{ padding: '0 var(--sds-size-space-400) var(--sds-size-space-800)', gap: 'var(--sds-size-space-800)' }}>
          <section class="stack" aria-labelledby="h-feed" style=${{ gap: 'var(--sds-size-space-300)' }}>
            <h2 id="h-feed" class="tape-label section-head">Facebook feed</h2>
            ${showForm ? html`<form class="stack addr-form" noValidate onSubmit=${saveAddress} style=${{ gap: 'var(--sds-size-space-300)' }}>
              <${SDS.InputField} label="Feed address" description="Your personal calendar address from Facebook." type="url" inputMode="url" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck=${false}
                placeholder="https://www.facebook.com/events/ical/upcoming/…" value=${draft} onChange=${function (v) { setDraft(v); setAddrError(''); }}
                isInvalid=${!!addrError} errorMessage=${addrError} />
              <div style=${{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sds-size-space-200)' }}>
                <${SDS.Button} variant="primary" type="submit">Save address</${SDS.Button}>
                ${hasAddress ? html`<${SDS.Button} variant="subtle" onPress=${function () { setEditing(false); setDraft(''); setAddrError(''); }}>Cancel</${SDS.Button}>` : null}
              </div>
              <details class="help">
                <summary class="text-body-strong">Where do I find the address?</summary>
                <ol class="text-body-base">
                  <li>On a computer, open <a href="https://www.facebook.com/events/calendar" target="_blank" rel="noopener">facebook.com/events/calendar</a>.</li>
                  <li>Right-click the Add to calendar button and choose Copy link address.</li>
                  <li>Get the link to your phone in a way only you can see, such as a note to yourself, and paste it above.</li>
                </ol>
                <p class="text-body-small muted" style=${{ margin: 0 }}>Treat the address like a password. Anyone who has it can see your events.</p>
              </details>
            </form>` : html`<div class="stack" style=${{ gap: 'var(--sds-size-space-300)' }}>
              <div class="stack" style=${{ gap: '2px' }}>
                <span class="text-body-strong">Feed address saved on this phone</span>
                <span class="tape-spec muted" style=${{ textTransform: 'none' }}>facebook.com/events/ical/upcoming/…</span>
              </div>
              <div style=${{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sds-size-space-200)' }}>
                <${SDS.Button} variant="neutral" onPress=${startEdit}>Replace address</${SDS.Button}>
                <${SDS.Button} variant="subtle" onPress=${removeAddress}>Remove</${SDS.Button}>
              </div>
            </div>`}
          </section>
          ${hasAddress ? html`<section class="stack" aria-labelledby="h-upd" style=${{ gap: 'var(--sds-size-space-300)' }}>
            <h2 id="h-upd" class="tape-label section-head">Updates</h2>
            <div class="stack" style=${{ gap: '2px' }}>
              <span class="text-body-strong">Last updated</span>
              <span class="text-body-base" role="status">${updatedText(cache && cache.fetchedAt)}</span>
            </div>
            ${status === 'error' ? html`<${SDS.Notification} variant="alert">The last try couldn't reach Facebook.</${SDS.Notification}>` : null}
            ${status === 'rejected' ? html`<${SDS.Notification} variant="alert">Facebook no longer accepts this address. Replace it with the current one.</${SDS.Notification}>` : null}
            <p class="text-body-small muted" style=${{ margin: 0 }}>The list updates when you open the app if it's more than an hour old.</p>
            <div><${SDS.Button} variant="neutral" isDisabled=${busy} onPress=${function () { refresh(); }}><${I.IconRefreshCw} size="20" />${busy ? 'Refreshing…' : 'Refresh now'}</${SDS.Button}></div>
          </section>` : null}
          <section class="stack" aria-labelledby="h-look" style=${{ gap: 'var(--sds-size-space-300)' }}>
            <h2 id="h-look" class="tape-label section-head">Appearance</h2>
            <fieldset class="theme-grid">
              <legend>Theme</legend>
              ${[['plain', { name: 'Plain', head: '#ffffff', surface: '#ebebeb', accent: '#1a1a1a' }]].concat(Object.keys(PALETTES).map(function (k) { return [k, PALETTES[k]]; })).map(function (o) {
                var p = o[1];
                return html`<label key=${o[0]} class="theme-opt"><input type="radio" name="palette" value=${o[0]} checked=${palette === o[0]} onChange=${function () { choosePalette(o[0]); }} />
                  <span class="tile"><span class="chip" aria-hidden="true"><i style=${{ background: p.head }}></i><i style=${{ background: p.surface }}></i><i style=${{ background: p.accent }}></i></span><span>${p.name}</span></span></label>`;
              })}
            </fieldset>
            ${palette === 'plain' ? html`<fieldset class="segmented">
              <legend>Plain theme mode</legend>
              ${[['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(function (o) {
                return html`<label key=${o[0]} class="seg"><input type="radio" name="theme" value=${o[0]} checked=${theme === o[0]} onChange=${function () { chooseTheme(o[0]); }} /><span>${o[1]}</span></label>`;
              })}
            </fieldset>
            <p class="text-body-small muted" style=${{ margin: 0 }}>Auto follows your phone's setting.</p>` : html`<p class="text-body-small muted" style=${{ margin: 0 }}>Cassette themes look the same in light and dark mode.</p>`}
          </section>
          <section class="stack" aria-labelledby="h-priv" style=${{ gap: 'var(--sds-size-space-300)' }}>
            <h2 id="h-priv" class="tape-label section-head">Privacy</h2>
            <p class="text-body-base" style=${{ margin: 0 }}>Your feed address and your events are saved only on this phone. Nothing is saved anywhere else.</p>
            <p class="text-body-base" style=${{ margin: 0 }}>To fetch your events, the app sends the address to its helper server. The helper passes it on to Facebook, returns your events to the app and keeps no copy.</p>
          </section>
        </div>
      </div>`;
    } else {
      var groups = [];
      var todayKey = dayKey(new Date());
      events.forEach(function (e) {
        var k = dayKey(e.startD);
        if (k < todayKey) k = todayKey; // still going: show under today
        var g = groups.find(function (x) { return x.k === k; });
        if (!g) { g = { k: k, d: k === todayKey ? new Date() : e.startD, items: [] }; groups.push(g); }
        g.items.push(e);
      });
      var notice = null;
      if (status === 'error' && cache) notice = html`<div class="stack" style=${{ alignItems: 'flex-start', gap: 'var(--sds-size-space-200)' }}>
        <${SDS.Notification} variant="alert">Couldn't reach your Facebook feed. These are the events from ${updatedText(cache.fetchedAt).toLowerCase()}.</${SDS.Notification}>
        <${SDS.Button} variant="neutral" isDisabled=${busy} onPress=${function () { refresh(); }}><${I.IconRefreshCw} size="20" />${busy ? 'Trying…' : 'Try again'}</${SDS.Button}>
      </div>`;
      else if (status === 'error') notice = html`<div class="stack" style=${{ alignItems: 'flex-start', gap: 'var(--sds-size-space-200)' }}>
        <${SDS.Notification} variant="alert">Couldn't reach your Facebook feed. Check your connection and try again.</${SDS.Notification}>
        <${SDS.Button} variant="neutral" isDisabled=${busy} onPress=${function () { refresh(); }}><${I.IconRefreshCw} size="20" />${busy ? 'Trying…' : 'Try again'}</${SDS.Button}>
      </div>`;
      else if (status === 'rejected') notice = html`<div class="stack" style=${{ alignItems: 'flex-start', gap: 'var(--sds-size-space-200)' }}>
        <${SDS.Notification} variant="alert">Facebook no longer accepts your feed address. Paste the current one in Settings.</${SDS.Notification}>
        <${SDS.Button} variant="neutral" onPress=${startEdit}>Replace address</${SDS.Button}>
      </div>`;

      var content;
      // First run (onboarding): the steps and the address field are right here, no trip to Settings.
      if (!hasAddress) content = html`<div class="stack" style=${{ gap: 'var(--sds-size-space-600)', paddingTop: 'var(--sds-size-space-400)' }}>
        <div class="stack" style=${{ gap: 'var(--sds-size-space-200)' }}>
          <h2 class="text-heading" style=${{ margin: 0 }}>Connect your Facebook events</h2>
          <p class="text-body-base" style=${{ margin: 0 }}>See the events you're going to or interested in. It takes three steps.</p>
        </div>
        <ol class="text-body-base setup-steps">
          <li>On a computer, open <a class="detail-link" href="https://www.facebook.com/events/calendar" target="_blank" rel="noopener noreferrer">facebook.com/events/calendar</a>.</li>
          <li>Right-click Add to calendar and copy the link.</li>
          <li>Send the link to yourself privately and paste it below.</li>
        </ol>
        <form class="stack addr-form" noValidate onSubmit=${saveAddress} style=${{ alignItems: 'flex-start', gap: 'var(--sds-size-space-300)' }}>
          <${SDS.InputField} label="Feed address" type="url" inputMode="url" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck=${false}
            placeholder="https://www.facebook.com/events/ical/upcoming/…" value=${draft} onChange=${function (v) { setDraft(v); setAddrError(''); }}
            isInvalid=${!!addrError} errorMessage=${addrError} style=${{ alignSelf: 'stretch' }} />
          <${SDS.Button} variant="primary" type="submit">Show my events</${SDS.Button}>
        </form>
        <p class="text-body-small muted" style=${{ margin: 0 }}>The address works like a password. It's saved only on this phone.</p>
      </div>`;
      else if (status === 'loading' && !cache) content = html`<div class="stack" style=${{ gap: 'var(--sds-size-space-300)' }}>
        <p class="text-body-base" role="status" style=${{ margin: 0 }}>Loading your events…</p>
        <div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div>
      </div>`;
      else if (cache && events.length === 0) content = html`<div class="stack" style=${{ gap: 'var(--sds-size-space-300)', paddingTop: 'var(--sds-size-space-400)' }}>
        <h2 class="text-heading" style=${{ margin: 0 }}>No upcoming events</h2>
        <p class="text-body-base" style=${{ margin: 0 }}>Events you mark as Going or Interested on Facebook show up here.</p>
      </div>`;
      else content = groups.map(function (g) {
        return html`<section key=${g.k} class="stack day" style=${{ gap: 'var(--sds-size-space-300)' }}>
          <h2 class="tape-label day-label">${dayLabel(g.d)}</h2>
          ${g.items.map(function (e) {
            return html`<article key=${e.id} class="card">
              <div class="card-head"><span>${timeRange(e, true)}</span>${responseLabel(e) ? html`<span class="response">${responseLabel(e)}</span>` : null}</div>
              <button class="ev-open" type="button" onClick=${function () { setDetailsOpen(false); go('detail', e.id); }}>
                <span class="text-heading">${e.title}</span>
                ${e.place ? html`<span class="text-body-small muted">${e.place}</span>` : null}
              </button>
            </article>`;
          })}
        </section>`;
      });

      body = html`<div class="scroll" ref=${scrollRef}>
        <header class="cover head-bar safe-top" style=${{ padding: 'var(--sds-size-space-600) var(--sds-size-space-200) var(--sds-size-space-400) var(--sds-size-space-400)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--sds-size-space-200)' }}>
          <div class="tape-lockup title-room">
            <h1 class="text-title-page app-title" style=${{ margin: 0 }}>GigsGigsGigs</h1>
          </div>
          <div class="head-actions">
            ${hasAddress ? html`<${SDS.IconButton} variant="subtle" aria-label=${busy ? 'Refreshing events' : 'Refresh events'} isDisabled=${busy} onPress=${function () { refresh(); }}><${I.IconRefreshCw} size="24" /></${SDS.IconButton}>` : null}
            <${SDS.IconButton} variant="subtle" aria-label="Settings" onPress=${function () { setEditing(false); go('settings'); }}><${I.IconSettings} size="24" /></${SDS.IconButton}>
          </div>
        </header>
        <div class="stack events" aria-busy=${status === 'loading' ? 'true' : 'false'} style=${{ padding: 'var(--sds-size-space-600) 0 var(--sds-size-space-800)', gap: 'var(--sds-size-space-600)' }}>
          ${notice ? html`<div class="inset">${notice}</div>` : null}
          ${Array.isArray(content) ? content : html`<div class="inset">${content}</div>`}
        </div>
      </div>`;
    }

    // Fade and small shift: the incoming page fades in while moving 24px in the direction of travel.
    // The list doesn't animate when you return to it, so it never flickers.
    var pageKey = screen + ':' + (screen === 'detail' ? selId : '');
    var anim = screen === 'list' ? '' : dirRef.current < 0 ? ' enter-back' : ' enter-fwd';
    return html`<div class="app">
      <div class=${screen === 'settings' ? 'statusbar on-page' : screen === 'list' ? 'statusbar on-head' : 'statusbar'} aria-hidden="true"></div>
      <div key=${pageKey} class=${'page page-' + screen + anim}>${body}</div>
      <div class="toast" role="status" aria-live="polite">${toast ? html`<div><span class="text-body-strong">${toast}</span></div>` : null}</div>
    </div>`;
  }

  // iOS 26 home-screen apps on some iPhones report a screen shorter than the real one (the status bar's height is missing),
  // which leaves a blank band at the bottom and puts the top under the clock. Measure the real screen and fill it.
  function fitScreen() {
    if (!window.navigator.standalone) return;
    var portrait = window.matchMedia('(orientation: portrait)').matches;
    var h = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    var missing = h - window.innerHeight;
    var root = document.documentElement.style;
    root.setProperty('--app-h', h + 'px');
    root.setProperty('--sb-fix', missing > 0 && missing < 80 ? missing + 'px' : '0px');
    document.documentElement.classList.toggle('ios-top-fix', missing > 0 && missing < 80);
    root.setProperty('--home-fix', missing > 0 && missing < 80 ? '34px' : '0px'); // room for the home indicator, which is then also unreported
  }
  fitScreen();
  window.addEventListener('resize', fitScreen);
  window.addEventListener('orientationchange', function () { setTimeout(fitScreen, 300); });
  // The keyboard can also leave the screen shrunken after it closes. Put the page back when a field loses focus.
  document.addEventListener('focusout', function (ev) {
    if (ev.target && /^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) setTimeout(function () { window.scrollTo(0, 0); fitScreen(); }, 50);
  });

  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));
})();

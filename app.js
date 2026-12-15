/* Gigs Gigs Gigs: a phone web-app version of the prototype. Sample data only. */
(function () {
  'use strict';
  var React = window.React, SDS = window.SDS, I = SDS.Icons;
  var html = window.htm.bind(React.createElement);
  var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef;

  var VENUES = {
    kellari: { name: 'Kellari Club', area: 'Kallio', address: 'Fleminginkatu 4, Helsinki', city: 'Helsinki' },
    harbour: { name: 'Harbour Room', area: 'Jätkäsaari', address: 'Tyynenmerenkatu 9, Helsinki', city: 'Helsinki' },
    church: { name: 'Old Church Hall', area: 'Töölö', address: 'Runeberginkatu 30, Helsinki', city: 'Helsinki' },
    hall: { name: 'Kallio Hall', area: 'Kallio', address: 'Vaasankatu 12, Helsinki', city: 'Helsinki' },
    library: { name: 'Library Stage', area: 'Kamppi', address: 'Kampinkuja 2, Helsinki', city: 'Helsinki' },
    rautatie: { name: 'Rautatie Club', area: 'Keskusta', address: 'Hämeenkatu 3, Tampere', city: 'Tampere' },
    aura: { name: 'Aura Basement', area: 'Keskusta', address: 'Linnankatu 5, Turku', city: 'Turku' }
  };
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var GENRES = ['Jazz', 'Rock', 'Indie rock', 'Pop', 'Electronic', 'Classical', 'Folk', 'Choir', 'Hip hop', 'Mixed'];
  var CITIES = [{ id: 'all', name: 'All cities' }, { id: 'Helsinki', name: 'Helsinki' }, { id: 'Tampere', name: 'Tampere' }, { id: 'Turku', name: 'Turku' }];
  var DATE_TAGS = [{ id: 'all', name: 'All dates' }, { id: 'today', name: 'Today' }, { id: 'weekend', name: 'This weekend' }];

  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(n) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); }
  function parse(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  var TODAY = addDays(0), TOMORROW = addDays(1);
  // this weekend: Friday to Sunday of the current week (today counts if it is already the weekend)
  var dow = new Date().getDay();
  var WEEKEND_START = addDays(dow === 0 ? -2 : 5 - dow), WEEKEND_END = addDays(dow === 0 ? 0 : 7 - dow);
  function longDate(s) { var d = parse(s); return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function shortDate(s) { var d = parse(s); return DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3); }
  function dayLabel(s) { return s === TODAY ? 'Today · ' + longDate(s) : s === TOMORROW ? 'Tomorrow · ' + longDate(s) : longDate(s); }
  function priceText(p) { return p === 0 ? 'Free' : '€' + p; }
  function lineOf(g) {
    var m = { 'Jazz': 'orange', 'Hip hop': 'orange', 'Rock': 'blue', 'Indie rock': 'blue', 'Pop': 'cyan', 'Electronic': 'cyan', 'Classical': 'gold', 'Choir': 'gold', 'Folk': 'bronze' };
    return 'line-' + (m[g] || 'silver');
  }

  // Sample events, dated relative to today so the date filters stay meaningful
  var SAMPLE = [
    { id: 'e1', date: addDays(0), time: '20:00', doors: '19:30', title: 'Northbound Quartet', photo: true, alt: 'Northbound Quartet playing under warm stage lights', lineup: 'Northbound Quartet', venue: 'kellari', genre: 'Jazz', price: 12, age: '18+', link: true },
    { id: 'e2', date: addDays(0), time: '21:00', doors: '20:30', title: 'Open mic night', lineup: 'Sign up at the door', venue: 'harbour', genre: 'Mixed', price: 0, age: 'All ages', link: false },
    { id: 'e3', date: addDays(1), time: '19:30', doors: '19:00', title: 'Saima Strings', photo: true, alt: 'Saima Strings quartet on a candlelit stage', lineup: 'Saima Strings\nGuest: Elina Vuori', venue: 'church', genre: 'Classical', price: 18, age: 'All ages', link: true },
    { id: 'e7', date: addDays(1), time: '20:00', doors: '19:30', title: 'Harbour Lights Trio', lineup: 'Harbour Lights Trio', venue: 'aura', genre: 'Jazz', price: 15, age: '18+', link: true },
    { id: 'e4', date: addDays(2), time: '21:00', doors: '20:00', title: 'Static Bloom', lineup: 'Static Bloom\nSupport: Paper Coast', venue: 'hall', genre: 'Indie rock', price: 15, age: '18+', link: true, cancelled: true },
    { id: 'e8', date: addDays(2), time: '21:00', doors: '20:00', title: 'Kerosene Kids', lineup: 'Kerosene Kids\nSupport: Low Ceiling', venue: 'rautatie', genre: 'Indie rock', price: 12, age: '18+', link: true },
    { id: 'e5', date: addDays(2), time: '22:00', doors: '21:30', title: 'Low Tide', photo: true, alt: 'Low Tide at the decks, lit from above', lineup: 'Low Tide (DJ set)', venue: 'harbour', genre: 'Electronic', price: 10, age: '18+', link: true },
    { id: 'e6', date: addDays(3), time: '16:00', doors: '15:30', title: 'Winter choir concert', lineup: 'Ruoholahti Community Choir', venue: 'library', genre: 'Choir', price: 0, age: 'All ages', link: false }
  ];

  // Saved events and events you add stay on this phone only
  function load(key, fallback) { try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }

  var EMPTY_FORM = { performer: '', venue: null, date: '', time: '', genre: null, price: '', link: '', image: false, alt: '' };
  var renderItem = function (item) { return React.createElement(SDS.SelectItem, { id: item.id, textValue: item.name }, item.name); };
  var renderTag = function (item) { return React.createElement(SDS.TagToggle, { id: item.id, textValue: item.name }, item.name); };

  function Card(props) {
    var e = props.e, v = VENUES[e.venue], saved = props.saved;
    return html`<article class=${'card ' + lineOf(e.genre)}>
      <div class="card-head">${e.genre}</div>
      <div class="card-lines" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="card-body">
      <button class="ev-open" type="button" onClick=${props.onOpen}>
        ${props.when ? html`<span class="text-body-small-strong" style=${{ color: 'var(--sds-color-text-default-secondary)' }}>${props.when}</span>` : null}
        <span class="text-heading">${e.title}</span>
        <span class="text-body-small" style=${{ margin: 0, color: 'var(--sds-color-text-default-secondary)' }}>${v.name + ' · ' + (props.city === 'all' ? v.city : v.area)}</span>
        ${props.spec ? html`<span class="tape-spec">${(e.doors ? 'Doors ' + e.doors : 'Starts ' + e.time) + ' · ' + e.age}</span>` : null}
        <span style=${{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--sds-size-space-200)', marginTop: 'var(--sds-size-space-100)' }}>
          ${props.spec ? html`<span class="text-body-small-strong">${priceText(e.price)}</span>` : null}
          ${e.cancelled ? html`<${SDS.Tag} scheme="danger" variant="secondary">Cancelled</${SDS.Tag}>` : null}
        </span>
      </button>
      <div class=${saved ? 'is-saved' : ''} style=${{ padding: 'var(--sds-size-space-300) var(--sds-size-space-300) 0 0' }}>
        ${props.removeButton
          ? html`<${SDS.Button} variant="subtle" size="small" aria-label=${'Remove ' + e.title + ' from saved'} onPress=${props.onToggle}>Remove</${SDS.Button}>`
          : html`<${SDS.IconButton} variant="subtle" aria-label=${(saved ? 'Remove ' : 'Save ') + e.title} aria-pressed=${saved} onPress=${props.onToggle}><${I.IconBookmark} size="20" /></${SDS.IconButton}>`}
      </div>
      </div>
    </article>`;
  }

  function App() {
    var s;
    var _screen = useState('list'), screen = _screen[0], setScreen = _screen[1];
    var _prev = useState('list'), prev = _prev[0], setPrev = _prev[1];
    var _sel = useState(null), selId = _sel[0], setSelId = _sel[1];
    var _q = useState(''), q = _q[0], setQ = _q[1];
    var _date = useState('all'), date = _date[0], setDate = _date[1];
    var _city = useState(load('gigs.city', 'Helsinki')), city = _city[0], setCity = _city[1];
    var _saved = useState(load('gigs.saved', { e3: true })), saved = _saved[0], setSaved = _saved[1];
    var _added = useState(load('gigs.added', [])), added = _added[0], setAdded = _added[1];
    var _toast = useState(null), toast = _toast[0], setToast = _toast[1];
    var _form = useState(EMPTY_FORM), form = _form[0], setFormState = _form[1];
    var _err = useState({}), errors = _err[0], setErrors = _err[1];
    var toastTimer = useRef(null), scrollRef = useRef(null);

    useEffect(function () { store('gigs.saved', saved); }, [saved]);
    useEffect(function () { store('gigs.added', added); }, [added]);
    useEffect(function () { store('gigs.city', city); }, [city]);
    useEffect(function () { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [screen, selId]);

    var events = SAMPLE.concat(added).sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
    function flash(msg) { setToast(msg); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(function () { setToast(null); }, 2600); }
    function toggleSave(e) {
      var next = Object.assign({}, saved);
      if (next[e.id]) { delete next[e.id]; flash('Removed from saved.'); } else { next[e.id] = true; flash('Saved.'); }
      setSaved(next);
    }
    function open(e) { setPrev(screen === 'detail' ? prev : screen); setSelId(e.id); setScreen('detail'); setToast(null); }
    function go(name) { setScreen(name); setToast(null); }
    function setForm(k, v) { setFormState(function (f) { var n = Object.assign({}, f); n[k] = v; return n; }); setErrors(function (er) { var n = Object.assign({}, er); delete n[k]; return n; }); }
    function share(e) {
      var text = e.title + ' · ' + shortDate(e.date) + ' ' + e.time + ' · ' + VENUES[e.venue].name;
      if (navigator.share) { navigator.share({ title: e.title, text: text }).catch(function () {}); }
      else flash('Sharing is not available here.');
    }
    function submit(ev) {
      ev.preventDefault();
      var f = form, err = {};
      if (!f.performer.trim()) err.performer = 'Enter who is playing.';
      if (!f.venue) err.venue = 'Choose a venue.';
      if (!f.date) err.date = 'Enter a date.';
      if (!f.time) err.time = 'Enter a start time.';
      if (!f.genre) err.genre = 'Choose a genre.';
      var price = Number(String(f.price).replace(',', '.'));
      if (f.price === '' || isNaN(price) || price < 0) err.price = 'Enter a price, or 0 if free.';
      if (f.image && !f.alt.trim()) err.alt = 'Describe what the image shows.';
      if (Object.keys(err).length) { setErrors(err); return; }
      var id = 'n' + Date.now();
      setAdded(added.concat([{ id: id, date: f.date, time: f.time, doors: '', title: f.performer.trim(), lineup: f.performer.trim(), venue: f.venue, genre: f.genre, price: price, age: 'Not provided', link: !!f.link.trim(), photo: f.image, alt: f.alt.trim() }]));
      setFormState(EMPTY_FORM); setErrors({});
      setPrev('list'); setSelId(id); setScreen('detail');
      flash('Event published.');
    }

    // ── list ──
    var term = q.trim().toLowerCase();
    var filtered = events.filter(function (e) {
      var v = VENUES[e.venue];
      if (city !== 'all' && v.city !== city) return false;
      if (term && (e.title + ' ' + e.lineup + ' ' + v.name + ' ' + v.area + ' ' + e.genre).toLowerCase().indexOf(term) < 0) return false;
      if (date === 'today' && e.date !== TODAY) return false;
      if (date === 'weekend' && !(e.date >= WEEKEND_START && e.date <= WEEKEND_END)) return false;
      return true;
    });
    var groups = [];
    filtered.forEach(function (e) {
      var g = groups.find(function (x) { return x.date === e.date; });
      if (!g) { g = { date: e.date, items: [] }; groups.push(g); }
      g.items.push(e);
    });
    var savedCount = Object.keys(saved).filter(function (id) { return events.some(function (e) { return e.id === id; }); }).length;

    var body;
    if (screen === 'list') {
      body = html`<div class="scroll" ref=${scrollRef}>
        <header style=${{ padding: 'var(--sds-size-space-600) var(--sds-size-space-400) var(--sds-size-space-300)', display: 'flex', flexDirection: 'column', gap: 'var(--sds-size-space-400)' }}>
          <div class="list-hero"><div class="tape-lockup">
            <span class="tape-tagline">Live music finder</span>
            <h1 class="text-title-page" style=${{ margin: 0 }}>Gigs Gigs Gigs</h1>
          </div></div>
          <${SDS.SelectField} label="City" selectedKey=${city} onSelectionChange=${function (k) { if (k) setCity(k); }} items=${CITIES}>${renderItem}</${SDS.SelectField}>
          <${SDS.InputField} label="Search" placeholder="Artist, venue or genre" type="search" value=${q} onChange=${setQ} />
          <${SDS.TagToggleGroup} aria-label="Date" selectionMode="single" disallowEmptySelection=${true} selectedKeys=${new Set([date])} onSelectionChange=${function (keys) { var k = Array.from(keys)[0]; if (k) setDate(k); }}>
            <${SDS.TagToggleList} items=${DATE_TAGS}>${renderTag}</${SDS.TagToggleList}>
          </${SDS.TagToggleGroup}>
          <p class="text-body-small" aria-live="polite" style=${{ margin: 0, color: 'var(--sds-color-text-default-secondary)' }}>${filtered.length === 1 ? '1 event' : filtered.length + ' events'}</p>
        </header>
        <div style=${{ padding: '0 var(--sds-size-space-400) var(--sds-size-space-800)', display: 'flex', flexDirection: 'column', gap: 'var(--sds-size-space-600)' }}>
          ${groups.map(function (g) {
            return html`<section key=${g.date} class="stack" style=${{ gap: 'var(--sds-size-space-200)' }}>
              <h2 class="tape-label" style=${{ margin: 0, paddingBottom: 'var(--sds-size-space-100)', boxShadow: 'inset 0 -1px 0 var(--sds-color-border-default-secondary)' }}>${dayLabel(g.date)}</h2>
              ${g.items.map(function (e) {
                return html`<${Card} key=${e.id} e=${e} city=${city} spec=${true} saved=${!!saved[e.id]} onOpen=${function () { open(e); }} onToggle=${function () { toggleSave(e); }} />`;
              })}
            </section>`;
          })}
          ${filtered.length === 0 ? html`<div class="stack" style=${{ alignItems: 'flex-start', gap: 'var(--sds-size-space-300)', padding: 'var(--sds-size-space-600) 0' }}>
            <p class="text-body-base" style=${{ margin: 0 }}>No events match these filters.</p>
            <${SDS.Button} variant="neutral" onPress=${function () { setQ(''); setDate('all'); }}>Show all events</${SDS.Button}>
          </div>` : null}
        </div>
      </div>`;
    } else if (screen === 'detail') {
      var sel = events.find(function (e) { return e.id === selId; }) || events[0];
      var v = VENUES[sel.venue], isSaved = !!saved[sel.id], line = lineOf(sel.genre);
      var facts = [
        { label: 'When', value: longDate(sel.date) + '\n' + (sel.doors ? 'Doors ' + sel.doors + ', starts ' + sel.time : 'Starts ' + sel.time) },
        { label: 'Where', value: v.name + '\n' + v.address },
        { label: 'Price', value: priceText(sel.price), ticket: !sel.cancelled && sel.link },
        { label: 'Line-up', value: sel.lineup },
        { label: 'Age limit', value: sel.age }
      ];
      var back = html`<${SDS.IconButton} variant="subtle" aria-label="Back" onPress=${function () { go(prev); }}><${I.IconArrowLeft} size="24" /></${SDS.IconButton}>`;
      body = html`<div class="scroll" ref=${scrollRef}>
        ${sel.photo ? html`<div class=${'photo-top ' + line}>
          <div class="ev-photo" role="img" aria-label=${sel.alt || sel.title}></div>
          <div class="photo-back">${back}</div>
        </div>` : null}
        <div class=${'head ' + line}>
          <div class=${'stack' + (sel.photo ? '' : ' safe-top')} style=${{ flex: 1, minWidth: 0, padding: 'var(--sds-size-space-300) var(--sds-size-space-400) var(--sds-size-space-600)', gap: 'var(--sds-size-space-400)' }}>
            ${sel.photo ? null : html`<div style=${{ alignSelf: 'flex-start' }}>${back}</div>`}
            <div class="tape-lockup">
              <span class="tape-tagline">${sel.genre}</span>
              <h1 class="text-title-page" style=${{ margin: 0 }}>${sel.title}</h1>
              <span class="tape-spec">${shortDate(sel.date) + ' · ' + sel.time + ' · ' + v.name}</span>
            </div>
          </div>
          <div class="tape-band head-band" aria-hidden="true"><i></i><i></i><i></i></div>
        </div>
        <div class="stack" style=${{ padding: 'var(--sds-size-space-400) var(--sds-size-space-400) var(--sds-size-space-800)', gap: 'var(--sds-size-space-600)' }}>
          ${sel.cancelled ? html`<${SDS.Notification} variant="alert">This event is cancelled.</${SDS.Notification}>` : null}
          <dl class="stack" style=${{ margin: 0, gap: 'var(--sds-size-space-400)' }}>
            ${facts.map(function (f) {
              return html`<div key=${f.label} class="stack" style=${{ gap: '2px' }}>
                <dt class="tape-label" style=${{ color: 'var(--sds-color-text-default-secondary)' }}>${f.label}</dt>
                <dd class="text-body-base" style=${{ margin: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 'var(--sds-size-space-300)' }}>
                  <span style=${{ whiteSpace: 'pre-line' }}>${f.value}</span>
                </dd>
              </div>`;
            })}
          </dl>
          <div class="stack" style=${{ alignItems: 'flex-start', gap: 'var(--sds-size-space-100)', paddingTop: 'var(--sds-size-space-300)', boxShadow: 'inset 0 1px 0 var(--sds-color-border-default-default)' }}>
            ${!sel.cancelled && sel.link ? html`<${SDS.Button} variant="subtle" aria-label="Get tickets, opens the ticket seller's site" onPress=${function () { flash('Opening the ticket seller…'); }}><${I.IconExternalLink} size="20" />Get tickets</${SDS.Button}>` : null}
            <div class=${isSaved ? 'is-saved' : ''}><${SDS.Button} variant="subtle" aria-pressed=${isSaved} onPress=${function () { toggleSave(sel); }}><${I.IconBookmark} size="20" />${isSaved ? 'Saved' : 'Save'}</${SDS.Button}></div>
            <${SDS.Button} variant="subtle" onPress=${function () { flash('Added to your calendar.'); }}><${I.IconCalendar} size="20" />Add to calendar</${SDS.Button}>
            <${SDS.Button} variant="subtle" onPress=${function () { share(sel); }}><${I.IconShare2} size="20" />Share</${SDS.Button}>
          </div>
        </div>
      </div>`;
    } else if (screen === 'saved') {
      var savedItems = events.filter(function (e) { return saved[e.id]; });
      body = html`<div class="scroll" ref=${scrollRef}>
        <header class="safe-top" style=${{ padding: 'var(--sds-size-space-600) var(--sds-size-space-400) var(--sds-size-space-400)' }}>
          <h1 class="text-title-page" style=${{ margin: 0 }}>Saved</h1>
        </header>
        <div class="stack" style=${{ padding: '0 var(--sds-size-space-400) var(--sds-size-space-800)', gap: 'var(--sds-size-space-200)' }}>
          ${savedItems.map(function (e) {
            return html`<${Card} key=${e.id} e=${e} when=${shortDate(e.date) + ' · ' + e.time} city=${city} saved=${false} removeButton=${true} onOpen=${function () { open(e); }} onToggle=${function () { toggleSave(e); }} />`;
          })}
          ${savedItems.length === 0 ? html`<div class="stack" style=${{ alignItems: 'flex-start', gap: 'var(--sds-size-space-300)' }}>
            <p class="text-body-base" style=${{ margin: 0 }}>Nothing saved yet. Save an event to keep it here.</p>
            <${SDS.Button} variant="neutral" onPress=${function () { go('list'); }}>Browse events</${SDS.Button}>
          </div>` : null}
        </div>
      </div>`;
    } else {
      var venueItems = Object.keys(VENUES).map(function (id) { return { id: id, name: VENUES[id].name }; });
      var genreItems = GENRES.map(function (g) { return { id: g, name: g }; });
      body = html`<div class="scroll" ref=${scrollRef}>
        <header style=${{ padding: 'var(--sds-size-space-600) var(--sds-size-space-400) var(--sds-size-space-600)' }}>
          <div class="list-hero add-hero"><div class="tape-lockup">
            <span class="tape-tagline">Live music finder</span>
            <h1 class="text-title-page" style=${{ margin: 0 }}>Add event</h1>
          </div></div>
        </header>
        <form class="stack" noValidate onSubmit=${submit} style=${{ padding: '0 var(--sds-size-space-400) var(--sds-size-space-800)', gap: 'var(--sds-size-space-400)' }}>
          <${SDS.InputField} label="Performer" value=${form.performer} onChange=${function (x) { setForm('performer', x); }} isInvalid=${!!errors.performer} errorMessage=${errors.performer || ''} />
          <${SDS.SelectField} label="Venue" placeholder="Choose a venue" selectedKey=${form.venue} onSelectionChange=${function (x) { setForm('venue', x); }} isInvalid=${!!errors.venue} errorMessage=${errors.venue || ''} items=${venueItems}>${renderItem}</${SDS.SelectField}>
          <div style=${{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 'var(--sds-size-space-300)' }}>
            <${SDS.InputField} label="Date" type="date" value=${form.date} onChange=${function (x) { setForm('date', x); }} isInvalid=${!!errors.date} errorMessage=${errors.date || ''} />
            <${SDS.InputField} label="Start time" type="time" value=${form.time} onChange=${function (x) { setForm('time', x); }} isInvalid=${!!errors.time} errorMessage=${errors.time || ''} />
          </div>
          <${SDS.SelectField} label="Genre" placeholder="Choose a genre" selectedKey=${form.genre} onSelectionChange=${function (x) { setForm('genre', x); }} isInvalid=${!!errors.genre} errorMessage=${errors.genre || ''} items=${genreItems}>${renderItem}</${SDS.SelectField}>
          <${SDS.InputField} label="Price in euros" description="Enter 0 if entry is free." inputMode="decimal" value=${form.price} onChange=${function (x) { setForm('price', x); }} isInvalid=${!!errors.price} errorMessage=${errors.price || ''} />
          <${SDS.InputField} label="Ticket link (optional)" type="url" value=${form.link} onChange=${function (x) { setForm('link', x); }} />
          <fieldset class="stack" style=${{ margin: 0, padding: 0, border: 0, gap: 'var(--sds-size-space-200)' }}>
            <legend class="text-body-strong" style=${{ padding: 0, marginBottom: 'var(--sds-size-space-100)' }}>Event image (optional)</legend>
            <p class="text-body-small" style=${{ margin: 0, color: 'var(--sds-color-text-default-secondary)' }}>Avoid text in the image. Date, venue and price are shown separately.</p>
            ${form.image ? html`<div class=${'stack ' + lineOf(form.genre)} style=${{ gap: 'var(--sds-size-space-300)' }}>
              <div class="ev-photo" role="img" aria-label="Preview of the chosen image" style=${{ height: '160px', borderRadius: 'var(--sds-size-radius-200)' }}></div>
              <${SDS.InputField} label="Image description" description="Tells screen-reader users what the image shows." value=${form.alt} onChange=${function (x) { setForm('alt', x); }} isInvalid=${!!errors.alt} errorMessage=${errors.alt || ''} />
              <div><${SDS.Button} variant="subtle" onPress=${function () { setFormState(Object.assign({}, form, { image: false, alt: '' })); }}>Remove image</${SDS.Button}></div>
            </div>` : html`<div><${SDS.Button} variant="neutral" onPress=${function () { setFormState(Object.assign({}, form, { image: true, alt: form.alt || form.performer.trim() })); }}><${I.IconImage} size="20" />Choose image…</${SDS.Button}></div>`}
          </fieldset>
          <p class="text-body-small" style=${{ margin: 0, color: 'var(--sds-color-text-default-secondary)' }}>The venue's address is added for you.</p>
          <${SDS.Button} variant="primary" type="submit" style=${{ width: '100%' }}>Publish event</${SDS.Button}>
        </form>
      </div>`;
    }

    var navList = screen === 'list' || (screen === 'detail' && prev === 'list');
    return html`<div class="app">
      ${body}
      <div class="toast" role="status" aria-live="polite">${toast ? html`<div><span class="text-body-strong">${toast}</span></div>` : null}</div>
      <nav class="tabbar" aria-label="Main">
        <${SDS.NavigationButton} direction="column" icon=${html`<${I.IconList} size="24" />`} isSelected=${navList} aria-current=${screen === 'list' ? 'page' : undefined} onPress=${function () { go('list'); }}>Events</${SDS.NavigationButton}>
        <${SDS.NavigationButton} direction="column" icon=${html`<${I.IconBookmark} size="24" />`} isSelected=${screen === 'saved'} aria-current=${screen === 'saved' ? 'page' : undefined} onPress=${function () { go('saved'); }}><span style=${{ whiteSpace: 'nowrap' }}>${savedCount ? 'Saved (' + savedCount + ')' : 'Saved'}</span></${SDS.NavigationButton}>
        <${SDS.NavigationButton} direction="column" icon=${html`<${I.IconPlusCircle} size="24" />`} isSelected=${screen === 'add'} aria-current=${screen === 'add' ? 'page' : undefined} onPress=${function () { go('add'); }}>Add event</${SDS.NavigationButton}>
      </nav>
    </div>`;
  }

  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));
})();

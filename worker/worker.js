// Helper for the GigsGigsGigs app.
// Fetches the owner's Facebook upcoming-events calendar feed when the app asks,
// converts it to JSON and returns it. Stores nothing and logs nothing.
//
// Settings (Cloudflare dashboard > this Worker > Settings > Variables and Secrets):
//   ALLOWED_ORIGIN  The app's address, for example https://yourname.github.io
//                   Several can be given, separated by commas.

const MAX_BODY_BYTES = 2048;
const MAX_FEED_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;

export default {
  async fetch(request, env) {
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const originOk = allowed.includes(origin);

    // Only the app's own origin gets CORS headers, so other websites can't read the response.
    const cors = originOk
      ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' }
      : { 'Vary': 'Origin' };

    const reply = (status, body) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });

    if (request.method === 'OPTIONS') {
      if (!originOk) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
    if (!originOk) return reply(403, { error: 'origin_not_allowed' });

    // The feed address comes in the request body, never in the URL, so it stays out of logs.
    let feedUrl;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return reply(413, { error: 'body_too_large' });
      feedUrl = JSON.parse(raw).feedUrl;
    } catch {
      return reply(400, { error: 'bad_request' });
    }

    const target = facebookFeedUrl(feedUrl);
    if (!target) return reply(400, { error: 'not_facebook_feed' });

    let res;
    try {
      res = await fetch(target, {
        headers: { 'Accept': 'text/calendar', 'User-Agent': 'Mozilla/5.0 (compatible; personal-calendar-reader)' },
        redirect: 'follow',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cf: { cacheTtl: 0, cacheEverything: false },
      });
    } catch {
      return reply(502, { error: 'feed_unreachable' });
    }

    // A redirect must not lead anywhere but Facebook.
    if (!isFacebookHost(new URL(res.url).hostname)) return reply(502, { error: 'feed_unreachable' });
    if (res.status >= 500) return reply(502, { error: 'feed_unreachable' });
    if (!res.ok) return reply(422, { error: 'feed_rejected' });

    const text = await readCapped(res, MAX_FEED_BYTES);
    if (text === null) return reply(502, { error: 'feed_too_large' });

    // Facebook answers a wrong or reset address with a web page instead of a calendar.
    if (!text.trimStart().startsWith('BEGIN:VCALENDAR')) return reply(422, { error: 'feed_rejected' });

    return reply(200, { fetchedAt: new Date().toISOString(), events: parseEvents(text) });
  },
};

// Accepts only https://(www.)facebook.com/events/ical/upcoming/?uid=…&key=…
// and rebuilds it, so no other address or extra parameter can be passed through.
function facebookFeedUrl(input) {
  if (typeof input !== 'string' || input.length > 1000) return null;
  let u;
  try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || !isFacebookHost(u.hostname) || u.port) return null;
  if (u.pathname.replace(/\/+$/, '') !== '/events/ical/upcoming') return null;
  const uid = u.searchParams.get('uid');
  const key = u.searchParams.get('key');
  if (!uid || !key || !/^\d+$/.test(uid) || !/^[\w-]+$/.test(key)) return null;
  const out = new URL('https://www.facebook.com/events/ical/upcoming/');
  out.searchParams.set('uid', uid);
  out.searchParams.set('key', key);
  return out.toString();
}

function isFacebookHost(host) {
  return host === 'facebook.com' || host === 'www.facebook.com';
}

async function readCapped(res, max) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { reader.cancel(); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

// --- iCal to JSON ---------------------------------------------------------

function parseEvents(ics) {
  // Long lines are folded: a line starting with a space or tab continues the previous one.
  const lines = ics.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (line === 'END:VEVENT') { if (ev) events.push(toEvent(ev)); ev = null; continue; }
    if (!ev) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const [name, ...params] = splitParams(line.slice(0, colon));
    ev[name.toUpperCase()] = { value: line.slice(colon + 1), params };
  }
  return events
    .filter((e) => e.start)
    .sort((a, b) => a.start.localeCompare(b.start));
}

// Splits NAME;PARAM=a;PARAM="b;c" at the semicolons that are outside quotes.
function splitParams(s) {
  const out = [];
  let cur = '', quoted = false;
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    if (ch === ';' && !quoted) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

function param(prop, key) {
  if (!prop) return '';
  const hit = prop.params.find((p) => p.toUpperCase().startsWith(key + '='));
  return hit ? hit.slice(key.length + 1).replace(/^"|"$/g, '') : '';
}

// Your response to the event: PARTSTAT as its own line, or as a parameter of ATTENDEE.
const RESPONSES = { ACCEPTED: 'going', TENTATIVE: 'interested', 'NEEDS-ACTION': 'invited', DECLINED: 'declined' };
function response(raw) {
  const v = (raw.PARTSTAT ? raw.PARTSTAT.value : param(raw.ATTENDEE, 'PARTSTAT')).trim().toUpperCase();
  return RESPONSES[v] || '';
}

function toEvent(raw) {
  const text = (k) => (raw[k] ? unescapeText(raw[k].value) : '');
  const start = raw.DTSTART ? icalDate(raw.DTSTART) : null;
  const end = raw.DTEND ? icalDate(raw.DTEND) : null;
  return {
    id: text('UID'),
    title: text('SUMMARY'),
    start: start && start.value,
    end: end ? end.value : start && start.value,
    allDay: !!(start && start.allDay),
    place: text('LOCATION'),
    details: text('DESCRIPTION'),
    url: safeFacebookLink(text('URL')),
    response: response(raw),
    // Only the organiser's name, never their address.
    organizer: unescapeText(param(raw.ORGANIZER, 'CN')),
  };
}

// 20261217T180000Z -> 2026-12-17T18:00:00Z (UTC)
// 20261217T200000 (with or without TZID) -> 2026-12-17T20:00:00 (local time)
// 20261217 (VALUE=DATE) -> 2026-12-17, all day
function icalDate({ value }) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined) return { value: `${y}-${mo}-${d}`, allDay: true };
  return { value: `${y}-${mo}-${d}T${h}:${mi}:${s}${z}`, allDay: false };
}

function unescapeText(s) {
  return s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
}

function safeFacebookLink(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && isFacebookHost(u.hostname) ? u.toString() : '';
  } catch {
    return '';
  }
}

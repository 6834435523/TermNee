const upstream = 'https://cugetreg.com/_api/graphql';
const weekdays = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const { accountPlans, maxBytes } = globalThis.TermNeePlanData;
const searchCache = new Map();
const activeSearches = new Map();
const searchLimit = 30;
const catalogPageSize = 18;
const genEdTypes = ['SO', 'HU', 'SC', 'IN'];
const privateHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const query = `query PlannerCatalog($filter: FilterInput!, $courseGroup: CourseGroupInput!) {
  search(filter: $filter, courseGroup: $courseGroup) {
    courseNo courseNameEn abbrName credit genEdType
    midterm { date period { start end } }
    final { date period { start end } }
    sections { sectionNo closed classes { type dayOfWeek period { start end } building room } }
  }
}`;

function period(value) {
  const time = /^([01]?\d|2[0-3]):[0-5]\d$/;
  if (!time.test(value?.start) || !time.test(value?.end)) return null;
  const start = value.start.padStart(5, '0');
  const end = value.end.padStart(5, '0');
  return end > start ? { start, end } : null;
}

function exam(raw) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw?.date);
  const times = period(raw?.period);
  if (!match || !times) return null;
  const year = Number(match[1]);
  return { date: `${year >= 2500 ? year - 543 : year}-${match[2]}-${match[3]}`, ...times };
}

function englishName(course) {
  const name = [course.courseNameEn, course.abbrName].find(value => /\p{Script=Latin}/u.test(value || '') && !/\p{Script=Thai}/u.test(value));
  if (!name) return '';
  const value = name.trim();
  if (value !== value.toUpperCase()) return value;
  const minor = /^(and|as|at|by|for|in|of|on|or|the|to|with)$/;
  const capitals = /^(ai|cs|id|ip|it|ui|ux|dna|rna|gis|gis\d|[ivx]{1,4})$/;
  return value.toLowerCase().replace(/[a-z0-9]+/g, (word, index) => {
    if (capitals.test(word)) return word.toUpperCase();
    return index && minor.test(word) ? word : word[0].toUpperCase() + word.slice(1);
  });
}

function normalize(course) {
  const name = englishName(course);
  return {
    code: course.courseNo,
    name: name || `Course ${course.courseNo}`,
    englishName: name,
    credits: Number(course.credit),
    gened: genEdTypes.includes(course.genEdType),
    genEdType: genEdTypes.includes(course.genEdType) ? course.genEdType : '',
    exams: ['midterm', 'final'].flatMap(kind => {
      const date = exam(course[kind]);
      return date ? [{ ...date, kind }] : [];
    }),
    sections: (Array.isArray(course.sections) ? course.sections : []).filter(section => section && /^[a-z\d-]{1,20}$/i.test(section.sectionNo)).slice(0, 240).map(section => ({
      number: String(section.sectionNo),
      closed: section.closed === true,
      sessions: (Array.isArray(section.classes) ? section.classes : []).slice(0, 64).flatMap(item => {
        if (!item) return [];
        const day = weekdays.indexOf(item.dayOfWeek);
        const times = period(item.period);
        const location = [item.building, item.room].filter(value => typeof value === 'string' && value && value !== '-').join(' ').slice(0, 100);
        const type = typeof item.type === 'string' ? item.type.slice(0, 30) : '';
        return day >= 0 && times ? [{ day, ...times, type, location }] : [];
      }),
    })),
  };
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { ...privateHeaders, ...headers } });
}

async function readJson(message, limit) {
  if (Number(message.headers.get('content-length')) > limit || !message.body) throw new RangeError('Body size');
  const reader = message.body.getReader();
  const decoder = new TextDecoder();
  let written = 0;
  let content = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(content + decoder.decode());
    written += value.byteLength;
    if (written > limit) {
      await reader.cancel();
      throw new RangeError('Body size');
    }
    content += decoder.decode(value, { stream: true });
  }
}

async function queryCatalog(filter, academicYear, semester, studyProgram) {
  const remote = new URL(upstream);
  remote.searchParams.set('query', query);
  remote.searchParams.set('variables', JSON.stringify({ filter, courseGroup: { academicYear, semester, studyProgram } }));
  const response = await fetch(remote, {
    headers: { accept: 'application/json', 'x-apollo-operation-name': 'PlannerCatalog' },
    redirect: 'manual', signal: AbortSignal.timeout(7500),
  });
  if (!response.ok) throw new Error('Catalog unavailable');
  const payload = await readJson(response, 2_000_000);
  if (!Array.isArray(payload.data?.search)) throw new Error('Invalid catalog response');
  const courses = payload.data.search.slice(0, catalogPageSize).filter(course => course && /^\d{7}$/.test(course.courseNo) &&
    Number.isFinite(Number(course.credit)) && Number(course.credit) >= 0 && Number(course.credit) <= 24).map(normalize);
  return { courses, more: payload.data.search.length > catalogPageSize };
}

function catalogResponse(page, offset) {
  return json(page.courses, 200, page.more ? { 'x-next-offset': String(offset + catalogPageSize) } : {});
}

async function takeSearchQuota(db, accountId) {
  const now = Date.now();
  const window = Math.floor(now / 60000);
  const row = await db.prepare(`INSERT INTO catalog_limits (user_id, window_minute, uses) VALUES (?, ?, 1)
    ON CONFLICT(user_id) DO UPDATE SET
      window_minute = excluded.window_minute,
      uses = CASE WHEN catalog_limits.window_minute = excluded.window_minute THEN catalog_limits.uses + 1 ELSE 1 END
    WHERE catalog_limits.window_minute < excluded.window_minute
      OR (catalog_limits.window_minute = excluded.window_minute AND catalog_limits.uses < ?)
    RETURNING uses`).bind(accountId, window, searchLimit).first();
  return row ? 0 : Math.ceil((60000 - now % 60000) / 1000);
}

async function search(url, db, accountId) {
  const keyword = url.searchParams.get('q')?.trim();
  const academicYear = url.searchParams.get('year');
  const semester = url.searchParams.get('term');
  const kind = url.searchParams.get('kind');
  const studyProgram = url.searchParams.get('program') || 'S';
  const validKeyword = keyword?.length >= 2 && keyword.length <= 85 || kind === 'gened' && keyword === '';
  if (!validKeyword || /[\u0000-\u001f\u007f]/.test(keyword) || !/^25[0-9]{2}$/.test(academicYear) ||
    !['1', '2', '3'].includes(semester) || !['all', 'gened'].includes(kind) || !['S', 'T', 'I'].includes(studyProgram)) {
    return json({ error: 'invalid search' }, 400);
  }
  const rawOffset = url.searchParams.get('offset') ?? '0';
  if (!/^\d{1,5}$/.test(rawOffset) || Number(rawOffset) % catalogPageSize) return json({ error: 'invalid offset' }, 400);
  const offset = Number(rawOffset);
  const filter = { limit: catalogPageSize + 1, offset };
  if (keyword) filter.keyword = keyword;
  if (kind === 'gened') filter.genEdTypes = genEdTypes;
  try {
    const retryAfter = await takeSearchQuota(db, accountId);
    if (retryAfter) return json({ error: 'rate limit', retryAfter }, 429, { 'retry-after': String(retryAfter) });
  } catch {
    return json({ error: 'search temporarily unavailable' }, 503);
  }
  const key = JSON.stringify([keyword, academicYear, semester, kind, studyProgram, offset]);
  const cached = searchCache.get(key);
  if (cached && cached.expires > Date.now()) return catalogResponse(cached.page, offset);
  searchCache.delete(key);
  let active = activeSearches.get(key);
  if (!active) {
    if (activeSearches.size >= 16) return json({ error: 'search busy', retryAfter: 5 }, 429, { 'retry-after': '5' });
    active = queryCatalog(filter, academicYear, semester, studyProgram).then(page => {
      if (searchCache.size >= 48) searchCache.delete(searchCache.keys().next().value);
      searchCache.set(key, { page, expires: Date.now() + 300000 });
      return page;
    }).finally(() => activeSearches.delete(key));
    activeSearches.set(key, active);
  }
  try {
    return catalogResponse(await active, offset);
  } catch {
    return json({ error: 'catalog unavailable' }, 502);
  }
}

async function ownerMarker(id) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`term-nee-plan:${id}`));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function account(request, url, db, id) {
  if (!db) return json({ error: 'storage unavailable' }, 503);
  const owner = await ownerMarker(id);
  if (request.method === 'GET') {
    try {
      const row = await db.prepare('SELECT revision, payload FROM account_plans WHERE user_id = ?').bind(id).first();
      return json({ owner, revision: row?.revision || 0, ...(row ? JSON.parse(row.payload) : { activePlan: 'personal', plans: {} }) });
    } catch {
      return json({ error: 'storage unavailable' }, 503);
    }
  }
  if (request.method !== 'PUT') return json({ error: 'method' }, 405, { allow: 'GET, PUT' });
  if (request.headers.get('origin') !== url.origin || request.headers.get('x-term-nee-account') !== owner) return json({ error: 'session changed' }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return json({ error: 'invalid content type' }, 415);
  let revision, payload;
  try {
    const body = await readJson(request, maxBytes);
    revision = body.revision;
    if (!Number.isSafeInteger(revision) || revision < 0 || revision === Number.MAX_SAFE_INTEGER) throw new Error('revision');
    payload = JSON.stringify(accountPlans(body));
  } catch (error) {
    return json({ error: 'invalid plan' }, error instanceof RangeError ? 413 : 400);
  }
  try {
    const updated = revision === 0
      ? await db.prepare('INSERT INTO account_plans (user_id, revision, payload) VALUES (?, 1, ?) ON CONFLICT DO NOTHING RETURNING revision').bind(id, payload).first()
      : await db.prepare('UPDATE account_plans SET revision = revision + 1, payload = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revision = ? RETURNING revision').bind(payload, id, revision).first();
    return updated ? json({ revision: updated.revision }) : json({ error: 'version changed' }, 409);
  } catch {
    return json({ error: 'storage unavailable' }, 503);
  }
}

function publicPage(title, content) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f6f8fb"><title>${title} | Term Nee</title><link rel="manifest" href="/term-nee.webmanifest"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<style>
*{box-sizing:border-box}body{min-height:100vh;min-height:100dvh;display:grid;place-items:center;margin:0;padding:1rem;background:#f6f8fb;color:#17223a;font:1rem/1.6 system-ui,sans-serif}
main{width:min(100%,31rem);padding:clamp(1.4rem,5vw,2.4rem);border:1px solid #dde4ef;border-radius:1rem;background:#fff;box-shadow:0 12px 32px #26385c0a}
.policy{width:min(100%,42rem)}.brand{display:flex;align-items:center;gap:.65rem;margin-bottom:1.5rem;font-weight:700}.brand img{width:2rem;height:2rem;border-radius:.45rem}
h1,p{margin:0 0 .9rem}h1{font-size:clamp(1.75rem,5vw,2.3rem);line-height:1.16;letter-spacing:-.035em}p{color:#4b5870}
.button{display:block;margin-top:1.6rem;padding:.65rem 1rem;border-radius:.55rem;background:#294ba3;color:#fff;text-decoration:none;text-align:center;font-weight:650}.button:hover{background:#203d86}
small{display:block;margin-top:1rem;color:#4b5870}a{color:#294ba3;text-underline-offset:.18em}a:focus-visible{outline:3px solid #567acb;outline-offset:3px}[role="alert"]{color:#a12243}
</style>${content}</html>`;
}

const privacyHtml = publicPage('Privacy Policy', `<main class="policy">
<h1>Privacy Policy</h1>
<p>Term Nee uses a Google account identifier to identify your account. It requests only the OpenID Connect sign-in scope.</p>
<p>Term Nee stores the study plans, timetables, grades, and scores you save. You can access them by signing in with the same Google account. You can edit your course details or download a plan from the app.</p>
<p>Course searches send your query, filters, academic year, term, and academic system to CU Get Reg. When you import an existing plan, Term Nee shows a summary and asks you to confirm before saving it to your account.</p>
<p>Your optional profile photo, name, contact email and study year are stored in your Term Nee account. Your contact email can be edited from the app.</p>
<p>Calendar sharing is off by default. If enabled, anyone with the private link can read the selected term's class and/or exam times, course titles, sections and rooms. Google Calendar may retain copies after you revoke the link. Term Nee stores only a hash of the link token and your subscription settings.</p>
<p>The sign-in cookie lasts up to seven days. Signing out ends the session on that device.</p>
<a href="/">Return to Term Nee</a></main>`);

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/auth/')) {
      try { return await googleAuth(request, url, env); }
      catch { return json({ error: 'sign-in unavailable' }, 503); }
    }
    const feed = /^\/calendar\/([A-Za-z0-9_-]{43})\.ics$/.exec(url.pathname);
    if (feed && ['GET','HEAD'].includes(request.method)) {
      try { return await readCalendar(request, env.DB, feed[1]); }
      catch { return new Response(null,{status:503,headers:privateHeaders}); }
    }
    const protectedRoute = ['/', '/api/account', '/api/courses', '/api/calendar'].includes(url.pathname);
    let id;
    if (protectedRoute) {
      try { id = await sessionUser(request, env.DB); }
      catch { return json({ error: 'storage unavailable' }, 503); }
    }
    if (url.pathname === '/api/calendar') {
      if (!id) return json({error:'sign in'},401);
      try { return await manageCalendar(request, url, env.DB, id); }
      catch { return json({error:'calendar unavailable'},503); }
    }
    if (url.pathname === '/api/account') return id ? account(request, url, env.DB, id) : json({ error: 'sign in' }, 401);
    if (url.pathname === '/api/courses') {
      if (!id) return json({ error: 'sign in' }, 401);
      if (request.method !== 'GET') return json({ error: 'method' }, 405, { allow: 'GET' });
      return env.DB ? search(url, env.DB, id) : json({ error: 'storage unavailable' }, 503);
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { ...privateHeaders, allow: 'GET, HEAD' } });
    if (Object.hasOwn(publicFiles, url.pathname)) {
      const file = publicFiles[url.pathname];
      const body = request.method === 'HEAD' ? null : file.base64 ? Uint8Array.from(atob(file.base64), character => character.charCodeAt(0)) : file.body;
      return new Response(body, { headers: {
        'content-type': file.contentType,
        'cache-control': file.base64 ? 'public, max-age=86400' : 'no-cache',
        'x-content-type-options': 'nosniff',
      } });
    }
    if (!['/', '/privacy'].includes(url.pathname)) return new Response('Not found', { status: 404 });
    const retry = url.searchParams.get('signin') === 'retry' ? '<p class="sign-in-note" role="alert" lang="th">เข้าสู่ระบบไม่สำเร็จ ลองเลือกบัญชี Google อีกครั้ง</p>' : '';
    const page = url.pathname === '/privacy' ? privacyHtml : id ? appHtml : landingHtml.replace('<!--sign-in-note-->', retry);
    return new Response(request.method === 'HEAD' ? null : page, { headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': url.pathname === '/' && !id ? landingPolicy : securityPolicy,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      ...(url.protocol === 'https:' ? { 'strict-transport-security': 'max-age=31536000' } : {}),
    } });
  },
};

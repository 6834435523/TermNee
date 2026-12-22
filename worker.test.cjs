const assert = require('node:assert/strict');
const { createHash, generateKeyPairSync, sign } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { worker } = require('./build.cjs');

test('Gen Ed evidence is scoped to source, term, program and section', () => {
  const window = {};
  runInNewContext(readFileSync(__dirname + '/dist/gened.js', 'utf8'), { window });
  const { evidence, matches, sectionConfirmed } = window.GenEd;
  for (const query of ['2604365', 'Fin plan life', 'Financial Planning for Life']) {
    assert.equal(matches('S', query)[0][0], '2604365');
  }
  const proof = evidence('2604365', 'S', 2568, 2);
  assert.match(proof.courseSource, /cuneuron\.chula\.ac\.th/);
  assert.match(proof.source, /reg\.chula\.ac\.th/);
  assert.ok(sectionConfirmed(proof, '71'));
  assert.ok(!sectionConfirmed(proof, '1'));
  for (const other of [['S',2568,1], ['S',2569,2], ['I',2568,2], ['T',2568,2]]) {
    assert.ok(!sectionConfirmed(evidence('2604365', ...other), '71'));
  }
  assert.equal(evidence('0000000', 'S', 2568, 2), null);
  assert.equal(matches('S', '').length, 144);
  assert.equal(matches('I', '').filter(([code]) => evidence(code,'I',2568,2).source).length, 55);
});

test('public GPA preview recalculates with a sample grade and opens the requested panel', () => {
  const projected = {};
  const required = {};
  const widths = [];
  const forecastTab = { focus() { this.focused = true; } };
  const controls = {
    querySelector() { return { value: 'B' }; },
    addEventListener(event, handler) { this[event] = handler; },
  };
  const link = {
    dataset: { showDemo: 'grades' },
    addEventListener(event, handler) { this[event] = handler; },
  };
  const nodes = {
    '.sample-grade': controls,
    '#sample-projected': projected,
    '#sample-required': required,
    '#sample-gpa-fill': { style: { setProperty(property, value) { widths.push([property, Number.parseFloat(value)]); } } },
  };
  runInNewContext(readFileSync(require.resolve('./dist/landing.js'), 'utf8'), {
    window: { PlannerMath: require('./dist/calculations.js') },
    matchMedia: () => ({ matches: true }),
    document: {
      querySelector: selector => nodes[selector],
      querySelectorAll: () => [link],
      getElementById: id => id === 'sample-grades' ? forecastTab : null,
    },
  });
  assert.equal(projected.textContent, '3.32');
  assert.equal(required.textContent, '3.75');
  controls.change({ target: { value: 'A' } });
  assert.equal(projected.textContent, '3.40');
  assert.equal(required.textContent, '3.71');
  assert.equal(widths[0][0], '--gpa-percent');
  assert.ok(widths[1][1] > widths[0][1]);
  link.click({});
  assert.equal(forecastTab.checked, true);
  assert.equal(forecastTab.focused, true);
});

test('Google login, private plans, backup validation and catalog limits', async () => {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync(require.resolve('./drizzle/0000_account_plans.sql'), 'utf8'));
  const DB = {
    prepare(sql) {
      const statement = database.prepare(sql);
      return { bind: (...values) => ({ first: async () => statement.get(...values), run: async () => statement.run(...values) }) };
    },
  };
  const site = (await import('data:text/javascript;base64,' + Buffer.from(worker()).toString('base64'))).default;
  const env = { DB, GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' };
  const origin = 'https://comsci-cu-planner.glazedbaron256.chatgpt.site';
  const request = (path, options) => site.fetch(new Request(origin + path, options), env);
  const cookie = (response, name) => response.headers.getSetCookie().find(item => item.startsWith(name + '=')).split(';')[0];

  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' };
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const nativeFetch = globalThis.fetch;
  const codes = new Map();
  const catalogPrograms = [];
  globalThis.fetch = async (url, options) => {
    const resource = new URL(url);
    assert.equal(options.redirect, 'manual');
    if (resource.hostname === 'www.googleapis.com') {
      assert.equal(resource.pathname, '/oauth2/v3/certs');
      return Response.json({ keys: [jwk] }, { headers: { 'cache-control': 'max-age=3600' } });
    }
    if (resource.hostname === 'oauth2.googleapis.com') {
      assert.equal(options.headers['content-type'], 'application/x-www-form-urlencoded');
      const params = new URLSearchParams(options.body);
      assert.equal(params.get('redirect_uri'), origin + '/auth/google/callback');
      const claims = codes.get(params.get('code'));
      assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'), claims.challenge);
      const now = Math.floor(Date.now() / 1000);
      const payload = { iss: 'https://accounts.google.com', aud: claims.audience || 'test-client', nonce: claims.nonce, sub: claims.sub, iat: now, exp: now + 600 };
      const signed = `${encode({ alg: 'RS256', kid: 'test-key' })}.${encode(payload)}`;
      return Response.json({ id_token: `${signed}.${sign('sha256', Buffer.from(signed), privateKey).toString('base64url')}` });
    }
    assert.equal(resource.origin, 'https://cugetreg.com');
    assert.equal(new Headers(options.headers).get('x-apollo-operation-name'), 'PlannerCatalog');
    const variables = JSON.parse(resource.searchParams.get('variables'));
    assert.deepEqual(Object.keys(variables), ['filter', 'courseGroup']);
    catalogPrograms.push(variables.courseGroup.studyProgram);
    const { offset, limit, genEdTypes } = variables.filter;
    if (genEdTypes) {
      assert.deepEqual(genEdTypes, ['SO', 'HU', 'SC', 'IN']);
      assert.equal(limit, 19);
      return Response.json({ data: { search: Array.from({length: Math.min(limit, 20 - offset)}, (_, i) => ({
        courseNo: String(2000000 + offset + i), courseNameEn: 'Sample', credit: 3, genEdType: 'HU',
      })) } });
    }
    return Response.json({ data: { search: [] } });
  };

  async function googleFlow(sub, audience) {
    const start = await request('/auth/google', { headers: { 'sec-fetch-site': 'same-origin' } });
    assert.equal(start.status, 303);
    const google = new URL(start.headers.get('location'));
    assert.equal(google.origin, 'https://accounts.google.com');
    assert.equal(google.searchParams.get('scope'), 'openid');
    assert.equal(google.searchParams.get('code_challenge_method'), 'S256');
    const nonce = google.searchParams.get('nonce');
    const challenge = google.searchParams.get('code_challenge');
    const state = google.searchParams.get('state');
    codes.set(sub, { sub, nonce, challenge, audience });
    const callback = `/auth/google/callback?state=${state}&code=${sub}`;
    const headers = { cookie: cookie(start, '__Host-termnee_oauth') };
    assert.equal((await request(callback)).headers.get('location'), '/?signin=retry');
    const result = await request(callback, { headers });
    assert.equal((await request(callback, { headers })).headers.get('location'), '/?signin=retry');
    return result;
  }

  try {
    const home = await request('/');
    const publicIntro = await home.text();
    assert.match(publicIntro, /Shape your<br><em>semester\.<\/em>/);
    assert.match(publicIntro, /href="\/auth\/google">Continue with Google/);
    assert.match(publicIntro, /id="demo-schedule"[\s\S]*id="demo-plan"[\s\S]*id="demo-grades"/);
    assert.doesNotMatch(publicIntro, /id="sync-status"|src="(?:app|plan-data)\.js"/);
    const landingScripts = [...publicIntro.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(landingScripts.length, 3);
    const landingCsp = home.headers.get('content-security-policy');
    for (const [, script] of landingScripts) {
      assert.ok(landingCsp.includes(`'sha256-${createHash('sha256').update(script.replace(/\r\n?/g, '\n')).digest('base64')}'`));
    }
    const retry = await request('/?signin=retry');
    assert.match(await retry.text(), /class="sign-in-note" role="alert"/);
    assert.equal(home.headers.get('cache-control'), 'private, no-store');
    assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    const privacy = await request('/privacy');
    assert.match(await privacy.text(), /Privacy Policy/);
    assert.equal((await request('/api/account', { headers: { 'oai-authenticated-user-id': 'test-a' } })).status, 401);
    assert.equal((await request('/api/courses')).status, 401);
    const wrongAudience = await googleFlow('wrong-client', 'another-client');
    assert.equal(wrongAudience.headers.get('location'), '/?signin=retry');
    const firstLogin = await googleFlow('first-test-account');
    assert.equal(firstLogin.headers.get('location'), '/');
    assert.ok(firstLogin.headers.getSetCookie().some(value => /^__Host-termnee_session=.+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800$/.test(value)));
    const first = cookie(firstLogin, '__Host-termnee_session');
    const second = cookie(await googleFlow('second-test-account'), '__Host-termnee_session');
    assert.match(await (await request('/', { headers: { cookie: first } })).text(), /id="sync-status"/);
    const get = async cookie => (await request('/api/account', { headers: { cookie } })).json();
    const a = await get(first);
    const b = await get(second);
    assert.notEqual(a.owner, b.owner);
    assert.deepEqual(a.plans, {});
    const studyPlan = globalThis.TermNeePlanData.initial('personal');
    studyPlan.profile = { faculty: 'engineering', program: 'Computer Engineering', years: 6, totalCredits: 151, system: 'T' };
    studyPlan.term = 10;
    const curriculumMode = 'personal-4788-4788-2568';
    const curriculumPlan = globalThis.TermNeePlanData.initial(curriculumMode);
    curriculumPlan.profile = { faculty: 'engineering', program: 'Information and Communication Engineering', years: 4, totalCredits: 133, system: 'I', programKey: '4788', revision: '4788' };
    curriculumPlan.seededTemplate = '4788:2568';
    curriculumPlan.additions.push({ id: 'u-pause-test' });
    curriculumPlan.records['u-pause-test'] = { code: '2301107', name: 'Calculus I', term: 0, group: 'required', credits: 3, grade: '', expected: '', status: 'pending', section: '', sessions: [], exams: [], scheduleEdited: false };
    curriculumPlan.paused.push('u-pause-test');
    const student = { name: 'Demo Student', email: 'student@example.test', studyYear: 2, photo: 'data:image/jpeg;base64,/9j/2Q==' };
    const input = { revision: 0, activePlan: curriculumMode, plans: { personal: studyPlan, [curriculumMode]: curriculumPlan }, student };
    const put = (session, owner, payload, source = origin) => request('/api/account', {
      method: 'PUT', body: JSON.stringify(payload), headers: { cookie: session, origin: source, 'content-type': 'application/json', 'x-term-nee-account': owner },
    });
    assert.equal((await put(second, a.owner, input)).status, 403);
    assert.equal((await put(first, a.owner, input, 'https://example.org')).status, 403);
    assert.equal((await put(first, a.owner, { ...input, plans: { ...input.plans, personal: { ...studyPlan, term: 23 } } })).status, 400);
    assert.equal((await put(first, a.owner, { ...input, student: { ...student, photo: 'https://example.org/photo' } })).status, 400);
    assert.equal((await put(first, a.owner, input)).status, 200);
    assert.equal((await put(first, a.owner, input)).status, 409);
    const saved = await get(first);
    assert.deepEqual(saved.plans.personal.profile, studyPlan.profile);
    assert.deepEqual(saved.plans[curriculumMode], curriculumPlan);
    const pausedWithGrade = { ...curriculumPlan, records: { 'u-pause-test': { ...curriculumPlan.records['u-pause-test'], grade: 'A', status: 'completed' } } };
    assert.equal((await put(first, a.owner, { ...input, revision: 1, plans: { ...input.plans, [curriculumMode]: pausedWithGrade } })).status, 400);
    assert.deepEqual(saved.student, student);
    const otherAccount = await get(second);
    assert.deepEqual(otherAccount.plans, {});
    assert.equal(otherAccount.student, undefined);

    const backup = { ...globalThis.TermNeePlanData.initial('comsci') };
    delete backup.planMode;
    backup.records['c-2301286'] = {
      code: '2301286', name: 'Probability and Statistics', term: 3, group: 'required',
      credits: 3, status: 'completed', grade: 'A', sessions: [], exams: [], unexpected: 'discard this',
    };
    const cleaned = globalThis.TermNeePlanData.validate(backup);
    assert.equal(cleaned.records['c-2301286'].grade, 'A');
    assert.equal(Object.hasOwn(cleaned.records['c-2301286'], 'unexpected'), false);
    assert.throws(() => globalThis.TermNeePlanData.validate({ ...backup, records: JSON.parse('{"__proto__":{}}') }));

    const manage = (method, owner=a.owner, session=first) => request('/api/calendar',{
      method,headers:{origin,cookie:session,'x-term-nee-account':owner,'content-type':'application/json'},
      ...(method==='POST'?{body:JSON.stringify({revision:1,mode:curriculumMode,term:curriculumPlan.term,
        from:'2026-01-01',to:'2026-04-30',classes:true,exams:true})}:{})
    });
    assert.equal((await request('/api/calendar')).status,401);
    assert.equal((await manage('POST',a.owner,second)).status,403);
    assert.equal((await manage('GET')).status,200);
    const {path} = await (await manage('POST')).json();
    assert.match(path,/^\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    const feed = await request(path);
    assert.equal(feed.status,200);
    const text = await feed.text();
    assert.match(text,/BEGIN:VCALENDAR/);
    assert.doesNotMatch(text,/Demo Student|example\.test|Calculus I|BEGIN:VEVENT/);
    assert.equal((await (await manage('GET',b.owner,second)).json()).enabled,false);
    const replacement = await (await manage('POST')).json();
    assert.equal((await request(path)).status,404);
    assert.equal((await manage('DELETE')).status,200);
    assert.equal((await request(replacement.path)).status,404);

    const query = program => `/api/courses?q=2301286&year=2569&term=1&kind=all&program=${program}`;
    for (const program of ['S', 'T', 'I']) assert.equal((await request(query(program), { headers: { cookie: first } })).status, 200);
    assert.deepEqual(catalogPrograms, ['S', 'T', 'I']);
    const gened = offset => request('/api/courses?q=&year=2568&term=1&kind=gened&program=S&offset=' + offset, { headers: { cookie:first } });
    const start = await gened(0);
    assert.equal(start.headers.get('x-next-offset'), '18');
    const firstPage = await start.json();
    assert.equal(firstPage.length, 18);
    assert.ok(firstPage.every(c => c.gened && c.genEdType==='HU'));
    const end = await gened(18);
    assert.equal(end.headers.get('x-next-offset'), null);
    assert.deepEqual((await end.json()).map(c => c.code), ['2000018','2000019']);
    assert.deepEqual(await (await gened(0)).json(), firstPage);
    assert.equal((await gened('-1')).status, 400);
    assert.equal((await gened('1')).status, 400);
    const minute = Math.floor(Date.now() / 60000);
    database.prepare('UPDATE catalog_limits SET window_minute = ?, uses = 30 WHERE user_id = ?').run(minute, 'google:first-test-account');
    const limited = await request(query('T'), { headers: { cookie: first } });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await request(query('T'), { headers: { cookie: second } })).status, 200);

    assert.equal((await request('/auth/signout', { method: 'POST', headers: { cookie: first, origin: 'https://example.org' } })).status, 403);
    assert.equal((await request('/auth/signout', { method: 'POST', headers: { cookie: first, origin } })).status, 200);
    assert.equal((await request('/api/account', { headers: { cookie: first } })).status, 401);
    assert.equal((await request('/api/account', { headers: { cookie: second } })).status, 200);
  } finally {
    globalThis.fetch = nativeFetch;
    database.close();
  }
});

const tools = require('./dist/study-tools.js');
const {calendar} = require('./dist/calendar.js');

test('simulator propagates only new gaps, handles retakes, and never writes to the plan',()=>{
  const rows = ['a','b','c'].map((code,i)=>({id:code,code,term:i,credits:3,prerequisites:i?['abc'[i-1]]:[]}));
  const original = structuredClone(rows);
  assert.deepEqual(tools.related(rows,'b'),{before:[rows[0]],after:[rows[2]]});
  const drop = tools.simulate(rows,'a','W');
  assert.deepEqual(drop.affected.map(c=>c.code),['b','c']);
  assert.equal(drop.terms[0].after,0);
  assert.equal(tools.simulate(rows,'a','F').after,0);
  assert.equal(tools.simulate(rows,'a','move',1).affected.length,2);
  assert.equal(tools.simulate([...rows,{...rows[0],id:'retake',grade:'S'}],'a','F').affected.length,0);
  assert.deepEqual(rows,original);
});

test('GenEd filtering checks every meeting, exam, section, area and touching endpoints',()=>{
  const slot = {day:1,start:'10:00',end:'11:00'};
  const exam = {date:'2027-02-01',start:'08:30',end:'11:30'};
  const busy = [{code:'a',sessions:[slot],exams:[exam]}];
  const good = {sessions:[{...slot,start:'11:00',end:'12:00'}]};
  const c = {code:'b',genEdType:'SO',exams:[],sections:[good,{...good,closed:true},{sessions:[]},{sessions:[...good.sessions,slot]}]};
  const f = {area:'SO',day:'1',free:true,from:'09:00',to:'12:00'};
  assert.deepEqual(tools.fittingSections(c,busy,f),[good]);
  for(const change of [{area:'HU'},{day:'3'},{to:'11:30'}]) assert.deepEqual(tools.fittingSections(c,busy,{...f,...change}),[]);
  assert.deepEqual(tools.fittingSections({...c,exams:[exam]},busy,f),[]);
});

test('exam countdown follows Bangkok midnight and exam boundaries',()=>{
  const exam={date:'2027-03-01',start:'08:00',end:'11:00'};
  assert.deepEqual(tools.countdown(exam,Date.parse('2027-02-28T00:30Z')),{status:'future',days:1,hours:0,minutes:30});
  assert.equal(tools.countdown(exam,Date.parse('2027-03-01T01:00Z')).status,'active');
  assert.equal(tools.countdown(exam,Date.parse('2027-03-01T04:00Z')).status,'past');
});

test('ICS uses UTC, starts on the right weekday, escapes text and omits unrelated data',()=>{
  const course = {code:'2301107',id:'c-2301107',term:0,name:'A,\nB',grade:'A',sessions:[
    {day:0,start:'09:00',end:'11:00',location:'อาคาร'.repeat(30)}],
    exams:[{date:'2027-05-12',kind:'final',start:'08:30',end:'10:30'}]};
  const settings={term:0,classes:true,exams:true,from:'2027-01-05',to:'2027-04-30'};
  const file=calendar([course,{...course,grade:'W'},{...course,term:1}],settings);
  assert.equal(file.count,2);
  assert.match(file.text,/DTSTART:20270111T020000Z/);
  assert.match(file.text,/DTSTART:20270512T013000Z/);
  assert.match(file.text,/RRULE:FREQ=WEEKLY;UNTIL=20270430T165900Z/);
  assert.ok(file.text.includes('A\\,\\nB'));
  assert.ok(file.text.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  assert.equal(calendar([course],{...settings,classes:false}).count,1);
  assert.throws(()=>calendar([course],{...settings,from:'2027-02-31'}));
});

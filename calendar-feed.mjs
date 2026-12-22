// One optional, revocable subscription per account. Never store the bearer URL.
async function manageCalendar(request, url, db, id) {
  if (!['GET','POST','DELETE'].includes(request.method)) return json({error:'method'},405);
  if (request.headers.get('x-term-nee-account') !== await ownerMarker(id) ||
      (request.method !== 'GET' && request.headers.get('origin') !== url.origin)) return json({error:'forbidden'},403);
  await db.prepare('CREATE TABLE IF NOT EXISTS calendar_links (user_id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, settings TEXT NOT NULL)').bind().run();
  if (request.method === 'GET') {
    const row = await db.prepare('SELECT settings FROM calendar_links WHERE user_id = ?').bind(id).first();
    return json({enabled:!!row, settings:row ? JSON.parse(row.settings) : null});
  }
  if (request.method === 'DELETE') {
    await db.prepare('DELETE FROM calendar_links WHERE user_id = ?').bind(id).run();
    return json({enabled:false});
  }
  let body;
  try { body = await readJson(request, 2048); } catch { return json({error:'invalid'},400); }
  const {mode,term,from,to,classes,exams,revision} = body || {};
  if (typeof mode !== 'string' || !Number.isInteger(term) || term < 0 || term >= 24 ||
      typeof classes !== 'boolean' || typeof exams !== 'boolean' || !(classes || exams) ||
      (classes && !TermNeeCalendar.validRange(from,to))) return json({error:'invalid'},400);
  const row = await db.prepare('SELECT revision, payload FROM account_plans WHERE user_id = ?').bind(id).first();
  const plan = row && JSON.parse(row.payload).plans[mode];
  if (!plan || plan.planMode !== mode || revision !== row.revision || plan.term !== term) return json({error:'save first'},409);
  const settings = {mode,term,year:plan.year,classes,exams,...(classes ? {from,to} : {})};
  const token = randomToken();
  await db.prepare('INSERT INTO calendar_links (user_id,digest,settings) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,settings=excluded.settings')
    .bind(id, await tokenHash(token), JSON.stringify(settings)).run();
  return json({path:'/calendar/'+token+'.ics'});
}

async function readCalendar(request, db, token) {
  const row = await db.prepare('SELECT a.revision,a.payload,l.settings FROM calendar_links l JOIN account_plans a ON a.user_id=l.user_id WHERE l.digest=?')
    .bind(await tokenHash(token)).first();
  if (!row) return new Response(null,{status:404,headers:privateHeaders});
  const settings = JSON.parse(row.settings);
  const plan = JSON.parse(row.payload).plans[settings.mode];
  if (!plan || plan.year !== settings.year) return new Response(null,{status:410,headers:privateHeaders});
  const {Curriculum,ScheduleTemplates,CourseTitles} = calendarReference;
  const base = plan.planMode === 'comsci' ? Curriculum.courses : [];
  const items = [...base, ...plan.additions].filter(c => !plan.paused?.includes(c.id)).map(c => {
    const item = {...c,...plan.records[c.id]};
    item.name = CourseTitles.title(item);
    const ref = plan.year === ScheduleTemplates.cohort && c.term === item.term &&
      ScheduleTemplates.terms[item.term]?.[item.code];
    if (ref && !item.scheduleEdited && !item.sessions?.length && (!item.section || item.section === ref.section)) {
      item.section = ref.section;
      item.sessions = ref.sessions;
      if (!item.exams?.length) item.exams = ref.exams;
    }
    return item;
  });
  const file = TermNeeCalendar.calendar(items,settings,row.revision);
  return new Response(request.method === 'HEAD' ? null : file.text,{headers:{...privateHeaders,
    'content-type':'text/calendar; charset=utf-8','content-disposition':'attachment; filename="term-nee.ics"'}});
}

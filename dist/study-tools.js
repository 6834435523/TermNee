(() => {
  'use strict';
  const math = typeof module === 'object' ? require('./calculations.js') : window.PlannerMath;

  // Match the exact path and revision. Never fall back to a different intake's document.
  const index = new Map();
  for (const doc of globalThis.PrerequisiteSources || []) {
    for (const [id,key,rid] of doc.scopes) {
      if (index.has(id)) throw new Error('Duplicate prerequisite source for '+id);
      index.set(id,{doc,key,rid});
    }
  }
  function evidence(path, year) {
    const entry = index.get(path?.id);
    if (!entry || entry.key !== path.key || entry.rid !== path.rid) return;
    if (path.from && year < path.from || year < path.revision) return;
    if (!path.from && !path.startOnly && !path.evidenceOnly && path.intakes.length && !path.intakes.includes(year)) return;
    return entry.doc;
  }
  function annotate(row, doc) {
    const rule = doc && Object.hasOwn(doc.rules,row.code) ? doc.rules[row.code] : undefined;
    // Never persist these fields or trust links inherited from a saved version of a plan.
    return {...row,rule,prerequisites:rule?.pre || []};
  }
  function graphRows(all, path, doc, title) {
    const rows = all.filter(c=>c.code);
    const seen = new Set(rows.map(c=>c.code));
    for (const block of path?.blocks || []) {
      for (const [code,name,credits] of block.items) {
        if (!code || seen.has(code)) continue;
        seen.add(code);
        rows.push(annotate({code,name:title({code,name}),credits,term:block.term,
          reference:true,id:'reference-'+code},doc));
      }
    }
    return rows;
  }
  function related(courses, code, detailed=false) {
    const row = courses.find(c=>c.code===code);
    const resolve = codes => (codes || []).map(p=>courses.find(c=>c.code===p) || {code:p});
    const reverse = key => courses.filter(c=>c.rule?.[key]?.includes(code));
    const basic = {before:resolve(row?.prerequisites), after:courses.filter(c=>c.prerequisites?.includes(code))};
    if (!detailed) return basic;
    return {
      ...basic,
      any:resolve(row?.rule?.any), co:resolve(row?.rule?.co), concurrent:resolve(row?.rule?.concurrent),
      review:resolve(row?.rule?.review), alternatives:reverse('any'), paired:reverse('co'),
      together:reverse('concurrent'), conditional:reverse('review'),
    };
  }
  function missingLinks(c, rows, unavailable, passedOnly=false) {
    const r = c.rule || {};
    const has = (code,kind) => rows.some(other=>other.code===code && !unavailable.has(other.id) &&
      (kind==='concurrent' ? other.term===c.term :
        kind==='co' && other.term===c.term || other.term<c.term && (!passedOnly || math.isPassed(other.grade))));
    const gaps = (c.prerequisites || []).filter(p=>!has(p,'pre'));
    if (r.any?.length && !r.any.some(p=>has(p,'pre'))) gaps.push(r.any.join(' / '));
    for (const key of ['co','concurrent']) {
      for (const p of r[key] || []) if (!has(p,key)) gaps.push(p+(key==='co'?' (COREQ)':' (CONCUR)'));
    }
    return gaps;
  }

  function simulate(courses, id, action, destination) {
    const source = courses.find(c => c.id === id);
    const modified = courses.map(c => c !== source ? c : action === 'move'
      ? {...c, term:destination} : {...c, grade:action});
    const earned = rows => math.gradeTotals(rows.filter(c => c.code));
    const load = (rows, term) => rows.filter(c => c.term === term && !['W','V'].includes(c.grade))
      .reduce((sum,c) => sum + c.credits, 0);
    // Assume unfinished courses pass as planned. A different valid attempt can satisfy a link.
    function blocked(rows) {
      const unavailable = new Set(rows.filter(c => ['F','W','U','V'].includes(c.grade)).map(c => c.id));
      const missing = new Map();
      for (let changed = true; changed;) {
        changed = false;
        for (const c of rows) {
          if (unavailable.has(c.id) || math.isPassed(c.grade)) continue;
          const gaps = missingLinks(c,rows,unavailable);
          if (gaps.length) {
            missing.set(c.id, gaps);
            unavailable.add(c.id);
            changed = true;
          }
        }
      }
      return missing;
    }
    const old = blocked(courses), next = blocked(modified);
    return {
      before:earned(courses).average, after:earned(modified).average,
      terms:[...new Set([source.term, ...(action === 'move' ? [destination] : [])])]
        .map(term => ({term, before:load(courses,term), after:load(modified,term)})),
      affected:modified.filter(c => next.has(c.id) && !old.has(c.id)).map(c => ({...c, needs:next.get(c.id)})),
      resolved:modified.filter(c => old.has(c.id) && !next.has(c.id)),
      existing:modified.filter(c => next.has(c.id) && old.has(c.id)),
    };
  }

  const overlap = (a,b) => a.start < b.end && b.start < a.end;
  function fittingSections(course, busy, filter) {
    if (filter.area && course.genEdType !== filter.area) return [];
    const others = busy.filter(c => c.code !== course.code);
    if (filter.free && course.exams.some(e => others.some(c => c.exams?.some(x => x.date === e.date && overlap(x,e))))) return [];
    return course.sections.filter(s => !s.closed && s.sessions.length &&
      s.sessions.every(m => (filter.day === '' || m.day === Number(filter.day)) &&
        (!filter.from || m.start >= filter.from) && (!filter.to || m.end <= filter.to) &&
        (!filter.free || !others.some(c => c.sessions?.some(x => x.day === m.day && overlap(m,x))))));
  }

  function countdown(exam, now = Date.now()) {
    const start = Date.parse(exam.date + 'T' + exam.start + ':00+07:00');
    const end = Date.parse(exam.date + 'T' + exam.end + ':00+07:00');
    if (!Number.isFinite(start + end) || end <= start) return null;
    if (now >= end) return { status:'past' };
    if (now >= start) return { status:'active' };
    const minutes = Math.ceil((start - now) / 60000);
    return {status:'future', days:Math.floor(minutes/1440), hours:Math.floor(minutes%1440/60), minutes:minutes%60};
  }
  const api = {evidence, annotate, graphRows, missing:missingLinks, related, simulate, fittingSections, countdown};
  if (typeof module === 'object') module.exports = api;
  else window.StudyTools = api;
})();

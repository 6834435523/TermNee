(() => {
  'use strict';
  const math = typeof module === 'object' ? require('./calculations.js') : window.PlannerMath;

  // Only follow explicit edges from this curriculum, never infer one from term order.
  function related(courses, code) {
    const before = courses.find(c => c.code === code && c.prerequisites)?.prerequisites || [];
    const after = courses.filter(c => c.prerequisites?.includes(code));
    return { before: before.map(p => courses.find(c => c.code === p) || {code:p}), after };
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
          if (unavailable.has(c.id) || math.isPassed(c.grade) || !c.prerequisites?.length) continue;
          const gaps = c.prerequisites.filter(p => !rows.some(other => other.code === p &&
            other.term < c.term && !unavailable.has(other.id)));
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
  const api = {related, simulate, fittingSections, countdown};
  if (typeof module === 'object') module.exports = api;
  else window.StudyTools = api;
})();

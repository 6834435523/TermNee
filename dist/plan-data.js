(() => {
  const knownMode = value => typeof value === 'string' && /^(?:comsci|path-\d{4}-\d{4}-(?:t[a-f0-9]{10}|coop|legacy\d{4})|personal(?:-\d{4}-d?\d{4}(?:-\d{4})?)?)$/.test(value);
  const groups = new Set(['required', 'language', 'major', 'gened', 'special', 'free', 'coop']);
  const grades = new Set(['', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F', 'S', 'U', 'W', 'I', 'M', 'V']);
  const statuses = new Set(['pending', 'planned', 'current', 'completed']);
  const examKinds = new Set(['', 'midterm', 'final']);
  const maxBytes = 1_250_000;
  const maxCourses = 1200;

  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const bounded = (value, maximum) => typeof value === 'string' && value.length <= maximum;
  const integer = (value, minimum, maximum) => Number.isInteger(value) && value >= minimum && value <= maximum;
  const credit = (value, min, max) => Number.isFinite(value) && value >= min && value <= max && Number.isInteger(value * 2);

  function requireValue(condition) {
    if (!condition) throw new Error('Invalid plan data');
  }

  function profile(value = {}) {
    requireValue(object(value));
    const { faculty = '', program = '', years = 4, totalCredits = '', system = 'S', programKey = '', revision = '' } = value;
    requireValue(bounded(faculty, 36) && /^[a-z-]*$/.test(faculty) && bounded(program, 120) && integer(years, 1, 8) &&
      (totalCredits === '' || credit(totalCredits, 1, 400)) && ['S', 'T', 'I'].includes(system));
    requireValue(bounded(programKey,4) && /^(?:\d{4})?$/.test(programKey) && bounded(revision,5) && /^(?:d?\d{4})?$/.test(revision));
    return { faculty, program: program.trim(), years, totalCredits, system, ...(programKey ? { programKey, revision } : {}) };
  }

  function initial(mode, year = 2568) {
    return {
      version: 1, planMode: mode, year, term: mode === 'comsci' ? 3 : 0,
      records: {}, additions: [], scores: {}, paused: [], futureCredits: '', finishTime: 'unknown',
      ...(mode !== 'comsci' ? { profile: profile() } : {}),
    };
  }

  function timeRange(slot) {
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    requireValue(object(slot) && bounded(slot.start, 5) && bounded(slot.end, 5) && time.test(slot.start) && time.test(slot.end) && slot.start < slot.end);
    return { start: slot.start, end: slot.end };
  }

  function meeting(slot) {
    const time = timeRange(slot);
    const { day, location = '', type = '' } = slot;
    requireValue(integer(day, 0, 6) && bounded(location, 100) && bounded(type, 30));
    return { ...time, day, location, type };
  }

  function exam(slot) {
    const time = timeRange(slot);
    const { date, kind = '' } = slot;
    requireValue(bounded(date, 10) && /^\d{4}-\d{2}-\d{2}$/.test(date) && examKinds.has(kind));
    const parsed = new Date(`${date}T00:00:00Z`);
    requireValue(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date);
    return { ...time, date, kind };
  }

  function course(value, lastTerm) {
    requireValue(object(value));
    const { code, name, term, group, credits, status, grade = '', expected = '', section = '', sessions, exams, scheduleEdited = false, englishName } = value;
    requireValue(bounded(code, 7) && /^\d{7}$/.test(code) && bounded(name, 160) && name.trim().length &&
      integer(term, 0, lastTerm) && groups.has(group) && credit(credits, 0, 24) && statuses.has(status) &&
      grades.has(grade) && grades.has(expected) && (bounded(section, 30) || integer(section, 0, 9999)) && typeof scheduleEdited === 'boolean' &&
      Array.isArray(sessions) && sessions.length <= 64 && Array.isArray(exams) && exams.length <= 32);
    requireValue(englishName === undefined || bounded(englishName, 160));
    return {
      code, name: name.trim(), term, group, credits, status, grade, expected, section: String(section),
      sessions: sessions.map(meeting), exams: exams.map(exam), scheduleEdited,
      ...(englishName ? { englishName } : {}),
    };
  }

  function numericText(value) {
    return bounded(value, 20) && (value === '' || (value.trim() === value && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= 100_000_000));
  }

  function score(value) {
    requireValue(object(value) && numericText(value.target) && Array.isArray(value.rows) && value.rows.length <= 250);
    return {
      target: value.target,
      rows: value.rows.map(row => {
        requireValue(object(row) && bounded(row.name, 65) && [row.weight, row.max, row.score].every(numericText));
        return { name: row.name, weight: row.weight, max: row.max, score: row.score };
      }),
    };
  }

  function validate(value, expectedMode, templateIds) {
    requireValue(object(value) && value.version === 1);
    const mode = value.planMode ?? 'comsci';
    requireValue(knownMode(mode) && (!expectedMode || expectedMode === mode));
    const personal = mode !== 'comsci' ? profile(value.profile) : null;
    const lastTerm = (personal?.years || 4) * 3 - 1;
    requireValue(integer(value.year, 2540, 2599) && integer(value.term, 0, lastTerm) && Array.isArray(value.additions) &&
      value.additions.length <= maxCourses && object(value.records) && object(value.scores));
    const allowed = new Set();
    const additions = value.additions.map(item => {
      requireValue(object(item) && bounded(item.id, 64) && /^u-[a-z0-9-]+$/.test(item.id) && !allowed.has(item.id));
      allowed.add(item.id);
      return { id: item.id };
    });
    const known = id => allowed.has(id) || (mode === 'comsci' && (templateIds ? templateIds.has(id) : /^c-\d{7}$|^s-(?:required|language|major|gened|special|free|coop)-\d{1,2}$/.test(id)));
    const recordEntries = Object.entries(value.records);
    requireValue(recordEntries.length <= maxCourses);
    const records = Object.fromEntries(recordEntries.map(([id, raw]) => {
      requireValue(known(id));
      const row = course(raw, lastTerm);
      requireValue(!id.startsWith('c-') || row.code === id.slice(2));
      return [id, row];
    }));
    requireValue(additions.every(item => Object.hasOwn(records, item.id)));
    const { paused = [] } = value;
    requireValue(Array.isArray(paused) && paused.length <= maxCourses && new Set(paused).size === paused.length && paused.every(id => typeof id === 'string' && known(id) && (records[id] || id.startsWith('c-')) && !records[id]?.grade));
    const scoreEntries = Object.entries(value.scores);
    requireValue(scoreEntries.length <= maxCourses);
    const scores = Object.fromEntries(scoreEntries.filter(([id]) => known(id) || id === 'practice').map(([id, data]) => [id, score(data)]));
    const { futureCredits = '', finishTime = 'unknown', seededTemplate = '' } = value;
    requireValue(typeof seededTemplate === 'string' && /^(?:d?\d{4}:\d{4})?$/.test(seededTemplate));
    requireValue(futureCredits === '' || (numericText(futureCredits) && credit(Number(futureCredits), 0, 400)));
    requireValue(['unknown', 'within', 'over'].includes(finishTime));
    return {
      version: 1, planMode: mode, year: value.year, term: value.term, records, additions, scores, paused, futureCredits, finishTime,
      ...(seededTemplate ? { seededTemplate } : {}),
      ...(personal ? { profile: personal } : {}),
    };
  }

  function student(value = {}) {
    requireValue(object(value));
    const { name = '', email = '', studyYear = 0, photo = '' } = value;
    requireValue(bounded(name, 80) && bounded(email, 254) && (!email || /^[^\s@]+@[^\s@]+$/.test(email)) && integer(studyYear, 0, 8) &&
      bounded(photo, 100000) && (!photo || /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)));
    return { name: name.trim(), email: email.trim(), studyYear, photo };
  }

  function accountPlans(value, templateIds) {
    requireValue(object(value) && object(value.plans) && knownMode(value.activePlan));
    const entries = Object.entries(value.plans);
    requireValue(entries.length <= 24);
    const plans = Object.fromEntries(entries.map(([mode, plan]) => [mode, validate(plan, mode, templateIds)]));
    return { activePlan: value.activePlan, plans, student: student(value.student) };
  }

  globalThis.TermNeePlanData = Object.freeze({ maxBytes, initial, profile, student, validate, accountPlans });
})();

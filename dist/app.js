(() => {
  'use strict';

  const { groups, courses, source, flowchart } = window.Curriculum;
  const { faculties, otherUnits, directory } = window.ChulaUnits;
  const paths = window.StudyPaths;
  const { programs } = paths;
  const planData = window.TermNeePlanData;
  const terms = Array.from({ length: 24 }, (_, id) => ({ id, year: Math.floor(id / 3) + 1, name: ['1', '2', 'Summer'][id % 3] }));
  const templates = window.ScheduleTemplates;
  const math = window.PlannerMath;
  const courseTitles = window.CourseTitles;
  const englishTitle = course => courseTitles ? courseTitles.title(course) : (course.name || (course.code ? `Course ${course.code}` : ''));
  const requirements = Object.fromEntries(Object.entries(groups).map(([key, group]) => [key, group.credits]));
  const degreeCredits = Object.values(requirements).reduce((sum, value) => sum + value, 0);
  const uncappedRequirements = Object.fromEntries(Object.keys(groups).map(key => [key, Number.MAX_SAFE_INTEGER]));
  const lookup = new Map(courses.map(course => [course.id, course]));
  const courseNames = new Map(courses.filter(course => course.code).map(course => [course.code, course.name]));
  Object.values(templates.terms).forEach(term => Object.entries(term).forEach(([code, entry]) => courseNames.set(code, entry.name)));
  const main = document.querySelector('#main');
  const dialog = document.querySelector('#dialog');
  const notice = document.querySelector('#notice');
  const syncStatus = document.querySelector('#sync-status');
  const nav = document.querySelector('.nav');
  const topbar = nav.closest('.topbar');
  const profileMenu = document.querySelector('#profile-menu');
  let scheduleLookup;
  const scheduleAttempts = new Map();
  const navIndicator = document.createElement('span');
  navIndicator.className = 'nav-motion';
  navIndicator.setAttribute('aria-hidden', 'true');
  nav.prepend(navIndicator);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const gradePanel = document.createElement('div');
  gradePanel.id = 'grade-picker';
  gradePanel.className = 'grade-panel';
  gradePanel.setAttribute('role', 'group');
  const days = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
  const shortDays = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
  const examKinds = { midterm: 'สอบกลางภาค', final: 'สอบปลายภาค' };
  // Opening and closing dates for the semester system, from the CU Registrar.
  const semesterDates = {
    2566: [['2023-08-07', '2023-12-13'], ['2024-01-08', '2024-05-15'], ['2024-06-04', '2024-07-20']],
    2568: [['2025-08-04', '2025-12-09'], ['2026-01-05', '2026-05-13'], ['2026-06-02', '2026-07-18']],
    2569: [['2026-08-03', '2026-12-05'], ['2027-01-04', '2027-05-12'], ['2027-05-31', '2027-07-17']],
  };
  const bangkokDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' });
  const examDateEn = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });
  const examDateTh = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });
  const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
  const pageNames = ['plan', 'roadmap', 'schedule', 'grades', 'gpa', 'scores'];
  const defaultScores = [
    { name: 'คะแนนเก็บ', weight: '30', max: '30', score: '' },
    { name: 'กลางภาค', weight: '30', max: '30', score: '' },
    { name: 'ปลายภาค', weight: '40', max: '40', score: '' },
  ];
  let noticeTimer;
  let selectedScore = 'practice';
  let selectedPage;
  let scheduleDay;
  let sectionDraft;
  let gradeAnchor;
  let scrollReveals;
  let pickerSequence = 0;
  const selectTriggers = new WeakMap();
  const triggerSelects = new WeakMap();
  let activePlan = 'personal';
  let state;
  let accountState;
  let saveTimer;
  let saving;
  let dirty = false;
  let writeBlocked = false;
  let loadInProgress = false;
  const attemptedNames = new Set();

  const tools = window.createStudyTools({
    dialog, openDialog, escape, option, termOptions, termLabel,
    snapshot() {
      const all = getCourses();
      const {term, year} = state;
      const range = isComSci() || state.profile?.system === 'S' ? semesterDates[year + Math.floor(term/3)]?.[term%3] : null;
      const busy = all.filter(c=>c.code && c.term===term && c.grade!=='W').map(withDefaultSchedule);
      const path = activeCurriculum();
      const doc = window.StudyTools.evidence(path,year);
      return {term, range, busy, all, rows:all, linked:all.some(c=>c.rule),
        graphRows:window.StudyTools.graphRows(all,path,doc,englishTitle),
        revision:path?.revision, source:doc?.source, planSource:path?.source,
        confirmed:!!path && (path.from ? year>=path.from : path.intakes.includes(year))};
    },
    async calendarRequest(method, options) {
      const plan = state;
      if (method==='POST') {
        await flushAccount();
        if (plan!==state || dirty || writeBlocked || saving) throw new Error('Unsaved plan');
      }
      const response = await fetch('/api/calendar', {
        method, cache:'no-store', signal:AbortSignal.timeout(12000),
        headers:{'content-type':'application/json','x-term-nee-account':accountState.owner},
        body:options ? JSON.stringify({...options,mode:activePlan,revision:accountState.revision}) : undefined
      });
      if (!response.ok) throw new Error('Calendar unavailable');
      return {...await response.json(),year:plan.year};
    }
  });

  function defaultPlan(mode) {
    if (mode === 'comsci') return planData.initial(mode);
    const today = bangkokDate.format(new Date());
    const year = Number(today.slice(0, 4)) + 543 - (today.slice(5, 7) < '08' ? 1 : 0);
    const plan = planData.initial(mode, year);
    const dates = semesterDates[year];
    if (dates) {
      const period = dates.findIndex(range => today <= range[1]);
      plan.term = period < 0 ? dates.length - 1 : period;
    }
    return plan;
  }

  function isComSci() {
    return activePlan === 'comsci';
  }

  function needsAcademicSetup() {
    return !isComSci() && !state.profile.faculty && !Object.keys(state.records).length;
  }

  function save() {
    accountState.plans[activePlan] = state;
    dirty = true;
    if (writeBlocked) return;
    syncStatus.textContent = 'กำลังบันทึก…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushAccount, 240);
  }

  async function flushAccount() {
    clearTimeout(saveTimer);
    if (saving) return saving;
    if (!dirty || writeBlocked) return;
    dirty = false;
    const payload = JSON.stringify({ revision: accountState.revision, activePlan, plans: accountState.plans, student: accountState.student });
    let saved = false;
    const task = (async () => {
      try {
        const result = await fetch('/api/account', { method: 'PUT', cache: 'no-store', headers: {
          'content-type': 'application/json', 'x-term-nee-account': accountState.owner,
        }, body: payload, signal: AbortSignal.timeout(12000) });
        if (result.status === 409 || result.status === 403 || result.status === 401) {
          writeBlocked = true;
          dirty = true;
          syncStatus.textContent = result.status === 409 ? 'แผนถูกแก้จากอีกแท็บ ดาวน์โหลดสำรองก่อนโหลดใหม่' : 'เซสชันเปลี่ยนแล้ว ดาวน์โหลดสำรองก่อนโหลดใหม่';
          notify(syncStatus.textContent);
          return;
        }
        if (!result.ok) throw new Error('save failed');
        accountState.revision = (await result.json()).revision;
        saved = true;
        syncStatus.textContent = dirty ? 'กำลังบันทึก…' : 'บันทึกแล้ว';
      } catch {
        dirty = true;
        syncStatus.textContent = 'บันทึกไม่สำเร็จ ลองอีกครั้งในเมนูโปรไฟล์ → สำรองข้อมูล';
      }
    })();
    saving = task;
    await task;
    saving = null;
    if (dirty && !writeBlocked && saved) await flushAccount();
  }

  async function loadAccount() {
    if (loadInProgress) return;
    loadInProgress = true;
    try {
      const response = await fetch('/api/account', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (response.status === 401) { location.replace('/'); return; }
      if (!response.ok) throw new Error('load failed');
      const body = await response.json();
      if (!/^[a-f0-9]{64}$/.test(body.owner) || !Number.isSafeInteger(body.revision) || body.revision < 0) throw new Error('invalid account');
      accountState = { owner: body.owner, revision: body.revision, ...planData.accountPlans(body, lookup) };
      activePlan = accountState.activePlan;
      state = accountState.plans[activePlan] || defaultPlan(activePlan);
      syncStatus.textContent = 'เชื่อมต่อบัญชีแล้ว';

      renderProfile();
      render();
      if (selectedPage === 'schedule') fillSchedule();
      if (needsAcademicSetup()) settingsDialog();
    } catch {
      main.innerHTML = '<p class="callout warn">โหลดแผนการเรียนไม่สำเร็จ</p><p><button class="button secondary" type="button" data-act="reload-account">ลองใหม่</button></p>';
      syncStatus.textContent = 'เชื่อมต่อบัญชีไม่สำเร็จ';
    } finally {
      loadInProgress = false;
    }
  }

  function notify(message) {
    clearTimeout(noticeTimer);
    notice.textContent = message;
    noticeTimer = setTimeout(() => { notice.textContent = ''; }, 5200);
  }

  function animate(node, keyframes, duration = 360, delay = 0) {
    if (!node?.animate || reduceMotion.matches) return null;
    return node.animate(keyframes, { duration, delay, fill: 'backwards', easing: 'cubic-bezier(.19,1,.3,1)' });
  }

  function highlightChange(node) {
    animate(node, [{ opacity: .36, transform: 'translateY(.45rem)' }, { opacity: 1, transform: 'none' }]);
  }

  function placeNavIndicator() {
    const active = nav.querySelector('[aria-current="page"]');
    if (!active) return;
    const bounds = nav.getBoundingClientRect();
    const target = active.getBoundingClientRect();
    navIndicator.style.width = `${target.width}px`;
    navIndicator.style.height = `${target.height}px`;
    navIndicator.style.transform = `translate(${target.left - bounds.left - nav.clientLeft}px, ${target.top - bounds.top - nav.clientTop}px)`;
    nav.dataset.indicator = 'on';
  }

  // Accumulate short scrolls and ignore overscroll at either edge.
  let headerScrollY = window.scrollY;
  function updateHeader() {
    const maxY = document.documentElement.scrollHeight - window.innerHeight;
    const y = Math.max(0, Math.min(window.scrollY, maxY));
    const delta = y - headerScrollY;
    if (y <= 8 || profileMenu.open || dialog.open || delta <= -5) {
      topbar.classList.remove('is-hidden');
    } else if (delta >= 10) {
      topbar.classList.add('is-hidden');
    } else {
      return;
    }
    headerScrollY = y;
  }
  topbar.addEventListener('focusin', () => topbar.classList.remove('is-hidden'));
  window.addEventListener('scroll', updateHeader, { passive: true });

  function reveal(node, distance, duration, delay) {
    animate(node, [{ opacity: 0, transform: `translateY(${distance}px)` }, { opacity: 1, transform: 'none' }], duration, delay);
  }

  function playPageMotion() {
    if (reduceMotion.matches) return;
    const title = main.querySelector('h1');
    animate(title, [{ opacity: .08, transform: 'translateY(25px)', clipPath: 'inset(0 0 72% 0)' },
      { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0 0)' }], 780);
    reveal(main.querySelector('.workspace-heading p, .hero .sub'), 15, 630, 105);
    const details = main.querySelectorAll(selectedPage === 'plan' ? '.course-row' :
      selectedPage === 'schedule' ? '.agenda-event, .day-meetings > li' :
      selectedPage === 'scores' ? '.result-number, .score-row' : '.grade-summary > div, .honor-target, .forecast-list > li');
    [...details].filter(node => node.getClientRects().length).slice(0, 9).forEach((node, index) => reveal(node, 13, 515, 225 + index * 53));
  }

  function watchScrollMotion() {
    scrollReveals?.disconnect();
    if (!('IntersectionObserver' in window) || reduceMotion.matches) return;
    scrollReveals = new IntersectionObserver((entries, watcher) => entries.forEach(entry => {
      if (!entry.isIntersecting || !entry.target.isConnected) return;
      watcher.unobserve(entry.target);
      reveal(entry.target, 28, 740, 0);
    }), { threshold: .15 });
    main.querySelectorAll('.planner-details > section, .exam-card, .score-assessments').forEach(node => {
      if (node.getBoundingClientRect().top > window.innerHeight) scrollReveals.observe(node);
    });
  }

  function rollValue(node, prior) {
    if (reduceMotion.matches) return;
    const value = node.textContent;
    if (!Number.isFinite(Number(value)) || !Number.isFinite(Number(prior))) {
      highlightChange(node);
      return;
    }
    const step = Number(value) >= Number(prior) ? 1 : -1;
    const old = document.createElement('span');
    old.className = 'motion-number-old';
    old.setAttribute('aria-hidden', 'true');
    old.textContent = prior;
    const current = document.createElement('span');
    current.className = 'motion-number-current';
    current.textContent = value;
    node.classList.add('motion-number');
    node.replaceChildren(current, old);
    animate(current, [{ opacity: 0, transform: `translateY(${step * 94}%)` }, { opacity: 1, transform: 'none' }], 610);
    const outgoing = animate(old, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-step * 72}%)` }], 490);
    if (outgoing) outgoing.onfinish = () => old.remove();
    else old.remove();
  }

  function rememberGpaValues() {
    return new Map(Array.from(main.querySelectorAll('[data-gpa-value]'), node => [node.dataset.gpaValue, node.querySelector('.motion-number-current')?.textContent ?? node.textContent]));
  }

  function animateGpaChanges(previous) {
    main.querySelectorAll('[data-gpa-value]').forEach(node => {
      const key = node.dataset.gpaValue;
      const value = node.querySelector('.motion-number-current')?.textContent ?? node.textContent;
      if (previous.has(key) && previous.get(key) !== value) rollValue(node, previous.get(key));
    });
  }

  function escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  function option(value, label, selected) {
    return `<option value="${escape(value)}"${String(value) === String(selected) ? ' selected' : ''}>${escape(label)}</option>`;
  }

  function termLabel(id, full = false) {
    const term = terms[id];
    const period = periodLabel(term);
    const label = `ปี ${term.year} · ${period}`;
    return full ? `${label} · ${state.year + term.year - 1}` : label;
  }

  function periodLabel(term) {
    if (state.profile?.system === 'T') return `เทอม ${term.id % 3 + 1}`;
    return term.name === 'Summer' ? 'ฤดูร้อน' : `เทอม ${term.name}`;
  }

  function termOptions(selected) {
    return Array.from({ length: state.profile?.years || 4 }, (_, index) => {
      const year = index + 1;
      return `<optgroup label="ปี ${year} · ${state.year + index}">${terms.filter(term => term.year === year).map(term => option(term.id, termLabel(term.id, true), selected)).join('')}</optgroup>`;
    }).join('');
  }

  function decimal(value, places = 2) {
    return value == null ? '—' : Number(value).toFixed(places);
  }

  function unit(value) {
    return numberFormat.format(value);
  }

  function quantity(value, singular, plural = singular + 's') {
    return `${unit(value)} ${value === 1 ? singular : plural}`;
  }

  function thresholdDisplay(value) {
    return decimal(Math.ceil((value - 1e-9) * 100) / 100);
  }

  function getCourses(includePaused = false) {
    const doc = window.StudyTools.evidence(activeCurriculum(),state.year);
    const paused = includePaused ? null : new Set(state.paused);
    return [...(isComSci() ? courses : []), ...state.additions].filter(course => !paused?.has(course.id)).map(course => {
      const row = { ...course, ...state.records[course.id] };
      if (row.code && (lookup.has(course.id) && !course.slot || !row.name || row.name === 'Course '+row.code)) {
        row.name = courseNames.get(row.code) || (isEnglishName(row.englishName) ? row.englishName : `Course ${row.code}`);
      }
      row.name = englishTitle(row);
      return window.StudyTools.annotate(row,doc);
    }).sort((a, b) => a.term - b.term);
  }

  function isEnglishName(name) {
    return /\p{Script=Latin}/u.test(name || '') && !/\p{Script=Thai}/u.test(name);
  }

  function catalogParams(query, term, kind = 'all') {
    return new URLSearchParams({ q: query, year: String(state.year + terms[term].year - 1), term: String(term % 3 + 1), kind, program: state.profile?.system || 'S' });
  }

  async function fetchCatalog(params) {
    return (await fetchCatalogPage(params)).matches;
  }

  async function fetchCatalogPage(params) {
    if (location.protocol === 'file:') throw new Error('offline');
    const response = await fetch(`/api/courses?${params}`, { signal: AbortSignal.timeout(9000) });
    if (response.status === 429) {
      const wait = Number(response.headers.get('retry-after'));
      throw new Error(`ค้นหาถี่เกินไป ลองใหม่ในอีก ${Number.isInteger(wait) && wait > 0 ? wait : 60} วินาที`, { cause: 'rate limit' });
    }
    if (!response.ok) throw new Error('catalog unavailable');
    const result = await response.json();
    if (!Array.isArray(result)) throw new Error('unexpected response');
    const next = response.headers.get('x-next-offset');
    return { matches: result, next };
  }

  function resolveSavedCourseNames() {
    if (location.protocol === 'file:' || selectedPage === 'scores') return;
    const current = state;
    if (selectedPage === 'schedule' || activeCurriculum()) return;
    const year = state.year;
    const jobs = Object.entries(state.records).flatMap(([id, row]) => {
      if (selectedPage !== 'gpa' && row.term !== state.term || !/^\d{7}$/.test(row.code) || !terms[row.term] || courseNames.has(row.code) || (isEnglishName(row.name) && row.name !== 'Course '+row.code) || isEnglishName(row.englishName) || state.paused.includes(id)) return [];
      const key = `${state.profile?.system || 'S'}-${state.year}-${row.term}-${row.code}`;
      return attemptedNames.has(key) ? [] : [{ id, row, key }];
    }).slice(0, 8);
    if (!jobs.length) return;
    jobs.forEach(job => attemptedNames.add(job.key));
    Promise.allSettled(jobs.map(async ({ id, row }) => {
      const entries = await fetchCatalog(catalogParams(row.code, row.term));
      const name = entries.find(entry => entry.code === row.code)?.englishName;
      if (!isEnglishName(name) || state !== current || state.year !== year || state.records[id] !== row) return false;
      row.englishName = name;
      return true;
    })).then(results => {
      if (!results.some(result => result.status === 'fulfilled' && result.value)) return;
      save();
      if (selectedPage === 'plan' || selectedPage === 'schedule') render();
    });
  }

  function recorded(course) {
    return Boolean(course.code) && course.status === 'completed' && Boolean(course.grade);
  }

  function expected(course) {
    return Boolean(course.code && course.expected);
  }

  function learningStatus(term, today = bangkokDate.format(new Date())) {
    const academicYear = state.year + terms[term].year - 1;
    const dates = isComSci() || state.profile.system === 'S' ? semesterDates[academicYear]?.[term % 3] : null;
    if (dates) {
      const [opens, closes] = dates;
      if (today < opens) return 'รอเรียน';
      if (today <= closes) return 'กำลังเรียน';
      return 'รอผลการเรียน';
    }
    const year = Number(today.slice(0, 4)) + 543;
    if (academicYear > year) return 'รอเรียน';
    if (academicYear < year - 1) return 'รอผลการเรียน';
    return 'ยังไม่ยืนยันวันเปิดเทอม';
  }

  function hero(title, description, action = '', eyebrow = planLabel()) {
    return `<section class="hero"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="sub">${description}</p></div>${action}</section>`;
  }

  function courseLink(url, text) {
    return `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  }

  function termPicker(id, selected = state.term) {
    return `<label class="term-picker" for="${id}"><span>ภาคการศึกษา</span><select id="${id}" data-term-picker>${termOptions(selected)}</select></label>`;
  }

  function currentResult(course) {
    return recorded(course) ? course.grade : '';
  }

  function resultTone(course) {
    if (recorded(course)) {
      if (math.isPassed(course.grade)) return 'pass';
      if (['F', 'U'].includes(course.grade)) return 'bad';
    }
    return '';
  }

  function gradeButton(course, forecast = false) {
    const value = forecast ? course.expected : currentResult(course);
    const label = value || (forecast ? 'ลองเกรด' : 'ใส่เกรด');
    const tone = forecast ? (value ? 'planned' : '') : resultTone(course);
    const purpose = forecast ? 'เกรดสมมติ' : 'เกรดจริง';
    return `<button type="button" class="grade-trigger ${tone}" data-act="grade-picker" data-id="${escape(course.id)}" data-grade-kind="${forecast ? 'forecast' : 'actual'}" aria-expanded="false" aria-label="${purpose} ${escape(course.name)} · ${escape(label)}"><span>${escape(label)}</span></button>`;
  }

  function pickerChoice(value, label, selected, action = 'choose-grade', disabled = false) {
    return `<button type="button" data-act="${action}" data-value="${escape(value)}" aria-pressed="${value === selected}"${disabled ? ' disabled' : ''}>${escape(label)}</button>`;
  }

  function positionGradePanel() {
    if (!gradeAnchor) return;
    const edge = 10;
    const gap = 6;
    const anchor = gradeAnchor.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewLeft = vv ? vv.offsetLeft : 0;
    const viewTop = vv ? vv.offsetTop : 0;
    const viewWidth = vv ? vv.width : document.documentElement.clientWidth;
    const viewHeight = vv ? vv.height : document.documentElement.clientHeight;
    gradePanel.style.maxWidth = `${viewWidth - edge * 2}px`;
    gradePanel.style.maxHeight = `${Math.min(352, viewHeight - edge * 2)}px`;
    const width = gradePanel.offsetWidth;
    const height = gradePanel.offsetHeight;
    const left = Math.max(viewLeft + edge, Math.min(anchor.right - width, viewLeft + viewWidth - width - edge));
    const below = anchor.bottom + gap;
    const above = anchor.top - height - gap;
    const top = below + height <= viewTop + viewHeight - edge || above < viewTop + edge ? below : above;
    gradePanel.style.left = `${left}px`;
    gradePanel.style.top = `${Math.max(viewTop + edge, Math.min(top, viewTop + viewHeight - height - edge))}px`;
  }

  let pickerSelect = null;
  let pickerInteracting = false;
  let pickerTimer;

  function closeGradePanel(returnFocus = false) {
    if (!gradeAnchor) return;
    const anchor = gradeAnchor;
    gradeAnchor = null;
    pickerSelect = null;
    pickerInteracting = false;
    clearTimeout(pickerTimer);
    gradePanel.remove();
    anchor.setAttribute('aria-expanded', 'false');
    anchor.removeAttribute('aria-controls');
    if (returnFocus) anchor.focus({ preventScroll: true });
  }

  function showGradePanel(anchor) {
    if (gradeAnchor === anchor) return closeGradePanel();
    closeGradePanel();
    const course = getCourse(anchor.dataset.id);
    if (!course?.code) return;
    const forecast = anchor.dataset.gradeKind === 'forecast';
    const selected = forecast ? course.expected || '' : currentResult(course);
    const common = Object.keys(math.gradePoints).map(grade => pickerChoice(grade, grade, selected)).join('');
    const alternatives = math.grades.filter(grade => !Object.hasOwn(math.gradePoints, grade));
    const other = alternatives.map(grade => pickerChoice(grade, grade, selected)).join('');
    const purpose = forecast ? 'เกรดสมมติ' : 'เกรดจริง';
    openPicker(anchor, `${purpose} ${course.name}`, `<div class="grade-panel-heading"><strong>${purpose}</strong><span lang="en">${escape(course.name)}</span></div>
      <div class="grade-grid">${common}</div>
      <details class="grade-other" ${alternatives.includes(selected) ? 'open' : ''}><summary>เกรดแบบอื่น</summary><div class="grade-grid">${other}</div></details>
      ${selected ? '<div class="grade-panel-section"><button type="button" class="grade-clear" data-act="choose-grade" data-value="">ล้างเกรด</button></div>' : ''}`, 'grades');
  }

  function openPicker(anchor, label, content, variant) {
    gradePanel.dataset.variant = variant;
    gradePanel.setAttribute('aria-label', label);
    gradePanel.innerHTML = content;
    gradeAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    anchor.setAttribute('aria-controls', gradePanel.id);
    (anchor.closest('label') || anchor).after(gradePanel);
    positionGradePanel();
    animate(gradePanel, [{ opacity: .12, boxShadow: '0 2px 5px #1e2b4b12' }, { opacity: 1, boxShadow: '0 .65rem 1.95rem #1e2b4b22' }], 220);
    if (!matchMedia('(pointer: coarse)').matches) {
      const first = gradePanel.querySelector('[aria-pressed="true"]:enabled') || gradePanel.querySelector('button:enabled');
      first?.focus({ preventScroll: true });
      if (first && first.offsetTop + first.offsetHeight > gradePanel.clientHeight) gradePanel.scrollTop = first.offsetTop - gradePanel.clientHeight / 2;
    }
  }

  function enhanceSelects(container) {
    container.querySelectorAll('select:not([hidden])').forEach(select => {
      const label = select.closest('label');
      const description = Array.from(label.childNodes).filter(node => node !== select).map(node => node.textContent).join('').trim();
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.id = `picker-trigger-${++pickerSequence}`;
      trigger.className = 'select-trigger';
      trigger.dataset.act = 'open-select';
      trigger.setAttribute('aria-expanded', 'false');
      trigger.disabled = select.disabled;
      label.htmlFor = trigger.id;
      label.append(trigger);
      label.after(select);
      select.hidden = true;
      selectTriggers.set(select, { trigger, description });
      triggerSelects.set(trigger, select);
      refreshSelectLabel(select);
    });
  }

  function refreshSelectLabel(select) {
    const { trigger, description } = selectTriggers.get(select);
    const value = select.selectedOptions[0]?.textContent || 'Select';
    trigger.textContent = value;
    trigger.setAttribute('aria-label', `${description} · ${value}`);
  }

  function showSelectPanel(anchor) {
    if (gradeAnchor === anchor) return closeGradePanel();
    closeGradePanel();
    const select = triggerSelects.get(anchor);
    if (!select) return;
    pickerSelect = select;
    const { description } = selectTriggers.get(select);
    const isTerm = select.matches('[data-term-picker], [name="term"]');
    const choices = children => Array.from(children).map(option => {
      const term = isTerm ? terms[Number(option.value)] : null;
      const label = term ? periodLabel(term) : option.textContent;
      return pickerChoice(option.value, label, select.value, 'choose-select', option.disabled);
    }).join('');
    const items = isTerm ? Array.from(select.querySelectorAll('optgroup')).map(group => `<div class="picker-term-group"><p>${escape(group.label)}</p><div>${choices(group.children)}</div></div>`).join('') :
      `<div class="picker-list">${choices(select.options)}</div>`;
    openPicker(anchor, description, `<strong class="picker-heading">${escape(description)}</strong>${items}`, isTerm ? 'term' : 'select');
  }

  function focusField(element) {
    (selectTriggers.get(element)?.trigger || element)?.focus({ preventScroll: true });
  }

  function courseIdentity(course, includeGroup = false, extra = '') {
    const facts = [course.code, includeGroup ? groups[course.group]?.short : '', quantity(course.credits, 'credit'), extra];
    return `<div class="course-identity"><strong${course.code ? ' lang="en"' : ''}>${escape(course.name)}</strong><small>${facts.filter(Boolean).map(escape).join(' · ')}</small></div>`;
  }

  function creditProgress(all) {
    return math.progress(all, isComSci() ? requirements : uncappedRequirements);
  }

  function creditGoal() {
    return isComSci() ? degreeCredits : state.profile.totalCredits || null;
  }

  function planLabel() {
    if (isComSci()) return `ComSci CU · เอกเดี่ยว–สหกิจศึกษา · ปีเข้า ${state.year}`;
    const unit = faculties[state.profile.faculty] || otherUnits[state.profile.faculty] || 'จุฬาลงกรณ์มหาวิทยาลัย';
    return [unit, state.profile.program, `ปีเข้า ${state.year}`].filter(Boolean).map(escape).join(' · ');
  }

  function pausedCourses() {
    const paused = new Set(state.paused);
    return getCourses(true).filter(course => paused.has(course.id) && course.code);
  }

  function pausedButton() {
    return state.paused.length ? `<button class="text-button" data-act="paused-courses" type="button">วิชาที่พักไว้ (${state.paused.length})</button>` : '';
  }

  function pauseCourse(id) {
    const course = getCourse(id);
    if (!course?.code || course.grade || state.paused.includes(id)) return;
    state.paused.push(id);
    if (selectedScore === id) selectedScore = 'practice';
    save();
    closeDialog();
    render();
    notify('พักวิชาแล้ว เปิดเมนูวิชาที่พักไว้เพื่อเพิ่มกลับหรือย้ายเทอม');
  }

  function pausedDialog() {
    const items = pausedCourses();
    openDialog('วิชาที่พักไว้', `<div class="stack">
      ${items.length ? '<p class="helper">เลือกภาคการศึกษาเดิมเพื่อเพิ่มกลับ หรือเลือกเทอมใหม่เพื่อย้ายวิชา</p>' : '<p class="helper">ยังไม่มีวิชาที่พักไว้</p>'}
      ${items.map(course => `<div class="row wrap paused-row"><div><strong lang="en">${escape(course.name)}</strong><p class="helper">${escape(course.code)} · ${termLabel(course.term,true)}</p></div>
      <button class="button small secondary" data-act="restore-options" data-id="${escape(course.id)}" type="button">เพิ่มกลับ / ย้ายเทอม</button></div>`).join('')}
    </div>`);
  }

  function restoreOptions(id) {
    const course = pausedCourses().find(item => item.id === id);
    if (!course) return;
    openDialog('เพิ่มวิชากลับเข้าแผน', `<form class="stack" data-form="restore-course" data-id="${escape(id)}">
      <p><strong lang="en">${escape(course.name)}</strong> · ${escape(course.code)}</p>
      <label>ภาคการศึกษา<select name="term">${termOptions(course.term)}</select></label>
      <div class="actions"><button class="button" type="submit">เพิ่มกลับเข้าแผน</button><button class="button secondary" data-act="paused-courses" type="button">ย้อนกลับ</button></div>
    </form>`, '[name="term"]');
  }

  function restoreCourse(form) {
    const course = pausedCourses().find(item => item.id === form.dataset.id);
    const term = Number(new FormData(form).get('term'));
    if (!course || !Number.isInteger(term) || term < 0 || term >= (state.profile?.years || 4) * 3) return;
    if (duplicateCourse(course.id, course.code, course.grade || '')) {
      notify('วิชานี้อยู่ในแผนแล้ว');
      return;
    }
    if (course.term !== term) {
      const { code, name, group, credits, expected = '', englishName } = course;
      state.records[course.id] = { code, name, group, credits, expected, englishName, term, grade: '', status: 'pending', section: '', sessions: [], exams: [], scheduleEdited: false };
    }
    state.paused = state.paused.filter(id => id !== course.id);
    scheduleAttempts.delete([activePlan, state.year, term].join(':'));
    closeDialog();
    selectTerm(term);
    notify('เพิ่มวิชากลับเข้าแผนแล้ว');
  }

  function electiveOptions(term) {
    const items = activeCurriculum()?.selections?.[term] || [];
    if (!items.length) return '';
    const labels = { required: 'วิชาบังคับที่ต้องเลือก', language: 'วิชาภาษา', major: 'วิชาเลือกสาขา', gened: 'GenEd', special: 'GenEd กลุ่มพิเศษ', free: 'วิชาเลือกเสรี' };
    return `<section class="term-electives stack"><div><h3>วิชาที่เลือกได้ตามผัง</h3><p class="helper">เลือกจากหมวดที่กำหนด แล้วเพิ่มวิชาที่เรียนจริง</p></div>
      <ul>${items.map(([group, credits, label]) => `<li class="row wrap"><span>${escape(label || labels[group])}${credits ? ` · ${unit(credits)} หน่วยกิต` : ''}</span><button type="button" class="text-button" data-act="catalog" data-value="${escape(group)}">เพิ่มวิชา</button></li>`).join('')}</ul></section>`;
  }

  function curriculumNotice() {
    const a = activeCurriculum();
    if (a) {
      const shared = a.sharedYear === terms[state.term].year ? ' • ' + escape(a.unplaced[0][1]) : '';
      if (paths.canSeed(a, state.year) && !shared) return '';
      return `<p class="helper">${paths.canSeed(a,state.year) ? 'แผนส่วนตัว' : 'แผนส่วนตัวยังไม่ได้เติมรายวิชาอัตโนมัติ'}${shared} · <a href="#roadmap">ดู${a.blocks.length ? 'รายวิชาในผังอ้างอิง' : 'โครงสร้างหลักสูตร'}</a></p>`;
    }
    const { program, tracks } = academicChoice(academicDraft());
    if (!program) return '';
    const available = tracks.filter(t => t.blocks.length).length;
    return `<div class="helper">แผนส่วนตัว · ${available ? 'มีผังให้เลือก '+available+' แผนสำหรับฉบับนี้ การเปิดผังจะแยกจากแผนส่วนตัวเดิม' : tracks.length ? 'มีข้อมูลโครงสร้าง ยังไม่มีผังรายภาค' : 'ยังไม่มีผังรายภาคที่ยืนยันสำหรับฉบับและปีเข้านี้'} <button type="button" class="text-button" data-act="settings">ตรวจฉบับและเลือกแผนย่อย</button></div>`;
  }

  function planPage(all, actual, progress) {
    const rows = all.filter(course => course.term === state.term);
    const validRows = rows.filter(course => course.code && !['W', 'V'].includes(course.grade));
    const termGpa = math.gradeTotals(rows.filter(recorded));
    const scheduleCredits = validRows.reduce((sum, course) => sum + course.credits, 0);
    const goal = creditGoal();
    const creditPercent = goal ? Math.min(100, Math.round(progress.accepted / goal * 1000) / 10) : null;
    const termStatus = learningStatus(state.term);
    const bars = Object.entries(groups).map(([key, group]) => {
      const passed = progress.categories[key];
      return `<div class="progress-item"><div class="row"><span>${group.name}</span><strong class="nowrap">${isComSci() ? `${unit(passed)} / ${group.credits}` : `${unit(passed)} credits`}</strong></div>${isComSci() ? `<progress aria-label="${group.name}" value="${Math.min(passed, group.credits)}" max="${group.credits}"></progress>` : ''}</div>`;
    }).join('');
    return `<header class="workspace-heading"><div><h1>แผนการเรียน</h1><p>${planLabel()}</p></div></header>
      <div class="planner-stage">
      <section class="overview" aria-label="สรุปผลการเรียน">
        <article class="overview-card overview-credits"><div><h2>${isComSci() ? 'หน่วยกิตครบตามหมวด' : 'หน่วยกิตที่ผ่าน'}</h2><p class="overview-value">${unit(progress.accepted)} <small>${goal ? `/ ${unit(goal)} ` : ''}${!goal && progress.accepted === 1 ? 'credit' : 'credits'}</small></p>
        ${goal ? `<p class="overview-note">${progress.accepted >= goal ? 'ถึงเป้าหน่วยกิตแล้ว' : `${quantity(goal - progress.accepted, 'credit')} remaining`}</p>` : '<button type="button" class="text-button overview-note" data-act="settings">ตั้งเป้าหน่วยกิต</button>'}</div>
        ${goal ? `<span class="credit-ring" style="--credit-percent: ${creditPercent}%" aria-label="${creditPercent}% of credit goal" role="img"><span>${creditPercent}%</span></span>` : ''}</article>
        <article class="overview-card"><h2>GPAX ปัจจุบัน</h2><p class="overview-value">${decimal(actual.average)}</p><a href="#grades" class="overview-note">ดูเกรดจริง</a></article>
        <article class="overview-card overview-term"><h2>GPA เทอมที่เลือก</h2><p class="overview-value">${decimal(termGpa.average)}</p><p class="overview-note">${termLabel(state.term, true)}</p></article>
      </section>
      <div class="stack planner-sheet"><section class="card"><div class="card-head list-heading"><div><h2>รายวิชาตามเทอม</h2><p class="helper">${quantity(validRows.length, 'course')} · ${quantity(scheduleCredits, 'credit')}</p></div><button class="button" data-act="catalog" type="button"><span class="add-icon" aria-hidden="true"></span>เพิ่มวิชา / วิชาเลือก</button></div>
      <div class="term-bar">${termPicker('plan-term')}<div class="actions">${pausedButton()}<a href="#roadmap" class="text-button">ผังรายเทอมทั้งหมด</a><button class="text-button" data-act="settings" type="button">คณะและหลักสูตร</button></div></div>
      ${tools.bar('sim','flow','finder')}
      ${curriculumNotice()}
      ${rows.length ? `<div class="course-list-heading" aria-hidden="true"><span>รายวิชา</span><span>สถานะ / เกรด</span><span></span></div><ul class="course-list" aria-label="รายวิชาตามเทอม">${rows.map(course => `<li class="course-row">
        ${courseIdentity(course, true)}
        ${course.code ? `<span class="plan-result ${resultTone(course)}">${escape(currentResult(course) || termStatus)}</span><button data-act="edit" data-id="${escape(course.id)}" class="text-button row-edit" type="button" aria-label="แก้ไข ${escape(course.name)}">แก้ไข</button>` :
          `<span class="helper slot-status">รอเลือกวิชา</span><button data-act="catalog" data-id="${escape(course.id)}" class="text-button row-edit" type="button" aria-label="เลือกวิชาสำหรับ ${escape(course.name)}">เลือกวิชา</button>`}
        </li>`).join('')}</ul>` : '<p class="empty">เทอมนี้ยังไม่มีวิชา</p>'}
      </section>
      <section class="card stack study-guide-card">
        <div><h2>เครื่องมือช่วยวางแผน</h2><p class="helper">กดเลือกเพื่อเปิดใช้งานได้ทันที</p></div>
        <div class="study-guide-list">
          <button type="button" class="study-guide-item" data-act="sim">
            <span class="study-guide-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 5h4l8 14h4m-4-4 4 4-4 4M4 19h4l3-5m2-4 3-5h4m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg></span>
            <span><strong>What If</strong><small>จำลองถอนวิชา (W) ได้ F หรือย้ายเทอม เพื่อดูผลต่อ GPAX และหน่วยกิตโดยไม่แก้แผนจริง</small></span>
          </button>
          <button type="button" class="study-guide-item" data-act="flow">
            <span class="study-guide-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 8v4M5 16v-4h14v4M9 2h6v6H9zM2 16h6v6H2zm14 0h6v6h-6z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg></span>
            <span><strong>Interactive Flowchart</strong><small>ดูผังวิชาที่ต้องเรียนก่อนและวิชาที่เรียนต่อได้จากรายวิชาในแผนของคุณ</small></span>
          </button>
          <button type="button" class="study-guide-item" data-act="finder">
            <span class="study-guide-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7 10h6m-3-3v6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg></span>
            <span><strong>GenEd Finder</strong><small>ค้นหาวิชาศึกษาทั่วไปตามกลุ่มและวันเวลา โดยตัดเซกชันที่ชนเวลาเรียนหรือสอบ</small></span>
          </button>
        </div>
      </section></div><aside class="stack planner-details"><section class="card stack"><div><h2>หน่วยกิตตามหมวด</h2><p class="helper">รวมจากวิชาที่ผ่านแล้ว</p></div>${bars}</section>
      <section class="card stack"><h2>เอกสารหลักสูตร</h2>${isComSci() ? `<p class="helper">เอกเดี่ยว แบบสหกิจศึกษา</p>${courseLink(flowchart, 'ดูผังรายเทอมจากภาควิชา')}${courseLink(source, 'ดูโครงสร้างและหมวดวิชา')}` :
        `${activeCurriculum() ? courseLink(escape(activeCurriculum().source), 'ดูผังจากคณะ') : ''}${courseLink(directory, 'ดูรายชื่อหลักสูตรจุฬาฯ')}`}</section></aside></div>`;
  }

  function roadmapPage(all, actual, progress) {
    const a = activeCurriculum();
    if (a) {
      return `<header class="workspace-heading roadmap-heading"><div><h1>ผังรายเทอมทั้งหลักสูตร</h1><p>${planLabel()}</p></div><a href="#plan" class="button secondary small">กลับไปหน้าแผนรายเทอม</a></header>${tools.bar('flow','sim')}${fullPath()}`;
    }
    const totalYears = state.profile?.years || 4;
    const grouped = new Map();
    for (const course of all) {
      if (!grouped.has(course.term)) grouped.set(course.term, []);
      grouped.get(course.term).push(course);
    }
    const populatedTerms = [...grouped.keys()].sort((x, y) => x - y);
    const yearsWithCourses = [...new Set(populatedTerms.map(t => terms[t]?.year).filter(Boolean))];
    const yearSections = yearsWithCourses.map(yearNum => {
      const yearTermIds = populatedTerms.filter(t => terms[t]?.year === yearNum);
      const yearCredits = yearTermIds.reduce((sum, tid) => sum + grouped.get(tid).filter(c => !['W', 'V'].includes(c.grade)).reduce((s, c) => s + (c.credits || 0), 0), 0);
      const cards = yearTermIds.map(termId => {
        const items = grouped.get(termId);
        const credits = items.filter(c => !['W', 'V'].includes(c.grade)).reduce((sum, c) => sum + (c.credits || 0), 0);
        const current = state.term === termId;
        const status = learningStatus(termId);
        return `<article class="path-block ${current ? 'path-current' : ''}">
          <header><h3>${periodLabel(terms[termId])}</h3><span>${unit(credits)} นก.</span></header>
          <ul>${items.map(c => `<li><span><small>${escape(c.code || 'วิชาเลือก')} · ${escape(groups[c.group]?.name || c.group)}</small>${escape(c.name)}</span><b>${unit(c.credits)}</b></li>`).join('')}</ul>
          <div class="path-block-foot"><span class="helper">${escape(status)}</span><button type="button" class="text-button" data-act="path-term" data-value="${termId}">${current ? 'เทอมที่เลือกอยู่' : 'เปิดเทอมนี้'} →</button></div>
        </article>`;
      }).join('');
      return `<section class="path-year-section" data-path-year="${yearNum}">
        <div class="path-year-head"><div class="path-year-title"><span class="path-year-badge">ปี ${yearNum}</span><h3>ชั้นปีที่ ${yearNum}</h3></div><span class="path-year-meta">${yearTermIds.length} ภาคการศึกษา · ${unit(yearCredits)} หน่วยกิต</span></div>
        <div class="path-year-grid">${cards}</div>
      </section>`;
    }).join('');
    const docs = isComSci()
      ? `${courseLink(flowchart, 'ดูผังรายเทอมจากภาควิชา')}${courseLink(source, 'ดูโครงสร้างและหมวดวิชา')}`
      : courseLink(directory, 'ดูรายชื่อหลักสูตรจุฬาฯ');
    return `<header class="workspace-heading roadmap-heading"><div><h1>ผังรายเทอมทั้งหลักสูตร</h1><p>${planLabel()}</p></div><a href="#plan" class="button secondary small">กลับไปหน้าแผนรายเทอม</a></header>
      <section class="card stack path">
        <header><h2>${isComSci() ? 'ผังรายเทอมหลักสูตรวิทยาการคอมพิวเตอร์' : 'ภาพรวมรายวิชาตลอดหลักสูตร'}</h2><strong>${unit(progress.accepted)}${creditGoal() ? ` / ${unit(creditGoal())}` : ''} หน่วยกิตที่ผ่าน</strong></header>
        ${curriculumNotice()}
        <p class="helper">กด "เปิดเทอมนี้" เพื่อเข้าไปจัดการรายวิชาหรือเกรดของเทอมนั้น</p>
        <div class="actions"><button class="text-button" type="button" data-act="settings">เปลี่ยนคณะ / หลักสูตร</button><div class="path-links">${docs}</div></div>
        ${yearsWithCourses.length ? `<div class="path-nav" aria-label="ไปยังชั้นปี">${yearsWithCourses.map(y => `<button type="button" data-act="path-year" data-value="${y}" class="text-button">ปี ${y}</button>`).join('')}</div><div class="path-years">${yearSections}</div>` : `<p class="empty">ยังไม่มีรายวิชาในแผนสำหรับ ${totalYears} ปี ลองเพิ่มวิชาหรือเลือกหลักสูตรที่มีผังตั้งต้น</p>`}
      </section>`;
  }

  function withDefaultSchedule(course) {
    if (!isComSci()) return course;
    const inOriginalTerm = lookup.get(course.id)?.term === course.term;
    const reference = state.year === templates.cohort && inOriginalTerm ? templates.terms[course.term]?.[course.code] : null;
    if (!reference || course.grade === 'W' || course.scheduleEdited === true || course.sessions?.length || (course.section && course.section !== reference.section)) return course;
    return {
      ...course,
      section: reference.section,
      sessions: reference.sessions,
      exams: course.exams?.length ? course.exams : reference.exams,
      hasDefaultSchedule: true,
    };
  }

  function agendaGrid(items, clashes) {
    const entries = items.flatMap((course, color) => (course.sessions || []).map((session, index) => ({ ...session, course, color: color % 8, index })));
    const startHour = Math.min(8, ...entries.map(entry => Math.floor(math.minute(entry.start) / 60)));
    const endHour = Math.max(18, ...entries.map(entry => Math.ceil(math.minute(entry.end) / 60)));
    const hours = endHour - startHour;
    const displayDays = entries.some(entry => entry.day >= 5) ? days : days.slice(0, 5);
    const position = time => (math.minute(time) - startHour * 60) / (hours * 60) * 100;
    const hourLabels = Array.from({ length: hours }, (_, index) => `<span>${String(startHour + index).padStart(2, '0')}:00</span>`).join('');
    const dayRows = displayDays.map((day, index) => {
      const { meetings, lanes } = math.placeMeetings(entries.filter(entry => entry.day === index));
      const cards = meetings.map(entry => {
        const start = position(entry.start);
        const width = position(entry.end) - start;
        const time = `${entry.start}–${entry.end}`;
        const section = entry.course.section ? `Sec ${entry.course.section}` : '';
        const location = entry.location || '';
        const subLabel = [section, location].filter(Boolean).join(' · ');
        const details = [day, time, entry.course.name, section, location].filter(Boolean).join(' · ');
        const minutes = math.minute(entry.end) - math.minute(entry.start);
        const compact = minutes < 60;
        const narrow = !compact && minutes < 90;
        const bottomLabel = minutes >= 90 ? subLabel : (minutes >= 60 ? location : '');
        return `<button type="button" class="agenda-event tone-${entry.color}${compact ? ' agenda-compact' : narrow ? ' agenda-narrow' : ''}${clashes.has(`${entry.course.id}-${entry.index}`) ? ' clash' : ''}" data-act="edit" data-id="${escape(entry.course.id)}" data-motion-meeting="${escape(entry.course.id)}-${entry.index}" data-motion-clash="${clashes.has(`${entry.course.id}-${entry.index}`)}" style="--start:${start}%;--span:${width}%;--lane:${entry.lane}" title="${escape(details)}" aria-label="${escape(details)}"><strong lang="en">${escape(compact ? entry.course.code : entry.course.name)}</strong><time>${escape(compact ? entry.start : time)}</time>${bottomLabel ? `<small>${escape(bottomLabel)}</small>` : ''}</button>`;
      }).join('');
      return `<div class="agenda-row"><h3 class="agenda-day">${day}</h3><div class="agenda-track" style="--lanes:${lanes}">${cards}</div></div>`;
    }).join('');
    const today = (new Date().getDay() + 6) % 7;
    const activeDay = scheduleDay ?? (entries.some(entry => entry.day === today) ? today : entries.length ? Math.min(...entries.map(entry => entry.day)) : Math.min(today, 4));
    const meetings = entries.filter(entry => entry.day === activeDay).sort((a, b) => a.start.localeCompare(b.start));
    // On the day list, leave space only when classes actually break for the full hour.
    const afternoon = meetings.findIndex(entry => math.minute(entry.start) >= 13 * 60);
    const noonGap = afternoon > 0 && meetings.slice(0, afternoon).every(entry => math.minute(entry.end) <= 12 * 60);
    const mobileCards = meetings.map((entry, index) => `<li${noonGap && index === afternoon ? ' class="after-noon-gap"' : ''}><button type="button" class="schedule-course tone-${entry.color}" data-act="edit" data-id="${escape(entry.course.id)}" data-motion-meeting="${escape(entry.course.id)}-${entry.index}" data-motion-clash="${clashes.has(`${entry.course.id}-${entry.index}`)}"><span class="meeting-time">${escape(entry.start)}<small>to ${escape(entry.end)}</small></span><span><strong lang="en">${escape(entry.course.name)}</strong><small>${[entry.course.section ? `Sec ${entry.course.section}` : '', entry.location].filter(Boolean).map(escape).join(' · ')}</small>${clashes.has(`${entry.course.id}-${entry.index}`) ? '<small class="bad">Time conflict</small>' : ''}</span></button></li>`);
    return `<div class="agenda-scroll" role="region" tabindex="0" aria-label="ตารางเรียนประจำสัปดาห์"><div class="agenda" style="--hours:${hours}"><div class="agenda-row agenda-header"><span class="agenda-day">วัน / เวลา</span><div class="agenda-hours">${hourLabels}</div></div>${dayRows}</div></div>
      <div class="agenda-mobile"><div class="day-picker" aria-label="วันเรียน">${(activeDay >= 5 ? days : displayDays).map((day, index) => `<button type="button" data-act="day" data-value="${index}" aria-label="${day}" aria-pressed="${index === activeDay}">${shortDays[index]}<small>${entries.filter(entry => entry.day === index).length}</small></button>`).join('')}</div>
      <div class="row day-header"><h3>${days[activeDay]}</h3><span class="helper">${quantity(meetings.length, 'class', 'classes')}</span></div>
      ${meetings.length ? `<ul class="day-meetings">${mobileCards.join('')}</ul>` : '<p class="empty day-empty">วันนี้ไม่มีคาบเรียน</p>'}</div>`;
  }

  function conflictNotice(conflicts) {
    if (!conflicts.length) return '';
    return `<div class="callout bad"><strong>${quantity(conflicts.length, 'time conflict')}</strong><ul>${conflicts.map(([first, second]) => `<li>${first.date ? `Exam ${escape(first.date)}` : `Class on ${days[first.day]}`} · ${escape(first.name)} ${escape(first.start)}–${escape(first.end)} and ${escape(second.name)} ${escape(second.start)}–${escape(second.end)}</li>`).join('')}</ul></div>`;
  }

  function examTable(exams, title) {
    if (!exams.length) return '';
    return `<section class="card stack exam-card"><div class="row"><h3>${title}</h3><span class="helper">${quantity(exams.length, 'exam')}</span></div>
      <div class="table-wrap"><table><thead><tr><th scope="col">Date / Time</th><th scope="col">Course</th><th scope="col" class="exam-countdown"></th></tr></thead><tbody>${exams.map(exam => {
        const date = new Date(`${exam.date}T00:00:00Z`);
        const isEn = document.documentElement.lang === 'en';
        const dateLabel = Number.isFinite(date.getTime()) ? (isEn ? examDateEn : examDateTh).format(date) : exam.date;
        return `<tr><td><time datetime="${escape(exam.date)}" data-exam-date class="nowrap">${escape(dateLabel)}</time><small class="helper nowrap">${escape(exam.start)}–${escape(exam.end)}</small></td><td><button type="button" class="text-button" data-act="edit" data-id="${escape(exam.course.id)}" lang="en">${escape(exam.course.name)}</button></td><td class="exam-countdown">${tools.countdown(exam)}</td></tr>`;
      }).join('')}</tbody></table></div></section>`;
  }

  function schedulePage(all) {
    const items = all.filter(course => course.term === state.term && course.code && course.grade !== 'W').map(withDefaultSchedule);
    const classConflicts = math.findConflicts(items, 'sessions', 'day');
    const examConflicts = math.findConflicts(items, 'exams', 'date');
    const clashes = new Set(classConflicts.flat().map(slot => `${slot.id}-${slot.index}`));
    const exams = items.flatMap(course => (course.exams || []).map(exam => ({ ...exam, course }))).sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
    const scheduled = items.filter(course => course.sessions?.length).length;
    const hasDefaults = items.some(course => course.hasDefaultSchedule);
    return `${hero('ตารางเรียนและตารางสอบ', termLabel(state.term, true), '<button class="button" data-act="catalog" type="button"><span class="add-icon" aria-hidden="true"></span>เพิ่มวิชา</button>')}
      <section class="card stack schedule-card"><div class="row wrap timetable-heading"><div><h2>ตารางประจำสัปดาห์</h2><p class="helper">มีเวลาเรียน ${scheduled} จาก ${items.length} วิชา</p></div>${termPicker('schedule-term')}</div>
      ${items.length ? '<div class="row wrap"><p class="helper">'+(scheduleLookup?.plan === state && scheduleLookup.term === state.term ? 'กำลังค้นเวลาเรียนและเวลาสอบ…' : scheduled || hasDefaults ? 'กดคาบเรียนเพื่อเปลี่ยนเซกชันหรือเวลา' : 'ค้นเวลาและเซกชันของวิชาในเทอมนี้จาก CU Get Reg')+'</p><button class="button small secondary" type="button" data-act="fill-schedule" '+(scheduleLookup ? 'disabled' : '')+'>ค้นเวลาเรียนและเวลาสอบ</button></div>' : '<div class="actions"><button class="text-button" data-act="catalog" type="button">ค้นหาและเพิ่มวิชา</button></div>'}
      <div class="row wrap" style="gap:.45rem">${tools.bar('finder','calendar')}<button class="button small secondary" type="button" data-act="save-schedule-image">บันทึกรูปตาราง</button></div>
      ${conflictNotice(classConflicts)}${agendaGrid(items, clashes)}
      ${pausedButton()}
      </section>
      <section class="card stack schedule-course-card"><h2>รายวิชาในตาราง</h2>${items.length ? `<div class="schedule-course-list">${items.map((course, index) => `<button class="schedule-course tone-${index % 8}" data-act="edit" data-id="${escape(course.id)}" type="button"><span class="schedule-dot" aria-hidden="true"></span><span><strong lang="en">${escape(course.name)}</strong><small>${escape(course.code)}${course.section ? ` · Sec ${escape(course.section)}` : ''} · ${unit(course.credits)} credits${!course.sessions?.length ? ' · ยังไม่ประกาศเวลา หรือยังไม่ได้เลือกเซกชัน' : ''}</small></span></button>`).join('')}</div>` : `<p class="helper">${curriculumMessage(activeCurriculum(), state.term)}</p>`}</section>
      <section class="stack schedule-exams"><h2>ตารางสอบ</h2>${conflictNotice(examConflicts)}
      ${exams.length ? `<div class="exam-tables">${Object.entries(examKinds).map(([kind, title]) => examTable(exams.filter(exam => exam.kind === kind), title)).join('')}${examTable(exams.filter(exam => !Object.hasOwn(examKinds, exam.kind)), 'สอบที่ยังไม่ระบุประเภท')}</div>` : '<p class="card empty">เทอมนี้ยังไม่มีเวลาสอบ</p>'}</section>`;
  }

  function honorMessage(all, actual) {
    if (all.some(course => recorded(course) && ['F', 'U'].includes(course.grade))) return '<p class="callout warn">ประวัติที่กรอกมีเกรด F หรือ U ควรตรวจเงื่อนไขเกียรตินิยมกับทะเบียนคณะ</p>';
    if (state.finishTime === 'over') return '<p class="callout warn">แผนนี้เกินระยะเวลาปกติของหลักสูตร ควรตรวจเกณฑ์การนับเวลากับทะเบียนคณะ</p>';
    if (!actual.credits) return '<p class="callout">กรอกเกรดจริงเพื่อใช้ GPAX ปัจจุบันเป็นฐานคำนวณ</p>';
    return '';
  }

  function termGradeRows(coursesWithResults) {
    const rows = terms.map(term => ({ id: term.id, result: math.gradeTotals(coursesWithResults.filter(course => course.term === term.id)) })).filter(row => row.result.credits);
    return rows.length ? `<dl class="term-grade-history">${rows.map(row => `<div><dt>${termLabel(row.id, true)}</dt><dd>${decimal(row.result.average)}</dd></div>`).join('')}</dl>` : '<p class="helper">ยังไม่ได้กรอกเกรดจริง</p>';
  }

  function gradesPage(all, actual) {
    const actualCourses = all.filter(recorded);
    const rows = all.filter(course => course.term === state.term && course.code);
    const entered = rows.filter(recorded);
    const termGpa = math.gradeTotals(entered);
    const termStatus = learningStatus(state.term);
    return `<header class="workspace-heading"><div><h1>เกรดจริง</h1><p>บันทึกเกรดจริงและดู GPA แยกตามเทอม</p></div></header>
      <div class="grade-workspace">
        <section class="card stack grade-course-panel"><div class="row wrap grade-course-heading"><div><h2>ผลการเรียนรายวิชา</h2><p class="helper">บันทึกแล้ว ${entered.length} จาก ${rows.length} วิชา</p></div>${termPicker('grades-term')}</div>
        ${rows.length ? `<ul class="forecast-list">${rows.map(course => `<li class="row">${courseIdentity(course, true, recorded(course) ? 'มีผลการเรียนแล้ว' : termStatus)}${gradeButton(course)}</li>`).join('')}</ul>` : '<p class="empty">เทอมนี้ยังไม่มีวิชา <a href="#plan">เพิ่มวิชาในหน้าแผนการเรียน</a></p>'}</section>
        <aside class="stack">
          <section class="grade-summary" aria-label="สรุปเกรดจริง"><div><span>GPAX ปัจจุบัน</span><strong>${decimal(actual.average)}</strong><small>${unit(actual.credits)} หน่วยกิตที่คิดเกรด</small></div><div><span>GPA เทอมนี้</span><strong>${decimal(termGpa.average)}</strong><small>${unit(termGpa.credits)} หน่วยกิตที่คิดเกรด</small></div></section>
          <section class="card stack"><h2>GPA รายเทอม</h2>${termGradeRows(actualCourses)}</section>
        </aside>
      </div>`;
  }

  function projectedCourses(all) {
    return all.filter(course => recorded(course) || expected(course)).map(course => expected(course) ? { ...course, grade: course.expected } : course);
  }

  function gpaPage(all, actual) {
    const planned = all.filter(expected);
    const effective = projectedCourses(all);
    const estimate = math.gradeTotals(effective);
    const goal = creditGoal();
    const remaining = goal ? Math.max(0, goal - creditProgress(effective).accepted) : '';
    const future = state.futureCredits === '' ? remaining : Number(state.futureCredits);
    const candidates = all.filter(course => course.term === state.term && course.code);
    const otherForecasts = planned.filter(course => course.term !== state.term).length;
    return `<header class="workspace-heading"><div><h1>ลองเกรด</h1><p>ลองเปลี่ยนเกรดเพื่อดู GPAX ที่คาดการณ์และคำนวณเป้าเกียรตินิยม</p></div></header>
      <div class="grade-workspace forecast-workspace">
        <section class="grade-summary" aria-label="เปรียบเทียบ GPAX"><div><span>GPAX ปัจจุบัน</span><strong>${decimal(actual.average)}</strong><small>${unit(actual.credits)} หน่วยกิตที่คิดเกรด</small></div><div><span>GPAX หลังลองเกรด</span><strong data-gpa-value="projected">${decimal(estimate.average)}</strong><small>ใช้เกรดสมมติ ${planned.length} วิชา</small></div></section>
        <section class="card stack honors-panel">
          <div><h2>เป้าหมายเกียรตินิยม</h2><p class="helper" id="honor-credit-note"></p></div>
          <div id="honors-results"></div>
          ${honorMessage(all, actual)}
          <details id="honor-settings" class="honor-settings" ${future === '' ? 'open' : ''}><summary>ตั้งค่าการคำนวณ</summary>
            <div class="fields"><label>หน่วยกิตที่จะคิดเกรดเพิ่ม<input id="future-credits" type="number" min="0" max="400" step="0.5" value="${escape(future)}"></label><label>ระยะเวลาเรียนตามแผน<select id="finish-time">${option('unknown', 'ยังไม่ระบุ', state.finishTime)}${option('within', `ภายใน ${state.profile?.years || 4} ปี`, state.finishTime)}${option('over', `เกิน ${state.profile?.years || 4} ปี`, state.finishTime)}</select></label></div>
            <p class="helper">${goal ? 'ค่าเริ่มต้นใช้หน่วยกิตที่ยังเหลือหลังรวมเกรดสมมติ' : 'กรอกหน่วยกิตที่จะนำมาคิดเกรดเพิ่ม หรือตั้งเป้าหน่วยกิตในหน้าแผนการเรียน'}</p>
            ${state.futureCredits === '' ? '' : '<button class="text-button" data-act="auto-credits" type="button">ใช้ค่าจากแผน</button>'}
          </details>
          <details class="honor-settings honor-rules"><summary>เงื่อนไขเกียรตินิยม</summary><p class="helper">เกียรตินิยมขึ้นกับหน่วยกิตที่เรียนครบ ระยะเวลาศึกษา ประวัติ F/U และข้อบังคับของรุ่นที่เข้าเรียน</p>
          ${courseLink('https://www.reg.chula.ac.th/th/information/regulations/', 'ดูข้อบังคับจากสำนักงานการทะเบียน')}</details>
        </section>
        <section class="card stack grade-course-panel"><div class="row wrap grade-course-heading"><div><h2>เกรดสมมติรายวิชา</h2>${otherForecasts ? `<p class="helper">รวมเกรดสมมติจากเทอมอื่น ${otherForecasts} วิชา</p>` : ''}</div>${termPicker('forecast-term')}</div>
        ${candidates.length ? `<ul class="forecast-list">${candidates.map(course => `<li class="row">${courseIdentity(course, false, recorded(course) ? `Actual grade ${course.grade}` : '')}${gradeButton(course, true)}</li>`).join('')}</ul>` : '<p class="empty">เทอมนี้ยังไม่มีวิชา <a href="#plan">เพิ่มวิชาในหน้าแผนการเรียน</a></p>'}</section>
      </div>`;
  }

  function honorResults(projected, future) {
    return [[3.6, 1, 'เกียรตินิยมอันดับ 1'], [3.25, 2, 'เกียรตินิยมอันดับ 2']].map(([target, rank, title]) => {
      const estimate = math.forecast(projected, { credits: 0, points: 0 }, future, target);
      const impossible = estimate.maximum !== null && estimate.maximum < target - 1e-9;
      const value = future === 0 ? (impossible ? 'ต่ำกว่าเป้า' : estimate.projected === null ? '—' : 'ถึงเป้า GPAX') : impossible ? 'เกิน 4.00' : thresholdDisplay(estimate.needed);
      return `<div class="honor-target ${impossible ? 'warn' : ''}"><div><strong>${title}</strong><p class="helper">เป้า GPAX ${decimal(target)}</p></div><div><strong data-gpa-value="honor-${rank}">${value}</strong><p class="helper">${future ? 'GPA เฉลี่ยที่ต้องทำ' : 'จากเกรดที่กรอก'}</p></div></div>`;
    }).join('');
  }

  function scoresPage(all) {
    const entry = state.scores[selectedScore] || { target: '80', rows: defaultScores };
    const courseOptions = all.filter(course => course.code).map(course => option(course.id, `${course.code} ${course.name} · ${termLabel(course.term)}`, selectedScore)).join('');
    return `${hero('คิดคะแนนรายวิชา', 'ดูว่าต้องได้คะแนนอีกเท่าไรจากงานและการสอบที่เหลือ')}
      <div class="layout score-layout">
      <section class="card stack score-settings"><h2>ตั้งค่ารายวิชา</h2><div class="fields"><label>รายวิชา<select id="score-course">${option('practice', 'ทดลองคำนวณ', selectedScore)}${courseOptions}</select></label><label>คะแนนเป้าหมายจาก 100<input id="score-target" type="number" min="0" max="100" step="0.01" value="${escape(entry.target)}"></label></div></section>
      <section class="card stack score-assessments"><div class="row wrap"><div><h2>รายการคะแนน</h2><p class="helper">เว้นช่องคะแนนที่ยังไม่ประกาศได้</p></div><button class="button small secondary" data-act="add-score" type="button"><span class="add-icon" aria-hidden="true"></span>เพิ่มรายการ</button></div>
      ${entry.rows.length ? `<div class="score-row score-row-heading" aria-hidden="true"><span>รายการ</span><span>น้ำหนัก %</span><span>คะแนนเต็ม</span><span>ได้จริง</span><span></span></div>
      <ul class="score-rows">${entry.rows.map((row, index) => `<li class="score-row"><label><span>รายการ</span><input data-score-row="${index}" name="name" aria-label="รายการคะแนน ${index + 1}" value="${escape(row.name)}" maxlength="65" placeholder="e.g. Project"></label><label><span>น้ำหนัก %</span><input type="number" min="0" max="100" step="0.01" aria-label="น้ำหนักรายการ ${index + 1}" data-score-row="${index}" name="weight" value="${escape(row.weight)}"></label><label><span>คะแนนเต็ม</span><input type="number" min="0.01" step="0.01" aria-label="คะแนนเต็มรายการ ${index + 1}" data-score-row="${index}" name="max" value="${escape(row.max)}"></label><label><span>ได้จริง</span><input type="number" min="0" step="0.01" aria-label="คะแนนที่ได้รายการ ${index + 1}" data-score-row="${index}" name="score" value="${escape(row.score)}" placeholder="—"></label><button type="button" class="text-button score-remove" data-act="remove-score" data-value="${index}" aria-label="ลบรายการ ${index + 1}">ลบ</button></li>`).join('')}</ul>` : '<p class="empty">ยังไม่มีรายการคะแนน</p>'}</section>
      <aside class="card stack score-result" id="score-results" aria-live="polite"></aside></div>`;
  }

  function updateScoreResult() {
    const container = document.querySelector('#score-results');
    if (!container) return;
    const previous = container.querySelector('.result-number')?.textContent;
    const entry = state.scores[selectedScore] || { target: '80', rows: defaultScores };
    const target = Number(entry.target);
    const result = math.scoreTotals(entry.rows, target);
    if (!result.valid || !entry.target || target < 0 || target > 100 || Math.abs(result.totalWeight - 100) > 1e-9) {
      container.innerHTML = `<h2>คะแนนที่ต้องทำเพิ่ม</h2><div class="row"><span>น้ำหนักรวม</span><strong>${unit(result.totalWeight)}%</strong></div><p class="callout warn">${Math.abs(result.totalWeight - 100) > 1e-9 ? 'น้ำหนักทุกรายการต้องรวมเป็น 100%' : 'ตรวจคะแนนเต็ม คะแนนที่ได้ และคะแนนเป้าหมาย'}</p>`;
      return;
    }
    const pending = entry.rows.filter(row => row.score === '' && Number(row.weight) > 0);
    const single = pending.length === 1 ? pending[0] : null;
    const next = single ? result.needed / Number(single.weight) * Number(single.max) : null;
    const details = !result.possible ? 'คะแนนสูงสุดจากรายการที่เหลือยังไม่ถึงเป้าหมาย' : result.needed === 0 ? 'คะแนนถึงเป้าหมายแล้ว' : single ? `ต้องได้ ${thresholdDisplay(next)} จาก ${unit(Number(single.max))} คะแนนใน ${escape(single.name || 'รายการที่เหลือ')}` : `ต้องได้คะแนนเฉลี่ยถ่วงน้ำหนักอย่างน้อย ${thresholdDisplay(result.needed / result.remaining * 100)}% ของงานและการสอบที่เหลือ`;
    container.innerHTML = `<h2>คะแนนที่ต้องทำเพิ่ม</h2><div class="result-number">${thresholdDisplay(result.needed)} <span class="helper">คะแนนจาก 100</span></div><div class="row"><span>คะแนนสะสม</span><strong>${decimal(result.earned)} / ${unit(target)}</strong></div><progress aria-label="คะแนนสะสมเทียบกับเป้าหมาย" value="${Math.min(result.earned, target)}" max="${target || 100}"></progress><div class="row"><span>คะแนนที่ยังเก็บได้</span><strong>${decimal(result.remaining)}</strong></div><p class="callout ${result.possible ? '' : 'warn'}">${details}</p>`;
    const resultNumber = container.querySelector('.result-number');
    if (previous && previous !== resultNumber.textContent) highlightChange(resultNumber);
  }

  function render(focus = false) {
    if (!state) return;
    closeGradePanel();
    const honorSettingsOpen = !focus && document.querySelector('#honor-settings')?.open;
    const previousGpa = rememberGpaValues();
    const nextPage = pageNames.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'plan';
    const newPage = selectedPage !== nextPage;
    selectedPage = nextPage;
    main.dataset.page = selectedPage;
    const all = getCourses();
    const actual = math.gradeTotals(all.filter(recorded));
    const progress = creditProgress(all.filter(recorded));
    const pages = { plan: planPage, roadmap: roadmapPage, schedule: schedulePage, grades: gradesPage, gpa: gpaPage, scores: scoresPage };
    main.innerHTML = needsAcademicSetup() ? '<section class="card stack academic-welcome"><div><h1>เริ่มวางแผนการเรียน</h1><p class="helper">เลือกคณะ หลักสูตร และปีเข้าเพื่อเปิดแผนของคุณ</p></div><div class="actions"><button class="button" type="button" data-act="settings">เลือกคณะและหลักสูตร</button></div></section>' : pages[selectedPage](all, actual, progress);
    enhanceSelects(main);
    tools.tick();
    nav.querySelectorAll('a').forEach(link => {
      if (link.hash === `#${selectedPage}`) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
    placeNavIndicator();
    if (selectedPage === 'scores') updateScoreResult();
    if (selectedPage === 'gpa') {
      const honorSettings = document.querySelector('#honor-settings');
      if (honorSettingsOpen && honorSettings) honorSettings.open = true;
      updateHonorResult(false);
      animateGpaChanges(previousGpa);
    }
    if (focus) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
    if (newPage) playPageMotion();
    watchScrollMotion();
    resolveSavedCourseNames();
  }

  function updateHonorResult(animateChanges = true) {
    const input = document.querySelector('#future-credits');
    if (!input) return;
    const result = document.querySelector('#honors-results');
    const note = document.querySelector('#honor-credit-note');
    const previous = animateChanges ? rememberGpaValues() : null;
    if (!input.value || !input.validity.valid) {
      result.innerHTML = '<p class="helper">กรอกหน่วยกิตที่จะนำมาคิดเกรดเพิ่มเพื่อดู GPA ที่ต้องทำ</p>';
      note.textContent = '';
      return;
    }
    const credits = Number(input.value);
    note.textContent = credits ? `คำนวณจากอีก ${unit(credits)} หน่วยกิตที่จะคิดเกรด` : 'คำนวณจากเกรดจริงและเกรดสมมติที่กรอก';
    const all = getCourses();
    result.innerHTML = honorResults(math.gradeTotals(projectedCourses(all)), credits);
    if (previous) animateGpaChanges(previous);
  }

  function closeDialog() {
    sectionDraft = null;
    closeGradePanel();
    dialog.close();
  }

  function openDialog(title, content, initialFocus) {
    closeGradePanel();
    dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title" tabindex="-1">${title}</h2><button class="dialog-close" data-act="close" type="button" aria-label="ปิด"><span aria-hidden="true">×</span></button></div>${content}`;
    enhanceSelects(dialog);
    if (!dialog.open) {
      dialog.showModal();
      animate(dialog, [{ opacity: 0 }, { opacity: 1 }], 220);
    }
    dialog.scrollTop = 0;
    focusField(dialog.querySelector(initialFocus || '#dialog-title'));
  }

  function academicDraft(plan = state) {
    const term = terms[plan.term];
    const profile = plan.profile;
    const cs = plan.planMode === 'comsci' && programs.find(item => item.code === '23011' && item.faculty === 'science' && item.system === 'S');
    const programKey = cs ? cs.key : profile?.programKey || (profile?.program ? 'manual' : '');
    const field = programs.find(program => program.key === programKey)?.name || (programKey === 'manual' ? 'manual' : '');
    return { ...profile, faculty: cs ? 'science' : profile?.faculty, programKey, field,
      revision: cs ? cs.revisions.find(item => item.year === 2566)?.id : profile?.revision,
      year: plan.year, yearOfStudy: term.year, period: plan.term % 3, track: paths.forPlan(plan)?.id || 'standard' };
  }

  function academicChoice(draft) {
    const options = programs.filter(item => item.faculty === draft.faculty && item.name === draft.field);
    const program = options.find(item => item.key === draft.programKey) || (options.length === 1 ? options[0] : undefined);
    const year = Number(draft.year);
    const eligible = program?.revisions.filter(r=>paths.choice(program,r,year).applicable) || [];
    const revision = program?.revisions.find(r=>r.id===draft.revision) ||
      eligible.find(r=>r.year===eligible[0].year && paths.choice(program,r,year).options.length) || eligible[0] || program?.revisions[0];
    const {applicable,options:tracks}=paths.choice(program,revision,year);
    const studyPlan = tracks.find(a=>a.id===draft.track) || (tracks.length===1 && draft.track!=='standard' ? tracks[0] : null);
    return {program,revision,applicable,tracks,studyPlan};
  }

  function activeCurriculum() { return paths.forPlan(state); }

  function planSummary(a) {
    if (!a) return '';
    const sources = [...new Set([a.source,a.source2,a.intakeSource,...(a.intakeSources||[])].filter(Boolean))];
    return `<p class="helper">${escape(paths.timing(a))} · ${escape(a.pages || 'ผังจากคณะ')}</p>
      ${a.partial || a.discrepancies?.length ? '<strong class="path-alert">ข้อมูลยังไม่ครบหรือเอกสารขัดกัน • ใช้อ้างอิงเท่านั้น</strong>' : ''}
      <p class="helper">${escape(a.note)} ${escape(a.discrepancies?.join(' • '))}</p>
      <div class="path-links">${sources.filter(s=>/^https?:\/\//.test(s)).map((s,i)=>courseLink(escape(s),i?'เอกสารประกอบ '+i:'แหล่งที่มาหลัก')).join(' ')}</div>`;
  }

  function fullPath() {
    const a=activeCurriculum();
    if (!a) return `<section class="card stack path"><h2>แผนตลอดหลักสูตร</h2><p>ยังไม่มีผังที่ยืนยันสำหรับแผนนี้ รายวิชาด้านล่างเป็นข้อมูลส่วนตัว</p><button class="text-button" data-act="settings">ตรวจรุ่นและแผนย่อย</button></section>`;
    const list=items=>`<ul>${items.map(([code,name,credits,kind,max])=>`<li><span><small>${escape(code || 'ไม่ระบุรหัสตายตัว')} · ${escape(paths.labels[kind])}</small>${code ? `<button type="button" class="flow-link" lang="en" data-act="flow-code" data-value="${escape(code)}">${escape(englishTitle({code,name}))}</button>` : escape(englishTitle({code,name}))}</span><b>${credits}${max!=null?'–'+escape(max):''}</b></li>`).join('')}</ul>`;
    const card=({year,period,term,items,activity})=>{
      const annual=term===null;
      const current=annual ? terms[state.term].year===year : state.term===term;
      const label=annual?'ตลอดปี':periodLabel(terms[term]);
      const low=items.reduce((s,r)=>s+r[2],0),high=items.reduce((s,r)=>s+(r[4]??r[2]),0);
      return `<article class="path-block ${current?'path-current':''}"><header><h3>${label}</h3><span>${activity?'กิจกรรม':low+(low===high?'':'–'+high)+' นก.'}</span></header>${activity?'<p>'+escape(activity)+'</p>':list(items)}
        ${annual?'<p class="helper">เอกสารระบุรายปี นับครั้งเดียว</p>':`<div class="path-block-foot"><span class="helper">ปี ${year} · ${label}</span><button type="button" class="text-button" data-act="path-term" data-value="${term}">${current?'ดูเทอมที่เลือก':'เปิดเทอมนี้'} →</button></div>`}</article>`;
    };
    const yearNumbers=[...new Set(a.blocks.map(b=>b.year))];
    const yearSections=yearNumbers.map(y=>{
      const yBlocks=a.blocks.filter(b=>b.year===y);
      const shared=a.sharedYear===y ? a.sharedCredits : 0;
      const yLow=yBlocks.reduce((s,b)=>s+b.items.reduce((x,r)=>x+r[2],0),shared);
      const yHigh=yBlocks.reduce((s,b)=>s+b.items.reduce((x,r)=>x+(r[4]??r[2]),0),shared);
      return `<section class="path-year-section" data-path-year="${y}">
        <div class="path-year-head"><div class="path-year-title"><span class="path-year-badge">ปี ${y}</span><h3>ชั้นปีที่ ${y}</h3></div><span class="path-year-meta">${yBlocks.length} ภาคการศึกษา · ${yLow}${yLow===yHigh?'':'–'+yHigh} หน่วยกิต</span></div>
        <div class="path-year-grid">${yBlocks.map(card).join('')}</div>
        ${shared ? '<p class="helper">รวมในยอดชั้นปีครั้งเดียว · '+escape(englishTitle({code:a.unplaced[0][0],name:a.unplaced[0][1]}))+'</p>' : ''}
      </section>`;
    }).join('');
    return `<section class="card stack path"><header><h2>แผนตลอดหลักสูตร · ${a.revision}</h2><strong>${escape(a.track)}</strong></header>
      ${planSummary(a)}
      <div class="actions"><button class="text-button" type="button" data-act="settings">เปลี่ยนหลักสูตร / แผนย่อย</button><button type="button" class="text-button" data-act="path-term" data-value="${state.term}">ไปแผนส่วนตัว · ${termLabel(state.term)}</button></div>
      ${!paths.canSeed(a,state.year) ? '<p class="path-alert">แสดงเพื่ออ้างอิง ยังไม่เติมวิชาให้แผนส่วนตัว</p>' : ''}
      <p class="helper">ผังอ้างอิงจากเอกสาร แยกตามชั้นปีชัดเจน ช่องวิชาเลือกยังไม่รวมในเกรดและหน่วยกิตที่ผ่าน</p>
      ${yearNumbers.length?`<div class="path-nav" aria-label="ไปยังชั้นปี">${yearNumbers.map(y=>`<button type="button" data-act="path-year" data-value="${y}" class="text-button">ปี ${y}</button>`).join('')}</div><div class="path-years">${yearSections}</div>`:''}
      ${a.unplaced?.length && !a.sharedYear?`<details open><summary>ยังไม่กำหนดภาคเดียว</summary>${list(a.unplaced)}</details>`:''}
      ${a.electives?.length?`<details><summary>ตัวเลือกตามเอกสาร · ไม่นับซ้ำในยอด</summary>${list(a.electives)}</details>`:''}</section>`;
  }

  function curriculumMessage(studyPlan, term, coop = false) {
    if (studyPlan?.annual?.[terms[term].year] && !studyPlan.rows.some(row=>row.term===term)) return 'มีวิชาที่ระบุรายปี ดูได้ในแผนตลอดหลักสูตร';
    if (studyPlan && !paths.canSeed(studyPlan,state.year)) return 'เปิดผังอ้างอิงได้ในหน้าแผนการเรียน เพิ่มวิชาที่ลงจริงในแผนส่วนตัว';
    if (coop || studyPlan?.rows.some(row => row.term === term)) return 'มีวิชาตั้งต้นจากผังหลักสูตร แอปจะค้นเวลาเรียนของเทอมที่เลือกให้';
    if (studyPlan?.selections?.[term]?.length) return 'มีหมวดวิชาให้เลือกตามผังของเทอมนี้ เปิดหน้าแผนการเรียนเพื่อดูรายละเอียด';
    if (studyPlan?.rows.length && terms[term]?.year > 1) return 'ยังไม่มีวิชาตั้งต้นสำหรับเทอมนี้ ค้นหาแล้วเพิ่มวิชาในแผนได้เลย';
    if (studyPlan?.rows.length) return 'ผังนี้ยังไม่มีวิชาตั้งต้นสำหรับเทอมที่เลือก';
    return 'ผังของรุ่นนี้ยังไม่พร้อม ค้นหาและเพิ่มวิชาจาก CU Get Reg ในแผนได้เลย';
  }

  function seedCurriculum(plan, template) {
    if (!paths.canSeed(template, plan.year)) return false;
    const stamp = plan.profile.revision + ':' + plan.year;
    if (plan.seededTemplate === stamp) return false;
    const codes = new Set(Object.values(plan.records).map(course => course.code));
    for (const { code, name, credits, group, term } of template.rows) {
      if (term >= plan.profile.years * 3 || codes.has(code) || Object.keys(plan.records).length >= 1200) continue;
      addPlanCourse(plan, { code, name: name || 'Course '+code, credits, term, group: group || 'required' });
      codes.add(code);
    }
    plan.seededTemplate = stamp;
    return true;
  }

  function settingsDialog(draft = academicDraft(), focus) {
    profileMenu.open = false;
    const { program, revision, applicable, tracks, studyPlan } = academicChoice(draft);
    const manual = draft.field === 'manual';
    const ready = !!(program || manual);
    const programOptions = programs.filter(item => item.faculty === draft.faculty);
    const fieldOptions = [...new Set(programOptions.map(item => item.name))];
    function fieldLabel(name) {
      const plans = programOptions.filter(p => p.name === name)
        .flatMap(p => p.revisions.flatMap(rev => paths.all(p, rev))).filter(a => a.blocks.length);
      const status = plans.some(a => paths.canSeed(a, a.from || a.intakes[0]))
        ? 'เติมวิชาอัตโนมัติ' : plans.length ? 'ดูผังอ้างอิง' : 'เพิ่มวิชาเอง';
      return name + ' · ' + status;
    }
    const variants = programOptions.filter(item => item.name === draft.field);
    const unitOptions = units => Object.entries(units).map(([id, name]) => option(id, name, draft.faculty)).join('');
    const years = revision?.years || Number(draft.years) || 4;
    const system = program?.system || draft.system || 'S';
    const yearOfStudy = Math.min(Number(draft.yearOfStudy) || 1, years);
    function revisionLabel(item) {
      const list=paths.all(program,item);
      const names=[...new Set(list.filter(a=>!a.legacy).map(a=>a.track))];
      const label = names.length && names.join(' / ').length < 48 ? names.join(' / ') : list.length ? 'มีข้อมูลผัง' : 'ยังไม่มีผัง';
      return [`พ.ศ. ${item.year}`,item.years+' ปี',item.credits && item.credits+' หน่วยกิต',label,
        program.revisions.some(other=>other!==item && other.year===item.year && other.credits===item.credits) && 'รหัส '+item.id].filter(Boolean).join(' · ');
    }
    const periods = studyPlan?.blocks.filter(b=>b.year===yearOfStudy && b.term!==null).map(b=>b.period);
    const annualOnly = !periods?.length && studyPlan?.annual?.[yearOfStudy];
    const periodMenu = annualOnly ? option(0,'รายปี (ไม่แยกภาค)',0) :
      (periods?.length && !studyPlan.partial ? periods : [0,1,2]).map(i=>option(i,i===2 && system!=='T'?'ฤดูร้อน':'เทอม '+(i+1),draft.period)).join('');
    const saved = Object.entries(accountState.plans).filter(([mode, plan]) =>
      mode !== activePlan && (mode === 'comsci' || plan.profile.faculty || Object.keys(plan.records).length));
    openDialog('เลือกคณะและหลักสูตร', `<form class="stack academic-setup" data-form="settings">
      <label>คณะหรือสำนักวิชา<select name="faculty" required>${option('', 'เลือกคณะ', draft.faculty)}<optgroup label="คณะ">${unitOptions(faculties)}</optgroup><optgroup label="หน่วยงานอื่น">${unitOptions(otherUnits)}</optgroup></select></label>
      ${draft.faculty ? `<label>สาขาวิชา<select name="field" required>${option('', 'เลือกสาขาวิชา', draft.field)}${fieldOptions.map(name => option(name, fieldLabel(name), draft.field)).join('')}${option('manual', 'ระบุหลักสูตรของฉัน', draft.field)}</select></label>` : ''}
      ${variants.length > 1 ? `<label>หลักสูตร<select name="programKey" required>${option('', 'เลือกหลักสูตร', program?.key)}${variants.map(item => option(item.key, item.degree + (item.system === 'I' ? ' · นานาชาติ' : item.system === 'T' ? ' · ตรีภาค' : ' · ทวิภาค') + (variants.some(other => other !== item && other.degree === item.degree && other.system === item.system) ? ' · ' + item.code + ' · พ.ศ. ' + item.revisions[0].year : ''), program?.key)).join('')}</select></label>` : ''}
      ${ready ? `<div class="fields">
        ${manual ? `<label class="academic-wide">ชื่อหลักสูตร<input name="program" required maxlength="120" value="${escape(draft.program)}"></label>` : ''}
        <label>ปีที่เข้าศึกษา (พ.ศ.)<input name="year" type="number" min="2540" max="2599" required value="${escape(draft.year)}"></label>
        ${program ? `<label>ฉบับหลักสูตร<select name="revision">${program.revisions.map(item => option(item.id,revisionLabel(item),revision.id)).join('')}</select></label>` : `<label>ระบบการศึกษา<select name="system">${option('S', 'ทวิภาค', system)}${option('T', 'ตรีภาค', system)}${option('I', 'นานาชาติ', system)}</select></label>
        <label>ระยะเวลาหลักสูตร (ปี)<input name="years" type="number" min="1" max="8" required value="${years}"></label>
        <label>หน่วยกิตที่ต้องเรียนครบ<input name="totalCredits" type="number" min="1" max="400" step="0.5" value="${escape(draft.totalCredits)}"></label>`}
        <label>เปิดแผนที่ชั้นปี<select name="yearOfStudy">${Array.from({ length: years }, (_, index) => option(index + 1, `ปี ${index + 1}`, yearOfStudy)).join('')}</select></label>
        <label>ภาคการศึกษา<select name="period">${periodMenu}</select></label>
      </div>
      ${tracks.length ? `<label>แผนย่อย<select name="track" required>${option('', 'เลือกแผนย่อย', studyPlan?.id)}${tracks.map(a=>option(a.id,a.track+(a.partial || a.discrepancies?.length?' · อ้างอิง':''),studyPlan?.id)).join('')}${option('standard','จัดแผนส่วนตัวเอง',draft.track)}</select></label>` : ''}
      <div class="academic-summary"><strong>${escape(program?.name || draft.program || 'แผนของฉัน')}</strong>
      ${studyPlan ? planSummary(studyPlan) : ''}
      ${program && !studyPlan ? courseLink(directory, 'รายชื่อหลักสูตรจากสำนักงานทะเบียน') : ''}
      <p class="helper" data-academic-summary>${program && !applicable ? 'ปีเข้าอยู่นอกช่วงฉบับนี้ กรุณาเลือกฉบับที่ตรงรุ่น' : studyPlan ? (!paths.canSeed(studyPlan,Number(draft.year)) ? 'แสดงตามเอกสารโดยไม่เติมวิชาอัตโนมัติ เนื่องจากข้อมูลแผนหรือปีรับเข้ายังไม่ยืนยันครบ' : 'เปิดผังทั้งหมดและเพิ่มวิชาที่มีรหัสในภาคที่ระบุให้แผนใหม่') : tracks.length ? 'เลือกแผนย่อยหรือจัดแผนเอง' : 'ยังไม่มีผังที่ตรงกับรุ่นนี้ เปิดแผนส่วนตัวได้'} </p>
      ${!tracks.length && program ? paths.all(program,revision).map(a=>`<p class="helper">${escape(a.track)} · ${escape(paths.timing(a))} ${courseLink(escape(a.source),'เอกสาร')}</p>`).join(''):''}</div>` : ''}
      <div class="actions"><button class="button" type="submit"${!ready || (program && !applicable) || (tracks.length && !studyPlan && draft.track!=='standard') ? ' disabled' : ''}>เปิดแผนการเรียน</button></div>

      ${saved.length ? `<details class="honor-settings"><summary>เปิดแผนที่บันทึกไว้</summary><div class="stack saved-plans">${saved.map(([mode, plan]) => `<button type="button" class="button secondary" data-act="saved-plan" data-value="${escape(mode)}">${escape(mode === 'comsci' ? 'วิทยาการคอมพิวเตอร์ · สหกิจศึกษา' : plan.profile.program || 'แผนของฉัน')} · ปีเข้า ${plan.year} · ${escape(paths.forPlan(plan)?.track || 'แผนส่วนตัว')}</button>`).join('')}</div></details>` : ''}
    </form>`, focus ? `[name="${focus}"]` : undefined);
  }

  function usePlan(plan, showSchedule = false) {
    if (!Object.hasOwn(accountState.plans, plan.planMode) && Object.keys(accountState.plans).length >= 24) {
      notify('บัญชีนี้เก็บได้สูงสุด 24 แผน');
      return false;
    }
    state = plan;
    activePlan = plan.planMode;
    scheduleDay = undefined;
    selectedScore = 'practice';
    save();
    closeDialog();
    renderProfile();
    if (showSchedule) location.hash = "schedule";
    render();
    return true;
  }

  function applySettings(form) {
    const draft = Object.fromEntries(new FormData(form));
    const { program, revision, studyPlan, tracks, applicable } = academicChoice(draft);
    if (program && !applicable) return;
    if (!Object.hasOwn(faculties, draft.faculty) && !Object.hasOwn(otherUnits, draft.faculty)) return;
    if ((!program && draft.field !== 'manual') || (tracks.length && !studyPlan && draft.track !== 'standard')) return;
    const coOpPlan = studyPlan?.id === 'coop' && (!accountState.plans.comsci || accountState.plans.comsci.year === Number(draft.year));
    const year = Number(draft.year);
    const previousMode = program ? `personal-${program.key}-${revision.id}` : 'personal';
    const previous = accountState.plans[previousMode];
    const mode = coOpPlan ? 'comsci' : studyPlan ? `path-${program.key}-${year}-${studyPlan.id}` : program && previous?.year !== year ? `${previousMode}-${year}` : previousMode;
    const existing = accountState.plans[mode];
    const base = existing || defaultPlan(mode);
    const profile = coOpPlan ? undefined : planData.profile({
      faculty: draft.faculty, program: program?.name || draft.program, system: program?.system || draft.system,
      years: revision?.years || Number(draft.years), totalCredits: revision ? studyPlan?.goal || revision.credits || '' : draft.totalCredits ? Number(draft.totalCredits) : '',
      programKey: program?.key, revision: revision?.id,
    });
    const lastTerm = (profile?.years || 4) * 3 - 1;
    const term = Math.min((Number(draft.yearOfStudy) - 1) * 3 + Number(draft.period), lastTerm);
    if (Object.values(base.records).some(course => course.term > lastTerm)) {
      notify('ย้ายวิชาในปีท้าย ๆ ก่อนลดจำนวนปีของแผน');
      return;
    }
    const plan = { ...base, year, term, ...(profile ? { profile } : {}) };
    if (!existing && profile) seedCurriculum(plan, studyPlan);
    if (usePlan(plan)) {
      location.hash = studyPlan ? 'roadmap' : 'plan';
      window.scrollTo(0,0);
    }
  }

  function addPlanCourse(plan, info) {
    const id = newId();
    plan.records[id] = { grade: '', expected: '', status: 'pending', section: '', sessions: [], exams: [], scheduleEdited: false, ...info };
    plan.additions.push({ id });
  }

  function planningSection(course, busy, sectionNumber = '') {
    const sections = course.sections.filter(section => !section.closed && section.sessions.length);
    if (sectionNumber) return sections.find(section => section.number === sectionNumber);
    return sections.find(section => !section.sessions.some(slot => busy.some(other =>
      other.day === slot.day && other.start < slot.end && slot.start < other.end)));
  }

  async function fillSchedule(reportEmpty = false) {
    if (scheduleLookup) return;
    const plan = state;
    const term = plan.term;
    const year = plan.year;
    const lookupKey = [plan.planMode,year,term].join(':');
    if (!reportEmpty && scheduleAttempts.has(lookupKey)) return;
    const rows = getCourses().filter(course => course.term === term && course.code && course.grade !== 'W');
    const ready = rows.map(withDefaultSchedule);
    const queue = rows.filter((course, index) => !course.scheduleEdited &&
      (!ready[index].sessions?.length || !ready[index].exams?.length)).slice(0, 24);
    const busy = ready.flatMap(course => course.sessions || []);
    if (!queue.length) {
      if (reportEmpty) notify('ตารางเทอมนี้ไม่มีวิชาที่ต้องค้นเวลาเพิ่ม');
      return;
    }
    scheduleAttempts.set(lookupKey, true);
    scheduleLookup = { plan, term };
    if (selectedPage === 'schedule') render();
    let found = 0;
    let failed = 0;
    try {
      for (let index = 0; index < queue.length; index += 3) {
        if (state !== plan || state.year !== year) return;
        const results = await Promise.allSettled(queue.slice(index, index + 3).map(async course => {
          const exact = (await fetchCatalog(catalogParams(course.code, term))).find(entry => entry.code === course.code);
          return { course, exact };
        }));
        if (state !== plan || state.year !== year) return;
        let changed = false;
        for (const result of results) {
          if (result.status === 'rejected') { failed++; continue; }
          const { course, exact } = result.value;
          const current = getCourse(course.id);
          if (!exact || !current || current.code !== course.code || current.term !== term || current.scheduleEdited || current.grade === 'W') continue;
          const existing = withDefaultSchedule(current);
          const section = existing.sessions?.length ? undefined : planningSection(exact, busy, current.section);
          const exams = existing.exams?.length ? existing.exams : exact.exams;
          if (!section && (existing.exams?.length || !exams.length)) continue;
          const { code, name, group, credits, grade = '', expected = '', status = 'pending' } = current;
          plan.records[course.id] = { code, name: /^Course \\d{7}$/.test(name) && exact.englishName ? exact.englishName : name, term, group, credits, grade, expected, status,
            section: section?.number || existing.section || '', sessions: section?.sessions || existing.sessions || [], exams, scheduleEdited: false };
          busy.push(...(section?.sessions || []));
          found++;
          changed = true;
        }
        if (changed) save();
      }
      if (state === plan) notify(found ? `เติมเวลาเรียนหรือเวลาสอบแล้ว ${found} วิชา${failed ? ' · บางวิชาค้นไม่สำเร็จ' : ''}` : failed ? 'ค้นเวลาเรียนบางวิชาไม่สำเร็จ ลองใหม่อีกครั้ง' : 'ไม่พบเวลาเพิ่มเติมสำหรับวิชาในเทอมนี้');
    } finally {
      scheduleLookup = null;
      if (selectedPage === 'schedule') {
        render();
        if (state !== plan || state.term !== term) fillSchedule();
      }
    }
  }

  function getCourse(id) {
    return getCourses().find(course => course.id === id);
  }

  function examFields(entry = {}) {
    return `<div class="session-fields" data-exam><label class="exam-kind">ประเภทสอบ<select name="exam-kind">${option('', 'ยังไม่ระบุ', entry.kind || '')}${Object.entries(examKinds).map(([kind, label]) => option(kind, label, entry.kind)).join('')}</select></label><label>วันที่<input type="date" name="exam-date" value="${escape(entry.date)}" required></label><label>เวลาเริ่ม<input type="time" name="exam-start" value="${escape(entry.start)}" required></label><label>เวลาสิ้นสุด<input type="time" name="exam-end" value="${escape(entry.end)}" required></label><button data-act="remove-time" class="button small secondary remove-session" type="button">ลบเวลาสอบ</button></div>`;
  }

  function sessionFields(entry = {}) {
    return `<div class="session-fields" data-session data-type="${escape(entry.type)}"><label>วันเรียน<select name="session-day">${days.map((day, index) => option(index, day, entry.day || 0)).join('')}</select></label><label>เวลาเริ่ม<input type="time" name="session-start" value="${escape(entry.start)}" required></label><label>เวลาสิ้นสุด<input type="time" name="session-end" value="${escape(entry.end)}" required></label><label class="session-location">อาคารและห้อง<input name="session-location" maxlength="50" value="${escape(entry.location)}"></label><button data-act="remove-time" class="button small secondary" type="button">ลบคาบเรียน</button></div>`;
  }

  function editDialog(row, selectedSection = false) {
    if (!row) return;
    const course = selectedSection ? row : withDefaultSchedule(row);
    const fixed = lookup.has(course.id) && !course.slot;
    const currentCourses = getCourses();
    const failed = new Set(currentCourses.filter(c=>['F','W','U','V'].includes(c.grade)).map(c=>c.id));
    const prerequisites = window.StudyTools.missing(window.StudyTools.annotate(course,
      window.StudyTools.evidence(activeCurriculum(),state.year)),currentCourses,failed,true);
    const groupChoices = Object.entries(groups).filter(([key]) => !isComSci() || fixed || !['required', 'language', 'coop'].includes(key) || key === course.group);
    const existing = Boolean(getCourse(course.id)?.code);
    const openTimes = selectedSection || selectedPage === 'schedule' && existing;
    const timeSummary = [course.section ? `Sec ${course.section}` : '', course.sessions?.length ? `${course.sessions.length} classes` : '', course.exams?.length ? `${course.exams.length} exams` : ''].filter(Boolean).join(' · ');
    const identity = course.name ? `<header class="editor-identity"><p>${escape(course.code)} · ${escape(groups[course.group]?.name)} · ${unit(course.credits)} credits</p><h3 lang="en">${escape(course.name)}</h3><p>${termLabel(course.term, true)}</p></header>` : '';
    const courseFields = fixed ? `<input type="hidden" name="code" value="${escape(course.code)}"><input type="hidden" name="name" value="${escape(course.name)}"><input type="hidden" name="credits" value="${escape(course.credits)}"><input type="hidden" name="group" value="${escape(course.group)}">` :
      `<div class="fields"><label class="wide">ชื่อวิชาภาษาอังกฤษ<input name="name" maxlength="120" required value="${escape(course.name)}"></label>
      <label>รหัสวิชา<input name="code" inputmode="numeric" pattern="[0-9]{7}" maxlength="7" required value="${escape(course.code)}"></label><label>หน่วยกิต<input name="credits" type="number" min="0" max="24" step="0.5" required value="${escape(course.credits ?? 3)}"></label>
      <label class="wide">หมวดวิชา<select name="group">${groupChoices.map(([key, group]) => option(key, group.name, course.group)).join('')}</select></label></div>`;
    const details = `<details class="editor-group" ${existing ? '' : 'open'}><summary>${fixed ? 'ย้ายภาคการศึกษา' : 'ข้อมูลรายวิชา'}</summary><div class="editor-fields">${courseFields}<label>ภาคการศึกษา<select name="term">${termOptions(course.term)}</select></label></div></details>`;
    const times = `<details class="editor-group" ${openTimes ? 'open' : ''}><summary>เวลาเรียนและเวลาสอบ <small data-time-summary>${escape(timeSummary)}</small></summary><div class="editor-fields">
      <div class="editor-section"><label>เซกชัน<input name="section" maxlength="20" value="${escape(course.section)}" placeholder="e.g. 1"></label>${existing ? `<button data-act="find-section" data-id="${escape(course.id)}" class="button small secondary" type="button">เลือกจาก CU Get Reg</button>` : ''}</div>
      ${course.hasDefaultSchedule ? '<p class="helper">ใช้เซกชันแนะนำจาก CU Get Reg</p>' : ''}
      <div id="sessions">${(course.sessions || []).map(sessionFields).join('')}</div><div id="exams">${(course.exams || []).map(examFields).join('')}</div>
      <div class="actions"><button data-act="add-session" class="button small secondary" type="button">เพิ่มเวลาเรียน</button><button data-act="add-exam" data-value="midterm" class="button small secondary" type="button">เพิ่มสอบกลางภาค</button><button data-act="add-exam" data-value="final" class="button small secondary" type="button">เพิ่มสอบปลายภาค</button></div></div></details>`;
    openDialog(existing ? 'แก้ไขรายวิชา' : 'เพิ่มวิชา', `<form class="editor-form" data-form="course" data-id="${escape(course.id)}" data-default-schedule="${course.hasDefaultSchedule ? 'yes' : 'no'}" data-calendar-edited="${selectedSection ? 'yes' : 'no'}">
      ${identity}${openTimes ? times + details : details + times}
      ${prerequisites.length ? `<p class="callout warn">ตรวจเงื่อนไขรายวิชาในผังอีกครั้ง • ข้อมูลที่ยังขาด ${prerequisites.map(escape).join(', ')}</p>` : ''}
      <div class="editor-footer"><p class="bad helper" id="form-error" role="alert" hidden></p><div class="row">
      ${existing && !course.grade ? '<button data-act="pause-course" class="text-button remove-course" type="button">พักวิชา</button>' : ''}
      <div class="actions editor-save"><button class="button secondary" data-act="close" type="button">ยกเลิก</button><button class="button" type="submit">${existing ? 'บันทึกการแก้ไข' : 'เพิ่มเข้าแผน'}</button></div></div></div></form>`,
      existing ? (openTimes ? '[name="section"]' : '') : '[name="name"]');
  }

  function error(message) {
    const node = dialog.querySelector('#form-error');
    node.textContent = message;
    node.hidden = false;
  }

  function duplicateCourse(id, code, grade) {
    if (['F', 'U', 'W'].includes(grade)) return;
    return getCourses().find(course => course.id !== id && course.code === code && !['F', 'U', 'W'].includes(course.grade));
  }

  function visibleMeetings() {
    return [...main.querySelectorAll('[data-motion-meeting]')].filter(node => node.getClientRects().length);
  }

  function rememberSchedule() {
    return {
      scrollLeft: main.querySelector('.agenda-scroll')?.scrollLeft || 0,
      positions: new Map(visibleMeetings().map(node => [node.dataset.motionMeeting, node.getBoundingClientRect()])),
    };
  }

  function animateScheduleChange(id, previous) {
    const agenda = main.querySelector('.agenda-scroll');
    if (agenda) agenda.scrollLeft = previous.scrollLeft;
    const meetings = visibleMeetings();
    let moved = false;
    for (const node of meetings.filter(node => node.dataset.id === id)) {
      const before = previous.positions.get(node.dataset.motionMeeting);
      const now = node.getBoundingClientRect();
      const x = before ? before.left - now.left : 0;
      const y = before ? before.top - now.top : 22;
      if (Math.abs(x) + Math.abs(y) < 1) continue;
      moved = true;
      const motion = animate(node, [
        { transform: 'translate(' + x + 'px, ' + y + 'px) scale(1.035)', opacity: .73, boxShadow: '0 10px 27px #26396855' },
        { transform: 'none', opacity: 1, boxShadow: 'none' },
      ], 840);
      if (motion) {
        node.classList.add('meeting-moving');
        motion.onfinish = () => node.classList.remove('meeting-moving');
      }
    }
    if (moved) meetings.filter(node => node.dataset.motionClash === 'true').forEach(node => {
      animate(node, [{ outline: '3px solid #a52b5288' }, { outline: '3px solid transparent' }], 640, 450);
    });
  }

  function storeCourse(form) {
    const data = new FormData(form);
    const previous = getCourse(form.dataset.id);
    const code = String(data.get('code')).trim();
    const name = String(data.get('name')).trim();
    const term = Number(data.get('term'));
    const grade = previous?.grade || '';
    const status = grade ? 'completed' : 'pending';
    if (!isEnglishName(name)) return error('กรอกชื่อวิชาเป็นภาษาอังกฤษ');
    const duplicate = duplicateCourse(form.dataset.id, code, grade);
    if (duplicate) return error(`มีวิชา ${code} อยู่ใน ${termLabel(duplicate.term)} แล้ว เปิดวิชาเดิมเพื่อแก้ไขหรือย้ายเทอม`);
    const sessions = Array.from(form.querySelectorAll('[data-session]'), row => ({ day: Number(row.querySelector('[name="session-day"]').value), start: row.querySelector('[name="session-start"]').value, end: row.querySelector('[name="session-end"]').value, location: row.querySelector('[name="session-location"]').value.trim(), type: row.dataset.type }));
    const exams = Array.from(form.querySelectorAll('[data-exam]'), row => ({ date: row.querySelector('[name="exam-date"]').value, start: row.querySelector('[name="exam-start"]').value, end: row.querySelector('[name="exam-end"]').value, kind: row.querySelector('[name="exam-kind"]').value }));
    if ([...sessions, ...exams].some(slot => !(math.minute(slot.end) > math.minute(slot.start)))) return error('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม');
    const id = form.dataset.id || newId();
    const calendarEdited = form.dataset.calendarEdited === 'yes';
    const keepDefault = form.dataset.defaultSchedule === 'yes' && !calendarEdited;
    const clearCalendar = previous && previous.term !== term && !calendarEdited;
    const previousSchedule = selectedPage === 'schedule' && previous?.term === state.term && term === state.term ? rememberSchedule() : null;
    const previousPlan = main.querySelector('.planner-sheet .list-heading .helper')?.textContent;
    if (!lookup.has(id) && !previous) state.additions.push({ id });
    state.records[id] = {
      code, name, term, status, grade, group: data.get('group') || previous.group,
      credits: Number(data.get('credits')), expected: previous?.expected || '',
      section: clearCalendar ? '' : keepDefault ? (previous?.section || '') : String(data.get('section')).trim(),
      sessions: clearCalendar ? [] : keepDefault ? (previous?.sessions || []) : sessions,
      exams: clearCalendar ? [] : keepDefault ? (previous?.exams || []) : exams,
      scheduleEdited: !clearCalendar && (previous?.scheduleEdited === true || calendarEdited),
    };
    state.term = term;
    save();
    closeDialog();
    render();
    if (previousSchedule) animateScheduleChange(id, previousSchedule);
    if (selectedPage === 'plan') {
      const summary = main.querySelector('.planner-sheet .list-heading .helper');
      if (summary && previousPlan !== summary.textContent) highlightChange(summary);
      if (!previous?.code) {
        const row = main.querySelector('.course-row [data-id="' + CSS.escape(id) + '"]')?.closest('.course-row');
        reveal(row, 16, 720, 0);
      }
    }
    notify('บันทึกรายวิชาแล้ว');
    if (clearCalendar) {
      scheduleAttempts.delete([activePlan, state.year, term].join(':'));
      if (selectedPage === 'schedule') fillSchedule();
    }
  }

  function newId() {
    return `u-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
  }

  let catalogGroup = '';

  function catalogDialog(id = '', initialQuery = '', group = '', finder = false) {
    catalogGroup = Object.hasOwn(groups, group) ? group : '';
    const slot = getCourse(id);
    const term = sectionDraft ? Number(sectionDraft.form.elements.term.value) : state.term;
    const preferGenEd = ['special', 'gened'].includes(slot?.group || catalogGroup);
    openDialog(finder ? 'GenEd Finder' : initialQuery ? 'ค้นหาเซกชัน' : 'เพิ่มวิชา', `<form class="stack" id="catalog-form" ${finder ? 'data-finder' : ''} data-form="catalog" data-id="${escape(id)}" data-term="${term}"><p class="helper">${slot?.slot && !slot.code ? `เลือกวิชาสำหรับ ${escape(slot.name)}` : termLabel(term, true)}</p>
      <label>ชื่อหรือรหัสวิชา<input name="query" minlength="2" maxlength="85" value="${escape(initialQuery)}" ${initialQuery ? 'readonly' : ''} placeholder="เช่น 2301265 หรือ Data Structures"></label>
      ${finder ? '<input name="catalog-group" type="hidden" value="gened">'+tools.finder() : `<label>ประเภทวิชา<select name="catalog-group">${option('all', 'ทุกวิชา', slot?.group || catalogGroup)}${option('gened', 'GenEd', !initialQuery && preferGenEd ? 'gened' : 'all')}</select></label>`}
      <div class="actions"><button class="button" type="submit">ค้นใน CU Get Reg</button>${initialQuery ? `<button class="button secondary" data-act="back-to-course" type="button">กลับไปแก้ไขวิชา</button>` : `<button class="button secondary" data-act="manual" data-id="${escape(id)}" type="button">กรอกวิชาเอง</button>`}</div></form>
      <div id="catalog-results" class="stack" style="margin-top:.8rem" aria-live="polite"><p class="helper">${courseLink('https://cugetreg.com/T/courses', 'เปิดคลังรายวิชา CU Get Reg')}</p></div>
      ${!isComSci() && !initialQuery && !id && !catalogGroup ? electiveOptions(term) : ''}`, initialQuery ? '' : '[name="query"]');
    if (initialQuery) searchCatalog(dialog.querySelector('#catalog-form'));
  }

  function genEdEvidence(course) {
    const proof = course.proof;
    if (!proof && !course.gened) return '';
    const facts = [];
    if (course.gened) facts.push('CU Get Reg · Gen Ed');
    else facts.push('CU Get Reg ไม่ระบุเป็น Gen Ed');
    if (proof?.courseSource) facts.push(courseLink(proof.courseSource, 'CU Neuron · Gen Ed'));
    if (proof?.source) facts.push(courseLink(proof.source, 'ทะเบียนจุฬาฯ · Gen Ed 2/2568') + ' · Sec ' + proof.sections.join(', '));
    if (proof && !proof.sameTerm && !course.gened) facts.push('ตรวจตอนเรียนของเทอมนี้กับคณะก่อนนับหน่วยกิต');
    return '<p class="helper gened-sources">' + facts.join('<br>') + '</p>';
  }

  function registrarList(params, codes) {
    if (params.get('kind') !== 'gened' || sectionDraft) return '';
    const entries = window.GenEd.matches(params.get('program'), params.get('q')).filter(([code]) => !codes.has(code));
    if (!entries.length) return '';
    const list = entries.map(([code, name]) => `<button type="button" class="text-button" data-act="registry-code" data-value="${code}">${code} · ${escape(englishTitle({code,name}))}</button>`);
    return `<details class="registry-list" ${params.get('q') ? 'open' : ''}><summary>ค้นต่อจากรายชื่อจุฬาฯ · ${entries.length}</summary>
      <p class="helper">อ้างอิงทะเบียนเทอมปลาย 2568 และ CU Neuron กดรหัสเพื่อตรวจวิชาที่เปิดจริงในเทอมที่เลือก</p>
      <div class="stack">${list.join('')}</div></details>`;
  }

  let catalogMatches = [];

  async function searchCatalog(form, append = false) {
    const data = new FormData(form);
    const params = catalogParams(String(data.get('query')).trim(), Number(form.dataset.term), String(data.get('catalog-group')));
    const results = dialog.querySelector('#catalog-results');
    const finder = form.hasAttribute('data-finder');
    const key = finder ? JSON.stringify([...data]) : params.toString();
    if (finder && data.get('from') && data.get('to') && data.get('to') <= data.get('from')) {
      results.textContent = 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม'; return;
    }
    if (form.dataset.search !== key || !form.dataset.next) append = false;
    if (append) params.set('offset', form.dataset.next);
    if (params.get('q').length < 2 && !(params.get('kind') === 'gened' && !params.get('q'))) {
      results.innerHTML = '<p class="callout warn">พิมพ์อย่างน้อย 2 ตัวอักษร หรือเลือก GenEd เพื่อดูรายวิชา</p>';
      return;
    }
    const button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    if (!append) {
      catalogMatches = [];
      results.textContent = 'กำลังค้นหารายวิชา…';
    }
    const more = results.querySelector('[data-act="catalog-more"]');
    if (more) more.disabled = true;
    button.disabled = true;
    try {
      const genEd = params.get('kind') === 'gened';
      const lookup = new URLSearchParams(params);
      // A typed query must include CU Get Reg rows marked NO so the two sources can be compared.
      if (genEd && params.get('q')) lookup.set('kind', 'all');
      const { matches, next } = await fetchCatalogPage(lookup);
      if (!dialog.open || !form.isConnected) return;
      const seen = new Set(catalogMatches.map(c => c.code));
      const start = catalogMatches.length;
      const filters = finder ? Object.fromEntries(data) : null;
      const busy = finder ? getCourses().filter(c=>c.term===state.term && c.code && c.grade!=='W').map(withDefaultSchedule) : [];
      for (const course of matches) {
        if (seen.has(course.code) || (sectionDraft && course.code !== params.get('q'))) continue;
        course.proof = window.GenEd.evidence(course.code, params.get('program'), params.get('year'), params.get('term'));
        if (genEd && !course.gened && !course.proof) continue;
        if (finder && !tools.filter(course,filters,busy)) continue;
        catalogMatches.push(course);
        seen.add(course.code);
      }
      form.dataset.search = key;
      form.dataset.next = next || '';
      if (!append) results.replaceChildren();
      else results.querySelector('.catalog-footer')?.remove();
      const rows = catalogMatches.slice(start).map((course, i) => {
        const index = i + start;
        return `<div class="row"><div><strong lang="en">${escape(englishTitle(course))}</strong><p class="helper">${escape(course.code)} · ${unit(course.credits)} credits</p>${genEdEvidence(course)}${finder ? tools.result(course) : ''}</div><button class="button small secondary" data-act="choose-catalog" data-value="${index}" data-id="${escape(form.dataset.id)}" type="button">เลือก</button></div>`;
      }).join('');
      const empty = catalogMatches.length || next ? '' : finder ? (document.documentElement.lang==='en' ? 'No matching sections. Try changing the filters.' : 'ไม่พบเซกชันที่ตรงเงื่อนไข ลองเปลี่ยนตัวกรอง') : '<p class="helper">ไม่พบวิชาในเทอมนี้ ลองค้นด้วยรหัสวิชาหรือเปลี่ยนเทอม</p>';
      const loadMore = next && !sectionDraft ? '<button class="button secondary" type="button" data-act="catalog-more">ดูวิชาเพิ่มเติม</button>' : '';
      const help = params.get('kind') === 'gened' ? `<p class="helper">เทียบ CU Get Reg กับเอกสารจุฬาฯ ที่มีในแอป ตรวจหมวดและตอนเรียนตามหลักสูตรก่อนบันทึก</p>
        ${!finder && params.get('q') ? '<button type="button" class="text-button" data-act="catalog-all">ค้นคำนี้ในทุกวิชา</button>' : ''}` : '';
      const registry = finder && !params.get('q') ? '' : registrarList(params, seen);
      results.insertAdjacentHTML('beforeend', rows + `<div class="catalog-footer stack">${finder && !rows && next ? (document.documentElement.lang==='en' ? 'No matches on this page' : 'หน้านี้ยังไม่มีวิชาที่ตรงเงื่อนไข') : ''}${empty}${loadMore}${help}${registry}</div>`);
    } catch (error) {
      if (!dialog.open || !form.isConnected) return;
      if (append) {
        notify(error.cause === 'rate limit' ? error.message : 'โหลดรายวิชาเพิ่มเติมไม่สำเร็จ ลองอีกครั้ง');
        return;
      }
      if (error.cause === 'rate limit') {
        results.innerHTML = `<p class="callout warn">${escape(error.message)}</p>`;
        return;
      }
      const local = !sectionDraft && params.get('q') ? getCourses().filter(course => course.code && `${course.code} ${course.name}`.toLowerCase().includes(params.get('q').toLowerCase())) : [];
      results.innerHTML = `<p class="callout warn">เชื่อมต่อ CU Get Reg ไม่สำเร็จ เปิดคลังรายวิชาหรือกรอกข้อมูลเองได้</p>${courseLink('https://cugetreg.com/T/courses', 'เปิด CU Get Reg')}${local.length ? `<p class="helper">วิชาที่ตรงกับคำค้นในแผนของคุณ</p>${local.map(course => `<button data-act="edit" data-id="${escape(course.id)}" class="text-button" type="button">${escape(course.code)} ${escape(course.name)}</button>`).join('')}` : ''}`;
    } finally {
      button.disabled = false;
      if (more) more.disabled = false;
    }
  }

  function chooseCatalog(index, id) {
    const course = catalogMatches[index];
    if (!course) return;
    const slot = getCourse(id);
    const existing = getCourses().find(row => row.code === course.code && row.term === state.term);
    if (!sectionDraft && existing && id && existing.id !== id) {
      notify('มีวิชานี้ในเทอมที่เลือกแล้ว');
      return;
    }
    const paused = pausedCourses().find(row => row.code === course.code);
    if (!sectionDraft && !existing && paused) { restoreOptions(paused.id); return; }
    const sections = course.sections || [];
    openDialog('เลือกเซกชัน', `<form class="stack" data-form="section" data-index="${index}" data-id="${escape(id)}"><p><strong>${escape(course.code)} ${escape(course.name)}</strong></p>${genEdEvidence(course)}<label>เซกชัน<select name="section">${option('', sectionDraft ? 'คงเซกชันเดิม' : 'เลือกภายหลัง', '')}${sections.map((section, number) => option(number, `${section.number}${window.GenEd.sectionConfirmed(course.proof, section.number) ? ' · Gen Ed (2/2568)' : ''}${section.sessions.length ? ` · ${section.sessions.map(item => `${days[item.day]} ${item.start}–${item.end}`).join(', ')}` : ''}`, '')).join('')}</select></label>${sectionDraft ? '' : `<p class="helper">${slot ? `Add under ${groups[slot.group].name}` : 'ตรวจหมวดวิชาก่อนบันทึก'}</p>`}<div class="actions"><button class="button" type="submit">${sectionDraft ? 'ใช้เซกชันนี้' : 'ใช้วิชานี้'}</button>${sectionDraft ? '<button class="button secondary" data-act="back-to-course" type="button">กลับไปแก้ไขวิชา</button>' : ''}</div></form>`, '[name="section"]');
  }

  function applyCatalog(form) {
    const entry = catalogMatches[Number(form.dataset.index)];
    const slot = getCourse(form.dataset.id);
    const current = getCourses().find(course => course.code === entry.code && course.term === state.term);
    const selected = new FormData(form).get('section');
    const section = selected === '' ? null : entry.sections[Number(selected)];
    if (sectionDraft) {
      restoreSectionDraft(section, entry.exams);
      return;
    }
    const verified = entry.gened || window.GenEd.sectionConfirmed(entry.proof, section?.number);
    const requested = slot?.group || catalogGroup;
    const group = current?.group || requested || (verified ? 'gened' : 'free');
    editDialog({ ...current, id: current?.id || slot?.id || '', slot: slot?.slot, status: current?.status || 'planned', code: entry.code, name: englishTitle({ code: entry.code, name: courseNames.get(entry.code) || entry.englishName || current?.name || entry.name, englishName: entry.englishName }), credits: current?.credits ?? entry.credits, group, term: state.term, section: section?.number || current?.section || '', sessions: section?.sessions || current?.sessions || [], exams: entry.exams?.length ? entry.exams : current?.exams || [] }, Boolean(section));
    if (!verified && entry.proof && !current) {
      const groupField = dialog.querySelector('select[name="group"]');
      groupField?.insertAdjacentHTML('afterend',
        '<div class="wide callout warn"><p>ยังไม่ยืนยันหมวดของตอนเรียนนี้ โปรดตรวจหมวดวิชาก่อนบันทึก</p>' +
        (group === 'free' ? '<button type="button" class="text-button" data-act="set-gened">เลือกหมวด Gen Ed เอง</button>' : '') + '</div>');
    }
  }

  function restoreSectionDraft(section, exams) {
    if (!sectionDraft) return;
    const { form, content, scroll } = sectionDraft;
    sectionDraft = null;
    dialog.replaceChildren(...content);
    if (section) {
      form.elements.section.value = section.number;
      form.dataset.calendarEdited = 'yes';
      form.querySelector('#sessions').innerHTML = section.sessions.map(sessionFields).join('');
      if (exams?.length) form.querySelector('#exams').innerHTML = exams.map(examFields).join('');
      enhanceSelects(form);
      form.querySelector('[data-time-summary]').textContent = `Sec ${section.number} · ${section.sessions.length} classes`;
    }
    dialog.scrollTop = scroll;
    form.elements.section.focus({ preventScroll: true });
  }

  function activeAcademicProfile() {
    return isComSci() ? { faculty: 'science', program: 'วิทยาการคอมพิวเตอร์ · สหกิจศึกษา', years: 4 } : state.profile;
  }

  function renderProfile() {
    const { name, email, photo } = accountState.student;
    const avatar = document.querySelector('#profile-avatar');
    avatar.textContent = name ? Array.from(name.trim()).slice(0, 2).join('').toUpperCase() : 'TN';
    if (photo) {
      const image = document.createElement('img');
      image.alt = '';
      image.src = photo;
      avatar.replaceChildren(image);
    }
    document.querySelector('#profile-name').textContent = name || 'โปรไฟล์ของฉัน';
    document.querySelector('#profile-contact').textContent = email || activeAcademicProfile().program || '';
  }

  function profileDialog() {
    profileMenu.open = false;
    const { name, email, studyYear, photo } = accountState.student;
    const { faculty, program, years } = activeAcademicProfile();
    const unitName = faculties[faculty] || otherUnits[faculty] || 'ยังไม่ได้เลือก';
    const automaticYear = Math.max(1, defaultPlan('personal').year - state.year + 1);
    const displayYear = studyYear || (faculty ? automaticYear : 0);
    const automaticLabel = faculty ? 'ชั้นปีอัตโนมัติ · ปี '+automaticYear : 'คำนวณจากปีเข้าโดยอัตโนมัติ';
    const all = getCourses();
    const actual = math.gradeTotals(all.filter(recorded));
    const progress = creditProgress(all.filter(recorded));
    const goal = creditGoal();
    const initials = (name || '').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'TN';
    openDialog('ปรับแต่งโปรไฟล์', `<form class="stack profile-form" data-form="profile">
      <div class="profile-hero">
        <div class="profile-avatar-wrap">
          <span class="profile-avatar large" data-profile-preview data-initials="${escape(initials)}" aria-hidden="true">${photo ? `<img src="${escape(photo)}" alt="">` : escape(initials)}</span>
        </div>
        <div class="profile-photo-controls">
          <strong class="profile-photo-title">รูปโปรไฟล์</strong>
          <p class="helper">รองรับ JPG, PNG, WebP หรือ GIF (ไม่เกิน 6 MB)</p>
          <div class="profile-photo-actions">
            <label class="button secondary small upload-btn">
              <svg class="btn-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 6.5 7.6 4.8a1 1 0 0 1 .84-.46h3.12a1 1 0 0 1 .84.46l1.1 1.7H15.5A1.5 1.5 0 0 1 17 8v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5V8a1.5 1.5 0 0 1 1.5-1.5zm3.5 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>${photo ? 'เปลี่ยนรูปโปรไฟล์' : 'อัปโหลดรูปโปรไฟล์'}</span>
              <input class="visually-hidden" type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif">
            </label>
            ${photo ? '<label class="remove-photo-chip"><input type="checkbox" name="removePhoto"><span>ลบรูป</span></label>' : ''}
          </div>
          <p class="helper photo-file-name" data-photo-name></p>
        </div>
      </div>
      <div class="profile-stats" aria-label="สรุปข้อมูลการเรียน">
        <div><span>GPAX ปัจจุบัน</span><strong>${decimal(actual.average)}</strong></div>
        <div><span>หน่วยกิตที่ผ่าน</span><strong>${unit(progress.accepted)}${goal ? ` / ${unit(goal)}` : ''}</strong></div>
        <div><span>ชั้นปี</span><strong>${displayYear ? `ปี ${displayYear}` : '—'}</strong></div>
      </div>
      <div class="fields"><label>ชื่อที่แสดง<input name="name" maxlength="80" value="${escape(name)}" placeholder="เช่น เอก ปิยังกูร" autocomplete="name"></label>
      <label>อีเมลติดต่อ<input name="email" type="email" maxlength="254" value="${escape(email)}" placeholder="เช่น student@chula.ac.th" autocomplete="email"></label></div>
      <label>ชั้นปี<select name="studyYear">${option(0, automaticLabel, studyYear)}${Array.from({ length: Math.max(years, studyYear) }, (_, index) => option(index + 1, `ปี ${index + 1}`, studyYear)).join('')}</select></label>
      <div class="academic-summary"><dl class="profile-facts"><div><dt>คณะ</dt><dd>${escape(unitName)}</dd></div><div><dt>หลักสูตร</dt><dd>${escape(program || 'ยังไม่ได้เลือก')}</dd></div><div><dt>ปีเข้า</dt><dd>${faculty ? state.year : 'ยังไม่ได้เลือก'}</dd></div></dl><button class="text-button" data-act="settings" type="button">แก้ไขคณะและหลักสูตร →</button></div>
      <p class="helper">อีเมลติดต่อแก้ไขได้ การเข้าสู่ระบบใช้บัญชี Google ที่เลือกไว้</p>
      <p class="helper" data-profile-status aria-live="polite"></p>
      <div class="actions profile-footer"><button class="button" type="submit">บันทึกโปรไฟล์</button><button class="button secondary" data-act="close" type="button">ยกเลิก</button></div>
    </form>`);
  }

  async function profilePhoto(file) {
    if (!/^image\/(?:jpeg|png|webp|gif)$/.test(file.type) || file.size > 6_000_000) throw new Error('invalid photo');
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 144;
      const context = canvas.getContext('2d', { alpha: false });
      const side = Math.min(bitmap.width, bitmap.height);
      context.fillStyle = '#eaf0fd';
      context.fillRect(0, 0, 144, 144);
      context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 144, 144);
      return canvas.toDataURL('image/jpeg', 0.84);
    } finally {
      bitmap.close();
    }
  }

  async function storeProfile(form) {
    const button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    const data = new FormData(form);
    button.disabled = true;
    try {
      const file = form.elements.photo.files[0];
      const photo = file ? await profilePhoto(file) : data.has('removePhoto') ? '' : accountState.student.photo;
      if (!form.isConnected || !dialog.open) return;
      accountState.student = planData.student({ name: data.get('name').trim(), email: data.get('email').trim(), studyYear: Number(data.get('studyYear')), photo });
      save();
      renderProfile();
      closeDialog();
      notify('อัปเดตโปรไฟล์แล้ว');
    } catch {
      form.querySelector('[data-profile-status]').textContent = 'ตรวจอีเมลและรูปภาพ แล้วลองอีกครั้ง ใช้รูป JPG, PNG, WebP หรือ GIF ขนาดไม่เกิน 6 MB';
    } finally {
      button.disabled = false;
    }
  }

  function dataDialog() {
    if (!state) return;
    profileMenu.open = false;
    openDialog('สำรองข้อมูล', `<div class="stack">
      <div class="actions">
        <button data-act="export" type="button" class="button secondary">ดาวน์โหลดไฟล์สำรอง</button>
        ${dirty && !writeBlocked ? '<button data-act="retry-sync" type="button" class="button secondary">ลองบันทึกอีกครั้ง</button>' : ''}
        ${dirty ? '<a class="text-button" href="#" data-act="discard-signout">ออกจากระบบและละทิ้งการแก้ไขที่ยังไม่บันทึก</a>' : ''}
      </div>
    </div>`);
  }


  function installDialog() {
    openDialog('ติดตั้ง Term Nee', `<div class="stack">
      <dl class="install-instructions">
        <div><dt>iPhone and iPad</dt><dd>In Safari, select <strong>Share → Add to Home Screen</strong>. Turn on “Open as Web App” if offered, then tap Add.</dd></div>
        <div><dt>Android</dt><dd>In Chrome, select <strong>Menu ⋮ → Install app</strong></dd></div>
        <div><dt>Windows</dt><dd>In Edge, use the install icon in the address bar or choose <strong>Menu ⋯ → Apps → Install this site as an app</strong></dd></div>
        <div><dt>macOS</dt><dd>In Safari on macOS Sonoma or later, choose <strong>File → Add to Dock</strong>. In Chrome, use the install icon in the address bar.</dd></div>
      </dl>
      <p class="helper">ใช้บัญชี Google เดิมเพื่อเปิดแผนบนอุปกรณ์อื่น</p>
    </div>`);
  }

  function setupInstall() {
    const installButton = document.querySelector('#install-button');
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/term-nee-sw.js').catch(() => {});
    }
    if (location.protocol === 'file:' || standalone) return;
    installButton.hidden = false;
    let promptEvent;
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      promptEvent = event;
    });
    window.addEventListener('appinstalled', () => {
      promptEvent = undefined;
      installButton.hidden = true;
      notify('ติดตั้ง Term Nee แล้ว');
    });
    installButton.addEventListener('click', async () => {
      if (!promptEvent) return installDialog();
      const event = promptEvent;
      promptEvent = undefined;
      try {
        await event.prompt();
      } catch {
        installDialog();
      }
    });
  }

  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `term-nee-${activePlan}-backup.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function scoreEntry() {
    state.scores[selectedScore] ||= { target: '80', rows: defaultScores.map(row => ({ ...row })) };
    return state.scores[selectedScore];
  }

  function selectTerm(term) {
    state.term = term;
    scheduleDay = undefined;
    save();
    render();
    if (selectedPage === 'schedule') fillSchedule();
  }

  function updateCourseResult(id, value, forecast) {
    const course = getCourse(id);
    if (!course?.code) return;
    if (!forecast) {
      const grade = math.grades.includes(value) ? value : '';
      if (duplicateCourse(id, course.code, grade)) {
        notify(`มีวิชา ${course.code} อยู่ในแผนอีกเทอมแล้ว`);
        return;
      }
      course.status = grade ? 'completed' : 'pending';
      course.grade = grade;
    }
    if (forecast) course.expected = value;
    state.records[id] = {
      ...state.records[id],
      code: course.code, name: course.name, term: course.term, group: course.group, credits: course.credits,
      status: course.status || 'pending', grade: course.grade || '', expected: course.expected || '',
      section: course.section || '', sessions: course.sessions || [], exams: course.exams || [],
    };
    save();
    render();
    main.querySelector(`[data-grade-kind="${forecast ? 'forecast' : 'actual'}"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    notify(forecast ? 'อัปเดตเกรดสมมติแล้ว' : 'บันทึกเกรดจริงแล้ว');
  }

  document.addEventListener('click', event => {
    if (profileMenu.open && !profileMenu.contains(event.target)) profileMenu.open = false;
    if (gradeAnchor && !gradePanel.contains(event.target) && !gradeAnchor.contains(event.target)) closeGradePanel();
    const button = event.target.closest('[data-act]');
    if (!button) return;
    const { act, id, value } = button.dataset;
    if (act === 'reload-account') { loadAccount(); return; }
    if (!state) return;
    switch (act) {
      case 'flow': tools.graph(id); break;
      case 'flow-code': tools.graph(getCourses().find(c=>c.code===value)?.id || 'reference-'+value); break;
      case 'sim': tools.simulate(id); break;
      case 'calendar': tools.calendar(); break;
      case 'finder': {
        const slot = getCourses().find(c=>c.term===state.term && !c.code && c.group==='gened');
        catalogDialog(slot?.id || '', '', 'gened', true);
        break;
      }
      case 'grade-picker': showGradePanel(button); break;
      case 'open-select': showSelectPanel(button); break;
      case 'choose-select': {
        const select = pickerSelect || triggerSelects.get(gradeAnchor);
        closeGradePanel(true);
        if (!select || select.value === value) break;
        select.value = value;
        refreshSelectLabel(select);
        select.dispatchEvent(new Event('change', { bubbles: true }));
        break;
      }
      case 'choose-grade': {
        if (!gradeAnchor) break;
        const { id: courseId, gradeKind } = gradeAnchor.dataset;
        closeGradePanel(true);
        updateCourseResult(courseId, value, gradeKind === 'forecast');
        break;
      }
      case 'path-year':
        main.querySelector(`[data-path-year="${Number(value)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      case 'path-term':
        selectTerm(Number(value));
        if (selectedPage !== 'plan') {
          location.hash = '#plan';
          render(true);
        }
        document.querySelector('.planner-sheet')?.scrollIntoView({block:'start'});
        break;
      case 'settings': settingsDialog(); break;
      case 'saved-plan': if (Object.hasOwn(accountState.plans, value)) usePlan(accountState.plans[value]); break;
      case 'profile-edit': profileDialog(); break;
      case 'data': dataDialog(); break;
      case 'fill-schedule': fillSchedule(true); break;
      case 'save-schedule-image': {
        const items = getCourses().filter(course => course.term === state.term && course.code && course.grade !== 'W').map(withDefaultSchedule);
        const en = document.documentElement.lang === 'en';
        const title = termLabel(state.term, true);
        const subtitle = isComSci() ? 'Chulalongkorn University · Computer Science' : (faculties[state.profile.faculty] || otherUnits[state.profile.faculty] || (en ? 'Chulalongkorn University' : 'จุฬาลงกรณ์มหาวิทยาลัย'));
        window.TermNeeScheduleImage?.open({ dialog, openDialog, items, title: window.TermNeeLocale ? window.TermNeeLocale.label(title) : title, subtitle });
        break;
      }
      case 'day':
        scheduleDay = Number(value);
        render();
        main.querySelector('[data-act="day"][aria-pressed="true"]')?.focus({ preventScroll: true });
        break;
      case 'find-section': {
        const codeField = button.form.elements.code;
        if (!/^[0-9]{7}$/.test(codeField.value)) {
          if (codeField.closest('details')) codeField.closest('details').open = true;
          codeField.reportValidity();
          return;
        }
        sectionDraft = { form: button.form, content: Array.from(dialog.childNodes), scroll: dialog.scrollTop };
        catalogDialog(id, codeField.value);
        break;
      }
      case 'back-to-course': restoreSectionDraft(); break;
      case 'edit': editDialog(getCourse(id)); break;
      case 'catalog': catalogDialog(id, '', value); break;
      case 'set-gened': {
        const field = button.form.elements.group;
        field.value = 'gened';
        refreshSelectLabel(field);
        button.hidden = true;
        break;
      }
      case 'registry-code': {
        const form = dialog.querySelector('#catalog-form');
        form.elements.query.value = value;
        searchCatalog(form);
        break;
      }
      case 'catalog-more': searchCatalog(dialog.querySelector('#catalog-form'), true); break;
      case 'catalog-all': {
        const form = dialog.querySelector('#catalog-form');
        const group = form.elements['catalog-group'];
        group.value = 'all';
        if (selectTriggers.has(group)) refreshSelectLabel(group);
        searchCatalog(form);
        break;
      }
      case 'choose-catalog': chooseCatalog(Number(value), id); break;
      case 'manual': {
        const slot = getCourse(id);
        editDialog({ ...slot, id: id || '', term: slot?.term ?? state.term, name: '', status: 'planned', group: slot?.group || catalogGroup || 'free' });
        break;
      }
      case 'close': closeDialog(); break;
      case 'add-session':
        button.form.dataset.calendarEdited = 'yes';
        dialog.querySelector('#sessions').insertAdjacentHTML('beforeend', sessionFields());
        enhanceSelects(button.form);
        break;
      case 'add-exam':
        button.form.dataset.calendarEdited = 'yes';
        dialog.querySelector('#exams').insertAdjacentHTML('beforeend', examFields({ kind: value }));
        enhanceSelects(button.form);
        break;
      case 'remove-time':
        button.form.dataset.calendarEdited = 'yes';
        button.closest('.session-fields').remove();
        break;
      case 'pause-course': pauseCourse(button.form.dataset.id); break;
      case 'paused-courses': pausedDialog(); break;
      case 'restore-options': restoreOptions(id); break;
      case 'auto-credits': state.futureCredits = ''; save(); render(); break;
      case 'add-score': {
        const rows = scoreEntry().rows;
        if (rows.length >= 250) { notify('เพิ่มได้สูงสุด 250 รายการต่อวิชา'); break; }
        rows.push({ name: '', weight: '0', max: '100', score: '' });
        save();
        render();
        main.querySelector(`[data-score-row="${rows.length - 1}"][name="name"]`)?.focus();
        break;
      }
      case 'remove-score': scoreEntry().rows.splice(Number(value), 1); save(); render(); break;
      case 'export': exportData(); break;
      case 'discard-signout':
        event.preventDefault();
        if (confirm(window.TermNeeLocale.label('ออกจากระบบและละทิ้งการแก้ไขที่ยังไม่บันทึกในแท็บนี้ใช่ไหม?'))) signOut(true);
        break;
      case 'retry-sync': flushAccount(); break;
    }
  });

  document.addEventListener('submit', event => {
    const form = event.target;
    if (!form.dataset.form) return;
    event.preventDefault();
    switch (form.dataset.form) {
      case 'course': storeCourse(form); break;
      case 'catalog': searchCatalog(form); break;
      case 'section': applyCatalog(form); break;
      case 'settings': applySettings(form); break;
      case 'profile': storeProfile(form); break;
      case 'restore-course': restoreCourse(form); break;
    }
  });

  document.addEventListener('change', event => {
    const input = event.target;
    if (selectTriggers.has(input)) refreshSelectLabel(input);
    if (input.matches('[data-term-picker]')) {
      selectTerm(Number(input.value));
      focusField(document.getElementById(input.id));
    }
    if (input.id === 'score-course') { selectedScore = input.value; render(); focusField(document.getElementById(input.id)); }
    if (input.id === 'finish-time') { state.finishTime = input.value; save(); render(); focusField(document.getElementById(input.id)); }
    if (input.form?.dataset.form === 'settings' && input.name === 'years' && input.validity.valid) {
      const select = input.form.elements.yearOfStudy;
      const selected = Math.min(Number(select.value), Number(input.value));
      select.innerHTML = Array.from({ length: Number(input.value) }, (_, index) => option(index + 1, 'ปี '+(index + 1), selected)).join('');
      refreshSelectLabel(select);
    }
    if (input.form?.dataset.form === 'settings' && ['faculty', 'field', 'programKey', 'revision', 'track', 'yearOfStudy', 'period', 'year'].includes(input.name) && input.validity.valid) {
      const draft = { ...academicDraft(), ...Object.fromEntries(new FormData(input.form)) };
      if (input.name === 'faculty') draft.field = '';
      if (['faculty', 'field'].includes(input.name)) draft.programKey = '';
      if (['faculty','field','programKey','year'].includes(input.name)) draft.revision = '';
      if (['faculty','field','programKey','year','revision'].includes(input.name)) draft.track = '';
      settingsDialog(draft, input.name === 'faculty' && draft.faculty ? 'field' : input.name);
    }
    if (input.form?.dataset.form === 'course' && /^(session-|exam-|section$)/.test(input.name)) input.form.dataset.calendarEdited = 'yes';
  });

  // The backdrop and the dialog's own padding both target the dialog.
  function onDialogBackdrop(event) {
    if (event.target !== dialog || !dialog.open) return false;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right ||
      event.clientY < top || event.clientY >= bottom;
  }

  let pressedOutside = false;
  dialog.addEventListener('pointerdown', event => {
    pressedOutside = event.isPrimary && event.button === 0 && onDialogBackdrop(event);
  });
  dialog.addEventListener('pointercancel', () => { pressedOutside = false; });
  dialog.addEventListener('click', event => {
    const dismiss = pressedOutside && onDialogBackdrop(event);
    pressedOutside = false;
    if (dismiss) closeDialog();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) dialog.querySelector('#calendar-result')?.replaceChildren();
  });
  dialog.addEventListener('cancel', () => { sectionDraft = null; closeGradePanel(); });
  gradePanel.addEventListener('pointerdown', () => {
    pickerInteracting = true;
    clearTimeout(pickerTimer);
  });
  gradePanel.addEventListener('touchstart', () => {
    pickerInteracting = true;
    clearTimeout(pickerTimer);
  }, { passive: true });
  ['pointerup', 'pointercancel', 'touchend', 'touchcancel'].forEach(type => {
    document.addEventListener(type, () => {
      if (!pickerInteracting) return;
      clearTimeout(pickerTimer);
      pickerTimer = setTimeout(() => { pickerInteracting = false; }, 350);
    }, { passive: true });
  });
  document.addEventListener('focusin', event => {
    if (pickerInteracting) return;
    if (gradeAnchor && !gradePanel.contains(event.target) && event.target !== gradeAnchor) closeGradePanel();
  });
  document.addEventListener('keydown', event => {
    if (profileMenu.open && event.key === 'Escape') {
      profileMenu.open = false;
      profileMenu.querySelector('summary').focus();
    }
    if (gradeAnchor && event.key === 'Escape') {
      event.preventDefault();
      closeGradePanel(true);
    }
  });
  gradePanel.addEventListener('toggle', positionGradePanel, true);
  window.addEventListener('resize', positionGradePanel);
  window.visualViewport?.addEventListener('resize', positionGradePanel);
  window.visualViewport?.addEventListener('scroll', positionGradePanel);
  // Font loading and zoom can change individual tab widths after window.resize.
  if ('ResizeObserver' in window) {
    const navSizes = new ResizeObserver(placeNavIndicator);
    navSizes.observe(nav);
    nav.querySelectorAll('a').forEach(link => navSizes.observe(link));
  } else {
    window.addEventListener('resize', placeNavIndicator);
  }
  window.addEventListener('scroll', positionGradePanel, { passive: true });
  dialog.addEventListener('change', async event => {
    const input = event.target;
    if (input.form?.dataset.form !== 'profile') return;
    const preview = input.form.querySelector('[data-profile-preview]');
    const nameEl = input.form.querySelector('[data-photo-name]');
    const statusEl = input.form.querySelector('[data-profile-status]');
    if (input.name === 'photo') {
      const file = input.files?.[0];
      if (!file) return;
      if (statusEl) statusEl.textContent = '';
      if (nameEl) nameEl.textContent = `เลือกไฟล์แล้ว: ${file.name}`;
      const removeBox = input.form.elements.removePhoto;
      if (removeBox) removeBox.checked = false;
      try {
        const dataUrl = await profilePhoto(file);
        if (preview) preview.innerHTML = `<img src="${dataUrl}" alt="">`;
      } catch {
        if (statusEl) statusEl.textContent = 'ใช้รูป JPG, PNG, WebP หรือ GIF ขนาดไม่เกิน 6 MB';
      }
    } else if (input.name === 'removePhoto' && preview) {
      if (input.checked) {
        preview.textContent = preview.dataset.initials || 'TN';
        if (nameEl) nameEl.textContent = 'จะลบรูปเมื่อกดบันทึก';
      } else if (accountState.student.photo) {
        preview.innerHTML = `<img src="${escape(accountState.student.photo)}" alt="">`;
        if (nameEl) nameEl.textContent = '';
      }
    }
  });
  dialog.addEventListener('invalid', event => {
    const details = event.target.closest('details');
    if (details) details.open = true;
  }, true);

  document.addEventListener('input', event => {
    const input = event.target;
    if (input.form?.dataset.form === 'settings' && input.name === 'year' && input.validity.valid) {
      const summary = input.form.querySelector('[data-academic-summary]');
      if (summary) summary.textContent = 'เมื่อกรอกปีเสร็จ ระบบจะตรวจรุ่นและแผนย่อยอีกครั้ง';
    }
    if (input.id === 'future-credits') {
      if (input.value && input.validity.valid) { state.futureCredits = input.value; save(); }
      updateHonorResult();
    }
    if (input.id === 'score-target') { scoreEntry().target = input.value; save(); updateScoreResult(); }
    if (input.dataset.scoreRow !== undefined) { scoreEntry().rows[Number(input.dataset.scoreRow)][input.name] = input.value; save(); updateScoreResult(); }
  });

  const signOutButton = document.querySelector('#sign-out');
  async function signOut(discard = false) {
    const button = signOutButton;
    button.disabled = true;
    try {
      if (!discard) await flushAccount();
      if (dirty && !discard) {
        dataDialog();
        notify('ยังบันทึกการแก้ไขไม่สำเร็จ');
        return;
      }
      const response = await fetch('/auth/signout', { method: 'POST', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('sign-out failed');
      dirty = false;
      location.replace('/');
    } catch {
      notify('ออกจากระบบไม่สำเร็จ ลองอีกครั้ง');
    } finally {
      button.disabled = false;
    }
  }
  signOutButton.addEventListener('click', () => signOut());
  document.querySelector('.skip').addEventListener('click', event => {
    event.preventDefault();
    main.focus();
  });
  window.addEventListener('hashchange', () => {
    if (!state) return;
    render(true);
    if (selectedPage === 'schedule') fillSchedule();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  window.addEventListener('beforeunload', event => {
    if (dirty || saving) { event.preventDefault(); event.returnValue = ''; }
  });
  setupInstall();
  loadAccount();
  document.fonts?.ready.then(placeNavIndicator);
})();

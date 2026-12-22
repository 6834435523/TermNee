// Presentation for the five study tools. Simulations operate on a detached snapshot.
window.createStudyTools = function ({dialog,openDialog,escape:esc,option,termOptions,termLabel,snapshot,calendarRequest}) {
  const api = window.StudyTools;
  const tr = (th,en) => document.documentElement.lang === 'en' ? en : th;
  const button = (action, name, id = '') => `<button type="button" class="button small secondary" data-act="${action}" data-id="${esc(id)}">${name}</button>`;
  const labels = {sim:'What If',flow:'Interactive Flowchart',finder:'GenEd Finder',calendar:'Google / Apple Calendar'};
  const icons = {sim:'M4 5h4l8 14h4m-4-4 4 4-4 4M4 19h4l3-5m2-4 3-5h4m-4-4 4 4-4 4',flow:'M12 8v4M5 16v-4h14v4M9 2h6v6H9zM2 16h6v6H2zm14 0h6v6h-6z',finder:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7 10h6m-3-3v6',calendar:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-8 8 3 3 5-5'};
  function bar(...actions) {
    return `<div class="study-actions">${actions.map(k=>button(k,`<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="${icons[k]}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg>${labels[k]}`)).join('')}</div>`;
  }
  const courseText = c => [c.code,c.name].filter(Boolean).join(' ');
  const selectCourse = (rows, selected) => `<label>${tr('รายวิชา','Course')}<select name="study-course">${rows.map(c=>option(c.id,courseText(c)+' · '+termLabel(c.term),selected)).join('')}</select></label>`;
  function start(id) {
    const info = snapshot();
    const rows = info.rows.filter(c=>c.code);
    const chosen = rows.find(c=>c.id===id) || rows.find(c=>c.term===info.term) || rows[0];
    return {...info, rows,chosen};
  }
  function graph(id) {
    const {rows,chosen,source,linked} = start(id);
    if (!chosen) return openDialog('Interactive Flowchart',tr('ยังไม่มีรายวิชาในแผน','No courses in your plan yet.'));
    const edge = api.related(rows,chosen.code);
    const node = c => `<button type="button" class="flow-node" data-act="flow" data-id="${esc(c.id)}"><small>${esc(c.code)} · ${termLabel(c.term)}${window.PlannerMath.isPassed(c.grade)?' ✓':''}</small><strong lang="en">${esc(c.name)}</strong></button>`;
    const strip = (items,label) => items.length ? `<div class="flow-group"><h3>${label}</h3><div class="flow-list">${items.map(node).join('')}</div></div>` : '';
    const older = edge.before.filter(c=>c.id);
    const note = linked ? tr('ใช้เงื่อนไขที่บันทึกในแผนคอมสหกิจเท่านั้น โปรดตรวจคู่มือก่อนลงทะเบียน','Based on saved ComSci co-op links. Check the handbook before registering.') :
      tr('ยังไม่มีข้อมูลวิชาบังคับก่อนสำหรับแผนนี้ เลือกดูรายวิชาและลองย้ายเทอมได้','No prerequisite data for this plan. You can browse courses and simulate a move.');
    openDialog('Interactive Flowchart',`<div class="stack study-panel">${selectCourse(rows,chosen.id)}
      <div class="flow-map">${strip(older,tr('ต้องเรียนก่อน','Prerequisites'))}
      ${older.length?'<div class="flow-arrow">↓</div>':''}
      <div class="flow-center"><small>${esc(chosen.code)} · ${termLabel(chosen.term)} · ${chosen.credits} cr.</small><strong lang="en">${esc(chosen.name)}</strong></div>
      ${edge.after.length?'<div class="flow-arrow">↓</div>':''}${strip(edge.after,tr('วิชาที่เรียนต่อได้เมื่อครบเงื่อนไข','Next courses, subject to other requirements'))}</div>
      ${linked && !edge.before.length && !edge.after.length?`<p class="helper">${tr('ไม่พบเส้นเชื่อมสำหรับวิชานี้ในข้อมูลที่มี','No recorded links for this course.')}</p>`:''}
      <p class="helper">${note} ${source?`<a href="${esc(source)}" target="_blank" rel="noopener">${tr('ดูต้นฉบับ','Source')}</a>`:''}</p>
      <div class="actions">${button('sim','What If →',chosen.id)}</div></div>`);
    dialog.querySelector('[name=study-course]').onchange = e => graph(e.target.value);
  }

  function simulate(id) {
    const {rows,chosen,all,linked} = start(id);
    if (!chosen) return openDialog('What If Simulator',tr('ยังไม่มีวิชาให้จำลอง','Add a course to simulate a change.'));
    openDialog('What If Simulator',`<div class="stack study-panel" id="simulation">
      <p class="helper">${tr('ทดลองได้โดยไม่เปลี่ยนแผนหรือเกรดจริง','Your real plan and grades will not change.')}</p>
      ${selectCourse(rows,chosen.id)}
      <label>${tr('ถ้าฉัน…','What if I…')}<select name="scenario">${option('W',tr('ถอนวิชา (W)','Withdraw (W)'),'W')}${option('F',tr('ได้ F','Fail (F)'))}${option('move',tr('ย้ายเทอม','Move to another term'))}</select></label>
      <div id="move-term" hidden><label>${tr('เทอมใหม่','New term')}<select name="destination">${termOptions(chosen.term)}</select></label></div>
      <div class="stack" id="sim-result" aria-live="polite"></div></div>`);
    const box = dialog.querySelector('#simulation');
    const num = n=>n==null?'—':n.toFixed(2);
    const update = () => {
      const selected = rows.find(c=>c.id===box.querySelector('[name=study-course]').value);
      const action = box.querySelector('[name=scenario]').value;
      const destination = Number(box.querySelector('[name=destination]').value);
      box.querySelector('#move-term').hidden = action!=='move';
      const out = box.querySelector('#sim-result');
      if (action==='move' && destination===selected.term) {
        out.textContent=tr('เลือกเทอมปลายทางที่ต่างจากเดิม','Choose a different term.');
        return;
      }
      const r = api.simulate(all,selected.id,action,destination);
      const list = (label,items) => items.length ? `<div><h3>${label} · ${items.length}</h3>${items.map(c=>`<div class="impact-item"><span><strong lang="en">${esc(c.name)}</strong><small>${termLabel(c.term)}${c.needs?' · '+tr('ขาด ','Needs ')+c.needs.join(', '):''}</small></span>${button('flow','↗ '+esc(c.code),c.id)}</div>`).join('')}</div>`:'';
      out.innerHTML=`<div class="sim-summary"><div>GPAX<strong>${num(r.before)} → ${num(r.after)}</strong></div>${r.terms.map(t=>`<div>${termLabel(t.term)}<strong>${t.before} → ${t.after} cr.</strong></div>`).join('')}</div>
        ${list(tr('วิชาที่อาจต้องเลื่อน','Newly affected'),r.affected)}
        ${list(tr('วิชาที่กลับมาตรงเงื่อนไข','Resolved'),r.resolved)}
        ${r.existing.length?`<p class="helper">${tr('เงื่อนไขไม่ครบอยู่ก่อนแล้ว','Existing prerequisite gaps')} · ${r.existing.length}</p>`:''}
        <p class="callout">${!linked?tr('ยังไม่มีข้อมูลวิชาบังคับก่อนของแผนนี้ จึงคำนวณได้เฉพาะเกรดและหน่วยกิต','Prerequisites unavailable. Only grades and credit loads are simulated.'):
        r.affected.length?tr('ตรวจลำดับวิชาใหม่ รวมถึงแผนสหกิจถ้าเกี่ยวข้อง','Review affected terms and co-op timing where applicable.'):
        tr('ไม่พบผลกระทบเพิ่มในเส้นเชื่อมที่มี','No additional impact in recorded links.')}</p>
        <p class="helper">${tr('หน่วยกิตรวมช่องเลือกในแผน GPAX ใช้เกรดที่กรอกกับกรณีจำลอง สมมติวิชาอื่นที่ยังไม่ทราบผลสอบผ่านตามแผน ไม่ยืนยันการเปิดวิชาหรือวันจบ','Loads include planned slots. GPAX uses recorded grades and this scenario. Other unfinished courses are assumed to pass for prerequisite checks. Offerings and graduation dates are not predicted.')}</p>`;
    };
    box.addEventListener('change',update);
    update();
  }

  function finder() {
    return `<div class="finder-options stack" data-verbatim>
      <div class="fields"><label>${tr('กลุ่ม Gen Ed','Gen Ed area')}<select name="area">${[['',tr('ทุกกลุ่ม','All areas')],['SO',tr('สังคมศาสตร์','Social sciences')],['HU',tr('มนุษยศาสตร์','Humanities')],['SC',tr('วิทย์และคณิต','Science and mathematics')],['IN',tr('สหศาสตร์','Interdisciplinary')]].map(([v,n])=>option(v,n,'')).join('')}</select></label>
      <label>${tr('เรียนเฉพาะวัน','Only on')}<select name="day">${option('',tr('ทุกวัน','Any day'),'')}${tr(['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'],['Mon','Tue','Wed','Thu','Fri','Sat','Sun']).map((d,i)=>option(i,d,'')).join('')}</select></label>
      <label>${tr('เริ่มตั้งแต่','From')}<input type="time" name="from"></label><label>${tr('สิ้นสุดไม่เกิน','Until')}<input type="time" name="to"></label></div>
      <label class="study-check"><input type="checkbox" name="free" checked> ${tr('ตัดเซกชันที่ชนเวลาเรียนหรือสอบ','Exclude class and exam conflicts')}</label>
      <p class="helper">${tr('ตรวจเฉพาะเวลาที่ทราบ วิชาที่ยังไม่มีเวลาจะมีคำเตือนและซ่อนเมื่อกรองวันหรือเวลา โปรดตรวจที่นั่งและหมวดวิชากับคณะ','Only known times are checked. Untimed sections are flagged and hidden when you filter by day or time. Check seats and eligibility.')}</p>
      </div>`;
  }
  function filter(course,q,busy) {
    if (busy.some(c=>c.code===course.code)) return false;
    const timed = api.fittingSections(course,busy,q);
    // CU Get Reg can list active sections without meetings (e.g. 2604365).
    // Keep them distinguishable and never count them as a verified time match.
    const unknown = course.sections.filter(s=>!s.closed && !s.sessions.length);
    const noTimeFilter = !q.day && !q.from && !q.to;
    const conflict = q.free && course.exams.some(e=>busy.some(c=>c.exams?.some(x=>
      x.date===e.date && x.start<e.end && e.start<x.end)));
    course.unverified = !timed.length && unknown.length>0 && noTimeFilter &&
      (!q.area || q.area===course.genEdType) && !conflict;
    course.sections = course.unverified ? unknown : timed;
    return !!course.sections.length;
  }
  function result(course) {
    if (course.unverified) return `<div class="finder-times"><p class="callout warn">${tr('ยังไม่มีเวลาเรียน จึงตรวจเวลาเรียนชนไม่ได้','Class times unknown. Class conflicts cannot be checked.')} · Sec ${esc(course.sections.map(s=>s.number).join(', '))}</p></div>`;
    const text = course.sections.slice(0,3).map(s=>'Sec '+s.number+' · '+s.sessions.map(m=>['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][m.day]+' '+m.start+'–'+m.end).join(', '));
    return `<div class="finder-times">${esc(course.genEdType || '')} ${text.map(t=>`<p>${esc(t)}</p>`).join('')}
      ${!course.exams.length?tr('ยังไม่มีเวลาสอบ','Exam time unknown'):course.exams.map(e=>esc(e.date+' '+e.start+'–'+e.end)).join(' · ')}</div>`;
  }

  function tick() {
    for (const el of document.querySelectorAll('[data-countdown]')) {
      const r = api.countdown(el.dataset);
      if (!r) continue;
      el.dataset.status = r.status;
      const value = r.status==='past'?tr('สอบแล้ว','Ended'):r.status==='active'?tr('กำลังสอบ','In progress'):
        tr('อีก ','In ')+(r.days?r.days+tr(' วัน ','d '):'')+(r.hours?r.hours+tr(' ชม. ','h '):'')+r.minutes+tr(' นาที','m');
      if (el.textContent!==value) el.textContent=value;
    }
  }
  setInterval(tick,30000);
  document.addEventListener('visibilitychange',tick);
  document.querySelector('[data-language]')?.addEventListener('click',tick);
  function countdown(e) {
    return `<span class="exam-clock" data-verbatim data-countdown data-date="${esc(e.date)}" data-start="${esc(e.start)}" data-end="${esc(e.end)}"></span>`;
  }

  async function calendar() {
    const {term,busy,range} = snapshot();
    openDialog('Google / Apple Calendar',`<div id="calendar-tools" class="stack study-panel" data-verbatim>
      <strong>${esc(window.TermNeeLocale.label(termLabel(term,true)))} · Asia/Bangkok</strong>
      <div class="stack" id="subscription"></div>
      <label class="study-check"><input name="classes" type="checkbox" checked> ${tr('คาบเรียนซ้ำรายสัปดาห์','Weekly classes')}</label>
      <div class="fields"><label>${tr('วันเริ่มเรียน','First day')}<input name="from" type="date" value="${range?.[0]||''}"></label><label>${tr('วันสุดท้าย','Last day')}<input name="to" type="date" value="${range?.[1]||''}"></label></div>
      <label class="study-check"><input name="exams" type="checkbox" checked> ${tr('การสอบตามวันที่ระบุในเทอม','Exams on their recorded dates')}</label>
      <p class="helper">${tr('ตรวจช่วงเรียนก่อนสร้าง คาบซ้ำทุกสัปดาห์รวมวันหยุด ใช้เฉพาะรายการที่มีเวลา รวมเซกชันแนะนำในตาราง','Check dates first. Classes repeat weekly including holidays. Only timed entries are included, including suggested sections.')}</p>
      <p class="callout warn">${tr('ลิงก์ซิงก์เปิดให้ทุกคนที่มีลิงก์อ่านชื่อวิชา เวลา เซกชัน และห้องของเทอมนี้ได้ ไม่รวมเกรด เก็บลิงก์ไว้เป็นส่วนตัว','Anyone with the sync link can see titles, times, sections and rooms for this term, never grades. Keep the link private.')}</p>
      <div class="actions"><button class="button small" type="button" id="subscribe" disabled>${tr('สร้างลิงก์ซิงก์','Create sync link')}</button>
      <button class="button small secondary" id="ics" type="button">${tr('ดาวน์โหลด .ics (Apple / Google Calendar)','Download .ics (Apple / Google)')}</button></div>
      <div class="stack" role="status" id="calendar-result"></div></div>`);
    const box = dialog.querySelector('#calendar-tools');
    const field = n => box.querySelector('[name='+n+']');
    const out = box.querySelector('#calendar-result');
    const make = box.querySelector('#subscribe');
    const status = box.querySelector('#subscription');
    const failed = () => { out.textContent=tr('ซิงก์ไม่ได้ ตรวจว่าแผนบันทึกแล้วและลองอีกครั้ง','Could not sync. Check the plan has saved and retry.'); };
    let enabled = false;
    function show(active,settings) {
      enabled=active;
      make.disabled=false;
      make.textContent=active?tr('แทนที่ลิงก์เดิม','Replace link'):tr('สร้างลิงก์ซิงก์','Create sync link');
      status.innerHTML=active?`<div class="row wrap"><span>${tr('กำลังแชร์','Sharing')} · ${esc(window.TermNeeLocale.label(termLabel(settings.term)))} · ${settings.year+Math.floor(settings.term/3)}</span>
        <button class="text-button" id="revoke" type="button">${tr('ยกเลิกลิงก์','Revoke link')}</button></div>`:'';
      if (active) status.querySelector('button').onclick=async()=>{
        if(!confirm(tr('ปิดการเข้าถึงจากลิงก์เดิม? รายการที่นำเข้าไว้แล้วอาจยังอยู่','Revoke access? Previously imported events may remain.')))return;
        try {await calendarRequest('DELETE');show(false);out.textContent=tr('ปิดลิงก์แล้ว','Link revoked');}catch{failed();}
      };
    }
    async function create(sync) {
      const opts = {term,classes:field('classes').checked,exams:field('exams').checked,from:field('from').value,to:field('to').value};
      if (opts.classes && !TermNeeCalendar.validRange(opts.from,opts.to)) {
        out.textContent=tr('เลือกวันเริ่มและสิ้นสุดภายในหนึ่งปี','Choose valid dates within one year.');return;
      }
      const file=TermNeeCalendar.calendar(busy,opts);
      if (!file.count) {out.textContent=tr('ไม่มีคาบหรือเวลาสอบในรายการที่เลือก','No timed events for this selection.');return;}
      if (!sync) {
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([file.text],{type:'text/calendar;charset=utf-8'}));
        a.download='term-nee.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);return;
      }
      if (enabled && !confirm(tr('แทนที่ลิงก์ของบัญชีนี้? ลิงก์เก่าจะหยุดอัปเดต','Replace your account link? The old one will stop updating.'))) return;
      make.disabled=true;
      try {
        const {path,year}=await calendarRequest('POST',opts);
        if (!box.isConnected) return;
        show(true,{term,year});
        out.innerHTML=`<label>${tr('คัดลอกตอนนี้ ลิงก์แสดงครั้งเดียว','Copy now. This link is shown once.')}<input readonly></label>
          <div class="actions"><button class="button secondary small" type="button">${tr('คัดลอกลิงก์','Copy link')}</button>
          <a target="_blank" rel="noreferrer" href="https://calendar.google.com/calendar/u/0/r/settings/addbyurl">Google Calendar ↗</a>
          <a data-apple-cal href="#">Apple Calendar ↗</a></div>
          <p class="helper">${tr('Google: ปฏิทินอื่น → เพิ่มจาก URL แล้ววางลิงก์ · Apple (iPhone/iPad/Mac): แตะ Apple Calendar ↗ เพื่อเพิ่มอัตโนมัติ หรือกดดาวน์โหลดไฟล์ .ics','Google: Other calendars → From URL · Apple (iPhone/iPad/Mac): tap Apple Calendar ↗ to subscribe, or download the .ics file.')}</p>`;
        const input=out.querySelector('input');
        const fullUrl=new URL(path,location.origin).href;
        input.value=fullUrl;
        const appleLink=out.querySelector('[data-apple-cal]');
        if(appleLink) appleLink.href=fullUrl.replace(/^https?:/,'webcal:');
        out.querySelector('button').onclick=async e=>{
          const b=e.currentTarget;
          input.select();
          try {await navigator.clipboard.writeText(input.value);b.textContent=tr('คัดลอกแล้ว','Copied');} catch {input.focus();input.select();}
        };
      } catch {failed();} finally {make.disabled=false;}
    }
    make.onclick=()=>create(true);
    box.querySelector('#ics').onclick=()=>create(false);
    try {const result=await calendarRequest('GET');show(result.enabled,result.settings);} catch {failed();}
  }
  return {graph,simulate,bar,finder,filter,result,tick,countdown,calendar};
};

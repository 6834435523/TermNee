(() => {
  'use strict';
  const {programs, plans} = window.OfficialData;
  const {courses, flowchart, source} = window.Curriculum;
  const templates = {...window.ChulaFoundationPlans, ...window.ChulaPrograms.templates};
  const byId = new Map();
  const byRevision = new Map();
  const labels = {required:'บังคับ', language:'ภาษา', gened:'Gen Ed', special:'Gen Ed พิเศษ', major:'เลือกสาขา', elective:'เลือก', free:'เสรี', coop:'สหกิจ'};
  function register(a) {
    const blocks = [];
    const rows = [], selections = {};
    function add(year, period, items) {
      if (!items?.length) return;
      const term = period === 'annual' ? null : 3 * (year-1) + period;
      blocks.push({year, period, term, items});
      if (term === null) return;
      for (const [code,name,credits,kind,max] of items) {
        const group = kind === 'elective' ? 'major' : kind;
        if (!code) (selections[term] ||= []).push([group, credits, name, max]);
        else if (a.yearCourse?.code===code) {
          // Keep the workload in both cards, register the full course only once.
          if (term===a.yearCourse.term) rows.push({code,name,credits:a.yearCourse.credits,group,term});
        } else rows.push({code,name,credits,group,term});
      }
    }
    const program = programs.find(p => p.key === a.key);
    const rev = program.revisions.find(r => r.id === a.rid);
    for (let y=1;y<=rev.years;y++) {
      add(y, 'annual', a.annual?.[y]);
      add(y, 0, a.terms[2*y-2]);
      add(y, 1, a.terms[2*y-1]);
      add(y, 2, a.summers?.[y]);
      // A summer placement may be registered for credit in a later semester.
      if (a.summerActivity?.[y] && !a.summers?.[y]?.length)
        blocks.push({year:y, period:2, term:3*y-1, items:[], activity:a.summerActivity[y]});
    }
    const plan = {...a, blocks, rows, selections};
    if(a.genEdRequirement!=null){
      const planned=blocks.flatMap(b=>b.items)
        .filter(r=>['gened','language','special'].includes(r[3]))
        .reduce((sum,r)=>sum+r[2],0);
      plan.genEdPlanned=planned;
      const extra=planned-a.genEdRequirement;
      plan.note='Gen Ed ตามโครงสร้าง '+a.genEdRequirement+' นก. • ในผัง '+planned+' นก.'+
        (extra>0?' (เพิ่ม '+extra+' นก. ในผัง เกณฑ์จบคงเดิม)':'')+' • '+a.note;
    }
    if(byId.has(a.id)) throw new Error('Duplicate study path '+a.id);
    const key = a.key + ':' + a.rid;
    if (!byRevision.has(key)) byRevision.set(key, []);
    byRevision.get(key).push(plan);
    byId.set(a.id,plan);
  }
  plans.forEach(register);
  const cs = programs.find(p=>p.key==='3377');
  register({key:cs.key,rid:'4795',revision:2566,id:'coop',track:'เอกเดี่ยว แบบสหกิจศึกษา',
    source:flowchart,source2:source,intakeSources:['https://drive.google.com/file/d/1oQ1wlsSyS-lnxP-1INQGVpeDsSP7wdkE/view'],intakes:[2566],from:2566,
    summerActivity:{3:'เริ่มสหกิจศึกษา • ลงทะเบียน 2301498 ปี 4 ภาคต้น'},
    goal:136,total:136,note:'ใช้ผัง ม.ค. 2569 แทนการแบ่งช่องเลือกและ Gen Ed ในตาราง ต.ค. 2568 • เริ่มสหกิจศึกษาฤดูร้อนปี 3 ลงทะเบียนปี 4 ภาคต้น • Gen Ed V และ VI เป็นช่องสำหรับกลุ่มพิเศษในแอป',
    ...groupCourses(courses,4)});
  function groupCourses(list,years) {
    const at = n => list.filter(row=>row.term===n).map(row=>[row.code || '', row.name || row.code, row.credits, row.group || 'required']);
    return {terms:Array.from({length:2*years},(_,i)=>at(3*Math.floor(i/2)+i%2)),
      summers:Object.fromEntries(Array.from({length:years},(_,i)=>[i+1,at(i*3+2)]))};
  }
  // Keep v21 templates available as partial references only when no replacement was found.
  for (const p of programs) for (const rev of p.revisions) {
    const old=templates[rev.id];
    if (!old || (byRevision.has(p.key+':'+rev.id) && !old.intake)) continue;
    const list=[...old.rows];
    for (const [term,choices] of Object.entries(old.selections||{}))
      for (const [group,credits,name] of choices) list.push({term:Number(term),name:name||labels[group],credits,group});
    register({key:p.key,rid:rev.id,id:'legacy'+rev.id,revision:rev.year,track:'ข้อมูลเดิมบางส่วน',legacy:true,partial:true,
      source:old.source,intakes:old.intake?[old.intake]:[],note:'ข้อมูลที่มีในรุ่น 21 ยังไม่ได้ตรวจซ้ำครบทุกภาคและทุกหมวด รหัสที่ไม่มีชื่อคงไว้ตามข้อมูลเดิม',...groupCourses(list,rev.years)});
  }
  const all = (program,rev) => byRevision.get(program?.key+':'+rev?.id)||[];
  function matches(a,year) {
    if (a.from) return year>=a.from;
    if (a.startOnly || a.evidenceOnly || !a.intakes.length) return true;
    return a.intakes.includes(year);
  }
  function timing(a,year) {
    if (a.from) return 'ปีเข้า '+a.from+' เป็นต้นไป';
    if (!a.intakes.length) return 'ยังไม่ยืนยันช่วงปีรับเข้า • ตรวจฉบับกับคณะก่อนใช้';
    const range=[...new Set([a.intakes[0],a.intakes.at(-1)])].join('–');
    if (a.startOnly) return 'เปิดสอน '+range+' • ยังไม่ยืนยันปีสิ้นสุด';
    if (a.evidenceOnly) return 'หลักฐานรายรุ่น '+range+' • ยังไม่ยืนยันช่วงทั้งหมด';
    return (a.planned?'ตามแผนรับ ':'ปีเข้า ')+range;
  }
  function choice(program,rev,year) {
    const applicable = !!rev && year>=rev.year && (!rev.last || year<=rev.last);
    const options = applicable ? all(program,rev).filter(a=>matches(a,year)) : [];
    options.sort((a,b)=>Number(b.intakes.includes(year))-Number(a.intakes.includes(year)));
    return {applicable,options};
  }
  function forPlan(plan) {
    if (plan.planMode==='comsci') return byId.get('coop');
    const {programKey,revision}=plan.profile||{};
    const p=programs.find(p=>p.key===programKey);
    const rev=p?.revisions.find(r=>r.id===revision);
    const id=plan.planMode.split('-').at(-1);
    return choice(p,rev,plan.year).options.find(a=>a.id===id || (a.legacy && plan.planMode.startsWith('personal-') && plan.seededTemplate));
  }
  function canSeed(a,year) {
    return !!a && !a.partial && !a.discrepancies?.length && (a.from && year>=a.from || a.intakes.includes(year));
  }
  window.StudyPaths={programs,byId,labels,all,timing,choice,forPlan,canSeed};
})();

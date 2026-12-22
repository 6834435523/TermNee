const test = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
for (const script of ['curriculum','program-directory','foundation-plans','official-data','study-paths','plan-data'])
  require('./dist/'+script+'.js');
const {byId,programs,choice,forPlan,canSeed} = StudyPaths;
const data = TermNeePlanData;
const tracks = [...byId.values()];
const find = (name,year) => tracks.filter(a=>a.program===name && a.revision===year);
const sum = items => items.reduce((v,r)=>v+r[2],0);
test('all program and revision identifiers from v21 still resolve',()=>{
  for (const old of ChulaPrograms.programs) {
    const p=programs.find(p=>p.key===old.key);
    assert.equal(new Set(p.revisions.map(r=>r.id)).size,p.revisions.length);
    for (const r of old.revisions) assert.ok(p.revisions.some(x=>x.id===r.id));
  }
  assert.equal(new Set(OfficialData.plans.map(x=>x.id)).size,OfficialData.plans.length);
});
test('document rows, elective slots, year blocks, credits and references',()=>{
  for(const a of tracks){
    assert.match(a.source,/^https?:\/\//);
    assert.ok(a.track);
    const p=programs.find(p=>p.key===a.key), rev=p.revisions.find(r=>r.id===a.rid);
    assert.ok(rev);
    assert.equal(a.blocks.flatMap(b=>b.items).length,[...a.terms,...Object.values(a.summers||{}),...Object.values(a.annual||{})].flat().length);
    for(const b of a.blocks) {
      assert.ok(b.year<=rev.years && b.year>=1);
      for(const [code,name,credit,group,max] of b.items) {
        if(code)assert.match(code,/^\d{7}$/);
        assert.ok(name && StudyPaths.labels[group]);
        assert.ok(Number.isFinite(credit) && credit>=0 && credit<=24);
        if(max!=null)assert.ok(max>=credit);
      }
    }
    if(!a.partial && !a.discrepancies?.length && a.id!=='coop'){
      for(let y=1;y<=rev.years;y++){
        const year=a.blocks.filter(b=>b.year===y);
        assert.ok(year.some(b=>b.period==='annual') || [0,1].every(i=>year.some(b=>b.period===i)));
      }
      const all=a.blocks.flatMap(b=>b.items);
      if(a.sharedYear){
        assert.equal(sum(a.unplaced),a.sharedCredits);
        assert.ok(a.blocks.some(b=>b.year===a.sharedYear));
        all.push(...a.unplaced);
      }
      const planned=a.planCredits??a.goal;
      assert.ok(sum(all)<=planned && all.reduce((v,r)=>v+(r[4]??r[2]),0)>=planned, a.track);
    }
  }
});
test('round trip each track and year including old user records',()=>{
  const saved={...data.initial('personal-3914-3914-2565',2565),profile:{programKey:'3914',revision:'3914',faculty:'economics',program:'เศรษฐศาสตร์',years:4,totalCredits:131,system:'S'},records:{'u-old':{name:'วิชาเดิม',term:1,code:'0123101',credits:3,group:'gened',status:'completed',grade:'A',expected:'',section:'1',sessions:[],exams:[],scheduleEdited:true}},additions:[{id:'u-old'}],scores:{'u-old':{target:'80',rows:[]}}};
  for(const a of tracks){
    const p=programs.find(x=>x.key===a.key), rev=p.revisions.find(r=>r.id===a.rid);
    const year=a.intakes[0]||rev.year;
    const mode='path-'+p.key+'-'+year+'-'+a.id;
    const plan=data.initial(mode,year);
    plan.profile=data.profile({faculty:p.faculty,programKey:p.key,program:p.name,revision:a.rid,years:rev.years,totalCredits:a.goal||rev.credits||''});
    for(const [i,row] of a.rows.entries()){
      const id='u-'+i;
      plan.additions.push({id});
      plan.records[id]={...row,name:row.name||row.code,status:'pending',sessions:[],exams:[]};
    }
    const body={plans:{[mode]:plan,[saved.planMode]:saved},activePlan:mode};
    const copy=data.accountPlans(JSON.parse(JSON.stringify(body)));
    assert.equal(forPlan(copy.plans[mode])?.id,a.id,a.track+' '+a.rid);
    assert.deepEqual(copy.plans[saved.planMode],saved);
    if(a.partial||a.discrepancies?.length)assert.ok(!canSeed(a,year));
  }
  assert.throws(()=>data.validate({...saved,planMode:'path-3914-2565-invalid'}));
});
test('intake rules are specific to revision and cohort',()=>{
  function ids(key,rid,year){
    const p=programs.find(x=>x.key===key);
    return choice(p,p.revisions.find(r=>r.id===rid),year).options;
  }
  assert.equal(ids('3635','4068',2565)[0].total,142);
  assert.equal(ids('3635','4068',2566).length,0);
  assert.notEqual(ids('3914','3914',2565)[0].id,ids('3914','3914',2566)[0].id);
  assert.equal(ids('3914','3914',2569).length,0);
  assert.equal(ids('3914','d2569',2569).length,2);
  assert.equal(ids('3361','3361',2566).length,0);
  assert.equal(ids('3875','4925',2567).length,0);
  assert.equal(ids('3875','4925',2568).length,1);
  assert.equal(ids('3400','3400',2565).length,1);
  assert.equal(ids('3400','3400',2566).length,0);
});
test('semesters, summer and annual placements match faculty tables',()=>{
  const a=find('ทันตแพทยศาสตร์',2566)[0];
  assert.equal(a.terms.length,12);assert.equal(Object.keys(a.annual).length,6);assert.ok(a.summers[3]);
  assert.equal(a.goal,230);
  for(const p of find('แพทยศาสตร์',2567)){assert.equal(p.terms.length,6);assert.equal(Object.keys(p.annual).length,3);assert.equal(p.total,244)}
  assert.deepEqual(find('โภชนาการและการกำหนดอาหาร',2566).map(p=>p.total),[137,152,149]);
  assert.equal(find('สถาปัตยกรรม',2566)[0].terms.length,10);
  assert.equal(find('ภูมิสถาปัตยกรรม',2566)[0].summers[4][0][2],0);
  assert.deepEqual(find('วิศวกรรมเคมี',2565)[0].terms.map(sum),[17,19,19,18,17,16,18,16]);
  assert.equal(find('วิทยาศาสตร์การกีฬาและการออกกำลังกาย',2565)[0].blocks.length,0);
  assert.equal(find('คณิตศาสตร์',2566).length,5);
});

function matching(key, year) {
  const p=programs.find(p=>p.key===key);
  return p.revisions.flatMap(r=>choice(p,r,year).options);
}
const codes = term => term.map(r=>r[0]).filter(Boolean);
test('Marine Science separates both cohorts, three tracks and co-op options',()=>{
  const old=matching('3634',2565), current=matching('3634',2566);
  assert.equal(matching('3634',2560).length,0);
  assert.equal(old.length,3);
  assert.equal(current.length,6);
  assert.equal(matching('3634',2569).length,6);
  for(const a of [...old,...current]) {
    const recent=a.revision===2566, coop=a.track.includes('สหกิจ');
    assert.equal(a.terms.length,8);
    assert.equal(sum(a.terms.flat()),142);
    assert.equal(sum(a.terms.flat().filter(r=>['gened','special','language'].includes(r[3]))),30);
    assert.ok(codes(a.terms[2]).includes(recent?'2302270':'2302271'));
    assert.ok(codes(a.terms[3]).includes('2302272')===!recent);
    assert.ok(codes(a.terms[6]).includes(coop?'2300398':'2309408'));
    assert.ok(codes(a.terms[7]).includes(coop?'2309498':'2309499'));
    assert.equal(a.rows.some(r=>['2309222','2309231','2305312','2303435','2303436'].includes(r.code)),false);
    assert.equal(canSeed(a,recent?2568:2565),a.id!=='t3634256101');
    if(a.track.includes('สมุทรศาสตร์เคมี'))assert.ok(codes(a.terms[2]).includes('2303222'));
    assert.ok(!a.electives.some(r=>codes(a.terms.flat()).includes(r[0])));
  }
});
test('Geology has a distinct third-year summer field course',()=>{
  const old=matching('3488',2565)[0];
  assert.equal(old.revision,2561);
  assert.deepEqual(old.terms.map(sum),[18,21,18,20,19,17,12,10]);
  assert.equal(sum(old.terms.flat())+sum(old.summers[3]),139);
  assert.ok(codes(old.terms[1]).includes('2307101'));
  const a=matching('3488',2566)[0];
  assert.ok(codes(a.terms[0]).includes('2307101'));
  assert.equal(a.blocks.length,9);
  assert.deepEqual(a.terms.map(sum),[20,17,18,20,19,17,12,10]);
  assert.deepEqual(codes(a.summers[3]),['2307306']);
  assert.equal(a.rows.find(r=>r.code==='2307306').term,8);
  assert.equal(sum(a.summers[3]),4);
  assert.equal(sum(a.terms.flat().filter(r=>['gened','special','language'].includes(r[3]))),31);
});
test('CS uses the January 2026 charts for 66x, keeps 61x and registers year projects once',()=>{
  const old=matching('3377',2565), now=matching('3377',2566);
  assert.deepEqual(old.map(a=>sum(a.terms.flat())),[137,140,138]);
  assert.equal(now.length,5);
  for(const a of now){
    assert.equal(canSeed(a,2565),false);
    assert.ok(canSeed(a,2569));
    assert.equal(a.blocks.find(b=>b.term===8).items.length,0);
    assert.equal(sum(a.terms.flat()),a.goal);
    const coop=a.track.includes('สหกิจ');
    assert.ok(codes(a.terms[5]).includes(coop?'2300398':'2301397'));
    if(!coop){
      assert.deepEqual(a.terms.slice(-2).map(sum),[13.5,14.5]);
      assert.deepEqual(a.rows.filter(r=>r.code==='2301487').map(r=>[r.term,r.credits]),[[9,3]]);
    }
  }
  assert.equal(forPlan({planMode:'comsci'}).id,'coop');
});
test('Political Science adds the rows without changing the degree requirement',()=>{
  for(const a of matching('4049',2565)){
    assert.equal(sum(a.terms[7]),18);
    assert.equal(a.planCredits,138);
    assert.equal(a.goal,135);
    assert.ok(canSeed(a,2565));
  }
  assert.ok(matching('4049',2565).length>=2);
});
test('Materials uses the faculty web tables and separates Gen Ed targets from planned credits',()=>{
  const options=matching('4765',2568);
  assert.equal(options.length,6);
  for(const a of options){
    assert.equal(sum(a.terms.flat()),a.goal);
    const poly=a.track.includes('พอลิเมอร์'), coop=a.track.includes('สหกิจ');
    if(poly){
      assert.deepEqual(a.rows.filter(r=>r.code==='2311333').map(r=>r.term),[6]);
      assert.equal(sum(a.terms[4]),22);
    }
    assert.equal(codes(a.terms[6]).includes('2311498'),coop);
    assert.ok(canSeed(a,2568));
    assert.ok(codes(a.terms[poly?3:2]).includes(poly?'5500204':'5500240'));
    if(coop)assert.ok(codes(a.terms[5]).includes('2300398'));
    const genEd=sum(a.terms.flat().filter(r=>['gened','special','language'].includes(r[3])));
    assert.equal(genEd,poly&&!a.track.includes('เอก-โท')?33:30);
    assert.equal(a.genEdRequirement,30);
    assert.equal(a.genEdPlanned,genEd);
  }
});
test('Food Technology applies the shared elective minimum only once',()=>{
  assert.equal(matching('3411',2565).length,2);
  assert.equal(matching('3411',2571).length,0);
  const options=matching('3411',2570);
  assert.deepEqual(options.map(a=>a.goal),[130,135,131,136]);
  for(const a of options){
    const coop=a.track.includes('สหกิจ');
    assert.equal(sum(a.terms.flat())+(a.sharedCredits||0),a.goal);
    assert.equal(sum(a.terms[6].filter(r=>r[3]==='major')),coop?5:0);
    assert.equal(sum(a.unplaced),coop?0:5);
    assert.deepEqual(codes(a.terms[7]),['2314490',coop?'2314498':'2314499']);
    assert.equal(codes(a.terms[6]).includes('2300398'),coop);
    assert.equal(sum(a.terms.flat().filter(r=>['gened','special','language'].includes(r[3]))),30);
  }
});

require('./dist/prerequisite-data.js');
const links = require('./dist/study-tools.js');
test('every published condition has a matching study path, source and valid course codes',()=>{
  const seen = new Set();
  for (const doc of PrerequisiteSources) {
    assert.ok(doc.scopes.length && Object.keys(doc.rules).length);
    assert.equal(new URL(doc.source).protocol,'https:');
    for (const [id,key,rid] of doc.scopes) {
      const path = byId.get(id);
      assert.deepEqual([path.key,path.rid],[key,rid]);
      assert.ok(!seen.has(id));
      seen.add(id);
      const year = path.from || path.intakes[0] || path.revision;
      assert.equal(links.evidence(path,year),doc);
      assert.equal(links.evidence({...path,rid:'different'},year),undefined);
      assert.equal(links.evidence(path,path.revision-1),undefined);
    }
    for(const [target,rule] of Object.entries(doc.rules)){
      assert.match(target,/^\d{7}$/);
      assert.ok(doc.source.endsWith('.html') || Number.isInteger(rule.page) && rule.page>0);
      for (const [key,list] of Object.entries(rule)) {
        if (key==='page'||key==='consent') continue;
        assert.ok(['pre','co','concurrent','review','any'].includes(key));
        assert.ok(list.length && !list.includes(target));
        for (const code of list) assert.match(code,/^\d{7}$/);
      }
    }
  }
  for (const path of tracks) {
    const rows = links.graphRows([],path,links.evidence(path,path.intakes[0]||path.revision),r=>r.name);
    const codes = new Set(path.blocks.flatMap(b=>b.items.map(item=>item[0])).filter(Boolean));
    assert.equal(rows.length,codes.size);
    assert.ok(rows.every(c=>c.reference && codes.has(c.code)));
  }
});
test('different cohorts of the same economics revision do not share requirements',()=>{
  const old = byId.get('tf6f43f37f5'), newer = byId.get('t47f8506bed');
  assert.equal(old.rid,newer.rid);
  assert.equal(links.evidence(old,2566),undefined);
  assert.equal(links.evidence(newer,2565),undefined);
  assert.equal(links.evidence(old,2565).rules['2945113'],undefined);
  assert.deepEqual(links.evidence(newer,2566).rules['2945113'],{page:23,pre:['2945112']});
  assert.equal(links.evidence(byId.get('t3634256610'),2568),undefined);
});
test('new CS links override stale prerequisites without editing the saved course',()=>{
  const doc = links.evidence(byId.get('coop'),2568);
  const saved = {code:'2301275',prerequisites:['2301265','2301274']};
  assert.deepEqual(links.annotate(saved,doc).prerequisites,['2301173']);
  assert.deepEqual(links.annotate(saved,undefined).prerequisites,[]);
  assert.deepEqual(saved.prerequisites,['2301265','2301274']);
  assert.deepEqual(doc.rules['2301371'].pre,['2301274','2301265']);
  assert.deepEqual(doc.rules['2301498'].pre,['2300398']);
  assert.deepEqual(doc.rules['2301234'].co,['2301220']);
  assert.equal(links.evidence(byId.get('coop'),2565),undefined);
});
test('What If distinguishes co-requisites, simultaneous registration, alternatives and permission',()=>{
  const pair = (code,term,id=code)=>({code,term,id,credits:3});
  const a=pair('a',0), b=pair('b',0), c=pair('c',1);
  const gaps=(rule,rows)=>links.missing({...c,rule},rows,new Set());
  assert.deepEqual(gaps({co:['a']},[a]),[]);
  assert.deepEqual(gaps({concurrent:['a']},[a]),['a (CONCUR)']);
  assert.deepEqual(gaps({concurrent:['a']},[pair('a',1)]),[]);
  assert.deepEqual(gaps({any:['a','b']},[b]),[]);
  assert.deepEqual(gaps({any:['a','b']},[pair('b',1)]),['a / b']);
  assert.deepEqual(gaps({review:['a','b']},[]),[]);
  const rows=[a,{...b,rule:{co:['a']}},{...c,prerequisites:['b']}];
  assert.deepEqual(links.simulate(rows,'a','move',1).affected.map(r=>r.code),['b','c']);
  assert.deepEqual(links.related(rows,'a',true).paired,[rows[1]]);
  assert.equal(a.term,0);
});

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
      assert.ok(sum(all)<=a.goal && all.reduce((v,r)=>v+(r[4]??r[2]),0)>=a.goal, a.track);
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

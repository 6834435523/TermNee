// Generates a standalone, local, read-only audit of the same plans used in the app.
const fs=require('node:fs');
global.window=global;
for(const script of ['faculties','curriculum','program-directory','foundation-plans','official-data','study-paths'])require('./dist/'+script+'.js');
const paths=StudyPaths;
const units={...ChulaUnits.faculties,...ChulaUnits.otherUnits};
const cas='https://cas.reg.chula.ac.th/class/api/course-studies';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
const extra={
  '4098':['https://cuagri.chula.ac.th/%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B8%AA%E0%B8%B9%E0%B8%95%E0%B8%A3%E0%B8%97%E0%B8%B5%E0%B9%88%E0%B9%80%E0%B8%9B%E0%B8%B4%E0%B8%94%E0%B8%AA%E0%B8%AD%E0%B8%99/','พบหน้าแนะนำหลักสูตร แต่เปิดตรวจตารางเต็มในเล่มเดิมไม่ได้'],
  '4719':['https://www.faa.chula.ac.th/subjectmain/index/84','พบข้อมูลสาขา ไม่พบผังรายภาคที่ผูกกับฉบับนี้'],
  '2813':['https://www.dent.chula.ac.th/wp-content/uploads/2022/10/ddsstructureth.pdf','พบโครงสร้าง ยังขาดการจัดรายภาค'],
  '4789':['https://civil.eng.chula.ac.th/web/แผนการศึกษาตามรายวิชาเ/','หน้าแผนโยธาเริ่มปี 2 ไม่ยืนยันว่าปี 1 และรุ่นตรงกับหน้านี้'],
  '3375':['https://www.math.sc.chula.ac.th/th/program/undergraduate/mathematics/current-students/','ลิงก์แผน 2561 ที่เปิดได้เป็นแบบบันทึกผลการศึกษา ยังไม่ใช้กำหนดภาค'],
  '3873':['https://www.pharm.chula.ac.th/course-th/bachelors-degree/','พบหน้ารวมสาขา ยังไม่พบแผนรายภาคที่ยืนยันรุ่น'],
  '3874':['https://www.pharm.chula.ac.th/course-th/bachelors-degree/','พบหน้ารวมสาขา ยังไม่พบแผนรายภาคที่ยืนยันรุ่น'],
  '5066':['https://stat.cbs.chula.ac.th/images/courses/course_69.pdf','มีโครงสร้าง 126 หน่วยกิต ยังขาดการจัดรายภาค'],
  '5067':['https://stat.cbs.chula.ac.th/images/courses/course_69.pdf','มีโครงสร้างรายวิชา ยังขาดการจัดรายภาค'],
  '5068':['https://stat.cbs.chula.ac.th/images/courses/course_69.pdf','มีโครงสร้างรายวิชา ยังขาดการจัดรายภาค'],
};
const states=['รายภาคตามผัง','มีรายปีร่วมด้วย','ข้อมูลบางส่วน','รหัส ยอด หรือหมวดขัดแย้ง','โครงสร้างเท่านั้น','ผังเดิมยังไม่ตรวจซ้ำ','ยังขาดผัง'];
const rows=[];
const visible=new Set(), automatic=new Set();
function detail(items) {
  return `<ul>${items.map(([code,name,v,g,max])=>`<li><code>${esc(code||'—')}</code> ${esc(name)} · ${esc(paths.labels[g])} · ${v}${max!=null?'–'+max:''} นก.</li>`).join('')}</ul>`;
}
for(const p of paths.programs)for(const rev of p.revisions){
 const options=paths.all(p,rev);
 for(const a of options.length?options:[null]){
   const blocks=a?.blocks||[], annual=blocks.filter(b=>b.term===null).length;
   const summer=blocks.filter(b=>b.period===2&&p.system!=='T').length;
   const status=!a?6:a.legacy?5:!blocks.length?4:a.discrepancies?.length?3:a.partial?2:annual?1:0;
   const refs=[...new Set([a?.source,a?.source2,a?.intakeSource,...(a?.intakeSources||[]),extra[rev.id]?.[0]].filter(Boolean))];
   const seedable=a && a.rows.length && [a.from,...a.intakes].some(year=>year && paths.choice(p,rev,year).options.includes(a) && paths.canSeed(a,year));
   const info = [seedable?'เติมวิชาที่มีรหัสในแผนใหม่ได้เมื่อรุ่นตรง':blocks.length?'ดูผังอ้างอิง ยังไม่เติมอัตโนมัติ':'ยังไม่มีผังรายภาค',a?.note,...(a?.discrepancies||[]),extra[rev.id]?.[1],!a?'ยังขาดรายวิชาและ Gen Ed แยกภาค รวมถึงการยืนยันรุ่นและแผนย่อย':null].filter(Boolean).map(esc).join(' • ');
   const courses = blocks.map(b=>`<h4>ปี ${b.year} · ${b.term===null?'ตลอดปี':b.period===2&&p.system!=='T'?'ฤดูร้อน':'ภาค '+(b.period+1)}</h4>${b.activity?esc(b.activity):detail(b.items)}`).join('')+
     (a?.unplaced?.length?'<h4>ยังไม่กำหนดภาคเดียว</h4>'+detail(a.unplaced):'')+(a?.electives?.length?'<h4>รายการให้เลือก</h4>'+detail(a.electives):'');
   const org=units[p.faculty];
   if(blocks.length) visible.add(p.key);
   if(seedable) automatic.add(p.key);
   const ids=[rev.id,...rev.also||[]].filter(x=>!x.startsWith('d'));
   rows.push({org,program:p.key,rev:p.key+'-'+rev.id,status,year:rev.year,html:`<tr data-unit="${esc(org)}" data-status="${status}"><td>${esc(org)}<br><b>${esc(p.name)}</b><small>${esc(p.degree)} · ${esc(p.code)} · ${({S:'ทวิภาค',I:'นานาชาติ',T:'ตรีภาค'})[p.system]}</small></td>
   <td><b>${rev.year}</b> · ${rev.years} ปี<small>${a?.goal||rev.credits||'ไม่ระบุ'} นก.</small>${esc(a?paths.timing(a):'ไม่ยืนยันช่วงปีเข้า')}${rev.last?'<small>ทะเบียนสิ้นสุด '+rev.last+'</small>':''}</td>
   <td>${esc(a?.track||'ยังไม่ระบุ')}<small>${blocks.length?(blocks.length-annual-summer)+' ภาค'+(summer?' + ฤดูร้อน '+summer:'')+(annual?' + รายปี '+annual:''):''}</small></td>
   <td><strong class="s${status}">${states[status]}</strong><p>${info}</p>${courses?'<details><summary>ดูรายวิชาตามเอกสาร</summary>'+courses+'</details>':''}</td>
   <td>${refs.map((s,i)=>link(s,'เอกสาร '+(i+1))).join('<br>')}<small>${esc(a?.pages)}</small>${ids.length?link(cas+'?limit=500&offset='+Math.floor((Number(ids[0])-1)/500)*500,'ทะเบียน')+' '+ids.join(', '):'อิงเอกสารคณะ'}</td></tr>`});
 }
}
rows.sort((a,b)=>a.org.localeCompare(b.org,'th')||a.status-b.status||b.year-a.year);
if(rows.filter(r=>r.status!==6).length!==paths.byId.size) throw new Error('Report and planner differ');
const orgs=[...new Set(rows.map(x=>x.org))];
const counts=x=>states.map((_,s)=>x.filter(v=>v.status===s).length);
const stats=orgs.map(o=>{let x=rows.filter(v=>v.org===o);return [o,new Set(x.map(v=>v.program)).size,...counts(x)]});
const head=['คณะ / หน่วยงาน','หลักสูตรในแอป',...states];
const summary=[head,...stats].map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('');
const perFaculty=orgs.map(org=>{
 const list=paths.programs.filter(p=>units[p.faculty]===org);
 const names=items=>items.map(p=>esc(p.name)).join(' • ')||'—';
 const auto=list.filter(p=>automatic.has(p.key));
 const view=list.filter(p=>visible.has(p.key)&&!automatic.has(p.key));
 const missing=list.filter(p=>!visible.has(p.key));
 console.log(org,list.length,auto.length+view.length,auto.length);
 return '<tr><td>'+esc(org)+'</td><td>'+list.length+'</td><td>'+[auto,view,missing].map(items=>'<b>'+items.length+'</b><small>'+names(items)+'</small>').join('</td><td>')+'</td></tr>';
}).join('');
const output=`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Term Nee · ตรวจข้อมูลหลักสูตร</title>
<style>body{background:#f5f7fb;color:#192744;font:16px/1.6 system-ui,sans-serif;margin:2% auto;padding:0 3%;max-width:1540px}h1{font-size:clamp(23px,4vw,38px);line-height:1.25;margin-bottom:0}small{display:block;color:#526480}table{width:100%;border-collapse:collapse;background:white;font-size:14px}td,th{text-align:left;vertical-align:top;border:1px solid #dce4f2;padding:12px;overflow-wrap:anywhere}th,.stats tr:first-child{background:#20385f;color:white}td p{margin:.5em 0}h4{margin:.5em 0 0}summary,a{color:#234da5;cursor:pointer}ul{padding-left:1em}summary{font-weight:600}section{overflow:auto;margin:1em 0}nav{position:sticky;top:0;padding:12px 0;background:#f5f7fb;display:flex;flex-wrap:wrap;align-items:center;gap:8px}select,input{font:inherit;padding:8px;border:1px solid #c7d3e3;border-radius:8px;max-width:100%}strong{color:#9a5400}.s0,.s1{color:#106747}.s3{color:#aa263d}.s6{color:#606b83}#list{min-width:1020px;table-layout:fixed}#list th:nth-child(4){width:34%}#list th:nth-child(5){width:13%}.stats{min-width:880px}.stats td:not(:first-child){text-align:center}code{font-weight:bold} @media(max-width:660px){nav{position:static}#list,#list tbody,#list tr:not([hidden]),#list td{display:block;min-width:0}#list thead{display:none}#list tr{margin:1em 0;border:1px solid #c7d3e3}#list td{border:none;padding:6px 10px}}</style>
<h1>Term Nee · ข้อมูลหลักสูตรปริญญาตรี</h1>
<p>จาก ${paths.programs.length} รายการในแอป เปิดดูผังได้อย่างน้อยบางส่วน ${visible.size} รายการ ในจำนวนนี้มีอย่างน้อยหนึ่งรุ่นที่เติมวิชาระบุรหัสได้ ${automatic.size} รายการ ยังไม่มีผัง ${paths.programs.length-visible.size} รายการ</p>
<details open><summary>ดูตามคณะและสาขา · นับแต่ละหลักสูตรครั้งเดียวตามแผนที่มีข้อมูลมากที่สุด</summary>
<p>มีผังหรือเติมได้ในบางรุ่น ไม่รับรองทุกปีเข้าและทุกแผนย่อย ตรวจรุ่นในตารางด้านล่าง ช่องเลือกให้เลือกเอง วิชารายปีไม่จัดลงภาคแทนผู้เรียน</p>
<section><table id="by-faculty"><thead><tr><th>คณะ / หน่วยงาน</th><th>ในแอป</th><th>เติมได้บางรุ่น</th><th>ดูผังได้อย่างเดียว รวมผังบางส่วน</th><th>ยังไม่มีผัง</th></tr></thead><tbody>${perFaculty}</tbody></table></section></details>
<p>${orgs.length} คณะและหน่วยงาน · ${paths.programs.length} รายการหลักสูตรในแอป · ${new Set(rows.map(x=>x.rev)).size} ตัวเลือกฉบับและหน่วยกิต · ${rows.length} แถวเมื่อแยกแผนย่อยและรุ่น</p>
<p>เทียบชื่อกับ ${link(ChulaUnits.directory,'สำนักงานการทะเบียน')} และ ${link(cas,'ข้อมูล CAS')} โดยใช้เอกสารคณะกำหนดรายวิชา ดู ${link('https://academic.chula.ac.th/detail/news/49','สรุปรายปีของสำนักบริหารวิชาการ')} ประกอบได้ ยังไม่ได้กระทบยอดทุกแฟ้มรายปี</p>
<p>รายภาคตามผังหมายถึงมีรายการทุกภาคตามเอกสาร รวมช่องเลือกที่คณะไม่เจาะจงรหัส ไม่รับรองครบทุกแผนของสาขา ปีฉบับกับปีเข้าศึกษาอาจต่างกัน แผนที่ระบุเฉพาะปีเปิดสอนหรือแผนรับควรตรวจคู่มือรุ่นก่อนใช้ วิชารายปีแสดงครั้งเดียว</p>
<p>ยังไม่ผูกกับรุ่นใด ได้แก่ ${link('https://www.faa.chula.ac.th/uploads/branch/01062021183815_Files.pdf','นาฏยศิลป์ หน้า 9')} ซึ่งไม่ระบุรหัสครบ และแบบตรวจ วก.3 (623) วิทยาศาสตร์การกีฬา 137 หน่วยกิต ส่วนคณิตศาสตร์ 2557 ลิงก์ผังจากภาควิชาที่ทดสอบตอบ 404</p>
<details><summary>สรุปตามคณะ · จำนวนหลักสูตรและจำนวนแถวในแต่ละสถานะ</summary><section><table class="stats">${summary}</table></section></details>
<nav><input type="search" id="q" placeholder="สาขา ปีเข้า หรือรหัสวิชา"><select id="org"><option value="">ทุกคณะ</option>${orgs.map(o=>'<option>'+esc(o)+'</option>').join('')}</select><select id="status"><option value="">ทุกสถานะ</option>${states.map((s,i)=>'<option value="'+i+'">'+s+' ('+counts(rows)[i]+')</option>').join('')}</select><b id="n"></b></nav>
<section><table id="list"><thead><tr><th>คณะและสาขา</th><th>ฉบับและรุ่น</th><th>แผนย่อย</th><th>ผลตรวจและรายวิชา</th><th>ที่มา</th></tr></thead><tbody>${rows.map(r=>r.html).join('')}</tbody></table></section>
<script>
const q=document.querySelector('#q'),org=document.querySelector('#org'),statusFilter=document.querySelector('#status'),entries=[...document.querySelectorAll('#list tbody tr')].map(tr=>[tr,tr.textContent.toLowerCase()]);
function filter(){let n=0;for(const [tr,txt] of entries){tr.hidden=!!((org.value&&org.value!==tr.dataset.unit)||(statusFilter.value&&statusFilter.value!==tr.dataset.status)||!txt.includes(q.value.trim().toLowerCase()));if(!tr.hidden)n++}document.querySelector('#n').textContent=n+' แถว'}
document.addEventListener('input',filter);filter()</script></html>`;
fs.writeFileSync(__dirname+'/coverage.html',output);
console.log('Rows',rows.length,'Statuses',counts(rows),'Programs with data',new Set(rows.filter(r=>r.status!==6).map(r=>r.program)).size);
console.log(stats.map(r=>r.join(' ')).join('\n'));

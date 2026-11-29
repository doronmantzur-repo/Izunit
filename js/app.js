(function(){
const $=s=>document.querySelector(s);
// engine functions come from js/engine.js; the worker is built from their source so it also runs from file://
const ENGINE=[bigSchool,originOff,mulberry32,prepare,smallGroup,shareCap,checkShare,requiredBlocks,packBlocks,planRequired,flowAmounts,placeByAmounts,inner,solveSplit,evaluateSplit,scoreSplit].map(f=>f.toString()).join('\n');

let data=null;      // {students:[...], source:'file'|'sample', name}
let results=null;   // [{assign, stats}]
let current=0;
let required=[];    // personal constraints: [{i:student index, picks:[choice positions]}]
let apart=[];       // personal constraints: pairs that must not share a class [{i,j}]

// ---------- parsing ----------
const norm=v=>String(v??'').replace(/[״"׳']/g,'').replace(/\s+/g,' ').trim();
function parseRows(rows){
  let h=-1;
  for(let r=0;r<Math.min(rows.length,30);r++){const row=(rows[r]||[]).map(norm);if(row.includes('שם משפחה')&&row.includes('שם פרטי')){h=r;break;}}
  if(h<0)throw new Error('לא נמצאה שורת כותרות עם "שם משפחה" ו"שם פרטי".');
  const H=(rows[h]||[]).map(norm);
  const lastC=H.indexOf('שם משפחה'), firstC=H.indexOf('שם פרטי');
  const find=(pred)=>H.findIndex((x,i)=>x&&pred(x));
  const schC=find(x=>x.includes('ביהס')||x.includes('בית ספר')||x.includes('בית הספר'));
  const achC=find(x=>x.includes('הישג'));
  const oriC=find(x=>x.includes('מוצא'));
  const hearC=find(x=>x==='שמע'||x.includes('שמע')); // students with a hearing difficulty are marked ש
  const startAfter=Math.max(lastC,firstC,schC,achC,oriC);
  // choice groups: every "מס" header after the base columns, followed by last/first name
  const groups=[];
  for(let i=startAfter+1;i<H.length;i++){
    if(H[i]==='מס'||H[i]==='מספר'){groups.push({num:i,last:H[i+1]==='שם משפחה'?i+1:-1,first:H[i+2]==='שם פרטי'?i+2:-1});}
  }
  if(!groups.length){ // fallback: pairs of name columns
    for(let i=startAfter+1;i<H.length-1;i++) if(H[i]==='שם משפחה'&&H[i+1]==='שם פרטי'){groups.push({num:-1,last:i,first:i+1});i++;}
  }
  // student number column: header "מס" before the name, or the numeric column just before last name
  let numC=H.slice(0,lastC).findIndex(x=>x==='מס'||x==='מספר');
  if(numC<0&&lastC>0)numC=lastC-1;
  const students=[];
  for(let r=h+1;r<rows.length;r++){
    const row=rows[r]||[];
    const last=norm(row[lastC]), first=norm(row[firstC]);
    if(!last&&!first)continue;
    let id=row[numC]; id=(id===''||id==null||isNaN(+id))?students.length+1:+id;
    students.push({id,last,first,school:norm(row[schC])||'לא צוין',achieve:norm(row[achC])||'לא צוין',origin:norm(row[oriC])||'',hearing:hearC>=0&&norm(row[hearC])==='ש',
      raw:groups.slice(0,3).map(g=>({num:g.num>=0?row[g.num]:null,last:g.last>=0?norm(row[g.last]):'',first:g.first>=0?norm(row[g.first]):''}))});
  }
  if(!students.length)throw new Error('לא נמצאו תלמידות מתחת לשורת הכותרות.');
  const byId=new Map(students.map((s,i)=>[s.id,i]));
  const byName=new Map(students.map((s,i)=>[s.last+'|'+s.first,i]));
  let missing=0, noChoices=0;
  students.forEach((s,i)=>{
    s.choices=s.raw.map(c=>{
      let j=-1;
      if(c.num!==''&&c.num!=null&&byId.has(+c.num))j=byId.get(+c.num);
      else if(c.last||c.first){j=byName.has(c.last+'|'+c.first)?byName.get(c.last+'|'+c.first):-1;}
      if(j===i)j=-1;
      if(j<0&&(c.num||c.last))missing++;
      return j;});
    while(s.choices.length<3)s.choices.push(-1);
    if(s.choices.every(c=>c<0))noChoices++;
    delete s.raw;
  });
  return {students,missing,noChoices,groups:groups.length};
}

function loadFile(file){
  const rd=new FileReader();
  rd.onload=e=>{
    try{
      const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array'});
      const ws=wb.Sheets[wb.SheetNames[0]];
      const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:true});
      const p=parseRows(rows);
      workers.forEach(w=>w.terminate());workers=[];$('#go').disabled=false;$('#prog').hidden=true;
      data={students:p.students,source:'file',name:file.name};
      resetRequired();
      $('#fname').textContent=file.name;
      $('#fhint').textContent=`${p.students.length} תלמידות · ${new Set(p.students.map(s=>s.school)).size} בתי ספר`;
      let msg=`נטען: ${p.students.length} תלמידות.`;
      if(p.groups<3)msg+=` נמצאו רק ${p.groups} עמודות בחירה.`;
      if(p.missing)msg+=` ${p.missing} בחירות לא זוהו ברשימה ולא ייחשבו.`;
      if(p.noChoices)msg+=` ל-${p.noChoices} תלמידות אין אף בחירה תקפה.`;
      const hear=p.students.filter(s=>s.hearing).length;
      if(hear)msg+=` ${hear} תלמידות עם בעיית שמע ישובצו בכיתה 1 (כיתת שמע).`;
      note(msg+' לחצו "צור 5 אפשרויות".');
      results=null; renderResults();
    }catch(err){note(err.message,true);}
  };
  rd.readAsArrayBuffer(file);
}

// ---------- sample data (fictional) ----------
function sampleData(){
  const L=['כהן','לוי','מזרחי','פרץ','ביטון','דהן','אברהם','פרידמן','אזולאי','מלכה','חדד','גבאי','שפירא','קליין','רוזן','עמר','יוסף','דוד','ברק','שלום','נחום','טל','אלון','רבינוביץ'];
  const F=['נועה','תמר','יעל','מיכל','אביגיל','הדס','שירה','אילה','רעות','נגה','אורי','טליה','הלל','מוריה','אלה','רוני','עדי','שקד','ליה','יהודית','בתיה','צופיה','אפרת','חן'];
  const SCH=[['אלון',58],['הרימון',50],['גפן',45],['תמר',38],['ארז',12],['שקמה',5],['רימונים',3],['ניצנים',2],['אופק',1],['עמית',1]];
  const ACH=['מצטיינת','בינונית','חלשה'];
  let seed=7;const r=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  const st=[];SCH.forEach(([s,c])=>{for(let i=0;i<c;i++)st.push({school:s});});
  st.forEach((s,i)=>{s.id=i+1;s.last=L[Math.floor(r()*L.length)];s.first=F[Math.floor(r()*F.length)];s.achieve=ACH[Math.floor(r()*3)];s.origin=r()<0.1?'א':'';});
  // friends: mostly from the same school, some from others
  st.forEach((s,i)=>{const same=st.map((x,j)=>j).filter(j=>j!==i&&st[j].school===s.school);const ch=[];
    while(ch.length<3){const j=(same.length&&r()<0.65)?same[Math.floor(r()*same.length)]:Math.floor(r()*st.length);if(j!==i&&!ch.includes(j))ch.push(j);}s.choices=ch;});
  return {students:st,source:'sample',name:'נתוני דוגמה'};
}

// ---------- personal constraints ----------
const fullName=i=>`${data.students[i].last} ${data.students[i].first}`;
const studentLabel=i=>{const s=data.students[i];return `${s.id}. ${s.last} ${s.first} · ${s.school}`;};
const readK=()=>Math.max(2,Math.min(data.students.length,parseInt($('#k').value)||7));
const readMaxS=()=>Math.max(1,parseInt($('#maxs').value)||4);
const readShare=()=>Math.max(1,Math.min(100,parseInt($('#share').value)||35));
const readMinG=()=>Math.max(0,Math.min(50,parseInt($('#ming').value)||0));
let reqIndex=new Map(); // student label -> student index

function shareProblem(k,maxS,pct){
  const p=checkShare(data.students,k,maxS,pct,readMinG());
  if(p.ok)return '';
  if(p.code==='class')return `עם ${pct}% מבית ספר אחד מותרות עד ${p.per} תלמידות מכל בית ספר בכיתה, ועם ${p.schools} בתי ספר בכיתה אי אפשר למלא כיתה של ${p.size}. הגדילו את האחוז או את מספר בתי הספר בכיתה.`;
  if(p.code==='min')return `בבית הספר "${p.school}" יש ${p.count} תלמידות, ואי אפשר לחלק אותן לקבוצות של לפחות ${p.minG} ולכל היותר ${p.capS} (${pct}%) בכיתה. שנו את המינימום מבי"ס או את האחוז המקסימלי.`;
  if(p.code==='school')return `בבית הספר "${p.school}" יש ${p.count} תלמידות, אבל עם ${pct}% אפשר לשבץ ממנו לכל היותר ${p.max} בכל הכיתות יחד. הגדילו את האחוז או את מספר הכיתות.`;
  return `עם ${pct}% מבית ספר אחד, כל בית ספר צריך להתפזר על כמה כיתות, ונדרשים לפחות ${p.need} מקומות של בית ספר בכיתות, אבל יש רק ${p.have} (${readK()} כיתות × ${maxS} בתי ספר). הגדילו את האחוז, את מספר בתי הספר בכיתה או את מספר הכיתות.`;
}
function requiredProblem(list,k,maxS,ap=apart){
  const p=planRequired(data.students,k,maxS,list,null,readShare(),readMinG(),ap);
  if(p.ok)return '';
  if(p.code==='apart')return `${fullName(p.i)} ו${fullName(p.j)} לא יכולות להיות בכיתות נפרדות: ${p.hearing?'שתיהן צריכות להיות בכיתת השמע, או קשורות אליה באילוץ אישי.':'אילוצים אישיים אחרים מחייבים שיהיו יחד.'}`;
  const names=p.block?p.block.map(fullName).join(', '):'';
  if(p.hearing){
    const hn=data.students.filter(s=>s.hearing).length,extra=p.block?p.block.length-hn:0,with_=extra>0?` (וגם ${extra} תלמידות שחייבות להיות איתן לפי אילוץ אישי)`:'';
    if(p.code==='size')return `${hn} תלמידות עם בעיית שמע צריכות להיות בכיתה 1${with_}, אבל בכיתה יש מקום ל-${p.cap} בלבד.`;
    if(p.code==='schools')return `תלמידות השמע${with_} מגיעות מ-${p.schools} בתי ספר שנספרים בכיתה 1, והמקסימום הוא ${maxS}.`;
    if(p.code==='origin')return `${p.count} תלמידות ממוצא ${p.origin} צריכות להיות בכיתת השמע${with_}, אבל כדי שהמוצא יתחלק באופן אחיד מותרות עד ${p.max} בכל כיתה.`;
    if(p.code==='share')return `${p.count} תלמידות שצריכות להיות בכיתת השמע${with_} הן מאותו בית ספר, אבל מותרות עד ${p.capS} מבית ספר אחד בכיתה.`;
    return 'אי אפשר לשבץ את תלמידות השמע בכיתה 1 יחד עם כל האילוצים האישיים.';
  }
  if(p.code==='size')return `${p.block.length} תלמידות חייבות להיות יחד (${names}), אבל בכיתה יש מקום ל-${p.cap} בלבד.`;
  if(p.code==='schools')return `התלמידות שחייבות להיות יחד (${names}) מגיעות מ-${p.schools} בתי ספר, והמקסימום בכיתה הוא ${maxS}.`;
  if(p.code==='origin')return `${p.count} תלמידות ממוצא ${p.origin} חייבות להיות יחד (${names}), אבל כדי שהמוצא יתחלק באופן אחיד מותרות עד ${p.max} בכל כיתה.`;
  if(p.code==='share')return `${p.count} תלמידות מאותו בית ספר חייבות להיות יחד (${names}), אבל מותרות עד ${p.capS} מבית ספר אחד בכיתה.`;
  return 'אי אפשר לשבץ את כל האילוצים האישיים יחד עם מספר הכיתות ומגבלת בתי הספר שנבחרו.';
}
function reqMessage(t){const m=$('#reqMsg');m.textContent=t||'';m.hidden=!t;}
function selectedStudent(){const i=reqIndex.get($('#reqStudent').value.trim());return i==null?-1:i;}
function selectedOther(){const i=reqIndex.get($('#reqOther').value.trim());return i==null?-1:i;}
const reqType=()=>$('#reqType').value;
function renderReqPicks(){
  const isApart=reqType()==='apart';
  $('#reqPicks').hidden=isApart;$('#reqOtherWrap').hidden=!isApart;
  if(isApart){updateReqAdd();return;}
  const i=selectedStudent(),box=$('#reqPickList');
  $('#reqPicks').disabled=i<0;
  if(i<0){box.innerHTML='<span class="req-hint" style="margin:0">בחרו תלמידה כדי לראות את הבחירות שלה</span>';$('#reqAdd').disabled=true;return;}
  const cur=required.find(r=>r.i===i),st=data.students[i];
  box.innerHTML=st.choices.map((j,t)=>j>=0
    ?`<label><input type="checkbox" value="${t}"${cur&&cur.picks.includes(t)?' checked':''}>בחירה ${t+1}: ${esc(fullName(j))}</label>`
    :`<label class="off"><input type="checkbox" disabled>בחירה ${t+1}: אין</label>`).join('');
  updateReqAdd();
}
function updateReqAdd(){
  const i=selectedStudent();
  $('#reqAdd').disabled=reqType()==='apart'?(i<0||selectedOther()<0||selectedOther()===i):(i<0||!document.querySelector('#reqPickList input:checked'));
}
function renderReqList(){
  $('#reqList').innerHTML=required.map((r,x)=>`<li><span><b>${esc(fullName(r.i))}</b> חייבת לקבל: ${r.picks.map(t=>`בחירה ${t+1} (${esc(fullName(data.students[r.i].choices[t]))})`).join(', ')}</span><button type="button" data-r="${x}">הסרה</button></li>`).join('')
    +apart.map((p,x)=>`<li><span><b>${esc(fullName(p.i))}</b> ו<b>${esc(fullName(p.j))}</b> לא יהיו באותה כיתה</span><button type="button" data-a="${x}">הסרה</button></li>`).join('');
}
function requiredChanged(){
  renderReqList();
  if(results)note('האילוצים האישיים השתנו. לחצו "צור 5 אפשרויות" כדי לחשב מחדש.');
}
function addRequired(){
  const i=selectedStudent();if(i<0)return;
  if(reqType()==='apart'){
    const j=selectedOther();if(j<0||j===i)return;
    const next=apart.filter(p=>!((p.i===i&&p.j===j)||(p.i===j&&p.j===i))).concat({i,j});
    const problem=requiredProblem(required,readK(),readMaxS(),next);
    reqMessage(problem);
    if(problem)return;
    apart=next;$('#reqStudent').value='';$('#reqOther').value='';renderReqPicks();requiredChanged();return;
  }
  const picks=[...document.querySelectorAll('#reqPickList input:checked')].map(c=>+c.value);
  const next=required.filter(r=>r.i!==i).concat({i,picks});
  const problem=requiredProblem(next,readK(),readMaxS());
  reqMessage(problem);
  if(problem)return;
  required=next;$('#reqStudent').value='';renderReqPicks();requiredChanged();
}
function resetRequired(){
  required=[];apart=[];reqIndex=new Map(data.students.map((s,i)=>[studentLabel(i),i]));
  $('#reqStudents').innerHTML=data.students.map((s,i)=>`<option value="${esc(studentLabel(i))}"></option>`).join('');
  $('#reqStudent').value='';$('#reqOther').value='';reqMessage('');renderReqPicks();renderReqList();
}

// ---------- run ----------
function note(t,err){const n=$('#notice');n.textContent=t;n.classList.toggle('err',!!err);}
let workers=[];
function run(){
  if(!data){note('קודם טוענים קובץ.',true);return;}
  const k=readK();
  const pct=Math.max(0,Math.min(100,+$('#pct').value||0));
  const maxS=readMaxS();
  const bal=+$('#bal').value||0;
  const share=readShare(),minG=readMinG();
  const problem=shareProblem(k,maxS,share)||requiredProblem(required,k,maxS);
  if(problem){note(problem,true);return;}
  const req=required.map(r=>({i:r.i,picks:[...r.picks]})),ap=apart.map(p=>({i:p.i,j:p.j}));
  workers.forEach(w=>w.terminate());workers=[];
  const N=5, prog=new Array(N).fill(0), out=new Array(N);
  const bar=$('#prog'); bar.hidden=false; bar.firstElementChild.style.width='0%';
  $('#go').disabled=true; note('מחשב 5 אפשרויות חלוקה… כל אפשרות מריצה כמה סבבים כדי להגיע לכמה שיותר בחירות ראשונות, זה יכול לקחת עד דקה או שתיים.');
  const plain=data.students.map(s=>({school:s.school,achieve:s.achieve,origin:s.origin,choices:s.choices,hearing:!!s.hearing}));
  // each option runs extra rounds while a student is left without any choice or the last round still found more first choices
  const src=ENGINE+`\nonmessage=e=>{const d=e.data;let best=null;
    for(let r=0;r<d.maxRounds;r++){const res=solveSplit(d.students,{k:d.k,maxSchools:d.maxS,maxShare:d.share,minGroup:d.minG,schoolBalance:d.bal,required:d.req,apart:d.ap,seed:d.seed*101+r,
      onProgress:p=>postMessage({p:(r+p)/d.maxRounds})});
      const sc=scoreSplit(d.students,res.assign,d.k,d.maxS,d.share,d.minG,d.ap),better=!best||sc.score>best.score;
      if(better)best={assign:res.assign,score:sc.score,full:sc.everyoneHasChoice};
      if(r+1>=d.minRounds&&best.full&&!better)break;}
    postMessage({done:true,assign:best.assign});};`;
  const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
  let done=0;
  const seeds=[11,23,37,53,71].map(x=>x+Math.floor(Math.random()*1000)*97);
  for(let o=0;o<N;o++){
    const w=new Worker(url); workers.push(w);
    w.onmessage=e=>{
      if(e.data.p!=null){prog[o]=e.data.p;bar.firstElementChild.style.width=(prog.reduce((a,b)=>a+b,0)/N*100)+'%';}
      if(e.data.done){out[o]=e.data.assign;prog[o]=1;w.terminate();done++;
        if(done===N){finish(out,k,pct,maxS,req,share,minG,ap);URL.revokeObjectURL(url);}}
    };
    w.onerror=err=>{note('שגיאה בחישוב: '+err.message,true);$('#go').disabled=false;};
    w.postMessage({students:plain,k,maxS,share,minG,bal,req,ap,seed:seeds[o],minRounds:2,maxRounds:6});
  }
}
function finish(out,k,pct,maxS,req,share,minG,ap){
  results=out.map(a=>({assign:a,...analyze(a,k,pct,maxS,req,share,minG,ap)}));
  results.sort((x,y)=>y.score-x.score);
  results.forEach((r,i)=>r.label='אפשרות '+(i+1));
  current=0; $('#go').disabled=false; $('#prog').hidden=true;
  const ok=results.filter(r=>r.allOk).length;
  note(ok===5?'נמצאו 5 חלוקות שעומדות בכל האילוצים.':ok?`${ok} מתוך 5 החלוקות עומדות בכל האילוצים. האחרות מסומנות במה שלא הושג.`:'לא נמצאה חלוקה שעומדת בכל האילוצים יחד. החלוקות מוצגות עם סימון של מה שלא הושג; אפשר לנסות מספר כיתות אחר או להריץ שוב.',ok===0);
  renderResults();
}

// ---------- analysis ----------
function analyze(assign,k,pct,maxS,req,share,minG,ap){
  const st=data.students, n=st.length;
  const e=evaluateSplit(st,assign,k);
  const sc=scoreSplit(st,assign,k,maxS,share,minG,ap);
  const classes=e.classes.map((idx,c)=>{
    const cnt=key=>{const m=new Map();idx.forEach(i=>{const v=st[i][key]||'ללא';m.set(v,(m.get(v)||0)+1);});return m;};
    return {c,idx,schools:cnt('school'),ach:cnt('achieve'),ori:cnt('origin')};});
  // schools with only a small group in a class do not count toward the limit
  const small=Math.min(smallGroup(),shareCap(n,k,share));
  const schTot=new Map();st.forEach(s=>schTot.set(s.school,(schTot.get(s.school)||0)+1));const isBig=X=>bigSchool(schTot.get(X),minG);
  classes.forEach(c=>{c.counted=[...c.schools].filter(([X,v])=>v>(isBig(X)?0:small)).length;c.smallGroups=c.schools.size-c.counted;});
  // minimum group per school in a class (schools with fewer than minG students overall are exempt)
  const bigGroups=classes.flatMap(c=>[...c.schools].filter(([X])=>isBig(X)).map(([X,v])=>v));
  const minSeen=bigGroups.length?Math.min(...bigGroups):null, mOk=!minG||minG<2||minSeen===null||minSeen>=minG;
  const maxSch=Math.max(...classes.map(c=>c.counted));
  const firstPct=e.first/n*100, anyPct=e.any/n*100;
  const noChoice=st.map((s,i)=>i).filter(i=>st[i].choices.every(c=>c<0));
  const noneList=st.map((s,i)=>i).filter(i=>!e.per[i].some(Boolean)&&!noChoice.includes(i));
  const capS=shareCap(n,k,share), topCnt=c=>Math.max(...c.schools.values());
  const maxShare=Math.max(...classes.map(c=>topCnt(c)/c.idx.length*100)), shOk=classes.every(c=>topCnt(c)<=capS);
  // origin spread: for every named origin, class counts may differ by at most one student
  const oriSpread=[...new Set(st.map(s=>s.origin).filter(Boolean))].map(o=>{const v=e.classes.map(c=>c.filter(i=>st[i].origin===o).length);return {o,min:Math.min(...v),max:Math.max(...v)};});
  const oOk=oriSpread.every(x=>x.max-x.min<=1), oDiff=oriSpread.length?Math.max(...oriSpread.map(x=>x.max-x.min)):0;
  const fOk=firstPct+1e-9>=pct, aOk=noneList.length===0, sOk=maxSch<=maxS;
  const reqList=req.map(r=>({i:r.i,picks:r.picks,ok:r.picks.every(t=>e.per[r.i][t])}));
  const apartList=ap.map(p=>({i:p.i,j:p.j,ok:assign[p.i]!==assign[p.j]})), rOk=reqList.every(r=>r.ok)&&apartList.every(p=>p.ok);
  const hearing=st.map((s,i)=>i).filter(i=>st[i].hearing), hearOut=hearing.filter(i=>assign[i]!==0), hOk=hearOut.length===0;
  return {per:e.per,classes,first:e.first,any:e.any,n,firstPct,anyPct,maxSch,noneList,fOk,aOk,sOk,reqList,apartList,hearing,hearOut,hOk,oriSpread,oOk,oDiff,minSeen,mOk,minG,allOk:fOk&&aOk&&sOk&&shOk&&rOk&&hOk&&oOk&&mOk,maxShare,shOk,share,capS,noChoice,score:sc.score,pct,maxS,k,topShare:classes.reduce((t,c)=>t+Math.max(...c.schools.values())/c.idx.length,0)/classes.length*100};
}

// ---------- rendering ----------
// class 1 is the hearing class whenever the file marks students with a hearing difficulty
const className=(r,ci)=>ci===0&&r.hearing.length?'כיתה 1 – כיתת שמע':`כיתה ${ci+1}`;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=x=>(Math.round(x*10)/10).toLocaleString('he-IL');
const ACH_ORDER=['מצטיינת','בינונית','חלשה'];
function palette(keys,kind){
  const m=new Map();
  if(kind==='ach'){const sorted=[...keys].sort((a,b)=>(ACH_ORDER.indexOf(a)+99*(ACH_ORDER.indexOf(a)<0))-(ACH_ORDER.indexOf(b)+99*(ACH_ORDER.indexOf(b)<0)));
    sorted.forEach((k,i)=>m.set(k,ACH_ORDER.includes(k)?`var(--a${ACH_ORDER.indexOf(k)+1})`:`var(--c${(i%12)+1})`));return {order:sorted,m};}
  if(kind==='ori'){const sorted=[...keys].sort((a,b)=>(a==='ללא')-(b==='ללא')||a.localeCompare(b,'he'));
    sorted.forEach((k,i)=>m.set(k,k==='ללא'?'var(--line)':`var(--c${[2,4,3,6,7][i%5]})`));return {order:sorted,m};}
  keys.forEach((k,i)=>m.set(k,`var(--c${(i%12)+1})`));return {order:keys,m};
}
function allKeys(classes,f){const tot=new Map();classes.forEach(c=>c[f].forEach((v,k)=>tot.set(k,(tot.get(k)||0)+v)));return [...tot.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);}

function stackChart(title,classes,field,kind){
  const keys=allKeys(classes,field); const {order,m}=palette(keys,kind);
  const W=420,rowH=26,top=8,left=64,right=34; const H=top+classes.length*rowH+24;
  const maxN=Math.max(...classes.map(c=>c.idx.length));
  const sx=v=>v/maxN*(W-left-right);
  let svg=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}" style="direction:ltr">`;
  // grid
  const ticks=[0,Math.round(maxN/2),maxN];
  ticks.forEach(t=>{const x=W-left-sx(t);svg+=`<line x1="${x}" y1="${top-2}" x2="${x}" y2="${top+classes.length*rowH}" stroke="var(--line)" stroke-width="1"/><text x="${x}" y="${H-6}" font-size="10" fill="var(--muted)" text-anchor="middle">${t}</text>`;});
  classes.forEach((c,ci)=>{
    const y=top+ci*rowH+4; let x=W-left;
    svg+=`<text x="${W-4}" y="${y+13}" font-size="12" fill="var(--ink)" text-anchor="end" font-weight="600">כיתה ${ci+1}</text>`;
    order.forEach(k=>{const v=c[field].get(k)||0;if(!v)return;const w=sx(v);x-=w;
      svg+=`<rect x="${x}" y="${y}" width="${Math.max(0,w-1)}" height="${rowH-8}" fill="${m.get(k)}" rx="2"><title>${esc(k)}: ${v}</title></rect>`;
      if(w>16)svg+=`<text x="${x+w/2}" y="${y+12.5}" font-size="10" fill="${m.get(k)==='var(--line)'?'var(--ink)':'var(--paper)'}" text-anchor="middle" font-weight="700">${v}</text>`;});
  });
  svg+='</svg>';
  const leg=order.map(k=>`<span><i style="background:${m.get(k)}"></i>${esc(k)}</span>`).join('');
  return `<div class="panel chart"><h3>${esc(title)}</h3>${svg}<div class="legend">${leg}</div></div>`;
}

function kpi(lbl,val,det,okv,meter){
  const chip=okv==null?'':`<span class="chip ${okv?'ok':'no'}">${okv?'✓ הושג':'✗ לא הושג'}</span>`;
  const mt=meter?`<div class="meter"><i style="width:${Math.min(100,meter.v)}%;background:${okv?'var(--good)':'var(--bad)'}"></i><b style="right:${meter.t}%"></b></div>`:'';
  return `<div class="kpi"><div class="lbl">${lbl} ${chip}</div><div class="val">${val}</div>${mt}<div class="det">${det}</div></div>`;
}

function renderResults(){
  const root=$('#results');
  if(!results){
    root.innerHTML=data?`<div class="empty">${data.source==='sample'?'<span class="sample-tag">נתוני דוגמה</span><br>':''}הקובץ מוכן. בחרו מספר כיתות ולחצו "צור 5 אפשרויות".</div>`:'';
    return;}
  const st=data.students;
  let html=`<div class="panel compare"><h2>השוואת האפשרויות ${data.source==='sample'?'<span class="sample-tag">נתוני דוגמה</span>':''}</h2><table><thead><tr><th>אפשרות</th><th>בחירה ראשונה</th><th>לפחות בחירה אחת</th><th>מקס' בתי ספר בכיתה</th><th>מקס' מבי"ס אחד בכיתה</th><th>פיזור מוצא</th><th>קבוצה קטנה מבי"ס</th><th>גודל כיתות</th><th>עומדת בכל האילוצים</th></tr></thead><tbody>`;
  results.forEach((r,i)=>{const sizes=r.classes.map(c=>c.idx.length);
    html+=`<tr data-i="${i}" class="${i===current?'sel':''}"><td><b>${r.label}</b></td><td>${fmt(r.firstPct)}%</td><td>${fmt(r.anyPct)}%</td><td>${r.maxSch}</td><td>${fmt(r.maxShare)}%</td><td>${r.oriSpread.length?`הפרש ${r.oDiff}`:'—'}</td><td>${r.minSeen??'—'}</td><td>${Math.min(...sizes)}–${Math.max(...sizes)}</td><td><span class="chip ${r.allOk?'ok':'no'}">${r.allOk?'✓ כן':'✗ לא'}</span></td></tr>`;});
  html+='</tbody></table></div>';
  html+='<div class="tabs" role="tablist">'+results.map((r,i)=>`<button class="tab" role="tab" aria-selected="${i===current}" data-i="${i}">${r.label}<span class="dot" style="background:${r.allOk?'var(--good)':'var(--bad)'}"></span></button>`).join('')+'</div>';
  const r=results[current];
  html+=`<div class="opt" role="tabpanel">`;
  html+=`<div class="kpis">
    ${kpi('קיבלו את הבחירה הראשונה',fmt(r.firstPct)+'%',`${r.first} מתוך ${r.n} · סף נדרש ${r.pct}%`,r.fOk,{v:r.firstPct,t:r.pct})}
    ${kpi('קיבלו לפחות בחירה אחת',fmt(r.anyPct)+'%',(r.noneList.length?`${r.noneList.length} תלמידות בלי אף חברה`:`כל מי שבחרה קיבלה חברה`)+(r.noChoice.length?` · ${r.noChoice.length} בלי בחירות בקובץ`:''),r.aOk,{v:r.anyPct,t:100})}
    ${kpi('מקסימום בתי ספר בכיתה',r.maxSch,`מותר עד ${r.maxS} · בית ספר עם 1–2 תלמידות בכיתה לא נספר`,r.sOk)}
    ${r.minG>=2?kpi('הקבוצה הקטנה ביותר מבי"ס בכיתה',r.minSeen??'—',`חובה לפחות ${r.minG} · בי"ס שהגיעו ממנו פחות מ-${r.minG} תלמידות פטור`,r.mOk):''}
    ${r.oriSpread.length?kpi('פיזור מוצא בין הכיתות',`הפרש ${r.oDiff}`,`מותר הפרש של תלמידה אחת · ${r.oriSpread.map(x=>`${esc(x.o)}: ${x.min===x.max?x.min:`${x.min}–${x.max}`} בכל כיתה`).join(' · ')}`,r.oOk):''}
    ${kpi('מקסימום מבי"ס אחד בכיתה',fmt(r.maxShare)+'%',`מותר עד ${r.share}% (${r.capS} תלמידות) · ממוצע ${fmt(r.topShare)}% · ${r.k} כיתות של ${Math.min(...r.classes.map(c=>c.idx.length))}–${Math.max(...r.classes.map(c=>c.idx.length))}`,r.shOk)}
  </div>`;
  if(r.hearing.length)html+=`<div class="panel"><b>כיתה 1 היא כיתת שמע</b> <span class="chip ${r.hOk?'ok':'no'}">${r.hOk?'✓ הושג':'✗ לא הושג'}</span><br>${r.hOk?`כל ${r.hearing.length} התלמידות עם בעיית שמע משובצות בכיתה 1.`:`${r.hearOut.length} מתוך ${r.hearing.length} תלמידות השמע לא בכיתה 1: ${r.hearOut.map(i=>esc(fullName(i))).join(', ')}`}</div>`;
  if(r.reqList.length||r.apartList.length)html+=`<div class="panel"><b>אילוצים אישיים</b><ul class="req-result">${r.apartList.map(q=>`<li><span class="chip ${q.ok?'ok':'no'}">${q.ok?'✓ הושג':'✗ לא הושג'}</span><span>${esc(fullName(q.i))} ו${esc(fullName(q.j))} לא באותה כיתה${q.ok?` (כיתות ${r.assign[q.i]+1} ו-${r.assign[q.j]+1})`:''}</span></li>`).join('')}${r.reqList.map(q=>`<li><span class="chip ${q.ok?'ok':'no'}">${q.ok?'✓ הושג':'✗ לא הושג'}</span><span>${esc(fullName(q.i))}: ${q.picks.map(t=>`בחירה ${t+1} (${esc(fullName(st[q.i].choices[t]))})`).join(', ')}</span></li>`).join('')}</ul></div>`;
  if(r.noChoice.length)html+=`<div class="panel"><b>תלמידות שאין להן בחירות בקובץ</b> (לא נספרות ביעד של לפחות בחירה אחת): ${r.noChoice.map(i=>esc(`${st[i].id}. ${st[i].last} ${st[i].first} (${st[i].school})`)).join(' · ')}</div>`;
  if(r.noneList.length)html+=`<div class="panel"><b>תלמידות שלא קיבלו אף בחירה:</b> ${r.noneList.map(i=>esc(`${st[i].id}. ${st[i].last} ${st[i].first}`)).join(' · ')}</div>`;
  html+=`<div class="charts">${stackChart('הישגים לימודיים בכל כיתה',r.classes,'ach','ach')}${stackChart('בית ספר נוכחי בכל כיתה',r.classes,'schools','sch')}${stackChart('מוצא בכל כיתה',r.classes,'ori','ori')}</div>`;
  // text summary table
  const achK=palette(allKeys(r.classes,'ach'),'ach').order, oriK=palette(allKeys(r.classes,'ori'),'ori').order;
  html+=`<div class="panel sumtable"><div class="toolbar" style="justify-content:space-between;margin-bottom:8px"><h2 style="margin:0">סיכום טקסטואלי</h2><div class="toolbar"><button id="copySum">העתקת הסיכום</button><button id="copyList">העתקת רשימת השיבוץ לאקסל</button></div></div><table><thead><tr><th>כיתה</th><th>תלמידות</th><th>בחירה ראשונה</th><th>לפחות אחת</th><th>הקבוצה הגדולה</th>${achK.map(a=>`<th>${esc(a)}</th>`).join('')}${oriK.map(o=>`<th>מוצא: ${esc(o)}</th>`).join('')}<th>בתי ספר</th></tr></thead><tbody>`;
  r.classes.forEach((c,ci)=>{const f=c.idx.filter(i=>r.per[i][0]).length,a=c.idx.filter(i=>r.per[i].some(Boolean)).length,z=c.idx.length;
    html+=`<tr><td><b>${esc(className(r,ci))}</b></td><td>${z}</td><td>${fmt(f/z*100)}%</td><td>${fmt(a/z*100)}%</td><td>${fmt(Math.max(...c.schools.values())/z*100)}%</td>${achK.map(k=>`<td>${c.ach.get(k)||0} (${fmt((c.ach.get(k)||0)/z*100)}%)</td>`).join('')}${oriK.map(k=>`<td>${c.ori.get(k)||0}</td>`).join('')}<td style="white-space:normal;min-width:220px">${[...c.schools.entries()].sort((x,y)=>y[1]-x[1]).map(([s,v])=>`${esc(s)} ${v}`).join(' · ')}</td></tr>`;});
  html+='</tbody></table></div>';
  // rosters
  html+='<div><h2 style="margin:4px 0 4px">שיבוץ התלמידות</h2><p class="notice" style="margin:0 0 12px">ליד כל תלמידה: <span class="pk y">1</span> <span class="pk y">2</span> <span class="pk y">3</span> בירוק = הבחירה נמצאת איתה בכיתה, באפור = לא. <span class="pk none">אין</span> = אף בחירה לא בכיתה. <span class="hear">ש</span> = תלמידה עם בעיית שמע. <span class="pk y must">1</span> במסגרת = בחירת חובה מאילוץ אישי. מעבר עם העכבר מראה את שם החברה.</p></div><div class="classes">';
  r.classes.forEach((c,ci)=>{
    const list=[...c.idx].sort((a,b)=>st[a].last.localeCompare(st[b].last,'he')||st[a].first.localeCompare(st[b].first,'he'));
    html+=`<article class="cls"><header><h3>${esc(className(r,ci))}</h3><span class="meta">${c.idx.length} תלמידות · ${c.counted} בתי ספר${c.smallGroups===1?' + קבוצה אחת של 1–2':c.smallGroups?` + ${c.smallGroups} קבוצות של 1–2`:''}</span></header><ol>`;
    list.forEach(i=>{const s=st[i],p=r.per[i],must=(r.reqList.find(q=>q.i===i)||{picks:[]}).picks;
      const pk=p.some(Boolean)?p.map((g,t)=>s.choices[t]>=0?`<span class="pk ${g?'y':''} ${must.includes(t)?'must':''}" title="בחירה ${t+1}${must.includes(t)?' (חובה)':''}: ${esc(st[s.choices[t]].last+' '+st[s.choices[t]].first)}${g?' — באותה כיתה':''}">${t+1}</span>`:'').join(''):'<span class="pk none">אין</span>';
      html+=`<li><span class="n">${esc(s.id)}</span><span class="nm">${esc(s.last)} ${esc(s.first)} ${s.hearing?'<span class="hear" title="בעיית שמע">ש</span> ':''}<span class="sc">· ${esc(s.school)}</span></span><span class="picks">${pk}</span></li>`;});
    html+='</ol></article>';});
  html+='</div></div>';
  root.innerHTML=html;
  root.querySelectorAll('[data-i]').forEach(el=>el.addEventListener('click',()=>{current=+el.dataset.i;renderResults();}));
  $('#copySum').onclick=e=>copy(summaryText(r),e.target);
  $('#copyList').onclick=e=>copy(listTSV(r),e.target);
}
function summaryText(r){
  const st=data.students;let t=`${r.label}\nבחירה ראשונה: ${fmt(r.firstPct)}% (${r.first}/${r.n})\nלפחות בחירה אחת: ${fmt(r.anyPct)}% (${r.any}/${r.n})\nמקסימום בתי ספר בכיתה: ${r.maxSch}\n\n`;
  if(r.hearing.length)t+=`כיתה 1 היא כיתת שמע (${r.hearing.length} תלמידות עם בעיית שמע)\n\n`;
  r.classes.forEach((c,ci)=>{t+=`${className(r,ci)} (${c.idx.length} תלמידות)\n  הישגים: ${[...c.ach.entries()].map(([k,v])=>k+' '+v).join(', ')}\n  בתי ספר: ${[...c.schools.entries()].map(([k,v])=>k+' '+v).join(', ')}\n  מוצא: ${[...c.ori.entries()].map(([k,v])=>k+' '+v).join(', ')}\n`;});
  return t;
}
function listTSV(r){
  const st=data.students;const rows=[['כיתה','מס','שם משפחה','שם פרטי','ביה"ס נוכחי','הישגים לימודיים','מוצא','בחירה 1 בכיתה','בחירה 2 בכיתה','בחירה 3 בכיתה','שמע']];
  r.classes.forEach((c,ci)=>c.idx.forEach(i=>{const s=st[i];rows.push([ci+1,s.id,s.last,s.first,s.school,s.achieve,s.origin,...r.per[i].map((g,t)=>s.choices[t]<0?'':g?'כן':'לא'),s.hearing?'ש':'']);}));
  return rows.map(x=>x.join('\t')).join('\n');
}
function copy(text,btn){
  const old=btn.textContent;
  const fallback=()=>{const ta=document.createElement('textarea');ta.value=text;document.body.appendChild(ta);ta.select();let ok=false;try{ok=document.execCommand('copy');}catch(e){}ta.remove();btn.textContent=ok?'הועתק':'לא ניתן להעתיק';setTimeout(()=>btn.textContent=old,1600);};
  try{navigator.clipboard.writeText(text).then(()=>{btn.textContent='הועתק — אפשר להדביק';setTimeout(()=>btn.textContent=old,1600);},fallback);}catch(e){fallback();}
}

// ---------- wiring ----------
const drop=$('#drop');
$('#file').addEventListener('change',e=>{if(e.target.files[0])loadFile(e.target.files[0]);});
['dragenter','dragover'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add('over');}));
['dragleave','drop'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove('over');}));
drop.addEventListener('drop',e=>{const f=e.dataTransfer.files[0];if(f)loadFile(f);});
$('#go').addEventListener('click',run);
$('#reqStudent').addEventListener('input',()=>{reqMessage('');renderReqPicks();});
$('#reqOther').addEventListener('input',()=>{reqMessage('');updateReqAdd();});
$('#reqType').addEventListener('change',()=>{reqMessage('');renderReqPicks();});
$('#reqPickList').addEventListener('change',updateReqAdd);
$('#reqAdd').addEventListener('click',addRequired);
$('#reqList').addEventListener('click',e=>{const b=e.target.closest('[data-r],[data-a]');if(!b)return;if(b.dataset.a!=null)apart.splice(+b.dataset.a,1);else required.splice(+b.dataset.r,1);reqMessage('');renderReqPicks();requiredChanged();});

// open in a working state with fictional sample data
data=sampleData();
resetRequired();
$('#fname').textContent='נתוני דוגמה (בדויים)';
$('#fhint').textContent='בחרו קובץ כדי לעבוד עם הרשימה שלכם';
note('מוצגים נתוני דוגמה בדויים. טענו את קובץ התלמידות שלכם כדי לחלק אותן.');
run();
})();

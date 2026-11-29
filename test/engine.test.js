// Quick engine check on synthetic data: node test/engine.test.js
const {solveSplit,evaluateSplit,planRequired,checkShare,shareCap}=require('../js/engine.js');
const SCH=[['A',58],['B',50],['C',45],['D',38],['E',12],['F',5],['G',3],['H',2],['I',1],['J',1]];
let seed=7;const r=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const st=[];SCH.forEach(([s,c])=>{for(let i=0;i<c;i++)st.push({school:s,achieve:['מצטיינת','בינונית','חלשה'][Math.floor(r()*3)],origin:r()<0.1?'א':''});});
st.forEach((s,i)=>{const same=st.map((x,j)=>j).filter(j=>j!==i&&st[j].school===s.school);const ch=[];
  while(ch.length<3){const j=(same.length&&r()<0.65)?same[Math.floor(r()*same.length)]:Math.floor(r()*st.length);if(j!==i&&!ch.includes(j))ch.push(j);}s.choices=ch;});

// schools with 1–2 students in a class do not count toward the limit
const counted=c=>{const m=new Map();c.forEach(i=>m.set(st[i].school,(m.get(st[i].school)||0)+1));return [...m.values()].filter(v=>v>2).length;};
let failed=0;
const check=(name,ok,detail)=>{console.log(`${ok?'ok  ':'FAIL'} ${name}${detail?'  ('+detail+')':''}`);if(!ok)failed++;};
const k=7;
function solve(required,seedNo){
  const res=solveSplit(st,{k,maxSchools:4,seed:seedNo,required});const e=evaluateSplit(st,res.assign,k);
  const maxSch=Math.max(...e.classes.map(c=>counted(c)));
  const sizes=e.classes.map(c=>c.length);
  const missed=(required||[]).reduce((t,q)=>t+q.picks.filter(p=>res.assign[st[q.i].choices[p]]!==res.assign[q.i]).length,0);
  return {e,maxSch,sizes,missed,detail:`first ${(e.first/e.n*100).toFixed(1)}%  any ${(e.any/e.n*100).toFixed(1)}%  max schools ${maxSch}`};
}
const goals=x=>x.e.first/x.e.n>=0.7&&x.e.any===x.e.n&&x.maxSch<=4&&Math.max(...x.sizes)-Math.min(...x.sizes)<=1;

const base=solve(undefined,1);
check('no personal constraints: all goals met',goals(base),base.detail);

const one=[{i:10,picks:[0,1]}];
const a=solve(one,1);
check('one student gets choices 1 and 2',a.missed===0&&goals(a),a.detail);

// several students across schools, including one whose required friend also has a requirement (chained block)
const many=[{i:0,picks:[0,1]},{i:60,picks:[0,1,2]},{i:115,picks:[1]},{i:160,picks:[0,2]},{i:200,picks:[0,1]},{i:st[0].choices[0],picks:[0]}];
// heavy constraints may cost some first choices, but must never break the hard rules
for(const s of [1,2,3]){const b=solve(many,s);check(`six constraints, seed ${s}: required choices, school limit and class sizes hold`,b.missed===0&&b.maxSch<=4&&Math.max(...b.sizes)-Math.min(...b.sizes)<=1,b.detail);}

// impossible requests are reported before solving
const mini=(schools)=>schools.map((school,i)=>({school,achieve:'',origin:'',choices:[(i+1)%schools.length,(i+2)%schools.length,-1]}));
const all=(n)=>Array.from({length:n},(_,i)=>({i,picks:[0]}));
check('block larger than a class is rejected',planRequired(mini(['A','A','A','A','A','A']),2,4,all(6),null).code==='size');
check('block over the school limit is rejected',planRequired(mini(['A','B','C','A','B','C','A','B','C']),1,2,all(9),null).code==='schools');
check('a block with only small groups per school is not over the school limit',planRequired(mini(['A','B','C','A','B','C']),1,2,all(6),null).ok);
const trios=Array.from({length:12},(_,i)=>({school:'ABCD'[i%4],achieve:'',origin:'',choices:[i<8?i+4:-1,-1,-1]}));
check('blocks that cannot share the classes are rejected',planRequired(trios,2,1,[0,1,2,3,4,5,6,7].map(i=>({i,picks:[0]})),null).code==='pack');
check('a feasible request passes',planRequired(st,k,4,many,null).ok);

// at most 35% of a class from one school (hard), together with personal constraints
const capS=shareCap(st.length,k,35);
for(const [label,req] of [['no personal constraints',undefined],['six personal constraints',many]]){
  const res=solveSplit(st,{k,maxSchools:4,maxShare:35,seed:1,required:req});const e=evaluateSplit(st,res.assign,k);
  const top=Math.max(...e.classes.map(c=>{const m=new Map();c.forEach(i=>m.set(st[i].school,(m.get(st[i].school)||0)+1));return Math.max(...m.values());}));
  const maxSch=Math.max(...e.classes.map(c=>counted(c)));
  const missed=(req||[]).reduce((t,q)=>t+q.picks.filter(p=>res.assign[st[q.i].choices[p]]!==res.assign[q.i]).length,0);
  check(`35% cap, ${label}: largest school group ${top} <= ${capS}, school limit and required choices hold`,top<=capS&&maxSch<=4&&missed===0,`first ${(e.first/e.n*100).toFixed(1)}%  any ${(e.any/e.n*100).toFixed(1)}%`);
}
check('20% with 1 school per class cannot fill a class',checkShare(st,k,1,20).code==='class');
check('40% with 2 schools per class has too few school places',checkShare(st,k,2,40).code==='slots');
check('a school bigger than the cap allows in all classes is rejected',checkShare(st,2,99,20).code==='school');
check('35% with 4 schools per class passes for this data',checkShare(st,k,4,35).ok);

// hearing class: students marked with a hearing difficulty always land in class 1 (index 0)
{const hear=[3,40,75,110,150,170,190,205,212];const sh=st.map((s,i)=>({...s,hearing:hear.includes(i)}));
  for(const [label,req] of [['alone',undefined],['with a personal constraint on one of them',[{i:40,picks:[0,1]}]]]){
    const res=solveSplit(sh,{k,maxSchools:4,maxShare:35,seed:2,required:req});const e=evaluateSplit(sh,res.assign,k);
    const out=hear.filter(i=>res.assign[i]!==0).length,missed=(req||[]).reduce((t,q)=>t+q.picks.filter(p=>res.assign[sh[q.i].choices[p]]!==res.assign[q.i]).length,0);
    const top=Math.max(...e.classes.map(c=>{const m=new Map();c.forEach(i=>m.set(sh[i].school,(m.get(sh[i].school)||0)+1));return Math.max(...m.values());}));
    check(`hearing class ${label}: all ${hear.length} in class 1, caps hold`,out===0&&missed===0&&top<=shareCap(sh.length,k,35)&&Math.max(...e.classes.map(counted))<=4,`first ${(e.first/e.n*100).toFixed(1)}%  any ${(e.any/e.n*100).toFixed(1)}%`);}
  const many=st.map((s,i)=>({...s,hearing:i<40}));const p=planRequired(many,k,4,[],null,100);
  check('more hearing students than class 1 holds is rejected',p.code==='size'&&p.hearing===true);
  const one=st.map((s,i)=>({...s,hearing:i===7}));const r1=solveSplit(one,{k,maxSchools:4,seed:3});
  check('a single hearing student is placed in class 1',r1.assign[7]===0);}

// origin spread: every class within one student of the others for each named origin, together with the other hard rules
{const spread=(arr,assign)=>{const os=[...new Set(arr.map(x=>x.origin).filter(Boolean))];return Math.max(0,...os.map(o=>{const v=Array.from({length:k},(_,c)=>arr.filter((x,i)=>assign[i]===c&&x.origin===o).length);return Math.max(...v)-Math.min(...v);}));};
  const two=st.map((s,i)=>({...s,origin:i%9===0?'א':i%13===0?'ב':''}));
  const hear=[3,40,75,110,150];const sh=two.map((s,i)=>({...s,hearing:hear.includes(i)}));
  for(const [label,arr,opts] of [['base data',st,{}],['two origins + hearing class + 35% + personal constraint',sh,{maxShare:35,required:[{i:60,picks:[0,1]}]}]]){
    const res=solveSplit(arr,{k,maxSchools:4,seed:4,...opts});const e=evaluateSplit(arr,res.assign,k);const d=spread(arr,res.assign);
    const out=arr.filter((x,i)=>x.hearing&&res.assign[i]!==0).length;
    check(`origin spread, ${label}: difference ${d} <= 1, hearing in class 1`,d<=1&&out===0&&Math.max(...e.classes.map(counted))<=4,`first ${(e.first/e.n*100).toFixed(1)}%  any ${(e.any/e.n*100).toFixed(1)}%`);}
  const blockO=st.map((s,i)=>({...s,origin:[0,1,2,3,4].includes(i)?'ג':''}));
  check('a hearing group with more of one origin than a class may hold is rejected',planRequired(blockO.map((s,i)=>({...s,hearing:i<3})),k,4,[],null,100).code==='origin');}

// minimum 5 from a school in a class (schools with fewer than 5 overall are exempt), with every other hard rule
{const tot=new Map();st.forEach(x=>tot.set(x.school,(tot.get(x.school)||0)+1));
  const two=st.map((x,i)=>({...x,origin:i%9===0?'א':'',hearing:[3,40,75].includes(i)}));
  for(const [label,arr,opts] of [['alone',st,{}],['with 35%, origin spread, hearing class and a personal constraint',two,{maxShare:35,required:[{i:60,picks:[0,1]}]}]]){
    const res=solveSplit(arr,{k,maxSchools:4,minGroup:5,seed:5,...opts});const e=evaluateSplit(arr,res.assign,k);
    const groups=e.classes.flatMap(c=>{const m=new Map();c.forEach(i=>m.set(arr[i].school,(m.get(arr[i].school)||0)+1));return [...m].filter(([X])=>tot.get(X)>=5).map(([X,v])=>v);});
    const countedMin=Math.max(...e.classes.map(c=>{const m=new Map();c.forEach(i=>m.set(arr[i].school,(m.get(arr[i].school)||0)+1));return [...m].filter(([X,v])=>tot.get(X)>=5||v>2).length;}));
    const top=Math.max(...e.classes.map(c=>{const m=new Map();c.forEach(i=>m.set(arr[i].school,(m.get(arr[i].school)||0)+1));return Math.max(...m.values());}));
    const out=arr.filter((x,i)=>x.hearing&&res.assign[i]!==0).length;
    const ok=Math.min(...groups)>=5&&countedMin<=4&&out===0&&(!opts.maxShare||top<=shareCap(arr.length,k,35));
    check(`minimum 5 per school, ${label}: smallest group ${Math.min(...groups)}, counted schools ${countedMin}`,ok,`first ${(e.first/e.n*100).toFixed(1)}%  any ${(e.any/e.n*100).toFixed(1)}%`);}
  check('a school that cannot split into groups of 7..10 is rejected',checkShare(st,k,4,35,7).code==='min');
  check('minimum 5 with 35% and 4 schools passes for this data',checkShare(st,k,4,35,5).ok);}

// must-not-share-a-class pairs: best friends, a hearing student, and a member of a personal-constraint block
{const arr=st.map((x,i)=>({...x,origin:i%9===0?'א':'',hearing:[3,40].includes(i)}));
  const ap=[{i:0,j:st[0].choices[0]},{i:20,j:st[20].choices[0]},{i:3,j:st[3].choices[0]},{i:60,j:61},{i:9,j:18}];
  const res=solveSplit(arr,{k,maxSchools:4,maxShare:35,minGroup:5,seed:6,required:[{i:60,picks:[0,1]}],apart:ap});const e=evaluateSplit(arr,res.assign,k);
  const together=ap.filter(p=>res.assign[p.i]===res.assign[p.j]).length,out=arr.filter((x,i)=>x.hearing&&res.assign[i]!==0).length;
  const missed=[0,1].filter(t=>res.assign[arr[60].choices[t]]!==res.assign[60]).length;
  check(`5 must-be-apart pairs with every other rule: ${together} together`,together===0&&out===0&&missed===0,`first ${(e.first/e.n*100).toFixed(1)}%  any ${(e.any/e.n*100).toFixed(1)}%`);
  check('two hearing students cannot be kept apart',planRequired(arr,k,4,[],null,100,0,[{i:3,j:40}]).code==='apart');
  check('a pair inside one personal-constraint block is rejected',planRequired(st,k,4,[{i:60,picks:[0]}],null,100,0,[{i:60,j:st[60].choices[0]}]).code==='apart');}

process.exit(failed?1:0);

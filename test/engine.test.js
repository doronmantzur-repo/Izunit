// Quick engine check on synthetic data: node test/engine.test.js
const {solveSplit,evaluateSplit,planRequired}=require('../js/engine.js');
const SCH=[['A',58],['B',50],['C',45],['D',38],['E',12],['F',5],['G',3],['H',2],['I',1],['J',1]];
let seed=7;const r=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const st=[];SCH.forEach(([s,c])=>{for(let i=0;i<c;i++)st.push({school:s,achieve:['מצטיינת','בינונית','חלשה'][Math.floor(r()*3)],origin:r()<0.1?'א':''});});
st.forEach((s,i)=>{const same=st.map((x,j)=>j).filter(j=>j!==i&&st[j].school===s.school);const ch=[];
  while(ch.length<3){const j=(same.length&&r()<0.65)?same[Math.floor(r()*same.length)]:Math.floor(r()*st.length);if(j!==i&&!ch.includes(j))ch.push(j);}s.choices=ch;});

let failed=0;
const check=(name,ok,detail)=>{console.log(`${ok?'ok  ':'FAIL'} ${name}${detail?'  ('+detail+')':''}`);if(!ok)failed++;};
const k=7;
function solve(required,seedNo){
  const res=solveSplit(st,{k,maxSchools:4,firstPct:70,seed:seedNo,required});const e=evaluateSplit(st,res.assign,k);
  const maxSch=Math.max(...e.classes.map(c=>new Set(c.map(i=>st[i].school)).size));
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
check('block over the school limit is rejected',planRequired(mini(['A','B','C','A','B','C']),1,2,all(6),null).code==='schools');
const pairs=['A','B','C','D','A','B','C','D'].map((school,i)=>({school,achieve:'',origin:'',choices:[i<4?i+4:i-4,-1,-1]}));
check('blocks that cannot share the classes are rejected',planRequired(pairs,2,1,[0,1,2,3].map(i=>({i,picks:[0]})),null).code==='pack');
check('a feasible request passes',planRequired(st,k,4,many,null).ok);

process.exit(failed?1:0);

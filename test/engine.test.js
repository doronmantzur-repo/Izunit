// Quick engine check on synthetic data: node test/engine.test.js
const {solveSplit,evaluateSplit}=require('../js/engine.js');
const SCH=[['A',58],['B',50],['C',45],['D',38],['E',12],['F',5],['G',3],['H',2],['I',1],['J',1]];
let seed=7;const r=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const st=[];SCH.forEach(([s,c])=>{for(let i=0;i<c;i++)st.push({school:s,achieve:['מצטיינת','בינונית','חלשה'][Math.floor(r()*3)],origin:r()<0.1?'א':''});});
st.forEach((s,i)=>{const same=st.map((x,j)=>j).filter(j=>j!==i&&st[j].school===s.school);const ch=[];
  while(ch.length<3){const j=(same.length&&r()<0.65)?same[Math.floor(r()*same.length)]:Math.floor(r()*st.length);if(j!==i&&!ch.includes(j))ch.push(j);}s.choices=ch;});
const k=7,res=solveSplit(st,{k,maxSchools:4,firstPct:70,seed:1});const e=evaluateSplit(st,res.assign,k);
const maxSch=Math.max(...e.classes.map(c=>new Set(c.map(i=>st[i].school)).size));
console.log(`first ${(e.first/e.n*100).toFixed(1)}%  any ${(e.any/e.n*100).toFixed(1)}%  max schools ${maxSch}`);
process.exit(e.first/e.n>=0.7&&e.any===e.n&&maxSch<=4?0:1);

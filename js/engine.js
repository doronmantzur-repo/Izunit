// ===== Class-split engine v4: school-pattern search (outer) + student placement (inner) =====
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}}

function prepare(students,k){
  const n=students.length;
  const idxOf=(arr)=>{const m=new Map();arr.forEach(v=>{if(!m.has(v))m.set(v,m.size)});return m;};
  const schMap=idxOf(students.map(s=>s.school)), achMap=idxOf(students.map(s=>s.achieve)), oriMap=idxOf(students.map(s=>s.origin));
  const S=schMap.size,A=achMap.size,O=oriMap.size;
  const sch=Int32Array.from(students.map(s=>schMap.get(s.school))), ach=Int32Array.from(students.map(s=>achMap.get(s.achieve))), ori=Int32Array.from(students.map(s=>oriMap.get(s.origin)));
  const ch=students.map(s=>s.choices.filter(c=>c>=0&&c<n));
  const f1=Int32Array.from(students.map(s=>(s.choices[0]>=0&&s.choices[0]<n)?s.choices[0]:-1));
  const hasAny=ch.map(c=>c.length>0);
  const chosenBy=Array.from({length:n},()=>[]);
  ch.forEach((cs,i)=>cs.forEach(j=>{if(j!==i&&!chosenBy[j].includes(i))chosenBy[j].push(i)}));
  const achShare=new Float64Array(A),oriShare=new Float64Array(O);
  ach.forEach(a=>achShare[a]++);ori.forEach(o=>oriShare[o]++);
  for(let a=0;a<A;a++)achShare[a]/=n;for(let o=0;o<O;o++)oriShare[o]/=n;
  const total=new Int32Array(S);for(let i=0;i<n;i++)total[sch[i]]++;
  const lo=Math.floor(n/k),extra=n-lo*k;
  const cap=new Int32Array(k);for(let c=0;c<k;c++)cap[c]=lo+(c<extra?1:0);
  // origin must be spread evenly (hard): every class holds floor or ceil of total/k of each named origin
  const oCons=new Uint8Array(O),oLo=new Int32Array(O),oHi=new Int32Array(O);
  oriMap.forEach((o,label)=>{if(label){const t=Math.round(oriShare[o]*n);oCons[o]=1;oLo[o]=Math.floor(t/k);oHi[o]=Math.ceil(t/k);}});
  return {n,k,S,A,O,sch,ach,ori,ch,f1,hasAny,chosenBy,achShare,oriShare,total,cap,oCons,oLo,oHi};
}

// personal constraints: required=[{i:student,picks:[choice positions]}]. Students linked by a required choice form a block that must share a class
function requiredBlocks(students,required){
  const n=students.length,p=Array.from({length:n},(_,i)=>i);
  const find=x=>{while(p[x]!==x){p[x]=p[p[x]];x=p[x];}return x;};
  (required||[]).forEach(r=>r.picks.forEach(t=>{const j=students[r.i].choices[t];if(j>=0&&j<n&&j!==r.i)p[find(r.i)]=find(j);}));
  // all students with a hearing difficulty share the hearing class, so they form one block (even a single student)
  let h0=-1;for(let i=0;i<n;i++)if(students[i].hearing){if(h0<0)h0=i;else p[find(i)]=find(h0);}
  const g=new Map();for(let i=0;i<n;i++){const r=find(i);if(!g.has(r))g.set(r,[]);g.get(r).push(i);}
  return [...g.values()].filter(b=>b.length>1||students[b[0]].hearing);
}

// a school with at most this many students in a class does not count toward the schools-per-class limit
function smallGroup(){return 2;}

// most students from one school allowed in a class: pct% of the smallest class (so it holds whatever size a class ends up)
function shareCap(n,k,pct){return Math.floor(Math.floor(n/k)*(pct??100)/100+1e-9);}

// can the per-school cap hold together with the school limit? {ok:true} or {ok:false,code:'class'|'school'|'slots',...}
// a school with at least minG students ("big") may only appear in a class as a group of minG..capS (no small groups)
function bigSchool(t,minG){return minG>=2&&t>=minG;}

function checkShare(students,k,maxS,pct,minG){
  const n=students.length,lo=Math.floor(n/k),capS=shareCap(n,k,pct);
  const tot=new Map();students.forEach(s=>tot.set(s.school,(tot.get(s.school)||0)+1));
  const effMax=Math.min(maxS,tot.size),sm=Math.min(smallGroup(),capS);
  const nonBig=[...tot.values()].filter(t=>!bigSchool(t,minG)).length;
  // a class holds its counted schools (up to capS each) plus small groups of the schools exempt from the minimum
  if(capS*effMax+sm*nonBig<Math.ceil(n/k))return {ok:false,code:'class',size:Math.ceil(n/k),per:capS,schools:effMax};
  // fewest classes where a school must count: a big school needs ceil(t/capS) groups; others can also use small groups
  let slots=0;
  for(const [school,t] of tot){
    if(t>capS*k)return {ok:false,code:'school',school,count:t,max:capS*k};
    if(bigSchool(t,minG)){if(Math.ceil(t/capS)>Math.floor(t/minG))return {ok:false,code:'min',school,count:t,minG,capS};slots+=Math.ceil(t/capS);}
    else if(t>sm*k)slots+=Math.ceil((t-sm*k)/(capS-sm));}
  if(slots>k*effMax)return {ok:false,code:'slots',need:slots,have:k*effMax};
  return {ok:true,capS};
}

// assign blocks to classes within class capacity, the school limit and the per-school cap (backtracking). returns class per block or null
function packBlocks(students,blocks,cap,maxS,rnd,capS,fixed,oriHi,big,conflict){
  const k=cap.length,m=blocks.length,out=new Int32Array(m).fill(-1),load=new Int32Array(k),sm=Math.min(smallGroup(),capS);
  const inCls=Array.from({length:k},()=>new Map()),oriIn=Array.from({length:k},()=>new Map());
  const order=[...Array(m).keys()].sort((a,b)=>(fixed[b]>=0)-(fixed[a]>=0)||blocks[b].length-blocks[a].length);
  let nodes=0;
  const go=t=>{
    if(t===m)return true; if(++nodes>200000)return false;
    const b=blocks[order[t]],per=new Map();b.forEach(i=>per.set(students[i].school,(per.get(students[i].school)||0)+1));const schools=[...per.keys()];
    const cs=fixed[order[t]]>=0?[fixed[order[t]]]:[...Array(k).keys()];
    if(rnd&&cs.length>1)for(let i=k-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[cs[i],cs[j]]=[cs[j],cs[i]];}
    const added=c=>schools.filter(X=>!inCls[c].has(X)).length;
    cs.sort((x,y)=>added(x)-added(y)||load[x]-load[y]);
    const emptyTried=new Set();
    for(const c of cs){
      if(conflict[order[t]].some(u=>out[u]===c))continue;
      if(load[c]+b.length>cap[c])continue;
      if(load[c]===0&&fixed[order[t]]<0){if(emptyTried.has(cap[c]))continue;emptyTried.add(cap[c]);}
      const thr=X=>big.has(X)?0:sm;
      let full=0;inCls[c].forEach((v,X)=>{if(v+(per.get(X)||0)>thr(X))full++;});schools.forEach(X=>{if(!inCls[c].has(X)&&per.get(X)>thr(X))full++;});
      if(full>maxS)continue;
      if(schools.some(X=>(inCls[c].get(X)||0)+per.get(X)>capS))continue;
      const bo=new Map();b.forEach(i=>{const o=students[i].origin;if(oriHi.has(o))bo.set(o,(bo.get(o)||0)+1);});
      if([...bo].some(([o,v])=>(oriIn[c].get(o)||0)+v>oriHi.get(o)))continue;
      bo.forEach((v,o)=>oriIn[c].set(o,(oriIn[c].get(o)||0)+v));
      load[c]+=b.length;schools.forEach(X=>inCls[c].set(X,(inCls[c].get(X)||0)+per.get(X)));out[order[t]]=c;
      if(go(t+1))return true;
      bo.forEach((v,o)=>oriIn[c].set(o,oriIn[c].get(o)-v));
      load[c]-=b.length;schools.forEach(X=>{const v=inCls[c].get(X)-per.get(X);if(v)inCls[c].set(X,v);else inCls[c].delete(X);});out[order[t]]=-1;
    }
    return false;};
  return go(0)?out:null;
}

// check the personal constraints and the hearing class can be met. {ok:true,blocks,blockCls,fixed} or {ok:false,code:'size'|'schools'|'share'|'pack',hearing,...}
// the block holding the students with a hearing difficulty is fixed to class 1 (index 0), the hearing class
function planRequired(students,k,maxS,required,rnd,pct,minG,apart){
  const n=students.length,lo=Math.floor(n/k),extra=n-lo*k;
  const cap=Array.from({length:k},(_,c)=>lo+(c<extra?1:0));
  const blocks=requiredBlocks(students,required),capS=shareCap(n,k,pct);
  const oriTot=new Map();students.forEach(s=>{if(s.origin)oriTot.set(s.origin,(oriTot.get(s.origin)||0)+1);});
  const oriHi=new Map([...oriTot].map(([o,t])=>[o,Math.ceil(t/k)]));
  const schTot=new Map();students.forEach(s=>schTot.set(s.school,(schTot.get(s.school)||0)+1));
  const big=new Set([...schTot].filter(([X,t])=>bigSchool(t,minG)).map(([X])=>X));
  const fixed=blocks.map(b=>b.some(i=>students[i].hearing)?0:-1);
  // students who must not share a class: impossible inside one block; blocks holding such a pair are kept apart
  const blockOf=new Int32Array(n).fill(-1);blocks.forEach((b,x)=>b.forEach(i=>{blockOf[i]=x;}));
  const conflict=blocks.map(()=>[]);
  for(const {i,j} of apart||[]){const bi=blockOf[i],bj=blockOf[j];
    if(bi>=0&&bi===bj)return {ok:false,code:'apart',i,j,block:blocks[bi],hearing:fixed[bi]>=0};
    if(bi>=0&&bj>=0){conflict[bi].push(bj);conflict[bj].push(bi);}}
  for(const [x,block] of blocks.entries()){
    const hearing=fixed[x]>=0;
    if(block.length>cap[0])return {ok:false,code:'size',block,cap:cap[0],hearing};
    const per=new Map();block.forEach(i=>per.set(students[i].school,(per.get(students[i].school)||0)+1));
    const schools=[...per].filter(([X,v])=>v>(big.has(X)?0:Math.min(smallGroup(),capS))).length;
    if(schools>maxS)return {ok:false,code:'schools',block,schools,hearing};
    const most=Math.max(...per.values());
    if(most>capS)return {ok:false,code:'share',block,count:most,capS,hearing};
    for(const [o,h] of oriHi){const v=block.filter(i=>students[i].origin===o).length;if(v>h)return {ok:false,code:'origin',block,origin:o,count:v,max:h,hearing};}
  }
  // the deterministic pass is the one the UI validates with, so a valid plan is never lost to random order
  const blockCls=(rnd&&packBlocks(students,blocks,cap,maxS,rnd,capS,fixed,oriHi,big,conflict))||packBlocks(students,blocks,cap,maxS,null,capS,fixed,oriHi,big,conflict);
  return blockCls?{ok:true,blocks,blockCls,fixed}:{ok:false,code:'pack',hearing:fixed.some(f=>f>=0)};
}

// max-flow: schools -> allowed classes -> class capacity, for the students not pinned to a class. returns amounts[X][c] or null
function flowAmounts(D,allowed,pin){
  const {S,k,total,cap,n,sch}=D; const N=S+k+2, src=S+k, snk=S+k+1;
  const rem=Int32Array.from(total),free=Int32Array.from(cap);let need=n;
  const pinXC=new Int32Array(k*S);
  for(let i=0;i<n;i++)if(pin[i]>=0){rem[sch[i]]--;free[pin[i]]--;need--;pinXC[pin[i]*S+sch[i]]++;}
  // a counted big school gets minG students in the class up front; the flow places the rest
  const base=new Int32Array(k*S);
  for(let X=0;X<S;X++)if(D.big[X])for(let c=0;c<k;c++)if(allowed[c*S+X]){const v=Math.max(0,D.minG-pinXC[c*S+X]);base[c*S+X]=v;rem[X]-=v;free[c]-=v;need-=v;}
  for(let X=0;X<S;X++)if(rem[X]<0)return null;for(let c=0;c<k;c++)if(free[c]<0)return null;
  const C=Array.from({length:N},()=>new Int32Array(N));
  for(let X=0;X<S;X++){C[src][X]=rem[X];for(let c=0;c<k;c++)C[X][S+c]=Math.max(0,(allowed[c*S+X]?D.capS:D.big[X]?0:D.small)-pinXC[c*S+X]-base[c*S+X]);}
  for(let c=0;c<k;c++)C[S+c][snk]=free[c];
  let flow=0; const prev=new Int32Array(N);
  while(true){prev.fill(-1);prev[src]=src;const q=[src];
    for(let h=0;h<q.length&&prev[snk]<0;h++){const u=q[h];for(let v=0;v<N;v++)if(prev[v]<0&&C[u][v]>0){prev[v]=u;q.push(v);}}
    if(prev[snk]<0)break;
    let b=1e9;for(let v=snk;v!==src;v=prev[v])b=Math.min(b,C[prev[v]][v]);
    for(let v=snk;v!==src;v=prev[v]){C[prev[v]][v]-=b;C[v][prev[v]]+=b;}
    flow+=b;}
  if(flow<need)return null;
  const amt=Array.from({length:S},()=>new Int32Array(k));
  for(let X=0;X<S;X++)for(let c=0;c<k;c++)amt[X][c]=C[S+c][X]+base[c*S+X];
  return amt;
}

// place pinned students, then the rest so that school X gets amt[X][c] more students in class c, keeping current placements where possible
function placeByAmounts(D,amt,prevCls,rnd,pin){
  const {n,S,k,sch}=D; const cls=Int32Array.from(pin);
  const need=amt.map(r=>Int32Array.from(r));
  const byS=Array.from({length:S},()=>[]);for(let i=0;i<n;i++)if(pin[i]<0)byS[sch[i]].push(i);
  for(let X=0;X<S;X++){const g=byS[X];for(let i=g.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[g[i],g[j]]=[g[j],g[i]];}
    const rest=[];
    for(const i of g){const c=prevCls?prevCls[i]:-1;if(c>=0&&need[X][c]>0){cls[i]=c;need[X][c]--;}else rest.push(i);}
    for(const i of rest){
      // prefer a class where a friend sits
      let c=-1;for(const j of D.ch[i]){const cj=cls[j]>=0?cls[j]:(prevCls?prevCls[j]:-1);if(cj>=0&&need[X][cj]>0){c=cj;break;}}
      if(c<0){for(let t=0;t<k;t++)if(need[X][t]>0){c=t;break;}}
      cls[i]=c;need[X][c]--;}
  }
  return cls;
}

// inner: SA over students with a fixed school pattern (hard), fixed class sizes (swaps only). Locked students (personal constraints) never move.
// lex: never trade a first choice or a student's only friend for balance (used for the final balance polish)
function inner(D,allowed,cls0,iters,rnd,firstTarget,lex){
  const {n,k,S,A,O,sch,ach,ori,ch,f1,hasAny,chosenBy,achShare,oriShare,locked,capS,small}=D; const lo=Math.floor(n/k),hi=Math.ceil(n/k);
  // a school counted in class c (pattern) may hold up to capS there; any other school only a small group
  const lim=(c,X)=>allowed[c*S+X]?capS:D.big[X]?0:small;
  // a big school's group may not drop below minG
  const canRem=(c,X)=>!D.big[X]||schCnt[c][X]>D.minG;
  const swapOk=(a,b,X,Y)=>X===Y||(schCnt[b][X]<lim(b,X)&&schCnt[a][Y]<lim(a,Y)&&canRem(a,X)&&canRem(b,Y));
  const cls=Int32Array.from(cls0), size=new Int32Array(k);
  const achCnt=Array.from({length:k},()=>new Int32Array(A)),oriCnt=Array.from({length:k},()=>new Int32Array(O));
  const members=Array.from({length:k},()=>[]),pos=new Int32Array(n);
  for(let i=0;i<n;i++){const c=cls[i];size[c]++;achCnt[c][ach[i]]++;oriCnt[c][ori[i]]++;pos[i]=members[c].length;members[c].push(i);}
  // school balance inside each class: sum of squared school-group sizes (lower = more even groups)
  const wS=D.wS||0, wB=D.wB??1.5, schCnt=Array.from({length:k},()=>new Int32Array(S)); let sq=0;
  for(let i=0;i<n;i++)schCnt[cls[i]][sch[i]]++;
  for(let c=0;c<k;c++)for(let X=0;X<S;X++)sq+=schCnt[c][X]*schCnt[c][X];
  const stF=new Int8Array(n),stA=new Int8Array(n),stH=new Int8Array(n);
  const evalS=i=>{const c=cls[i];let h=0;const cs=ch[i];for(let t=0;t<cs.length;t++)if(cls[cs[t]]===c)h++;stH[i]=h;stA[i]=h>0?1:0;stF[i]=(f1[i]>=0&&cls[f1[i]]===c)?1:0;};
  let first=0,any=0,hits=0,none=0;
  for(let i=0;i<n;i++){evalS(i);first+=stF[i];any+=stA[i];hits+=stH[i];if(hasAny[i]&&!stA[i])none++;}
  const balCls=c=>{let b=0;const z=size[c];for(let a=0;a<A;a++){const d=achCnt[c][a]-z*achShare[a];b+=d*d;}for(let o=0;o<O;o++){const d=oriCnt[c][o]-z*oriShare[o];b+=3*d*d;}return b;};
  const balArr=new Float64Array(k);let bal=0;for(let c=0;c<k;c++){balArr[c]=balCls(c);bal+=balArr[c];}
  // origin spread: count of students outside each class's floor/ceil band (hard, kept at 0 once reached)
  const oc=[];for(let o=0;o<O;o++)if(D.oCons[o])oc.push(o);
  const oV=()=>{let v=0;for(const o of oc)for(let c=0;c<k;c++){const x=oriCnt[c][o];if(x>D.oHi[o])v+=x-D.oHi[o];else if(x<D.oLo[o])v+=D.oLo[o]-x;}return v;};
  let P=60;
  // students who must not share a class
  const pairs=D.apartPairs,en=D.enemies;
  const aV=()=>{let v=0;for(const [x,y] of pairs)if(cls[x]===cls[y])v++;return v;};
  const cost=()=>1e6*(oV()+aV())+P*Math.max(0,firstTarget-first)+(400+2*P)*none-12*first-6*any-2*hits+wB*bal+wS*sq;
  const aff=[];
  function move(i,to){const from=cls[i];
    aff.length=0;aff.push(i);for(const j of chosenBy[i])aff.push(j);
    for(const j of aff){first-=stF[j];any-=stA[j];hits-=stH[j];if(hasAny[j]&&!stA[j])none--;}
    bal-=balArr[from]+balArr[to];
    {const X=sch[i];sq+=2*(schCnt[to][X]-schCnt[from][X])+2;schCnt[from][X]--;schCnt[to][X]++;}
    achCnt[from][ach[i]]--;achCnt[to][ach[i]]++;oriCnt[from][ori[i]]--;oriCnt[to][ori[i]]++;size[from]--;size[to]++;cls[i]=to;
    const mf=members[from],last=mf.pop();if(last!==i){mf[pos[i]]=last;pos[last]=pos[i];}pos[i]=members[to].length;members[to].push(i);
    balArr[from]=balCls(from);balArr[to]=balCls(to);bal+=balArr[from]+balArr[to];
    for(const j of aff){evalS(j);first+=stF[j];any+=stA[j];hits+=stH[j];if(hasAny[j]&&!stA[j])none++;}}
  // swap students of an origin from a class with too many into one with too few, until every class is within the band
  function fixOrigin(){
    for(let guard=0;guard<500;guard++){let done=false;
      for(const o of oc){if(done)break;
        for(let a=0;a<k&&!done;a++)for(let b=0;b<k&&!done;b++){if(a===b)continue;
          const xa=oriCnt[a][o],xb=oriCnt[b][o];
          if(!(xa>D.oHi[o]||xb<D.oLo[o])||xa-1<D.oLo[o]||xb+1>D.oHi[o])continue;
          for(const i of members[a]){if(done)break;if(ori[i]!==o||locked[i])continue;const X=sch[i];
            for(const j of members[b]){if(locked[j]||ori[j]===o)continue;const o2=ori[j],Y=sch[j];
              if(D.oCons[o2]&&(oriCnt[a][o2]+1>D.oHi[o2]||oriCnt[b][o2]-1<D.oLo[o2]))continue;
              if(!swapOk(a,b,X,Y))continue;
              move(i,b);move(j,a);done=true;break;}}}}
      if(!done)break;}
  }
  if(oc.length)fixOrigin();
  // move one of each pair that shares a class, swapping with a same-origin student so origin counts stay put
  function fixApart(){
    for(let guard=0;guard<200;guard++){let done=false;
      for(const [x0,y0] of pairs){if(cls[x0]!==cls[y0])continue;
        for(const x of [x0,y0]){if(done||locked[x])continue;const a=cls[x],X=sch[x];
          for(let b=0;b<k&&!done;b++){if(b===a||en[x].some(e=>cls[e]===b))continue;
            for(const j of members[b]){if(locked[j]||ori[j]!==ori[x]||!swapOk(a,b,X,sch[j])||en[j].some(e=>cls[e]===a&&e!==x))continue;
              move(x,b);move(j,a);done=true;break;}}}
        if(done)break;}
      if(!done)break;}
  }
  if(pairs.length)fixApart();
  let cur=cost(); const best={cls:Int32Array.from(cls),key:Infinity,soft:Infinity,first,none};
  const track=()=>{const ov=(oc.length?oV():0)+aV(),key=ov*1e9+none*(n+1)+Math.max(0,firstTarget-first);const s=-12*first-6*any-2*hits+wB*bal+wS*sq;
    if(key<best.key||(key===best.key&&s<best.soft)){best.key=key;best.soft=s;best.cls.set(cls);best.first=first;best.none=none;best.any=any;best.sq=sq;best.oV=ov;}};
  track();
  const T0=20,T1=0.2;
  for(let it=0;it<iters;it++){
    const f=it/iters; if(it%1000===0){P=lex?1e5:60+f*2500;cur=cost();}
    const T=T0*Math.pow(T1/T0,f);
    let i=Math.floor(rnd()*n);
    if(none>0&&rnd()<0.25){for(let t=0;t<20;t++){const q=Math.floor(rnd()*n);if(hasAny[q]&&!stA[q]){i=q;break;}}}
    if(locked[i])continue;
    const a=cls[i],X=sch[i];
    let b=-1;
    if(rnd()<0.7){const pool=(rnd()<0.75||!chosenBy[i].length)?ch[i]:chosenBy[i];if(pool.length)b=cls[pool[Math.floor(rnd()*pool.length)]];}
    if(b<0||b===a){b=Math.floor(rnd()*k);if(b===a)continue;}
    if(rnd()<0.2&&size[a]>lo&&size[b]<hi){if(schCnt[b][X]>=lim(b,X)||!canRem(a,X))continue;move(i,b);const nc=cost();if(nc<=cur||rnd()<Math.exp((cur-nc)/T)){cur=nc;track();}else move(i,a);continue;}
    const mb=members[b];let j=-1;
    if(D.oCons[ori[i]]&&rnd()<0.6){ // keep origin counts: prefer a partner of the same origin
      const off=Math.floor(rnd()*mb.length);
      for(let t=0;t<mb.length;t++){const q=mb[(t+off)%mb.length],Y=sch[q];if(ori[q]===ori[i]&&!locked[q]&&swapOk(a,b,X,Y)){j=q;break;}}}
    if(j<0)for(let t=0;t<10;t++){const q=mb[Math.floor(rnd()*mb.length)];const Y=sch[q];if(!locked[q]&&swapOk(a,b,X,Y)){j=q;break;}}
    if(j<0)continue;
    move(i,b);move(j,a);const nc=cost();
    if(nc<=cur||rnd()<Math.exp((cur-nc)/T)){cur=nc;track();}else{move(j,b);move(i,a);}
  }
  // restore best, then a repair pass for students with no choice (swaps, 3-cycles, longer chains)
  for(let i=0;i<n;i++)if(cls[i]!==best.cls[i])move(i,best.cls[i]);
  // a move that pushes a school group over the cap is never kept
  const capOver=()=>{let o=0;for(let c=0;c<k;c++)for(let X=0;X<S;X++){const l=lim(c,X),x=schCnt[c][X];if(x>l)o+=x-l;if(D.big[X]&&allowed[c*S+X]&&x<D.minG)o+=D.minG-x;}return o;};
  const canAdd=(c,X)=>schCnt[c][X]<lim(c,X);
  const key=()=>(capOver()+(oc.length?oV():0)+aV())*1e12+none*1e7+Math.max(0,firstTarget-first)*100-first*2-any;
  // v can leave its class without leaving a classmate who relies on v alone
  const canLeave=v=>{for(const w of chosenBy[v])if(cls[w]===cls[v]&&stH[w]===1)return false;return true;};
  // chain: i moves a->b, then one student per class moves on (each into a class where she has a friend) until someone fills the gap in a
  function chainFix(i,b){
    const a=cls[i],par=new Int32Array(k).fill(-2),mover=new Int32Array(k).fill(-1);par[b]=-1;
    const q=[b];let found=false;
    for(let h=0;h<q.length&&!found;h++){const x=q[h],mx=members[x],off=Math.floor(rnd()*mx.length);
      for(let t=0;t<mx.length&&!found;t++){const v=mx[(t+off)%mx.length];
        if(v===i||locked[v]||!canLeave(v))continue;
        if(oc.length&&ori[v]!==ori[i])continue; // only same-origin movers, so every class keeps its origin counts
        for(const j of ch[v]){const y=cls[j];
          if(y===x||!canAdd(y,sch[v]))continue;
          if(y===a){par[a]=x;mover[a]=v;found=true;break;}
          if(par[y]===-2){par[y]=x;mover[y]=v;q.push(y);}}}}
    if(!found)return false;
    const k0=key(),path=[];for(let y=a;y!==b;y=par[y])path.push([mover[y],y,par[y]]);
    move(i,b);for(const [v,y] of path)move(v,y);
    if(key()<k0)return true;
    for(let t=path.length-1;t>=0;t--)move(path[t][0],path[t][2]);move(i,a);return false;
  }
  let improved=true, rounds=0;
  while(improved&&none>0&&rounds<10){improved=false;rounds++;
    const unhappy=[];for(let i=0;i<n;i++)if(hasAny[i]&&!stA[i])unhappy.push(i);
    for(const i of unhappy){ if(stA[i]||locked[i])continue; const a=cls[i],X=sch[i]; let done=false;
      const targets=[...new Set(ch[i].map(j=>cls[j]))].filter(b=>b!==a&&canAdd(b,X));
      for(const b of targets){ if(done)break; const k0=key();
        // 2-swap
        for(const j of members[b].slice()){ if(locked[j]||(sch[j]!==X&&!canAdd(a,sch[j])))continue;
          move(i,b);move(j,a); if(key()<k0){done=true;improved=true;break;} move(j,b);move(i,a);}
        if(done)break;
        // 3-cycle i:a->b, j:b->c, l:c->a
        for(let c=0;c<k&&!done;c++){ if(c===a||c===b)continue;
          for(const j of members[b].slice()){ if(done)break; if(locked[j]||!canAdd(c,sch[j]))continue;
            for(const l of members[c].slice()){ if(locked[l]||!canAdd(a,sch[l]))continue;
              move(i,b);move(j,c);move(l,a); if(key()<k0){done=true;improved=true;break;}
              move(l,c);move(j,b);move(i,a);}}}
        for(let t=0;t<4&&!done;t++)if(chainFix(i,b)){done=true;improved=true;}
        // or bring one of i's friends over to her class
        for(const j of ch[i]){if(done)break;if(cls[j]!==b||locked[j]||!canAdd(a,sch[j]))continue;for(let t=0;t<2&&!done;t++)if(chainFix(j,a)){done=true;improved=true;}}
      }
    }
  }
  track();
  return best;
}

function solveSplit(students,opts){
  const k=opts.k,maxS=opts.maxSchools,rnd=mulberry32(opts.seed||1);
  // search for first choices with balance only as a light tie-break; balance is polished at the end without losing first choices
  const D=prepare(students,k); D.wS=0; D.wB=0.15; const {n,S,total,sch,ch}=D;
  // priorities: personal constraints and school limit (hard), everyone gets a choice, then as many first choices as possible.
  // the user's first-choice % is only a pass/fail threshold for the report, so the search always aims at every valid first choice
  const firstTarget=Array.from(D.f1).filter(x=>x>=0).length;
  const budget=opts.budget||1.0; // scales work
  // personal constraints: each block is pinned to one class; the outer search may relocate it
  const share=checkShare(students,k,maxS,opts.maxShare,opts.minGroup);
  if(!share.ok)throw new Error('school share cannot be met: '+share.code);
  D.capS=share.capS; D.small=Math.min(smallGroup(),D.capS);
  D.minG=opts.minGroup||0; D.big=Uint8Array.from(total,t=>bigSchool(t,D.minG)?1:0);
  const apart=(opts.apart||[]).filter(p=>p.i!==p.j&&p.i>=0&&p.j>=0&&p.i<n&&p.j<n);
  D.apartPairs=apart.map(p=>[p.i,p.j]);D.enemies=Array.from({length:n},()=>[]);apart.forEach(({i,j})=>{D.enemies[i].push(j);D.enemies[j].push(i);});
  const plan=planRequired(students,k,maxS,opts.required,rnd,opts.maxShare,opts.minGroup,apart);
  if(!plan.ok)throw new Error('personal constraints cannot be met: '+plan.code);
  const blocks=plan.blocks,fixedB=plan.fixed; let curBC=plan.blockCls;
  D.locked=new Uint8Array(n);blocks.forEach(b=>b.forEach(i=>{D.locked[i]=1;}));
  const pinOf=bc=>{const p=new Int32Array(n).fill(-1);blocks.forEach((b,t)=>b.forEach(i=>{p[i]=bc[t];}));return p;};
  // a pinned block makes its school count in a class only when it brings more than a small group
  const forcedOf=bc=>{const cnt=new Int32Array(k*S);blocks.forEach((b,t)=>b.forEach(i=>{cnt[bc[t]*S+sch[i]]++;}));return Uint8Array.from(cnt,(v,x)=>v>(D.big[x%S]?0:D.small)?1:0);};
  // school affinity (how many choices link X and Y), first choice weighted
  const aff=Array.from({length:S},()=>new Float64Array(S));
  for(let i=0;i<n;i++)ch[i].forEach((j,t)=>{const w=(students[i].choices[0]===j)?3:1;aff[sch[i]][sch[j]]+=w;aff[sch[j]][sch[i]]+=w;});
  // ---- initial pattern ----
  const effMax=Math.min(maxS,S);
  const buildPattern=()=>{
    const allowed=forcedOf(curBC);
    // copies per school: proportional to size, at least 1, total = k*effMax
    const slots=k*effMax; const copies=new Int32Array(S);
    const forcedCnt=new Int32Array(S);for(let c=0;c<k;c++)for(let X=0;X<S;X++)forcedCnt[X]+=allowed[c*S+X];
    // schools small enough to sit in small groups everywhere need no counted place; the outer search may still add one
    const minFull=X=>D.big[X]?Math.ceil(total[X]/D.capS):total[X]>k*D.small?Math.ceil((total[X]-k*D.small)/Math.max(1,D.capS-D.small)):0;
    const maxCopies=X=>D.big[X]?Math.min(k,Math.floor(total[X]/D.minG)):k;
    for(let X=0;X<S;X++)copies[X]=total[X]<=D.small?forcedCnt[X]:Math.min(maxCopies(X),Math.max(1,Math.ceil(total[X]/D.cap[0]),minFull(X),forcedCnt[X]));
    let used=copies.reduce((a,b)=>a+b,0);
    const ordBig=[...Array(S).keys()].sort((x,y)=>total[y]-total[x]);
    if(D.wS>0){
      // aim for groups of about a class/maxS each: hand out remaining slots to the school with the largest group per copy
      const ideal=D.cap[0]/effMax;
      while(used<slots){let bx=-1,bv=0;for(const X of ordBig){const per=total[X]/copies[X];if(copies[X]<k&&per>=ideal*0.6&&per>bv){bv=per;bx=X;}}if(bx<0)break;copies[bx]++;used++;}
    }
    while(used<slots){let moved=false;for(const X of ordBig){if(used>=slots)break;if(copies[X]>0&&copies[X]<maxCopies(X)&&total[X]>=copies[X]*2){copies[X]++;used++;moved=true;}}if(!moved)break;}
    // assign copies to classes: big schools first, each copy to the class with fewest schools (random tie), prefer classes holding affine schools
    const nS=new Int32Array(k);for(let c=0;c<k;c++)for(let X=0;X<S;X++)nS[c]+=allowed[c*S+X];
    const order=[...Array(S).keys()].sort((x,y)=>copies[y]-copies[x]||total[y]-total[x]||rnd()-0.5);
    for(const X of order){for(let r=forcedCnt[X];r<copies[X];r++){
      let bc=-1,bv=-Infinity;
      for(let c=0;c<k;c++){if(allowed[c*S+X]||nS[c]>=effMax)continue;let v=-10*nS[c]+rnd();for(let Y=0;Y<S;Y++)if(allowed[c*S+Y])v+=aff[X][Y]/(total[Y]+1);if(v>bv){bv=v;bc=c;}}
      if(bc<0)break; allowed[bc*S+X]=1;nS[bc]++;}}
    return allowed;};
  // tight limits can defeat one greedy pass, so try several random patterns
  let allowed,amt=null;
  for(let t=0;t<40&&!amt;t++){allowed=buildPattern();amt=flowAmounts(D,allowed,pinOf(curBC));}
  if(!amt){ // fall back: allow every school everywhere without the minimum (breaks the limits, which the report then shows)
    allowed.fill(1);D.big.fill(0);amt=flowAmounts(D,allowed,pinOf(curBC));}
  if(!amt)throw new Error('school share cannot be met');
  let cls=placeByAmounts(D,amt,null,rnd,pinOf(curBC));
  const innerIters=Math.round(60000*budget);
  let curRes=inner(D,allowed,cls,innerIters*2,rnd,firstTarget);
  const val=r=>(r.oV||0)*1e8+r.none*1e5+(firstTarget-r.first)*100-0.5*r.any+D.wS*r.sq/12;
  let curVal=val(curRes), best={allowed:Uint8Array.from(allowed),res:curRes,val:curVal};
  // students who chose someone but have no chosen friend in their class
  const unhappyOf=c=>{const u=[];for(let i=0;i<n;i++)if(D.hasAny[i]&&!ch[i].some(j=>c[j]===c[i]))u.push(i);return u;};
  // replace (or add) school Y in class c, keeping pinned schools
  const openSchool=(al,c,Y,fc)=>{if(al[c*S+Y])return;let cnt=0;const spare=[];
    for(let X=0;X<S;X++)if(al[c*S+X]){cnt++;if(!fc[c*S+X])spare.push(X);}
    if(cnt>=effMax){if(!spare.length)return;al[c*S+spare[Math.floor(rnd()*spare.length)]]=0;}
    al[c*S+Y]=1;};
  const outer=Math.round(45*budget);
  // extra rounds while someone is still left without a chosen friend
  for(let o=0;o<outer*3;o++){
    if(o>=outer&&best.res.none===0)break;
    if(opts.onProgress)opts.onProgress(0.85*Math.min(1,o/outer));
    // mutate: in a class, replace one school with another
    const al=Uint8Array.from(allowed);
    let bc=curBC,prev=curRes.cls;
    if(curRes.none>0&&rnd()<0.5){ // targeted: bring a student without a friend together with one of her choices
      const un=unhappyOf(curRes.cls),u=un[Math.floor(rnd()*un.length)],j=ch[u][Math.floor(rnd()*ch[u].length)];
      const cu=curRes.cls[u],cj=curRes.cls[j],fc=forcedOf(bc);prev=Int32Array.from(prev);
      if(D.locked[u]||(!D.locked[j]&&rnd()<0.5)){openSchool(al,cu,sch[j],fc);if(!D.locked[j])prev[j]=cu;}
      else{openSchool(al,cj,sch[u],fc);prev[u]=cj;}
    } else if(blocks.length&&rnd()<0.25){ // relocate a pinned block to another class, making room for its schools
      const t=Math.floor(rnd()*blocks.length),to=Math.floor(rnd()*k);
      if(to===bc[t]||fixedB[t]>=0)continue; // the hearing class stays class 1
      bc=Int32Array.from(bc);bc[t]=to;
      if(blocks[t].some(i=>D.enemies[i].some(e=>D.locked[e]&&bc[blocks.findIndex(b=>b.includes(e))]===to)))continue; // would join a must-be-apart student
      let load=0;blocks.forEach((b,u)=>{if(bc[u]===to)load+=b.length;});
      if(load>D.cap[to])continue;
      const fc=forcedOf(bc);let need=0;for(let X=0;X<S;X++)need+=fc[to*S+X];
      if(need>effMax)continue;
      for(let X=0;X<S;X++)if(fc[to*S+X])al[to*S+X]=1;
      const spare=[];let cnt=0;for(let X=0;X<S;X++)if(al[to*S+X]){cnt++;if(!fc[to*S+X])spare.push(X);}
      while(cnt>effMax){const q=Math.floor(rnd()*spare.length);al[to*S+spare[q]]=0;spare.splice(q,1);cnt--;}
      prev=Int32Array.from(prev);
      for(const i of blocks[t])for(const j of [...ch[i],...D.chosenBy[i]])if(!D.locked[j]&&prev[j]===curBC[t])prev[j]=to;
    } else {
    const c=Math.floor(rnd()*k);
    const inC=[],outC=[];for(let X=0;X<S;X++)(al[c*S+X]?inC:outC).push(X);
    const mode=rnd();
    if(mode<0.15&&inC.length>1){ // drop one
      al[c*S+inC[Math.floor(rnd()*inC.length)]]=0;
    } else if(inC.length<effMax&&outC.length){ // add one
      al[c*S+outC[Math.floor(rnd()*outC.length)]]=1;
    } else if(outC.length){ // swap: prefer adding a school that unhappy students here are linked to
      const wOut=outC.map(Y=>{let w=0.5;for(let i=0;i<n;i++)if(curRes.cls[i]===c)for(const j of ch[i])if(sch[j]===Y)w++;return w;});
      let r=rnd()*wOut.reduce((a,b)=>a+b,0),Y=outC[0];for(let t=0;t<outC.length;t++){r-=wOut[t];if(r<=0){Y=outC[t];break;}}
      const X=inC[Math.floor(rnd()*inC.length)];
      al[c*S+X]=0;al[c*S+Y]=1;
      if(rnd()<0.3){ // paired swap in another class keeps copies balanced
        const c2=Math.floor(rnd()*k);if(c2!==c&&al[c2*S+Y]&&!al[c2*S+X]){al[c2*S+Y]=0;al[c2*S+X]=1;}}
    }
    }
    const fc=forcedOf(bc);if(fc.some((v,x)=>v&&!al[x]))continue; // a pinned block needs this school here
    const pin=pinOf(bc);
    const am=flowAmounts(D,al,pin); if(!am)continue;
    const cl=placeByAmounts(D,am,prev,rnd,pin);
    const r=inner(D,al,cl,innerIters,rnd,firstTarget); const v=val(r);
    if(v<=curVal||rnd()<Math.exp((curVal-v)/(8*Math.max(0,1-o/outer)+0.5))){allowed=al;curBC=bc;curRes=r;curVal=v;
      if(v<best.val)best={allowed:Uint8Array.from(al),res:r,val:v};}
  }
  // final polish on the best pattern, then balance (schools, achievement, origin) without giving up first choices
  const fin=inner(D,best.allowed,best.res.cls,Math.round(300000*budget),rnd,firstTarget);
  const pick=val(fin)<=best.val?fin:best.res;
  D.wS=opts.schoolBalance||0; D.wB=1.5;
  const bal=inner(D,best.allowed,pick.cls,Math.round(300000*budget),rnd,firstTarget,true);
  if(opts.onProgress)opts.onProgress(1);
  return {assign:Array.from(bal.cls)};
}

function evaluateSplit(students,assign,k){
  const n=students.length;let first=0,any=0;
  const per=students.map((s,i)=>{const got=s.choices.map(c=>c>=0&&c<n&&assign[c]===assign[i]);if(got[0])first++;if(got.some(Boolean))any++;return got;});
  const classes=Array.from({length:k},()=>[]);assign.forEach((c,i)=>classes[c].push(i));
  return {first,any,n,per,classes};
}
// students outside the even origin spread (each class floor..ceil of total/k for every named origin)
function originOff(students,classes,k){
  const tot=new Map();students.forEach(s=>{if(s.origin)tot.set(s.origin,(tot.get(s.origin)||0)+1);});let off=0;
  tot.forEach((t,o)=>{const lo=Math.floor(t/k),hi=Math.ceil(t/k);classes.forEach(c=>{const x=c.filter(i=>students[i].origin===o).length;off+=Math.max(0,x-hi,lo-x);});});
  return off;
}
function scoreSplit(students,assign,k,maxS,pct,minG,apart){
  const e=evaluateSplit(students,assign,k);const n=students.length,capS=shareCap(n,k,pct),sm=Math.min(smallGroup(),capS);
  const tot=new Map();students.forEach(s=>tot.set(s.school,(tot.get(s.school)||0)+1));
  const exc=e.classes.reduce((t,c)=>{const m=new Map();c.forEach(i=>m.set(students[i].school,(m.get(students[i].school)||0)+1));
    let x=Math.max(0,[...m].filter(([X,v])=>v>(bigSchool(tot.get(X),minG)?0:sm)).length-maxS);
    m.forEach((v,X)=>{if(v>capS)x+=v-capS;if(bigSchool(tot.get(X),minG)&&v<minG)x+=minG-v;});return t+x;},0)+originOff(students,e.classes,k)+(apart||[]).filter(p=>assign[p.i]===assign[p.j]).length;
  // ranking: school limit, then students left without any choice, then first choices (the first-choice % is only a report threshold)
  const missing=students.filter((s,i)=>s.choices.some(c=>c>=0&&c<n)&&!e.per[i].some(Boolean)).length;
  return {score:-1e9*exc-1e6*missing+1e3*e.first,everyoneHasChoice:missing===0};
}
if(typeof module!=='undefined')module.exports={bigSchool,originOff,solveSplit,evaluateSplit,scoreSplit,planRequired,checkShare,shareCap,smallGroup};

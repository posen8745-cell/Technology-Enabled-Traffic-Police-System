// Run with Node.js, no packages required. Tests execute the actual inline model in index.html.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const source=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const drawing=new Proxy({}, {get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
const timingOptions=html.match(/<select id="signalTiming">([\s\S]*?)<\/select>/)[1];
const defaultTiming=timingOptions.match(/<option value="([^"]+)" selected>/)[1];
function setup(count=50,mode='manual',timing=defaultTiming){
 const dom={},downloads=[];
 function element(id){
  return dom[id]??={
   value:id==='initialQueue'?String(count):id==='speed'?'3':id==='controlMode'?mode:id==='signalTiming'?timing:'',
   dataset:{},textContent:'',innerHTML:'',
   classList:{toggle(){}},
   addEventListener(type,handler){this[type]=handler;},
   focus(){this.focused=true;},
   scrollIntoView(){this.scrolled=true;},
   getBoundingClientRect(){return{width:900,height:612};},
   getContext(){return drawing;}
  };
 }
 const context={document:{getElementById:element,addEventListener(){},createElement(){return{click(){}}}},performance:{now:()=>0},matchMedia:()=>({matches:false}),devicePixelRatio:1,requestAnimationFrame(){},Blob,URL:{createObjectURL(blob){downloads.push(blob);return 'blob:test'},revokeObjectURL(){}},setTimeout:fn=>fn(),console};vm.createContext(context);
 const exportCode=`globalThis.test={reset,activate,tick,initial,enter,advance,add,monitor,chooseNext,sceneCars,signalState,occupied,averageWait,averageBranchWait,downloadRun,render,makeCar,updateRightDetector,RIGHT_ALERT,CAR_W,minGreen,maxGreen,RULES,fixedGreen,TIMINGS,AUTO_RULES,RIGHT_EXTENSION,TRAFFIC,GROUPS,arrivals,dom:$,state:()=>({fixed,smart,t,arrivalIndex,active,activationTime}),setT:n=>{t=n;},setBlocked:value=>{blockedExit=value;},setArrivals:a=>arrivals.splice(0,arrivals.length,...a)};`;
 vm.runInContext(source.replace('reset();requestAnimationFrame(frame);','reset();'+exportCode),context);context.test.downloads=downloads;return context.test;
}
function step(a,s,n,automatic=false){for(let i=0;i<Math.round(n/.05);i++)a.advance(s,.05,automatic);}
function empty(a){const s=a.initial();for(const key in s.q)s.q[key]=[];s.adaptive=true;return s;}
// Fixed/adaptive equality before activation, conservation, signal transitions, green limits, wait accounting.
const measuredReasons=new Set();
for(const count of [7,20,50]){
 const a=setup(count);let switches=0;
 for(let i=0;i<12000;i++){
  if(i===600)a.activate();
  const before=a.state();const previous=[before.fixed,before.smart].map(s=>({phase:s.phase,elapsed:s.elapsed,occupied:a.occupied(s)}));a.tick();const st=a.state();
  if(i<600)assert.equal(JSON.stringify(st.fixed),JSON.stringify(st.smart),'models diverged before activation');
  for(const [j,s]of [st.fixed,st.smart].entries()){
   const pending=Object.values(s.q).flat();assert.equal(pending.length+s.passed,count+2+st.arrivalIndex,'car conservation');
   assert.ok(Math.abs(s.totalWait-(s.releasedWait+pending.reduce((sum,c)=>sum+c.wait,0)))<1e-6,'waiting time conservation');
   assert.equal(Object.values(a.signalState(s)).filter(v=>v==='GREEN').length,[0,3,6].includes(s.phase)?1:0);
   const prev=previous[j];if(s.phase!==prev.phase){switches++;
    if([1,4,7].includes(prev.phase))assert.equal(s.phase,prev.phase+1,'yellow must enter all red');
    if([2,5,8].includes(prev.phase)&&[0,3,6].includes(s.phase)){assert.ok(!a.occupied(s),'green before clearance');assert.ok(prev.elapsed>=2.95-1e-8,'short all red');}
    if(j===1&&i>600&&[0,3,6].includes(prev.phase)){
     assert.equal(s.phase,prev.phase+1);assert.ok(prev.elapsed>= a.minGreen(prev.phase)-.051);assert.ok(prev.elapsed<=a.maxGreen(prev.phase)+.001);
    }
   }
   measuredReasons.add(s.reasonCode);
  }
 }
 assert.ok(switches>15);
}
{
 const a=setup(),s=empty(a);a.enter(s,3);step(a,s,a.minGreen(3)-.05);assert.equal(s.phase,3);step(a,s,.05);assert.equal(s.phase,4);assert.equal(s.reasonCode,'empty');step(a,s,3);assert.equal(s.phase,5);step(a,s,3);assert.equal(s.phase,5,'empty intersection should stay all red');s.q.right=[a.makeCar(0)];step(a,s,.5);assert.equal(s.phase,6,'new demand wakes controller');
}
{
 const a=setup(),s=empty(a);s.q.right=Array.from({length:100},(_,i)=>a.makeCar(i*a.TRAFFIC.queueSpacing));a.enter(s,6);step(a,s,a.minGreen(6));assert.equal(s.phase,6);assert.equal(s.reasonCode,'extend');assert.ok(s.remaining>2.99);step(a,s,a.maxGreen(6)-a.minGreen(6));assert.equal(s.phase,7);assert.equal(s.reasonCode,'max');
}
{
 const a=setup(),s=empty(a);s.q.left=Array.from({length:50},(_,i)=>a.makeCar(i*a.TRAFFIC.queueSpacing));s.q.right=[{...a.makeCar(0),redWait:a.RULES.redLimit-20}];a.enter(s,3);step(a,s,20);assert.equal(s.phase,4);assert.equal(s.reasonCode,'fairness');for(let i=0;s.phase!==6&&i<240;i++)step(a,s,.05);assert.equal(s.phase,6,'long-red direction gets next green after clearance');
}
{
 const a=setup(),s=empty(a);s.q.left=[a.makeCar(300)];a.enter(s,0);step(a,s,1);assert.equal(s.q.left[0].wait,0,'approaching cars should not accumulate stopped time');step(a,s,12);assert.ok(s.q.left[0].wait>1);assert.ok(s.q.left[0].redWait>1);
 // Recent arrivals use the half-open window (now-60, now], excluding the initial queue.
 const b=empty(a);a.add(b,{lane:'right',turn:false});assert.equal(a.monitor(b,6).arrivals,1);step(a,b,59.95);assert.equal(a.monitor(b,6).arrivals,1);step(a,b,.05);assert.equal(a.monitor(b,6).arrivals,0);
}
{
 // Triggering fairness must respect the minimum green even when another direction already reached the waiting limit.
 const a=setup(),s=empty(a);s.q.left=Array.from({length:50},(_,i)=>a.makeCar(i*a.TRAFFIC.queueSpacing));s.q.right=[{...a.makeCar(0),redWait:a.RULES.redLimit+5}];a.enter(s,3);step(a,s,a.minGreen(3)-.05);assert.equal(s.phase,3);step(a,s,.05);assert.equal(s.phase,4);assert.equal(s.reasonCode,'fairness');
 // A more urgent nonempty direction is selected; empty directions are skipped.
 const b=empty(a);b.q.right=[{...a.makeCar(0),redWait:a.RULES.redLimit+10}];b.q.left=[{...a.makeCar(0),redWait:a.RULES.redLimit+3}];assert.equal(a.chooseNext(b,0).p,6);
}
for(const phase of [0,1,2,3,4,5,6,7,8]){
 const a=setup();a.state().smart.phase=phase;a.state().smart.elapsed=5;a.state().smart.remaining=1;a.activate();a.tick();assert.ok(a.state().smart.remaining>=0,'activation produced negative budget');
}
assert.ok(measuredReasons.has('extend'));assert.ok(measuredReasons.has('empty'));
console.log('PASS: conservation, shared arrivals, waiting, phase clearance, min/max green, extension, early switching, fairness, sensor window, activation in every phase.');

{
 const a=setup(20);for(let i=0;i<600;i++)a.tick();a.activate();for(let i=0;i<200;i++)a.tick();a.downloadRun();
 assert.equal(a.downloads.length,1);
 a.downloads[0].text().then(text=>{
  const rows=text.trim().split('\r\n').map(r=>r.split(','));assert.equal(rows.length,7);assert.equal(rows[0].length,15);
  for(const row of rows.slice(1)){assert.equal(row[1],'40');assert.equal(row[2],'30');assert.equal(row.length,15);}

  console.log('PASS: live CSV contains both models and activation time.');
 }).catch(error=>{console.error(error);process.exitCode=1;});
}

{
 const a=setup(7,'auto');
 a.setArrivals([]);
 for(let i=0;i<1200;i++)a.tick();
 const {fixed,smart,activationTime}=a.state();
 assert.deepEqual(smart,fixed,'a short queue must keep fixed timing');
 assert.equal(activationTime,null);
}
for(const timing of ['standard','double','quadruple']){
 const a=setup(40,'auto',timing);
 for(let i=0;i<159;i++)a.tick();
 assert.equal(a.state().smart.detector.armed,false);
 a.tick();
 assert.equal(a.state().activationTime,8);
 assert.equal(a.state().smart.detector.armed,true);
 assert.equal(a.state().smart.phase,a.state().fixed.phase,'alert must not interrupt the minimum green');
 while(a.state().smart.phase!==6&&a.state().t<150)a.tick();
 const {fixed,smart}=a.state();
 assert.equal(smart.phase,6);
 assert.notEqual(fixed.phase,6,'right green begins earlier when unused green was shortened');
 assert.ok(smart.log.some(e=>e.code==='auto-early'));
 assert.equal(smart.remaining,a.fixedGreen[6]);
 while(smart.phase===6&&a.state().t<250)a.tick();
 assert.equal(smart.phase,7);
}
{
 const a=setup(50,'auto','standard');
 a.setBlocked(true);
 for(let i=0;i<4600;i++)a.tick();
 const {fixed,smart}=a.state();
 assert.equal(smart.phase,fixed.phase);
 assert.equal(smart.q.right.length,fixed.q.right.length);
 assert.equal(smart.q.right[0].turn,true);
 assert.equal(smart.q.right[0].d,0);
 assert.ok(!smart.log.some(e=>e.code==='auto-early'));
}
{
 const a=setup(50,'auto');
 const s=a.initial();
 s.q.bottomLeft=Array.from({length:50},(_,i)=>a.makeCar(i*a.TRAFFIC.queueSpacing));
 step(a,s,34,true);
 assert.equal(s.phase,0,'a busy branch keeps its original green even with a long right-side queue');
 s.q.bottomLeft=[];
 s.q.bottomRight=[];
 step(a,s,.05,true);
 assert.equal(s.phase,0,'brief gaps do not shorten green');
}
{
 const a=setup(50,'auto');
 const s=a.initial();
 step(a,s,7.95,true);
 s.q.right=[];
 step(a,s,.05,true);
 assert.equal(s.detector.armed,false,'brief warning must not activate');
 s.q.right=a.initial().q.right;
 step(a,s,8,true);
 assert.equal(s.detector.armed,true);
 s.q.right=[];
 step(a,s,4.95,true);
 assert.equal(s.detector.armed,true,'brief gaps must not clear the warning');
 step(a,s,.05,true);
 assert.equal(s.detector.armed,false);
 assert.equal(s.log[0].code,'cleared');
}
console.log('PASS: automatic queue alert, timed engagement and recovery, early release of unused green and blocked exit.');

{
 const a=setup(7,'auto'), s=empty(a);
 const threshold=a.RIGHT_ALERT.distance-a.CAR_W/2;
 const atLine=(speed,stopped)=>({...a.makeCar(threshold),speed,stopped});
 const detect=n=>{for(let i=0;i<Math.round(n/.05);i++){s.time+=.05;a.updateRightDetector(s,.05,true);}};
 s.q.right=[atLine(a.TRAFFIC.straightSpeed,false)];
 detect(10);
 assert.equal(s.detector.armed,false,'a normally moving vehicle must not trigger');
 s.q.right=[atLine(a.RIGHT_ALERT.queueSpeed/2,false)];
 detect(10);
 assert.equal(s.detector.armed,false,'a lone slowly moving car without a queue must not trigger');
 s.q.right=[{...atLine(0,true),d:threshold-1}];
 detect(10);
 assert.equal(s.detector.armed,false,'stopped vehicle before the warning line must not trigger');
 s.q.right=[atLine(0,true)];
 detect(7.95);
 assert.equal(s.detector.armed,false,'single stopped vehicle must wait eight seconds');
 detect(.05);
 assert.equal(s.detector.armed,true,'single stopped vehicle at the warning line triggers after eight seconds');
 s.q.right=[atLine(a.TRAFFIC.straightSpeed,false)];
 detect(4.95);
 assert.equal(s.detector.armed,true,'warning must persist for five seconds after detection stops');
 detect(.05);
 assert.equal(s.detector.armed,false,'warning clears after five seconds');
 s.q.right=[{...atLine(a.RIGHT_ALERT.queueSpeed/2,false),d:threshold-a.TRAFFIC.queueSpacing},atLine(a.RIGHT_ALERT.queueSpeed/2,false)];
 detect(8);
 assert.equal(s.detector.armed,true,'a slow queue still triggers after eight seconds');
}
console.log('PASS: isolated stopped vehicle, normal and isolated slow passing, line threshold, continuous 8-second trigger and 5-second recovery, slow queue.');


{
 const a=setup(),s=empty(a);
 s.adaptive=false;
 const {TRAFFIC, TIMINGS, RULES}=a;
 const nominalCycle=greens=>Object.values(greens).reduce((sum,seconds)=>sum+seconds,0)+3*(RULES.yellow+RULES.allRed);
 assert.equal(nominalCycle(TIMINGS.standard),88);
 assert.equal(nominalCycle(TIMINGS.double),158);
 assert.equal(nominalCycle(TIMINGS.quadruple),298);
 s.q.right=Array.from({length:8},(_,i)=>a.makeCar(i*TRAFFIC.queueSpacing,i%2===0));
 a.enter(s,6);
 step(a,s,1.95);
 assert.equal(s.passed,0,'vehicles need time to start on green');
 step(a,s,.05);
 assert.equal(s.passed,1);
 step(a,s,1.95);
 assert.equal(s.passed,1,'same-lane headway must be at least two seconds');
 for(let i=0;s.passed===1&&i<21;i++)step(a,s,.05);
 assert.equal(s.passed,2,'moving queue should release its second car within three seconds');
 const [turning,straight]=s.departed;
 step(a,s,4);
 assert.equal(turning.speed,TRAFFIC.turnSpeed);
 assert.equal(straight.speed,TRAFFIC.straightSpeed);
 assert.ok(straight.speed>turning.speed,'turning is slower than going straight');
}

{
 const a=setup(50,'auto','standard');
 const s=a.initial();
 a.enter(s,6);
 step(a,s,a.fixedGreen[6],true);
 assert.equal(s.phase,6,'the right green is extended while the queue remains long');
 assert.ok(s.log.some(e=>e.code==='auto-extend'));
 s.q.bottomRight=[{...a.makeCar(0),redWait:a.RIGHT_EXTENSION.otherWaitLimit}];
 step(a,s,.05,true);
 assert.equal(s.phase,7,'another direction waiting too long ends the extension');
}
{
 const a=setup(50,'auto','standard');
 a.setBlocked(true);
 const {fixed,smart}=a.state();
 while(fixed.phase!==7&&a.state().t<150)a.tick();
 assert.equal(smart.phase,7);
 assert.ok(!smart.log.some(e=>e.code==='auto-extend'));
}

{
 const a=setup(40,'auto');
 const cases=[
  ['standard', '1 倍｜25／20／25 秒', '25', 88],
  ['double', '2 倍｜50／40／50 秒', '50', 158],
  ['quadruple', '4 倍｜100／80／100 秒', '100', 298]
 ];
 assert.equal(defaultTiming,'double');
 assert.equal(a.state().smart.remaining,50);
 for(const [timing,label,branch,cycle] of cases){
  assert.ok(timingOptions.includes(`${label}</option>`));
  a.dom('signalTiming').value=timing;
  a.dom('signalTiming').change();
  assert.equal(a.state().t,0);
  assert.equal(a.state().smart.remaining,Number(branch));
  assert.ok(a.dom('timingSummary').textContent.includes(`一輪 ${cycle} 秒`));
  a.dom('finishRun').click();
  assert.equal(a.dom('clock').textContent,'10:00');
 }
}

const results={};
for(const timing of ['standard','double','quadruple']){
 results[timing]=[];
 for(const count of [7,20,40,50]){
  const a=setup(count,'auto',timing);
  for(let i=0;i<12000;i++){
   const previous=[a.state().fixed.phase,a.state().smart.phase];
   a.tick();
   const {fixed,smart,arrivalIndex}=a.state();
   for(const [index,s] of [fixed,smart].entries()){
    assert.equal(Object.values(s.q).flat().length+s.passed,count+2+arrivalIndex);
    if([2,5,8].includes(previous[index])&&a.GROUPS.includes(s.phase))assert.ok(!a.occupied(s),'green must wait for clearance');
   }
  }
  const {fixed,smart,arrivalIndex}=a.state();
  const rounded=value=>+value.toFixed(1);
  results[timing].push({
   initial:count,
   arrivals:arrivalIndex,
   fixedAverage:rounded(a.averageWait(fixed)),
   smartAverage:rounded(a.averageWait(smart)),
   fixedMax:rounded(fixed.maxWait),
   smartMax:rounded(smart.maxWait),
   fixedWarning:rounded(fixed.rightAlertSeconds),
   smartWarning:rounded(smart.rightAlertSeconds),
   fixedBranchAverage:rounded(a.averageBranchWait(fixed)),
   smartBranchAverage:rounded(a.averageBranchWait(smart))
  });
 }
}
const dataPath=require('node:path').join(__dirname,'../validation-results.json');
if(process.argv.includes('--json'))fs.writeFileSync(dataPath,JSON.stringify(results,null,2)+'\n');
else assert.deepEqual(results,JSON.parse(fs.readFileSync(dataPath,'utf8')));
console.log('PASS: nominal cycle, startup, headway, speed limits, and reproducible 10-minute results.');
console.log(JSON.stringify(results,null,2));

{
 const a=setup(40,'auto','standard');
 for(let i=0;i<800;i++)a.tick();
 const before=a.state();
 a.dom('finishRun').click();
 const after=a.state();
 const expected=results.standard.find(row=>row.initial===40);
 assert.equal(after.smart,before.smart,'jump must continue the selected run');
 assert.equal(after.activationTime,before.activationTime);
 assert.equal(after.t,600);
 assert.equal(a.dom('clock').textContent,'10:00');
 assert.equal(a.dom('smartWait').textContent,expected.smartAverage.toFixed(1)+' 秒');
 assert.equal(a.dom('fixedWarning').textContent,expected.fixedWarning.toFixed(1)+' 秒');
 assert.equal(a.dom('runSummary').textContent,'10 分鐘模擬結果');
 assert.ok(a.dom('runSummary').focused&&a.dom('runSummary').scrolled);
 const previous=JSON.stringify(after);
 a.dom('finishRun').click();
 assert.equal(JSON.stringify(a.state()),previous,'jumping again at the end must not change the results');
 a.reset();
 assert.equal(a.dom('runSummary').textContent,'整段停等比較');
}
{
 const a=setup(20,'manual','standard');
 a.dom('finishRun').click();
 assert.equal(a.state().t,600);
 assert.equal(a.state().activationTime,null);
 assert.equal(a.dom('manualRunNote').hidden,false);
 assert.equal(a.dom('activate').disabled,true);
 a.dom('activate').click();
 assert.equal(a.state().activationTime,null,'finished manual runs cannot activate retroactively');
}
console.log('PASS: result shortcut preserves the run, lands at 10:00, and handles unstarted manual mode.');

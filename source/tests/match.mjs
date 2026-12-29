import assert from 'assert';import {Track,Popularity,evaluate,scoreCheck} from '../src/match.js';
const pop=new Popularity(30);const now=1e12;const T={teams:[[0,1,2,3,4],[10,11,12,13,14]],map:'Bind',t0:now,t0Sure:true};
const ob=(l,r,score,sure=true)=>({left:l.map(a=>({agent:a,sure,score:.9})),right:r.map(a=>({agent:a,sure,score:.9})),score});
const run=(obs,T2=T,map)=>{const t=new Track();obs.forEach(([o,dt])=>t.add(o,now+dt*1000));if(map)t.map=map;return evaluate(T2,t,pop)};
let n=0;const ok=(c,m)=>{assert(c,m);n++};
let r=run([[ob([0,1,2,3,4],[10,11,12,13,14],[0,0]),60]]);ok(r.status=='match'&&!r.swapped&&r.p>.9,'full');
r=run([[ob([10,11,12,13,14],[0,1,2,3,4],[0,0]),60]]);ok(r.status=='match'&&r.swapped,'reversed teams');
r=run([[ob([0,1,2],[10,11,12],[1,0]),150]]);ok(r.status=='match'&&r.matched==6,'six agents');
r=run([[ob([0,1,2],[10,11],[1,0]),150]]);ok(r.status=='partial','five agents only');
r=run([[ob([0,1,2,3,9],[10,11,12,13,14],[1,0]),150]]);ok(r.status=='conflict'&&r.near,'one conflicting agent');
r=run([[ob([0,1,2,3],[10,11,12,13],[1,0]),150]],T,{name:'Haven',sure:true});ok(r.status=='conflict'&&r.conflict=='map','wrong map');
r=run([[ob([0,1,2,3],[10,11,12,13],[1,0]),150]],T,{name:'Haven',sure:false});ok(r.status=='match','unsure map does not reject');
r=run([[ob([0,1,2,3,4],[10,11,12,13,14],[8,5]),180]]);ok(r.status=='conflict'&&r.conflict=='ahead','impossible score');
r=run([[ob([0,1,2,3,4],[10,11,12,13,14],[8,5]),1500]]);ok(r.status=='match','score plausible later');
// dead agents: evidence accumulates over rounds
r=run([[ob([0,1],[10],[1,0]),100],[ob([2,3],[11,12],[1,1]),200],[ob([4],[13],[2,1]),300]]);ok(r.matched==9&&r.status=='match','accumulate');
// stream was still in an earlier match, then the new one starts
r=run([[ob([5,6,7,8,9],[20,21,22,23,24],[12,9]),20],[ob([0,1,2,3,4],[10,11,12,13,14],[0,0]),120]]);ok(r.status=='match','previous match forgotten');
// partially known photo
const T3={...T,teams:[[0,1,2,3,null],[10,11,12,null,null]]};r=run([[ob([0,1,2,3,7],[10,11,12,20,21],[1,0]),150]],T3);ok(r.status=='match'&&r.matched==7,'unknown photo slots absorb');
r=run([[ob([0,1,2,3,7],[10,11,12,20,21,22].slice(0,6),[1,0]),150]],T3);ok(r.status!='match','too many unknowns');
// mid-game photo with score 5-3 (own-enemy); enemy streamer sees 3-5
const T4={...T,score:[5,3]};r=run([[ob([10,11,12,13],[0,1,2,3],[4,6]),200]],T4);ok(r.status=='match'&&r.swapped,'mid-game swapped score');
r=run([[ob([10,11,12,13],[0,1,2,3],[11,6]),100]],T4);ok(r.status=='conflict','mid-game impossible');
// low-confidence contradiction lowers p but does not reject
const o=ob([0,1,2,3],[10,11,12,13],[1,0]);o.left.push({agent:9,sure:false,score:.73});r=run([[o,150]]);const r0=run([[ob([0,1,2,3],[10,11,12,13],[1,0]),150]]);ok(r.status=='match'&&r.p<r0.p,'soft conflict');
// doubtful photo readings may support a match but never rule one out
const TD={...T,teams:[[9,1,2,3,4],[10,11,12,13,14]],sure:[[false,true,true,true,true],[true,true,true,true,true]]};const full=ob([0,1,2,3,4],[10,11,12,13,14],[0,0]);
r=run([[full,60]],TD);ok(r.status=='match'&&r.matched==9,'wrong doubtful photo agent does not reject');
const pd=r.p;r=run([[full,60]]);ok(r.p>pd,'but costs confidence');
r=run([[full,60]],{...TD,sure:[[true,true,true,true,true],[true,true,true,true,true]]});ok(r.status=='conflict','wrong confirmed agent rejects');
r=run([[ob([0,8,2,3,4],[10,11,12,13,14],[0,0]),60]],TD);ok(r.status=='conflict','one doubtful slot excuses only one agent');
r=run([[ob([10,11,12,13,14],[0,1,2,3,4],[0,0]),60]],TD);ok(r.status=='match'&&r.swapped,'doubtful slot with reversed teams');
r=run([[ob([0,1,2,3],[10,11,12,13],[1,0]),150]],{...T,mapSure:false},{name:'Haven',sure:true});ok(r.status=='match','doubtful photo map does not reject');
const o2=ob([0,1,2,3,7],[10,11,12,13,14],[1,0]);o2.left.unshift({agent:9,sure:false,score:.73});r=run([[o2,150]],{...T,teams:[[0,1,2,3,null],[10,11,12,13,14]]});ok(r.status=='match'&&r.soft.length==1,'unknown slot takes the clear agent, not the misread');
console.log(n,'logic tests passed; p(10 agents)=',run([[ob([0,1,2,3,4],[10,11,12,13,14],[0,0]),60]]).p.toFixed(3),'p(6)=',run([[ob([0,1,2],[10,11,12],[1,0]),150]]).p.toFixed(3));

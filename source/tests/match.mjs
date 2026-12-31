// Tests of the yes / no / open rules.
import assert from 'assert';import {Track,Popularity,evaluate,scoreCheck,missing,teamOnly,SHOW} from '../src/match.js';
const pop=new Popularity(30);const now=1e12;const T={teams:[[0,1,2,3,4],[10,11,12,13,14]],map:'Bind',t0:now,t0Sure:true};
// ob(left, right, score, {hidden:[l,r]}): places that are neither read nor hidden are dead
const ob=(l,r,score=null,o={})=>{const h=o.hidden||[0,0],a=(x,p)=>({agent:x,sure:o.sure!==false&&!p,part:!!p,score:.9});const dead=[5-l.length-h[0],5-r.length-h[1]];return{left:l.map(x=>Array.isArray(x)?a(x[0],1):a(x)),right:r.map(x=>Array.isArray(x)?a(x[0],1):a(x)),score,hidden:h,dead,clean:!dead[0]&&!dead[1]}};
const run=(obs,T2=T,map)=>{const t=new Track();obs.forEach(([o,dt])=>t.add(o,now+dt*1000));if(map)t.map=map;return evaluate(T2,t,pop)};
let n=0;const ok=(c,m)=>{assert(c,m);n++};
const L=[0,1,2,3,4],R=[10,11,12,13,14],ALL=ob(L,R,[0,0]);
// --- yes: a look with nobody dead at which every visible agent agrees
let r=run([[ALL,60]]);ok(r.status=='match'&&!r.swapped&&r.p>.9,'all ten');
r=run([[ob(R,L,[0,0]),60]]);ok(r.status=='match'&&r.swapped,'reversed teams');
r=run([[ob([0,1],R,null,{hidden:[3,0]}),60]]);ok(r.status=='match'&&r.matched==7&&r.full.n==7,'three covered: seven of seven visible is a yes');
r=run([[ob([0,1,[2],[3],[4]],R),60]]);ok(r.status=='match'&&r.matched==10,'half-covered portraits support');
r=run([[ob([0,1],[10,11,12],null,{hidden:[3,2]}),60]]);ok(r.status=='open','five visible are too few for a yes');
r=run([[ob([0,1],[10,11,12],null,{hidden:[3,2]}),60],[ob([0,2],[10,11],[1,0]),200]]);ok(r.status=='match'&&r.matched==6,'a covered agent seen later completes the six');
// --- no: any clearly read agent that is not on the board, in any phase
r=run([[ob([0,1,2,3,9],R,[1,0]),150]]);ok(r.status=='conflict'&&r.near,'one contradicting agent');
r=run([[ob([0],[20],[1,0]),150]]);ok(r.status=='conflict','two living players are enough for a no');
r=run([[ob([20],[]),150]]);ok(r.status=='conflict','one living player is enough for a no');
r=run([[ob([20,1],R,null,{hidden:[3,0]}),150]]);ok(r.status=='conflict','contradiction next to covered players');
r=run([[ob([0,1,2,3,9],R,[1,0]),150],[ob([0,1,9],R,[1,0]),160]]);ok(r.status=='conflict'&&!r.near,'seen twice: no more second looks');
r=run([[ALL,60],[ob([0,1],[10,25],[1,0]),200]]);ok(r.status=='conflict','a later contradiction overrides an earlier yes');
r=run([[ob([10],[0,20],[1,0]),150]]);ok(r.status=='conflict','reversed teams still contradict');
// --- one whole team is a last resort: only while the other side is completely covered, at three looks over a minute
const CAM=(l,r,h,n=3)=>Array.from({length:n},(_,i)=>[ob(l,r,null,{hidden:h}),60+i*35]);
r=run(CAM([],R,[5,0]));ok(r.status=='open'&&r.last&&r.one===1&&r.matched==5&&!r.swapped,'one side behind a webcam, the enemy team matches');r=run(CAM([],R,[5,0],2));ok(!r.last,'two looks are too few');r=run([0,5,10].map(d=>[ob([],R,null,{hidden:[5,0]}),60+d]));ok(!r.last,'and ten seconds too short');
r=run(CAM(L,[],[0,5]));ok(r.last&&r.one===0,'the same for your own team');
r=run(CAM(R,[],[0,5]));ok(r.last&&r.one===1&&r.swapped,'streamer on the enemy team');
r=run([[ob([0,1,2,3],R,[1,0]),150]]);ok(r.status=='open'&&!r.last&&r.matched==9,'enemy team whole, one of yours dead: wait for the next round');r=run([60,100,140].map(d=>[ob([],R,[1,0]),d]));ok(r.status=='open'&&!r.last,'a dead team is not a covered team');
r=run([[ob([0,1],[10,11,12],null,{hidden:[3,2]}),60]]);ok(r.status=='open'&&r.one===null,'two and three are not one team');
r=run([[ob([0,1,2,3],[10],null,{hidden:[1,4]}),60]]);ok(r.status=='open','four and one are not one team');
r=run([[ob([],[10,11,12,13],null,{hidden:[5,1]}),60]]);ok(r.status=='open','four of five are not a whole team');
r=run([[ob([],[10,11,12],[1,0],{hidden:[5,0]}),100],[ob([],[12,13,14],[2,0],{hidden:[5,0]}),200]]);ok(r.status=='open'&&r.matched==5,'five put together from two looks: not yet, the team must be whole at one look');
r=run([[ob([],[10,11,12,13,20],null,{hidden:[5,0]}),60]]);ok(r.status=='conflict','one wrong agent in the team is still a no');
r=run([[ob([20],R,[1,0]),150]]);ok(r.status=='conflict','a whole team does not outweigh a contradiction on the other side');
{const o=ob([],R,null,{hidden:[4,0]});o.left.push({agent:9,sure:false,score:.73});r=run([[o,60]]);ok(r.status=='open','an unclear agent that does not fit: keep looking first')}
{const a=run([[ob([],R,null,{hidden:[5,0]}),60]]),b=run([[ob([],R,null,{hidden:[5,0]}),60]],T,{name:'Bind',sure:true}),c=run([[ob([],R,null,{hidden:[5,0]}),60]],T,{name:'Haven',sure:true}),d=run([[ob([0,1],R,null,{hidden:[3,0]}),60]]);ok(c.p<a.p&&a.p<b.p&&a.p<d.p&&c.status=='open','the map moves a one-team match, two more agents beat it');ok(d.one===null,'seven visible is an ordinary yes')}
r=run([[ob([],R,null,{hidden:[5,0]}),60],[ob([0,1],R,[1,0]),130]]);ok(r.matched==7&&r.status=='match','further looks add up');
r=run([[ob([],R,null,{hidden:[5,0]}),60],[ob([20],[10,11],[1,0]),130]]);ok(r.status=='conflict','and can still rule it out');
{const T5={...T,teams:[[null,null,null,null,null],R]};r=run([[ob(L,R),60]],T5);ok(r.status=='open'&&r.last&&r.one===1,'a board with one whole team can be searched');r=run([[ob(L,[10,11,12,13,20]),60]],T5);ok(r.status=='conflict','and still rules out');r=run([[ob(R,L),60]],T5);ok(r.last&&r.swapped,'on either side')}
{const T6={...T,teams:[[0,1,2,3,null],R]};r=run([[ob(L,[],null,{hidden:[0,5]}),60]],T6);ok(r.status=='open','a board team with a gap cannot be confirmed whole')}
ok(missing([[1,2,3,4,5],[]])===1&&teamOnly([[1,2,3,4,5],[null,null]])&&!teamOnly([[1,2,3,4,null],[]])&&!teamOnly([[1,2,3,4,5],[6]])&&missing([[1,2,3],[4,5,6]])===0&&missing([[1,2,3,4],[]])===2&&missing([[],[]])===6&&missing([[1,2,3],[4,5]])===1,'agents still needed for a search');
// --- open: somebody dead at every look
r=run([[ob([0,1,2,3],[10,11,12,13],[1,0]),150]]);ok(r.status=='open'&&r.matched==8,'eight of eight but somebody is dead on both sides: not a yes');
r=run([[ob([0,1],[10],[1,0]),100],[ob([2,3],[11,12],[1,1]),200],[ob([4],[13],[2,1]),300]]);ok(r.matched==9&&r.status=='open','many looks after deaths stay open');
r=run([[ob([0,1],[10],[1,0]),100],[ob([2,3],[11,12],[1,1]),200],[ob(L,R,[2,1]),300]]);ok(r.status=='match'&&r.matched==10,'the next round start makes it a yes');
r=run([[ob([0],[10]),150]]);ok(r.status=='open','one against one that fits stays open');
r=run([[ob([0,1,2,3],[10,11,12,13],[1,0]),100],[ob([1,2,3,4],[13,14],[1,1]),200]]);ok(r.status=='match'&&r.all&&r.matched==10,'all ten seen over several looks is a yes, even with somebody dead each time');
{const l=[];for(let i=0;i<12;i++)l.push([ob([0,1,2],i%3?[10,11]:[10,11,12,13],[i>>2,i>>3]),100+i*60]);r=run(l.slice(0,8));ok(r.status=='open','two places empty for a few rounds: still open');r=run(l);ok(r.status=='match'&&r.fullHit===7,'the same two places empty round after round count as covered')}
r=run([]);ok(r.status=='none','nothing seen yet');
// --- score, time and map move the confidence, never the verdict
const base=run([[ob(L,R,[1,0]),150]]);
r=run([[ob(L,R,[1,0]),150]],T,{name:'Haven',sure:true});ok(r.status=='match'&&r.mapFit===false&&r.p<base.p,'wrong map lowers confidence only');
r=run([[ob([0,1,2,3],R,null,{hidden:[1,0]}),150]],T,{name:'Haven',sure:true});{const c=run([[ob([0,1,2,3],R,null,{hidden:[1,0]}),150]]);ok(r.status=='match'&&r.p<c.p,'wrong map lowers a partial line-up')}
r=run([[ob(L,R,[1,0]),150]],T,{name:'Bind',sure:true});ok(r.p>base.p&&r.mapFit,'right map raises confidence');
r=run([[ob(L,R,[8,5]),180]]);ok(r.status=='match'&&r.scoreFit===false&&r.p<base.p,'impossible score lowers confidence only');
r=run([[ob(L,R,[8,5]),1500]]);ok(r.scoreFit===true,'score plausible later');
r=run([[ob(L,R,[1,0]),150]],{...T,mapSure:false},{name:'Haven',sure:true});const r2=run([[ob(L,R,[1,0]),150]],T,{name:'Haven',sure:true});ok(r.p>r2.p,'a doubtful photo map costs less');
// --- match changes and misreads
r=run([[ob([5,6,7,8,9],[20,21,22,23,24],[12,9]),20],[ALL,120]]);ok(r.status=='match','previous match forgotten');
{const t=new Track();[[ob(L,R,[9,5]),0],[ob(L,R,[9,1]),20],[ob(L,R,[9,5]),40]].forEach(([o,d])=>t.add(o,now+d*1000));ok(t.seen===3&&String(t.score)==='9,5','one misread score does not restart the match')}
{const t=new Track();[[ob([0,1],R,[12,9],{hidden:[3,0]}),0],[ob([2],[10],[0,1]),200],[ob([2],[10],[1,1]),260]].forEach(([o,d])=>t.add(o,now+d*1000));ok(t.seen===1&&t.own.size===1,'score back to the start twice means a new match')}
// --- unknown and doubtful board places
const T3={...T,teams:[[0,1,2,3,null],[10,11,12,null,null]]};r=run([[ob([0,1,2,3,7],[10,11,12,20,21],[1,0]),150]],T3);ok(r.status=='match'&&r.matched==7,'unknown board places absorb');
r=run([[ob([0,1,2,3,7],[10,11,20,21,22],[1,0]),150]],T3);ok(r.status=='conflict','more unknown agents than unknown places');
const T4={...T,score:[5,3]};r=run([[ob(R,L,[4,6]),200]],T4);ok(r.status=='match'&&r.swapped&&r.scoreFit,'mid-game swapped score');
const o=ob([0,1,2,3],R,null,{hidden:[1,0]});o.left.push({agent:9,sure:false,score:.73});r=run([[o,150]]);const r0=run([[ob([0,1,2,3],R,null,{hidden:[1,0]}),150]]);ok(r.status=='match'&&r.p<r0.p,'unclear reading lowers confidence but is not a no');
r=run([[ob([0,1,[9]],R,null,{hidden:[2,0]}),150]]);ok(r.status=='match'&&r.soft.length==1,'half-covered portrait never makes a no');
const TD={...T,teams:[[9,1,2,3,4],R],sure:[[false,true,true,true,true],[true,true,true,true,true]]};
r=run([[ALL,60]],TD);ok(r.status=='match'&&r.matched==9,'wrong doubtful board agent does not reject');
r=run([[ALL,60]],{...TD,sure:[[true,true,true,true,true],[true,true,true,true,true]]});ok(r.status=='conflict','wrong confirmed board agent rejects');
r=run([[ob([0,8,2,3,4],R,[0,0]),60]],TD);ok(r.status=='conflict','one doubtful place excuses only one agent');
r=run([[ob(R,L,[0,0]),60]],TD);ok(r.status=='match'&&r.swapped,'doubtful place with reversed teams');
// --- a yellow board agent: another agent in its place never rules a stream out, but costs a lot, and is named
{const a=run([[ALL,60]],{...TD,teams:[[0,1,2,3,4],R]}),b=run([[ALL,60]],TD),lo=p=>Math.log(p/(1-p));ok(b.odd.join()==='0'&&b.soft.length===1,'the agent seen in its place is reported');ok(lo(a.p)-lo(b.p)>3,'and it counts: '+(lo(a.p)-lo(b.p)).toFixed(1));
const Y={...T,teams:[[0,1,2,3,4],R],sure:[[false,false,true,true,true],[false,true,true,true,true]]};r=run([[ob([20,21,2,3,4],[22,11,12,13,14],[0,0]),60]],Y);ok(r.status!=='conflict'&&r.odd.length===3&&r.p<.3,'three such places: not ruled out, but far from likely: '+r.p.toFixed(3));
const u=ob([0,1,2,3],R,[0,0],{hidden:[1,0]});u.left.push({agent:9,sure:false,score:.7});r=run([[u,60]]);ok(r.soft.length===1&&!r.odd.length,'an unclear reading of the stream is something else')}
// --- the score: common sense about how fast rounds go by
{const S=(t,s,dt,sw)=>scoreCheck(t,s,now+dt*1000,sw),shot={t0:now,t0Sure:true,score:[5,3],mid:true},load={t0:now,t0Sure:true};
for(const [s,dt,sw] of [[[5,3],10],[[5,3],60],[[6,3],80],[[5,4],110],[[7,4],300],[[3,5],20,true],[[3,6],100,true]]){const q=S(shot,s,dt,sw);ok(q.fit===true&&q.weight>2.5,`5-3 on the screenshot, ${s.join('-')} after ${dt} s fits: ${q.weight.toFixed(1)}`)}
for(const [s,dt,sw] of [[[3,2],60],[[8,5],60],[[3,5],20],[[5,3],20,true],[[5,3],600],[[4,8],300],[[0,0],100]]){const q=S(shot,s,dt,sw);ok(q.fit===false&&q.weight<-2.5,`5-3 on the screenshot, ${s.join('-')} after ${dt} s does not: ${q.weight.toFixed(1)}`)}
ok(S(shot,[4,3],5).weight>0&&S(shot,[4,3],90).weight<-3,'a stream may lag one round behind for a moment, not longer');
for(const [s,dt] of [[[0,0],20],[[0,0],100],[[1,0],160],[[1,1],240],[[3,3],600],[[4,2],600]])ok(S(load,s,dt).weight>.5,`loading screen, ${s.join('-')} after ${dt} s fits`);
for(const [s,dt] of [[[5,3],60],[[0,0],600],[[9,4],600]])ok(S(load,s,dt).weight<-2.5,`loading screen, ${s.join('-')} after ${dt} s does not`);
const typed=S({...load,t0Sure:'typed'},[5,3],60),exact=S(load,[5,3],60);ok(typed.weight>exact.weight&&typed.weight<-1.9,'typed minutes weigh a little less than the time in the picture: '+typed.weight.toFixed(1));
const vague=S({...load,t0Sure:false},[5,3],60);ok(vague.weight<0&&vague.weight>-2,'a doubtful time weighs less: '+vague.weight.toFixed(1));
ok(S({t0:now,t0Sure:true,mid:true},[9,4],60).weight===0,'a mid-game photo without a readable score says nothing about the score');ok(S({t0:null,score:[5,3]},[9,4],60).weight===0&&S(load,null,60).weight===0,'neither does an unknown time or an unread score');
r=run([[ob(L,R,[3,2]),60]],{...T,...shot});ok(r.status==='match'&&r.scoreFit===false,'never decides: all ten agents still match with another score')}
// --- what is known about the streamer moves the percentage, never the verdict
for (const [o, dt] of [[ALL, 60], [ob([0, 1], R, null, { hidden: [3, 0] }), 60], [ob([0, 1, 2, 3], R, [1, 0]), 150], [ob([0], [20], [1, 0]), 150]]) { const t = new Track(); t.add(o, now + dt * 1000); const [a, b, c] = [-2, 0, 1.5].map(x => evaluate(T, t, pop, 7, x)); ok(a.status === b.status && b.status === c.status && a.p <= b.p && b.p <= c.p, 'fit never changes the verdict'); }
console.log(n,'rule tests passed; p(10 agents)=',run([[ALL,60]]).p.toFixed(3),'p(7 visible)=',run([[ob([0,1],R,null,{hidden:[3,0]}),60]]).p.toFixed(3));

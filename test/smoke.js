'use strict';
const {spawn}=require('node:child_process'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roamr-'));
const srv=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:'0',DATA_DIR:dir,ADMIN_EMAIL:'admin@test.in'}});
let B='';
const call=async(m,p,b,t)=>{const r=await fetch(B+'/api'+p,{method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});return{s:r.status,j:await r.json()}};
async function main(){
 const reg=async(e,n)=>(await call('POST','/auth/register',{email:e,password:'password123',name:n})).j;
 const A=await reg('a@test.in','Asha'),Bo=await reg('b@test.in','Bikram'),Ad=await reg('admin@test.in','Admin');
 a.equal(Ad.user.role,'admin');a.equal(A.user.role,'rider');
 a.equal((await call('POST','/auth/register',{email:'a@test.in',password:'password123'})).s,409);
 a.equal((await call('POST','/auth/login',{email:'a@test.in',password:'wrong-pass'})).s,401);
 a.equal((await call('GET','/me')).s,401);
 // private state
 await call('PUT','/state/saved',{v:'[1]'},A.token);a.equal((await call('GET','/state',null,A.token)).j.saved,'[1]');a.deepEqual((await call('GET','/state',null,Bo.token)).j,{});
 // hazards
 const h=await call('POST','/hazards',{type:'Pothole',severity:'High',lat:22.4,lng:87.3,note:'deep'},A.token);a.equal(h.s,200);
 a.equal((await call('POST','/hazards',{type:'Pothole',severity:'High',lat:51,lng:0},A.token)).s,400);
 let l=(await call('GET','/hazards?lat=22.4&lng=87.3&r=10')).j;a.equal(l.length,1);a.equal(l[0].status,'unverified');
 a.equal((await call('POST','/hazards/'+h.j.id+'/confirm',{},A.token)).s,400);
 await call('POST','/hazards/'+h.j.id+'/confirm',{},Bo.token);a.equal((await call('GET','/hazards?lat=22.4&lng=87.3')).j[0].confirms,1);
 a.equal((await call('POST','/admin/hazards/'+h.j.id+'/verify',{},A.token)).s,403);
 await call('POST','/admin/hazards/'+h.j.id+'/verify',{},Ad.token);a.equal((await call('GET','/hazards?lat=22.4&lng=87.3')).j[0].status,'verified');
 // groups
 const g=(await call('POST','/groups',{name:'Digha run'},A.token)).j;a.match(g.code,/^RMR-[A-Z0-9]{4}$/);
 a.equal((await call('POST','/groups/join',{code:'RMR-ZZZZ'},Bo.token)).s,404);
 await call('POST','/groups/join',{code:g.code.toLowerCase()},Bo.token);
 a.equal((await call('POST','/groups/'+g.id+'/location',{lat:22,lng:87},Bo.token)).s,409);
 await call('POST','/groups/'+g.id+'/share',{on:true},Bo.token);await call('POST','/groups/'+g.id+'/location',{lat:22.5,lng:87.5},Bo.token);
 let d=(await call('GET','/groups/'+g.id,null,A.token)).j;a.equal(d.members.find(m=>m.name==='Bikram').lat,undefined,'hidden until ride starts');
 a.equal((await call('POST','/groups/'+g.id+'/status',{status:'started'},Bo.token)).s,403);
 await call('POST','/groups/'+g.id+'/status',{status:'started'},A.token);
 d=(await call('GET','/groups/'+g.id,null,A.token)).j;a.equal(d.members.find(m=>m.name==='Bikram').lat,22.5);
 await call('POST','/groups/'+g.id+'/status',{status:'ended'},A.token);
 d=(await call('GET','/groups/'+g.id,null,A.token)).j;a.equal(d.members.find(m=>m.name==='Bikram').lat,undefined,'location cleared on end');
 a.equal((await call('GET','/groups/'+g.id,null,Ad.token)).s,404);
 // community
 const p=(await call('POST','/posts',{text:'Kolkata to Digha, smooth ride'},A.token)).j;
 await call('POST','/posts/'+p.id+'/like',{},Bo.token);await call('POST','/posts/'+p.id+'/comments',{text:'Nice!'},Bo.token);
 let po=(await call('GET','/posts',null,Bo.token)).j[0];a.equal(po.likes,1);a.equal(po.liked,1);a.equal(po.comments,1);
 for(const t of[A.token,Bo.token,Ad.token])await call('POST','/posts/'+p.id+'/report',{reason:'spam'},t);
 a.equal((await call('GET','/posts')).j.length,0,'auto-hidden after 3 reports');
 a.equal((await call('GET','/admin/reports',null,Ad.token)).j[0].reports,3);
 await call('POST','/admin/posts/'+p.id+'/restore',{},Ad.token);a.equal((await call('GET','/posts')).j.length,1);
 // SOS and admin
 const s=await call('POST','/sos',{lat:22.4,lng:87.3},A.token);a.equal(s.j.dispatched,false);
 a.equal((await call('GET','/admin/sos',null,A.token)).s,403);a.equal((await call('GET','/admin/sos',null,Ad.token)).j.length,1);
 a.equal((await call('GET','/admin/stats',null,Ad.token)).j.users,3);
 // static + headers
 const r=await fetch(B+'/');a.ok([200,404].includes(r.status));
 a.equal((await fetch(B+'/../server.js')).status,404);
 // deletion
 await call('DELETE','/me',null,A.token);a.equal((await call('POST','/auth/login',{email:'a@test.in',password:'password123'})).s,401);
}
srv.stdout.on('data',async d=>{const m=/localhost:(\d+)/.exec(d);if(!m)return;B='http://localhost:'+m[1];
 try{await main();console.log('ALL TESTS PASSED')}catch(e){console.error('FAIL',e.message,e.stack.split('\n')[1]);process.exitCode=1}finally{srv.kill()}});
srv.stderr.on('data',d=>{if(!/ExperimentalWarning|--trace-warnings/.test(d))process.stderr.write(d)});

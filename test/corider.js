'use strict';
// Tests the Co-Rider session endpoint against a mock OpenAI server. No real key, no internet.
const http=require('node:http'),{spawn}=require('node:child_process'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const TESTKEY='sk-proj-TESTKEY1234567890abcdef';let seen=[],mode='ok';
const mock=http.createServer((req,res)=>{let b='';req.on('data',d=>b+=d);req.on('end',()=>{
 const send=(s,o)=>{res.writeHead(s,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
 if(req.url!=='/v1/realtime/client_secrets')return send(404,{});
 const body=JSON.parse(b);seen.push({auth:req.headers.authorization,safety:req.headers['openai-safety-identifier'],body});
 if(mode==='401')return send(401,{error:{message:'Incorrect API key provided: '+TESTKEY}});
 if(mode==='429')return send(429,{error:{message:'quota'}});
 if(mode==='400-tr'&&body.session.audio.input.transcription)return send(400,{error:{message:'Unknown parameter: session.audio.input.transcription'}});
 if(mode==='400')return send(400,{error:{message:'bad request mentions '+TESTKEY}});
 send(200,{value:'ek_test_ephemeral_123456',expires_at:1999999999,session:{}})})});
function start(env){return new Promise(ok=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roamr-'));const s=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,OPENAI_API_KEY:'',PORT:'0',DATA_DIR:dir,...env}});
 s.stdout.on('data',d=>{const m=/localhost:(\d+)/.exec(d);if(m)ok({base:'http://localhost:'+m[1],kill:()=>s.kill()})});s.stderr.on('data',d=>{if(!/Experimental|trace-warnings|client_secrets failed/.test(d))process.stderr.write(d)})})}
const call=async(B,m,p,b,t)=>{const r=await fetch(B+'/api'+p,{method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});const txt=await r.text();return{s:r.status,t:txt,j:JSON.parse(txt)}};
mock.listen(0,async()=>{let S,N;try{
 N=await start({});
 let r=await call(N.base,'GET','/corider/status');a.equal(r.j.configured,false);
 let u=(await call(N.base,'POST','/auth/register',{email:'r@t.in',password:'password123'})).j;
 r=await call(N.base,'POST','/corider/session',{},u.token);a.equal(r.s,503);a.match(r.j.error,/OPENAI_API_KEY/);
 N.kill();
 S=await start({OPENAI_API_KEY:TESTKEY,OPENAI_BASE_URL:'http://127.0.0.1:'+mock.address().port+'/v1'});
 const B=S.base;u=(await call(B,'POST','/auth/register',{email:'r@t.in',password:'password123'})).j;
 a.equal((await call(B,'GET','/corider/status')).j.configured,true);
 a.equal((await call(B,'POST','/corider/session',{})).s,401,'must sign in');
 r=await call(B,'POST','/corider/session',{prefs:{lang:'hinglish',style:'story',len:'long',topics:['Interesting facts','Not a topic']}},u.token);
 a.equal(r.s,200);a.equal(r.j.value,'ek_test_ephemeral_123456');a.equal(r.j.model,'gpt-realtime-2.1');
 a.ok(!r.t.includes(TESTKEY),'permanent key never sent to the browser');
 const q=seen[0];a.equal(q.auth,'Bearer '+TESTKEY);a.match(q.safety,/^[0-9a-f]{64}$/);a.ok(!q.safety.includes(String(u.user.id))||q.safety.length===64);
 const s=q.body.session;a.equal(s.type,'realtime');a.equal(s.model,'gpt-realtime-2.1');a.deepEqual(s.output_modalities,['audio']);a.equal(s.audio.output.voice,'marin');a.equal(s.audio.input.turn_detection.type,'semantic_vad');a.ok(s.audio.input.transcription);
 a.match(s.instructions,/ROAMR AI Co-Rider/);a.match(s.instructions,/Hinglish/);a.match(s.instructions,/Interesting facts/);a.ok(!/Not a topic/.test(s.instructions),'topics are whitelisted');a.match(s.instructions,/112/);a.match(s.instructions,/Never invent/);
 a.deepEqual(s.tools.map(t=>t.name),['get_current_location','get_route_status','find_nearby','get_ride_stats','get_saved_trips','log_water','pause_talking','end_conversation']);
 a.ok(s.tools.find(t=>t.name==='find_nearby').parameters.properties.category.enum.includes('Petrol pumps'));
 a.ok(!JSON.stringify(q.body).includes(TESTKEY),'key not in the upstream body');
 // transcription rejected -> retried without it
 mode='400-tr';seen=[];r=await call(B,'POST','/corider/session',{},u.token);a.equal(r.s,200);a.equal(seen.length,2);a.ok(!seen[1].body.session.audio.input.transcription,'retry without transcription');
 // errors never leak the key
 mode='401';r=await call(B,'POST','/corider/session',{},u.token);a.equal(r.s,502);a.ok(!r.t.includes(TESTKEY));a.match(r.j.error,/OPENAI_API_KEY/);
 mode='429';r=await call(B,'POST','/corider/session',{},u.token);a.equal(r.s,429);
 mode='400';r=await call(B,'POST','/corider/session',{},u.token);a.equal(r.s,502);a.ok(!r.t.includes(TESTKEY),'redacted upstream message');a.match(r.j.error,/key hidden/);
 // instructions endpoint for live preference changes
 mode='ok';r=await call(B,'POST','/corider/instructions',{prefs:{lang:'hi',len:'short'}},u.token);a.match(r.j.instructions,/Hindi/);
 // per-user session cap
 S.kill();S=await start({OPENAI_API_KEY:TESTKEY,OPENAI_BASE_URL:'http://127.0.0.1:'+mock.address().port+'/v1',CORIDER_USER_HOURLY:'2'});
 u=(await call(S.base,'POST','/auth/register',{email:'q@t.in',password:'password123'})).j;
 a.equal((await call(S.base,'POST','/corider/session',{},u.token)).s,200);a.equal((await call(S.base,'POST','/corider/session',{},u.token)).s,200);a.equal((await call(S.base,'POST','/corider/session',{},u.token)).s,429,'per-user cap');
 console.log('CO-RIDER BACKEND TESTS PASSED')
}catch(e){console.error('FAIL',e.message,(e.stack||'').split('\n')[1]);process.exitCode=1}finally{S&&S.kill();N&&N.kill();mock.close()}});

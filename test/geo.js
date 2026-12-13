'use strict';
// Tests the map proxy and chat route against mock Nominatim / OSRM / Overpass / chat providers (no internet needed).
const http=require('node:http'),{spawn}=require('node:child_process'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const calls=[];let pm='ok',mm='ok',nm='ok';let chatBody=null,chatAuth=null;
const mock=http.createServer((req,res)=>{let b='';req.on('data',d=>b+=d);req.on('end',()=>{const u=new URL(req.url,'http://m');calls.push(u.pathname);
 const j=o=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
 if(u.pathname==='/bad'){res.writeHead(504);return res.end('timeout')}
 if(u.pathname==='/api/'){if(pm==='down'){res.writeHead(503);return res.end('x')}if(pm==='empty')return j({features:[]});return j({features:[{geometry:{coordinates:[87.31,22.33]},properties:{name:'Kharagpur',district:'Paschim Medinipur',state:'West Bengal',countrycode:'IN'}},{geometry:{coordinates:[0,0]},properties:{name:'Abroad',countrycode:'GB'}}]})}
 if(u.pathname==='/v1/search'){if(mm==='down'){res.writeHead(503);return res.end('x')}return j({results:[{name:'Tinytown',admin2:'Some District',admin1:'Odisha',latitude:20.5,longitude:85.1}]})}
 if(u.pathname==='/search'&&nm==='down'){res.writeHead(429);return res.end('x')}
 if(u.pathname==='/good'){const m2=/around:(\d+)/.exec(decodeURIComponent(b)),r=m2?+m2[1]:9999;return j({elements:r<5000?[]:[{type:'node',lat:22.5,lon:87.3,tags:{name:'Far Pump',brand:'IOCL',opening_hours:'24/7'}},{type:'node',lat:22.46,lon:87.32,tags:{name:'Near Pump'}}]})}
 if(u.pathname==='/search')return j([{display_name:'Kharagpur, Paschim Medinipur, West Bengal, India',lat:'22.33',lon:'87.31'}]);
 if(u.pathname==='/reverse')return j({address:{suburb:'Hijli',city:'Kharagpur',state:'West Bengal'}});
 if(u.pathname.startsWith('/route/v1/driving/'))return j({code:'Ok',routes:[{distance:12000,duration:900,geometry:{coordinates:[[87.3,22.4],[87.31,22.41],[87.32,22.42]]},legs:[{steps:[{distance:500,name:'Main Rd',maneuver:{type:'depart',modifier:'',location:[87.3,22.4]}},{distance:0,name:'',maneuver:{type:'arrive',location:[87.32,22.42]}}]}]}]});
 if(u.pathname==='/v1/chat/completions'){chatBody=JSON.parse(b);chatAuth=req.headers.authorization;return j({choices:[{message:{content:'Mock reply'}}]})}
 res.writeHead(404);res.end()})});
function start(env){return new Promise(ok=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roamr-'));const s=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:'0',DATA_DIR:dir,NOMINATIM_GAP_MS:'10',...env}});
 s.stdout.on('data',d=>{const m=/localhost:(\d+)/.exec(d);if(m)ok({base:'http://localhost:'+m[1],kill:()=>s.kill()})});s.stderr.on('data',d=>{if(!/Experimental|trace-warnings/.test(d))process.stderr.write(d)})})}
const get=async(B,p)=>{const r=await fetch(B+'/api'+p);return{s:r.status,j:await r.json()}};
const post=async(B,p,b)=>{const r=await fetch(B+'/api'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return{s:r.status,j:await r.json()}};
mock.listen(0,async()=>{const M='http://127.0.0.1:'+mock.address().port;let A,N;
 try{
  A=await start({PHOTON_URL:M,OPEN_METEO_GEO_URL:M,NOMINATIM_URL:M,OSRM_URL:M,OVERPASS_URLS:M+'/bad,'+M+'/good',CHAT_API_URL:M+'/v1',CHAT_API_KEY:'k',CHAT_MODEL:'m'});
  const B=A.base;
  let r=await get(B,'/geo/search?q=Kharagpur');a.equal(r.s,200);a.deepEqual(r.j[0].ll,[22.33,87.31]);
  await get(B,'/geo/search?q=kharagpur');a.equal(calls.filter(x=>x==='/api/').length,1,'second search served from cache');a.equal(r.j.length,1,'non-Indian result filtered');a.equal(r.j[0].n,'Kharagpur, Paschim Medinipur, West Bengal, India');
  a.equal((await get(B,'/geo/search?q=a')).s,400);
  pm='down';calls.length=0;r=await get(B,'/geo/search?q=Digha');a.equal(r.s,200);a.ok(calls.includes('/search'),'fell back to Nominatim');a.deepEqual(r.j[0].ll,[22.33,87.31]);
  pm='empty';nm='down';r=await get(B,'/geo/search?q=Tinytown');a.equal(r.j[0].n,'Tinytown, Some District, Odisha, India','fell back to Open-Meteo');
  pm='down';mm='down';nm='down';r=await get(B,'/geo/search?q=Nowhere');a.equal(r.s,502);
  pm='ok';mm='ok';nm='ok';calls.length=0;await get(B,'/geo/search?q=Suggest&mode=suggest');a.ok(!calls.includes('/search'),'suggest mode skips Nominatim');
  r=await get(B,'/geo/diagnose');a.equal(r.s,200);a.ok(r.j.some(x=>x.name==='Photon search'&&x.ok)&&r.j.some(x=>x.name==='Overpass mirror 1'&&!x.ok)&&r.j.some(x=>x.name==='Overpass mirror 2'&&x.ok),'diagnose reports each service');
  r=await get(B,'/geo/reverse?lat=22.45&lng=87.32');a.equal(r.j.place,'Hijli, Kharagpur, West Bengal');
  a.equal((await get(B,'/geo/route?pts=51,0;22,87')).s,400);
  r=await get(B,'/geo/route?pts=22.4,87.3;22.42,87.32');a.equal(r.s,200);a.equal(r.j[0].km,12);a.equal(r.j[0].steps.length,2);a.equal(r.j[0].steps[0].n,'Main Rd');a.deepEqual(r.j[0].steps[1].ll,[22.42,87.32]);
  r=await get(B,'/geo/nearby?cat=Petrol%20pumps&lat=22.45&lng=87.32');a.equal(r.s,200);a.equal(r.j.items[0].n,'Near Pump','sorted by distance');a.equal(r.j.items.length,2);a.equal(r.j.radiusKm,30,'widened radius until at least 3 results or the max radius');a.ok(r.j.items[0].d<2000);a.equal(r.j.items[1].info,'IOCL · Hours: 24/7');
  a.ok(calls.includes('/bad'),'first mirror tried, then fell back');
  const n=calls.length;await get(B,'/geo/nearby?cat=Petrol%20pumps&lat=22.45&lng=87.32');a.equal(calls.length,n,'nearby cached');
  a.equal((await get(B,'/geo/nearby?cat=Nope&lat=22.45&lng=87.32')).s,400);
  a.equal((await get(B,'/geo/nearby?cat=Cafes&lat=99&lng=87')).s,400);
  // chat with provider
  r=await post(B,'/chat',{messages:[{role:'assistant',content:'hi'},{role:'user',content:'Tell me about Konkan'}],context:{speed:62,place:'Hijli, Kharagpur',rideMin:95,navigating:true,hour:14}});
  a.equal(r.j.reply,'Mock reply');a.equal(r.j.source,'ai');a.equal(chatAuth,'Bearer k');a.equal(chatBody.model,'m');a.equal(chatBody.messages[0].role,'system');a.match(chatBody.messages[0].content,/speed 62 km\/h.*Hijli.*95 minutes/);a.equal(chatBody.messages[1].role,'user','leading assistant message dropped');
  a.equal((await post(B,'/chat',{messages:[]})).s,400);
  A.kill();
  // chat without provider falls back to the offline companion (client side)
  N=await start({});
  r=await post(N.base,'/chat',{messages:[{role:'user',content:'hello'}]});a.equal(r.j.source,'none');a.equal(r.j.reply,null);
  for(let i=0;i<19;i++)await post(N.base,'/chat',{messages:[{role:'user',content:'x'}]});
  a.equal((await post(N.base,'/chat',{messages:[{role:'user',content:'x'}]})).s,429,'chat rate limit');
  r=await get(N.base,'/config');a.equal(r.j.googleKey,null);const GK='AIza'+'y'.repeat(35),Gs=await start({GOOGLE_MAPS_API_KEY:GK});r=await get(Gs.base,'/config');a.equal(r.j.googleKey,GK);Gs.kill();
  const h=await fetch(N.base+'/');a.match(h.headers.get('content-security-policy'),/connect-src 'self' https:\/\/api\.openai\.com/);a.match(h.headers.get('content-security-policy'),/script-src[^;]*maps\.googleapis\.com/);
  console.log('GEO + CHAT TESTS PASSED')
 }catch(e){console.error('FAIL',e.message,(e.stack||'').split('\n')[1]);process.exitCode=1}finally{A&&A.kill();N&&N.kill();mock.close()}});

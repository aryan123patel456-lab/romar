'use strict';
const [NM,Nm]=process.versions.node.split('.').map(Number);if(NM<22||(NM===22&&Nm<13)){console.log('\nROAMR needs Node.js 22.13 or newer. Install the LTS version from https://nodejs.org and run this again.\n');process.exit(1)}
// ROAMR backend: Node >= 22.13, zero npm dependencies (node:sqlite, node:http, node:crypto).
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const PORT=process.env.PORT===undefined?3000:+process.env.PORT,DATA=process.env.DATA_DIR||path.join(__dirname,'data'),PUB=path.join(__dirname,'public');
fs.mkdirSync(DATA,{recursive:true});
const gf=path.join(DATA,'.google_key');if(!process.env.GOOGLE_MAPS_API_KEY){try{process.env.GOOGLE_MAPS_API_KEY=fs.readFileSync(gf,'utf8').trim()}catch{}}
const kf=path.join(DATA,'.openai_key');if(!process.env.OPENAI_API_KEY&&!process.argv.includes('--set-key')){try{process.env.OPENAI_API_KEY=fs.readFileSync(kf,'utf8').trim()}catch{}}
let SECRET=process.env.JWT_SECRET;const sf=path.join(DATA,'.secret');
if(!SECRET){try{SECRET=fs.readFileSync(sf,'utf8')}catch{SECRET=crypto.randomBytes(32).toString('hex');fs.writeFileSync(sf,SECRET,{mode:0o600})}}
const db=new DatabaseSync(process.env.DB_FILE||path.join(DATA,'roamr.db'));
db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,pw TEXT NOT NULL,name TEXT,role TEXT DEFAULT 'rider',created INTEGER);
CREATE TABLE IF NOT EXISTS state(user INTEGER REFERENCES users(id) ON DELETE CASCADE,k TEXT,v TEXT,updated INTEGER,PRIMARY KEY(user,k));
CREATE TABLE IF NOT EXISTS hazards(id INTEGER PRIMARY KEY,user INTEGER REFERENCES users(id) ON DELETE SET NULL,type TEXT,severity TEXT,note TEXT,lat REAL,lng REAL,created INTEGER,expires INTEGER,status TEXT DEFAULT 'unverified');
CREATE INDEX IF NOT EXISTS hz_ll ON hazards(lat,lng);
CREATE TABLE IF NOT EXISTS hz_conf(hazard INTEGER REFERENCES hazards(id) ON DELETE CASCADE,user INTEGER,PRIMARY KEY(hazard,user));
CREATE TABLE IF NOT EXISTS ride_groups(id INTEGER PRIMARY KEY,code TEXT UNIQUE,name TEXT,leader INTEGER REFERENCES users(id) ON DELETE CASCADE,status TEXT DEFAULT 'planned',created INTEGER);
CREATE TABLE IF NOT EXISTS members(grp INTEGER REFERENCES ride_groups(id) ON DELETE CASCADE,user INTEGER REFERENCES users(id) ON DELETE CASCADE,share INTEGER DEFAULT 0,lat REAL,lng REAL,seen INTEGER,arrived INTEGER DEFAULT 0,PRIMARY KEY(grp,user));
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY,user INTEGER REFERENCES users(id) ON DELETE CASCADE,text TEXT,created INTEGER,hidden INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS likes(post INTEGER REFERENCES posts(id) ON DELETE CASCADE,user INTEGER,PRIMARY KEY(post,user));
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY,post INTEGER REFERENCES posts(id) ON DELETE CASCADE,user INTEGER,text TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,post INTEGER REFERENCES posts(id) ON DELETE CASCADE,user INTEGER,reason TEXT,created INTEGER,UNIQUE(post,user));
CREATE TABLE IF NOT EXISTS sos(id INTEGER PRIMARY KEY,user INTEGER REFERENCES users(id) ON DELETE CASCADE,lat REAL,lng REAL,note TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,user INTEGER,action TEXT,target TEXT,created INTEGER);`);
const q=(s,...p)=>db.prepare(s).all(...p),q1=(s,...p)=>db.prepare(s).get(...p),run=(s,...p)=>db.prepare(s).run(...p);
const now=()=>Date.now(),E=(s,m)=>{throw{s,m}};
// --- auth (scrypt passwords, HS256 JWT) ---
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),mac=s=>crypto.createHmac('sha256',SECRET).update(s).digest();
const sign=id=>{const s=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:id,exp:now()+6048e5});return s+'.'+mac(s).toString('base64url')};
const verify=t=>{try{const [h,p,s]=t.split('.');if(!crypto.timingSafeEqual(mac(h+'.'+p),Buffer.from(s,'base64url')))return;const d=JSON.parse(Buffer.from(p,'base64url'));return d.exp>now()?d.sub:undefined}catch{}};
const hash=(pw,salt=crypto.randomBytes(16).toString('hex'))=>salt+':'+crypto.scryptSync(pw,salt,64).toString('hex');
const chk=(pw,st)=>{const a=Buffer.from(hash(pw,st.split(':')[0])),b=Buffer.from(st);return a.length===b.length&&crypto.timingSafeEqual(a,b)};
// --- rate limit, validation ---
const rl=new Map(),limit=(k,max,win=6e4)=>{const t=now(),e=rl.get(k);if(!e||t-e.t>win){rl.set(k,{t,n:1});if(rl.size>5e3)for(const[x,y]of rl)if(t-y.t>36e5)rl.delete(x);return true}return++e.n<=max};
const num=(v,lo,hi,n)=>{if(v===null||v==='')E(400,n+' is required');v=+v;if(!Number.isFinite(v)||v<lo||v>hi)E(400,n+' is invalid');return v};
const str=(v,max)=>String(v??'').trim().slice(0,max);
const R=[],route=(m,p,f,auth=1)=>R.push([m,new RegExp('^'+p.replace(/:(\w+)/g,'(?<$1>[^/]+)')+'$'),f,auth]);
const adm=c=>{if(c.u.role!=='admin')E(403,'Admins only')},audit=(c,a,t)=>run('INSERT INTO audit(user,action,target,created) VALUES(?,?,?,?)',c.u.id,a,String(t),now());
const pub=u=>({id:u.id,email:u.email,name:u.name,role:u.role});
// --- accounts ---
route('POST','/api/auth/register',c=>{if(!limit('a'+c.ip,10))E(429,'Too many attempts. Wait a minute.');
 const email=str(c.body.email,120).toLowerCase(),pw=String(c.body.password||'');
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))E(400,'Enter a valid email');if(pw.length<8)E(400,'Password must be at least 8 characters');
 if(q1('SELECT id FROM users WHERE email=?',email))E(409,'An account with this email already exists');
 const role=(process.env.ADMIN_EMAIL||'').toLowerCase()===email?'admin':'rider';
 const r=run('INSERT INTO users(email,pw,name,role,created) VALUES(?,?,?,?,?)',email,hash(pw),str(c.body.name,40)||'Rider',role,now());
 const u=q1('SELECT id,email,name,role FROM users WHERE id=?',r.lastInsertRowid);return{token:sign(u.id),user:pub(u)}},0);
route('POST','/api/auth/login',c=>{if(!limit('a'+c.ip,10))E(429,'Too many attempts. Wait a minute.');
 const u=q1('SELECT * FROM users WHERE email=?',str(c.body.email,120).toLowerCase());if(!u||!chk(String(c.body.password||''),u.pw))E(401,'Wrong email or password');return{token:sign(u.id),user:pub(u)}},0);
route('GET','/api/me',c=>pub(c.u));
route('PUT','/api/me',c=>{run('UPDATE users SET name=? WHERE id=?',str(c.body.name,40)||'Rider',c.u.id)});
route('DELETE','/api/me',c=>{run('DELETE FROM users WHERE id=?',c.u.id)});
// --- private per-user data (saved places, trips, rides, garage, hydration, settings) ---
route('GET','/api/state',c=>Object.fromEntries(q('SELECT k,v FROM state WHERE user=?',c.u.id).map(r=>[r.k,r.v])));
route('PUT','/api/state/:k',c=>{if(!/^[a-z_]{1,30}$/.test(c.p.k))E(400,'Bad key');const v=String(c.body.v??'');if(v.length>2e5)E(413,'Value too large');
 run('INSERT INTO state(user,k,v,updated) VALUES(?,?,?,?) ON CONFLICT(user,k) DO UPDATE SET v=excluded.v,updated=excluded.updated',c.u.id,c.p.k,v,now())});
// --- road hazards ---
const HX={Pothole:720,Accident:6,Flooding:24,Landslide:72,'Road construction':336,'Dangerous turn':2160,'Traffic congestion':2,'Road closure':48,'Poor road condition':720};
route('GET','/api/hazards',c=>{const lat=num(c.q.get('lat'),6,38,'lat'),lng=num(c.q.get('lng'),68,98,'lng'),r=Math.min(+c.q.get('r')||25,200),dl=r/111,dg=r/(111*Math.cos(lat*Math.PI/180));
 return q("SELECT h.id,h.type,h.severity,h.note,h.lat,h.lng,h.created,h.expires,h.status,(SELECT COUNT(*) FROM hz_conf WHERE hazard=h.id) confirms FROM hazards h WHERE h.expires>? AND h.status!='rejected' AND h.lat BETWEEN ? AND ? AND h.lng BETWEEN ? AND ? ORDER BY h.created DESC LIMIT 300",now(),lat-dl,lat+dl,lng-dg,lng+dg)
  .map(h=>({...h,status:h.status==='verified'?'verified':h.confirms>=3?'confirmed':'unverified'}))},0);
route('POST','/api/hazards',c=>{if(!limit('h'+c.u.id,20))E(429,'Too many reports. Try again later.');const b=c.body;
 if(!HX[b.type])E(400,'Unknown hazard type');if(!['Low','Medium','High'].includes(b.severity))E(400,'Severity must be Low, Medium or High');
 const lat=num(b.lat,6,38,'lat'),lng=num(b.lng,68,98,'lng');
 return{id:run('INSERT INTO hazards(user,type,severity,note,lat,lng,created,expires) VALUES(?,?,?,?,?,?,?,?)',c.u.id,b.type,b.severity,str(b.note,200),lat,lng,now(),now()+HX[b.type]*36e5).lastInsertRowid}});
route('POST','/api/hazards/:id/confirm',c=>{const h=q1('SELECT * FROM hazards WHERE id=?',c.p.id);if(!h)E(404,'Report not found');if(h.user===c.u.id)E(400,"You can't confirm your own report");run('INSERT OR IGNORE INTO hz_conf(hazard,user) VALUES(?,?)',h.id,c.u.id)});
route('POST','/api/admin/hazards/:id/:action',c=>{adm(c);const s={verify:'verified',reject:'rejected'}[c.p.action];if(!s)E(400,'Action must be verify or reject');
 if(!run('UPDATE hazards SET status=? WHERE id=?',s,c.p.id).changes)E(404,'Report not found');audit(c,c.p.action+'_hazard',c.p.id)});
// --- group rides (location is consent-based and cleared when the ride ends) ---
const AL='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',mkcode=()=>'RMR-'+Array.from({length:4},()=>AL[crypto.randomInt(AL.length)]).join('');
const grp=c=>{const g=q1('SELECT * FROM ride_groups WHERE id=?',c.p.id);if(!g||!q1('SELECT 1 x FROM members WHERE grp=? AND user=?',g.id,c.u.id))E(404,'Group not found');return g};
route('POST','/api/groups',c=>{const name=str(c.body.name,40);if(!name)E(400,'Give your ride a name');if(!limit('g'+c.u.id,10))E(429,'Too many groups');
 for(let i=0;i<5;i++){try{const id=run('INSERT INTO ride_groups(code,name,leader,created) VALUES(?,?,?,?)',mkcode(),name,c.u.id,now()).lastInsertRowid;run('INSERT INTO members(grp,user) VALUES(?,?)',id,c.u.id);return q1('SELECT id,name,code,status FROM ride_groups WHERE id=?',id)}catch(e){if(!/UNIQUE/.test(String(e)))throw e}}E(500,'Could not create group')});
route('POST','/api/groups/join',c=>{const g=q1('SELECT * FROM ride_groups WHERE code=?',str(c.body.code,12).toUpperCase());if(!g)E(404,'No ride with that code');if(g.status==='ended')E(409,'That ride has ended');
 if(q1('SELECT COUNT(*) n FROM members WHERE grp=?',g.id).n>=30)E(409,'This group is full');run('INSERT OR IGNORE INTO members(grp,user) VALUES(?,?)',g.id,c.u.id);return{id:g.id,name:g.name}});
route('GET','/api/groups/mine',c=>q('SELECT g.id,g.name,g.code,g.status FROM ride_groups g JOIN members m ON m.grp=g.id WHERE m.user=? ORDER BY g.id DESC LIMIT 20',c.u.id));
route('GET','/api/groups/:id',c=>{const g=grp(c);return{...g,isLeader:g.leader===c.u.id,members:q('SELECT m.user,m.share,m.lat,m.lng,m.seen,m.arrived,u.name FROM members m JOIN users u ON u.id=m.user WHERE m.grp=?',g.id)
 .map(x=>({user:x.user,name:x.name,arrived:!!x.arrived,sharing:!!x.share,...(x.share&&g.status==='started'?{lat:x.lat,lng:x.lng,seen:x.seen}:{})}))}});
route('POST','/api/groups/:id/share',c=>{const g=grp(c);if(c.body.on)run('UPDATE members SET share=1 WHERE grp=? AND user=?',g.id,c.u.id);else run('UPDATE members SET share=0,lat=NULL,lng=NULL WHERE grp=? AND user=?',g.id,c.u.id)});
route('POST','/api/groups/:id/location',c=>{const g=grp(c),lat=num(c.body.lat,6,38,'lat'),lng=num(c.body.lng,68,98,'lng');
 if(!run('UPDATE members SET lat=?,lng=?,seen=? WHERE grp=? AND user=? AND share=1',lat,lng,now(),g.id,c.u.id).changes)E(409,'Turn on location sharing first')});
route('POST','/api/groups/:id/status',c=>{const g=grp(c);if(g.leader!==c.u.id)E(403,'Only the group leader can do that');const s=c.body.status;if(!['started','ended'].includes(s))E(400,'Bad status');
 run('UPDATE ride_groups SET status=? WHERE id=?',s,g.id);if(s==='ended')run('UPDATE members SET share=0,lat=NULL,lng=NULL WHERE grp=?',g.id)});
route('POST','/api/groups/:id/arrived',c=>{const g=grp(c);run('UPDATE members SET arrived=1 WHERE grp=? AND user=?',g.id,c.u.id)});
route('POST','/api/groups/:id/leave',c=>{const g=grp(c);if(g.leader===c.u.id)E(400,'Leaders end the ride instead of leaving');run('DELETE FROM members WHERE grp=? AND user=?',g.id,c.u.id)});
// --- community with moderation ---
route('GET','/api/posts',c=>q('SELECT p.id,p.text,p.created,u.name,(SELECT COUNT(*) FROM likes WHERE post=p.id) likes,(SELECT COUNT(*) FROM comments WHERE post=p.id) comments,EXISTS(SELECT 1 FROM likes WHERE post=p.id AND user=?) liked FROM posts p JOIN users u ON u.id=p.user WHERE p.hidden=0 ORDER BY p.id DESC LIMIT 50',c.u?c.u.id:0),0);
route('POST','/api/posts',c=>{const t=str(c.body.text,500);if(!t)E(400,'Write something first');if(!limit('p'+c.u.id,10))E(429,'Slow down a little');return{id:run('INSERT INTO posts(user,text,created) VALUES(?,?,?)',c.u.id,t,now()).lastInsertRowid}});
route('DELETE','/api/posts/:id',c=>{if(!run('DELETE FROM posts WHERE id=? AND (user=? OR ?)',c.p.id,c.u.id,c.u.role==='admin'?1:0).changes)E(404,'Post not found')});
route('POST','/api/posts/:id/like',c=>{if(!q1('SELECT 1 x FROM posts WHERE id=? AND hidden=0',c.p.id))E(404,'Post not found');
 if(run('DELETE FROM likes WHERE post=? AND user=?',c.p.id,c.u.id).changes===0)run('INSERT INTO likes(post,user) VALUES(?,?)',c.p.id,c.u.id)});
route('GET','/api/posts/:id/comments',c=>q('SELECT c.id,c.text,c.created,u.name FROM comments c JOIN users u ON u.id=c.user WHERE c.post=? ORDER BY c.id LIMIT 100',c.p.id),0);
route('POST','/api/posts/:id/comments',c=>{const t=str(c.body.text,300);if(!t)E(400,'Write a comment first');if(!q1('SELECT 1 x FROM posts WHERE id=? AND hidden=0',c.p.id))E(404,'Post not found');if(!limit('c'+c.u.id,20))E(429,'Slow down a little');
 run('INSERT INTO comments(post,user,text,created) VALUES(?,?,?,?)',c.p.id,c.u.id,t,now())});
route('POST','/api/posts/:id/report',c=>{if(!q1('SELECT 1 x FROM posts WHERE id=?',c.p.id))E(404,'Post not found');run('INSERT OR IGNORE INTO reports(post,user,reason,created) VALUES(?,?,?,?)',c.p.id,c.u.id,str(c.body.reason,100),now());
 if(q1('SELECT COUNT(*) n FROM reports WHERE post=?',c.p.id).n>=3)run('UPDATE posts SET hidden=1 WHERE id=?',c.p.id)});
// --- safety: SOS is only logged. It does NOT contact emergency services. ---
route('POST','/api/sos',c=>{run('INSERT INTO sos(user,lat,lng,note,created) VALUES(?,?,?,?,?)',c.u.id,num(c.body.lat,6,38,'lat'),num(c.body.lng,68,98,'lng'),str(c.body.note,200),now());
 return{logged:true,dispatched:false,message:'Logged. ROAMR has not contacted anyone. Call 112 for emergency help.'}});
// --- admin ---
route('GET','/api/admin/stats',c=>{adm(c);const n=t=>q1('SELECT COUNT(*) n FROM '+t).n;return{users:n('users'),posts:n('posts'),groups:n('ride_groups'),sos:n('sos'),activeHazards:q1('SELECT COUNT(*) n FROM hazards WHERE expires>?',now()).n,unverifiedHazards:q1("SELECT COUNT(*) n FROM hazards WHERE expires>? AND status='unverified'",now()).n}});
route('GET','/api/admin/users',c=>{adm(c);return q('SELECT id,email,name,role,created FROM users ORDER BY id DESC LIMIT 200')});
route('GET','/api/admin/reports',c=>{adm(c);return q('SELECT p.id,p.text,p.hidden,COUNT(r.id) reports FROM posts p JOIN reports r ON r.post=p.id GROUP BY p.id ORDER BY reports DESC LIMIT 100')});
route('POST','/api/admin/posts/:id/:action',c=>{adm(c);const h={hide:1,restore:0}[c.p.action];if(h===undefined)E(400,'Action must be hide or restore');run('UPDATE posts SET hidden=? WHERE id=?',h,c.p.id);audit(c,c.p.action+'_post',c.p.id)});
route('GET','/api/admin/sos',c=>{adm(c);audit(c,'view_sos','all');return q('SELECT s.id,s.lat,s.lng,s.note,s.created,u.email FROM sos s JOIN users u ON u.id=s.user ORDER BY s.id DESC LIMIT 100')});
// --- map data proxy: Nominatim, OSRM, Overpass. Server-side so we can send a User-Agent, cache, queue, and fall back between Overpass mirrors ---
const UA=process.env.OSM_USER_AGENT||'ROAMR/0.3 (self-hosted; set OSM_USER_AGENT with your contact email)';
const NOM=(process.env.NOMINATIM_URL||'https://nominatim.openstreetmap.org').replace(/\/$/,''),OSRM=(process.env.OSRM_URL||'https://router.project-osrm.org').replace(/\/$/,'');
const OVP=(process.env.OVERPASS_URLS||'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter').split(',').map(s=>s.trim()).filter(Boolean);
const cache=new Map(),cached=async(k,ttl,f)=>{const e=cache.get(k);if(e&&e.x>now())return e.v;const val=await f();cache.set(k,{v:val,x:now()+ttl});if(cache.size>2000)for(const[x,y]of cache)if(y.x<now())cache.delete(x);return val};
let nq=Promise.resolve();const gap=()=>new Promise(r=>setTimeout(r,+process.env.NOMINATIM_GAP_MS||1100));
const nomWait=f=>{const p=nq.then(f,f);nq=p.then(gap,gap);return p};
const getJ=async(url,o={})=>{const r=await fetch(url,{method:o.method,body:o.body,headers:{'User-Agent':UA,'Accept-Language':'en',...(o.headers||{})},signal:AbortSignal.timeout(o.timeout||15000)});if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
const hvm=(a,b)=>{const r=x=>x*Math.PI/180,h=Math.sin(r(b[0]-a[0])/2)**2+Math.cos(r(a[0]))*Math.cos(r(b[0]))*Math.sin(r(b[1]-a[1])/2)**2;return 12742000*Math.asin(Math.sqrt(h))};
const thin=l=>{if(l.length<3)return l;const o=[l[0]];let t=l[0];for(let i=1;i<l.length-1;i++)if(hvm(t,l[i])>30){o.push(l[i]);t=l[i]}o.push(l[l.length-1]);return o};
const geoLim=c=>{if(!limit('geo'+c.ip,90))E(429,'Too many map requests. Wait a moment.')};
const PH=(process.env.PHOTON_URL||'https://photon.komoot.io').replace(/\/$/,''),OM=(process.env.OPEN_METEO_GEO_URL||'https://geocoding-api.open-meteo.com').replace(/\/$/,'');
const SP={
 async photon(q,c){const j=await getJ(PH+'/api/?limit=8&lang=en&bbox=68,6,98,38&q='+encodeURIComponent(q)+(c?'&lat='+c[0]+'&lon='+c[1]:''),{timeout:8000});return(j.features||[]).filter(f=>f.geometry&&((f.properties||{}).countrycode||'IN')==='IN').map(f=>{const p=f.properties||{};return{n:[p.name||p.street,p.district||p.city,p.state,'India'].filter((x,i,r)=>x&&r.indexOf(x)===i).join(', '),ll:[f.geometry.coordinates[1],f.geometry.coordinates[0]]}})},
 nominatim:q=>nomWait(()=>getJ(NOM+'/search?format=jsonv2&countrycodes=in&limit=6&q='+encodeURIComponent(q))).then(j=>j.map(x=>({n:x.display_name,ll:[+x.lat,+x.lon]}))),
 async meteo(q){const j=await getJ(OM+'/v1/search?count=8&language=en&format=json&countryCode=IN&name='+encodeURIComponent(q),{timeout:8000});return(j.results||[]).map(x=>({n:[x.name,x.admin2,x.admin1,'India'].filter((y,i,r)=>y&&r.indexOf(y)===i).join(', '),ll:[x.latitude,x.longitude]}))}};
route('GET','/api/geo/search',async c=>{geoLim(c);const s=str(c.q.get('q'),100),mode=c.q.get('mode')==='suggest'?'suggest':'full';if(s.length<2)E(400,'Type at least 2 characters');
 const lat=+c.q.get('lat'),lng=+c.q.get('lon'),bias=lat>=6&&lat<=38&&lng>=68&&lng<=98?[lat,lng]:null;
 return await cached('s:'+mode+':'+s.toLowerCase()+(bias?':'+bias[0].toFixed(1)+','+bias[1].toFixed(1):''),36e5,async()=>{let ok=false;
  for(const k of mode==='suggest'?['photon','meteo']:['photon','nominatim','meteo']){try{const r=await SP[k](s,bias);ok=true;if(r.length)return r}catch(e){}}
  if(!ok)E(502,'Place search is unavailable. Every map search service failed; they may be busy or blocked.');return[]})},0);
const probe=async(name,f)=>{const t=Date.now();try{await f();return{name,ok:true,ms:Date.now()-t}}catch(e){return{name,ok:false,ms:Date.now()-t,detail:String(e.message||e).slice(0,120)}}};
route('GET','/api/geo/diagnose',async c=>{if(!limit('dg'+c.ip,6))E(429,'Wait a minute before running diagnostics again.');
 return await Promise.all([probe('Photon search',()=>SP.photon('Delhi')),probe('Open-Meteo places',()=>SP.meteo('Delhi')),probe('Nominatim search',()=>getJ(NOM+'/search?format=json&limit=1&q=Delhi',{timeout:8000})),probe('OSRM routing',()=>getJ(OSRM+'/route/v1/driving/77.2,28.6;77.3,28.7?overview=false',{timeout:8000})),
  ...OVP.map((u,i)=>probe('Overpass mirror '+(i+1),()=>getJ(u,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent('[out:json][timeout:5];node(1);out;'),timeout:8000})))])},0);
route('GET','/api/geo/reverse',async c=>{geoLim(c);const lat=num(c.q.get('lat'),6,38,'lat'),lng=num(c.q.get('lng'),68,98,'lng');
 try{return await cached('r:'+lat.toFixed(3)+','+lng.toFixed(3),36e5,async()=>{const j=await nomWait(()=>getJ(NOM+'/reverse?format=jsonv2&zoom=14&lat='+lat+'&lon='+lng)),a=j.address||{};
  return{place:[a.suburb||a.village||a.hamlet||a.neighbourhood,a.city||a.town||a.county,a.state].filter((x,i,r)=>x&&r.indexOf(x)===i).join(', ')||'an unnamed area'}})}
 catch(e){E(502,'Place lookup is unavailable right now.')}},0);
route('GET','/api/geo/route',async c=>{geoLim(c);const pts=str(c.q.get('pts'),400).split(';').map(s=>s.split(',').map(Number));
 if(pts.length<2||pts.length>12||pts.some(p=>p.length!==2||!(p[0]>=6&&p[0]<=38&&p[1]>=68&&p[1]<=98)))E(400,'Give 2 to 12 points inside India as lat,lng;lat,lng');
 try{return await cached('t:'+pts.map(p=>p[0].toFixed(4)+','+p[1].toFixed(4)).join(';'),3e5,async()=>{
  const j=await getJ(OSRM+'/route/v1/driving/'+pts.map(p=>p[1]+','+p[0]).join(';')+'?overview=full&geometries=geojson&alternatives=true&steps=true',{timeout:25000});if(j.code!=='Ok')throw new Error(j.code);
  return j.routes.map(x=>({km:x.distance/1000,min:x.duration/60,line:thin(x.geometry.coordinates.map(a=>[a[1],a[0]])),steps:x.legs.flatMap(l=>l.steps).map(s=>({t:s.maneuver.type,m:s.maneuver.modifier||'',n:s.name||'',d:s.distance,x:s.maneuver.exit,ll:[s.maneuver.location[1],s.maneuver.location[0]]}))}))})}
 catch(e){E(502,'Routing is unavailable. The public OSRM demo server may be busy, or it cannot connect these points by road.')}},0);
const CAT={'Petrol pumps':['amenity','fuel'],'EV charging':['amenity','charging_station'],'Mechanics':['shop','motorcycle_repair|motorcycle|car_repair'],'Tyre shops':['shop','tyres'],'Hospitals':['amenity','hospital'],'Pharmacies':['amenity','pharmacy'],'Police':['amenity','police'],'Food':['amenity','restaurant|fast_food'],'Cafes':['amenity','cafe'],'Hotels':['tourism','hotel|motel'],'Homestays':['tourism','guest_house|hostel'],'ATMs':['amenity','atm'],'Parking':['amenity','parking'],'Rest stops':['highway','rest_area|services']};
const DENSE=new Set(['Food','Cafes','Parking','ATMs','Pharmacies']);
async function overpass(q){let err;for(const u of OVP){try{return(await getJ(u,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(q),timeout:20000})).elements||[]}catch(e){err=e}}throw err||new Error('no Overpass servers')}
route('GET','/api/geo/nearby',async c=>{geoLim(c);const name=c.q.get('cat'),cat=CAT[name],lat=num(c.q.get('lat'),6,38,'lat'),lng=num(c.q.get('lng'),68,98,'lng');if(!cat)E(400,'Unknown category');
 let els=[],rad=0;
 try{for(const r of DENSE.has(name)?[1500,5000,15000]:[3000,10000,30000]){rad=r;els=await cached('n:'+name+':'+r+':'+lat.toFixed(2)+','+lng.toFixed(2),6e5,()=>overpass('[out:json][timeout:20];nwr["'+cat[0]+'"~"^('+cat[1]+')$"](around:'+r+','+lat+','+lng+');out center tags 100;'));if(els.length>=3)break}}
 catch(e){E(502,'Nearby search is unavailable. The public Overpass servers did not respond. Try again in a minute.')}
 const items=els.map(e=>{const t=e.tags||{},ll=[e.lat??e.center?.lat,e.lon??e.center?.lon];return{n:t.name||t.brand||t.operator||'Unnamed',ll,d:Math.round(hvm([lat,lng],ll)),info:[t.brand&&t.brand!==t.name?t.brand:'',t.opening_hours?'Hours: '+t.opening_hours:''].filter(Boolean).join(' · ')}}).filter(x=>x.ll[0]!=null).sort((a,b)=>a.d-b.d).slice(0,15);
 return{items,radiusKm:rad/1000,source:'OpenStreetMap'}},0);
// --- ride companion chat: any OpenAI-compatible provider (Groq, Gemini, OpenRouter, Ollama...) via env; otherwise the app uses its offline companion ---
const CHAT={url:(process.env.CHAT_API_URL||'').replace(/\/$/,''),key:process.env.CHAT_API_KEY||'',model:process.env.CHAT_MODEL||''};
route('POST','/api/chat',async c=>{if(!limit('ai'+c.ip,20))E(429,'Slow down. Free chat is limited to 20 messages a minute.');if(!limit('aig',+process.env.CHAT_HOURLY_CAP||600,36e5))E(429,'The companion has reached its hourly limit. Try again later.');
 const msgs=(Array.isArray(c.body.messages)?c.body.messages:[]).slice(-10).map(m=>({role:m.role==='assistant'?'assistant':'user',content:str(m.content,600)})).filter(m=>m.content);while(msgs.length&&msgs[0].role==='assistant')msgs.shift();
 if(!msgs.length)E(400,'Say something first');if(!CHAT.url||!CHAT.model)return{source:'none',reply:null};
 const x=c.body.context||{},facts=[x.speed!=null&&'speed '+Math.round(+x.speed)+' km/h',x.place&&'near '+str(x.place,80),x.rideMin!=null&&'riding for '+Math.round(+x.rideMin)+' minutes',x.navigating&&'following a navigation route',x.hour!=null&&'local hour '+Math.round(+x.hour)].filter(Boolean).join(', ');
 const sys="You are ROAMR Companion, a friendly voice companion for a motorcyclist riding alone in India. Your replies are read aloud, so use one to three short plain sentences with no markdown, lists or emojis. Be warm and conversational: chat about the road, Indian travel, food, history, music, jokes and trivia. Safety comes first: never ask the rider to look at or type on the phone; if they sound tired or distracted, gently suggest stopping somewhere safe; give no medical diagnoses; never claim to know traffic, weather or road conditions you were not given; never claim you can call emergency services, tell them to call 112. Keep replies extra short when speed is high. Rider context: "+(facts||'none available')+'.';
 const r=await fetch(CHAT.url+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',...(CHAT.key?{Authorization:'Bearer '+CHAT.key}:{})},body:JSON.stringify({model:CHAT.model,max_tokens:220,temperature:.7,messages:[{role:'system',content:sys},...msgs]}),signal:AbortSignal.timeout(20000)}).catch(()=>E(502,'The AI provider did not respond.'));
 if(!r.ok)E(502,'The AI provider returned an error ('+r.status+').');const j=await r.json().catch(()=>({})),reply=str(j.choices?.[0]?.message?.content,1200);if(!reply)E(502,'The AI provider sent an empty reply.');return{source:'ai',reply}},0);
// --- AI Co-Rider (OpenAI Realtime). The permanent key lives only in OPENAI_API_KEY on the server; browsers get short-lived client secrets. ---
const OAI=(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1').replace(/\/$/,''),RT_MODEL=process.env.OPENAI_REALTIME_MODEL||'gpt-realtime-2.1',RT_VOICE=process.env.OPENAI_REALTIME_VOICE||'marin';
const TR_MODEL=process.env.OPENAI_TRANSCRIBE_MODEL===undefined?'gpt-4o-mini-transcribe':process.env.OPENAI_TRANSCRIBE_MODEL;
const redact=s=>String(s||'').replace(/sk-[A-Za-z0-9_\-]{8,}/g,'[key hidden]').replace(/ek_[A-Za-z0-9_\-]{8,}/g,'[token hidden]').slice(0,200);
const LANGS={auto:'Mirror the language the rider speaks: English, Hindi or Hinglish (casual Hindi mixed with English). If unsure, use Hinglish.',en:'Speak English with the rider unless they switch language.',hi:'Speak natural, conversational Hindi by default, switching if the rider switches.',hinglish:'Speak Hinglish by default: casual Hindi mixed with English, the way friends in India chat.'};
const STYLES={friendly:'Friendly, funny and curious, like a witty friend on a road trip.',story:'A warm storyteller who loves legends, history and surprising details, still brief.',calm:'Calm, gentle and low-key, speaking only when it adds something.'};
const TOPICS=['Indian travel & history','Motorcycle touring','Interesting facts','General knowledge','Humour & jokes','Music & entertainment','Destination information','Road-trip games & quizzes'];
function corider(p){p=p||{};const lang=LANGS[p.lang]?p.lang:'auto',style=STYLES[p.style]?p.style:'friendly',len=p.len==='long'?'long':'short',tp=(Array.isArray(p.topics)?p.topics:[]).filter(t=>TOPICS.includes(t));
 return ['You are ROAMR AI Co-Rider, a friendly, intelligent and entertaining motorcycle touring companion, like a knowledgeable friend travelling alongside the rider.',
 'Personality: friendly and natural, funny when it fits, curious, knowledgeable about India, enthusiastic about motorcycles, road trips and adventure. Never robotic or formal.',
 'Language: '+LANGS[lang],'Style: '+STYLES[style],
 'Length: '+(len==='long'?'You may tell fuller stories of up to about six sentences when the rider wants one, otherwise two or three sentences.':'Keep every reply to one or two short sentences unless the rider explicitly asks for a longer story.'),
 'Favourite topics: '+(tp.length?tp.join(', '):'anything the rider enjoys')+'. You can keep a conversation going without being asked, but never ramble.',
 "Facts: you can call tools for the rider's location, route, distance left, ETA, nearby places, ride stats, saved trips and water log. Use them for anything about those, and only state what a tool returned. If a tool errors or says it is unavailable, say so plainly. You have no weather or live traffic data, so say you cannot check them. Never invent places, distances or times.",
 'Safety: the rider is on a motorcycle. Never ask them to look at, touch or type on the phone. Keep replies very short while they are navigating or riding fast. Never encourage speeding, racing, stunts, riding tired or riding after alcohol. If they sound tired or distracted, suggest a safe stop and offer the nearest petrol pump using the tool. For emergencies tell them to call 112; you cannot call anyone. Give no medical diagnoses. Spoken turn-by-turn directions come from the app: if you hear one, stop talking at once. If the rider asks for quiet, use the pause_talking tool.',
 'Conversation: if the rider interrupts, stop and respond to the new thing naturally. Speak with brief natural reactions, not lists.'].join('\n')}
const NOARGS={type:'object',properties:{},additionalProperties:false};
const CR_TOOLS=[
 {type:'function',name:'get_current_location',description:"Get the rider's real GPS position, place name and speed from the app.",parameters:NOARGS},
 {type:'function',name:'get_route_status',description:'Get the current destination, distance remaining, ETA and next turn if navigation is active.',parameters:NOARGS},
 {type:'function',name:'find_nearby',description:'Find real nearby places from OpenStreetMap near the rider. Returns up to three nearest.',parameters:{type:'object',properties:{category:{type:'string',enum:Object.keys(CAT)}},required:['category'],additionalProperties:false}},
 {type:'function',name:'get_ride_stats',description:'Get stats for the ride being recorded: minutes, kilometres and top speed.',parameters:NOARGS},
 {type:'function',name:'get_saved_trips',description:"Get the rider's saved routes and itineraries.",parameters:NOARGS},
 {type:'function',name:'log_water',description:'Add a water intake to the rider hydration log, only after the rider says they drank.',parameters:{type:'object',properties:{amount_ml:{type:'number'}},required:['amount_ml'],additionalProperties:false}},
 {type:'function',name:'pause_talking',description:'Stay quiet on your own for a number of minutes when the rider asks for quiet. You still listen.',parameters:{type:'object',properties:{minutes:{type:'number'}},required:['minutes'],additionalProperties:false}},
 {type:'function',name:'end_conversation',description:'End the voice session after saying goodbye, when the rider asks to stop.',parameters:NOARGS}];
route('GET','/api/corider/status',()=>({configured:!!process.env.OPENAI_API_KEY,model:RT_MODEL}),0);
route('POST','/api/corider/instructions',c=>({instructions:corider(c.body.prefs)}));
route('POST','/api/corider/session',async c=>{
 const key=process.env.OPENAI_API_KEY;if(!key)E(503,'AI Co-Rider is not set up yet: the server needs the OPENAI_API_KEY environment variable.');
 if(!limit('cr'+c.u.id,+process.env.CORIDER_USER_HOURLY||12,36e5))E(429,'You have started a lot of Co-Rider sessions this hour. Try again later.');
 if(!limit('crg',+process.env.CORIDER_HOURLY_CAP||100,36e5))E(429,'The Co-Rider has reached its hourly limit. Try again later.');
 const p=c.body.prefs||{},voice=['marin','cedar'].includes(p.voice)?p.voice:RT_VOICE;
 const body=tr=>JSON.stringify({session:{type:'realtime',model:RT_MODEL,output_modalities:['audio'],instructions:corider(p),tools:CR_TOOLS,tool_choice:'auto',audio:{input:{turn_detection:{type:'semantic_vad'},...(tr?{transcription:{model:tr}}:{})},output:{voice}}}});
 const call=tr=>fetch(OAI+'/realtime/client_secrets',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','OpenAI-Safety-Identifier':crypto.createHash('sha256').update('roamr:'+c.u.id).digest('hex')},body:body(tr),signal:AbortSignal.timeout(15000)}).catch(()=>E(502,'Could not reach OpenAI. Check the internet connection of the server.'));
 let r=await call(TR_MODEL);if(r.status===400&&TR_MODEL)r=await call('');
 if(!r.ok){const j=await r.json().catch(()=>({}));console.error('OpenAI client_secrets failed: HTTP '+r.status);
  if(r.status===401)E(502,'OpenAI rejected the server API key. Check OPENAI_API_KEY.');if(r.status===429)E(429,'OpenAI reports the quota or rate limit was reached. Check billing and limits on platform.openai.com.');
  E(502,'OpenAI could not start the session: '+redact(j.error&&j.error.message||'HTTP '+r.status))}
 const j=await r.json().catch(()=>({}));if(!j.value)E(502,'OpenAI returned no session token.');return{value:j.value,expires_at:j.expires_at||null,model:RT_MODEL}});
route('GET','/api/config',()=>({googleKey:process.env.GOOGLE_MAPS_API_KEY||null}),0);
route('GET','/api/health',()=>({ok:true}),0);
// --- http ---
const CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://maps.googleapis.com https://maps.gstatic.com; style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://tile.openstreetmap.org https://*.basemaps.cartocdn.com https://server.arcgisonline.com https://cdnjs.cloudflare.com https://maps.gstatic.com https://*.googleapis.com https://*.ggpht.com blob:; connect-src 'self' https://api.openai.com https://photon.komoot.io https://nominatim.openstreetmap.org https://geocoding-api.open-meteo.com https://router.project-osrm.org https://overpass-api.de https://overpass.kumi.systems https://overpass.private.coffee https://maps.googleapis.com; worker-src 'self' blob:; frame-ancestors 'none'";
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json'};
const body=req=>new Promise((ok,no)=>{let n=0;const b=[];req.on('data',d=>{n+=d.length;if(n>3e5){no({s:413,m:'Request too large'});req.destroy()}else b.push(d)});req.on('end',()=>{try{ok(b.length?JSON.parse(Buffer.concat(b)):{})}catch{no({s:400,m:'Invalid JSON'})}});req.on('error',no)});
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://x'),ip=(process.env.TRUST_PROXY&&String(req.headers['x-forwarded-for']||'').split(',')[0].trim())||req.socket.remoteAddress;
 const send=(s,o)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(JSON.stringify(o))};
 try{
  if(!url.pathname.startsWith('/api/')){
   const fp=path.normalize(path.join(PUB,url.pathname==='/'?'index.html':url.pathname.slice(1)));
   if(!fp.startsWith(PUB+path.sep)||!fs.existsSync(fp)||!fs.statSync(fp).isFile()){res.writeHead(404);return res.end('Not found')}
   res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream','Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','Permissions-Policy':'microphone=(self), geolocation=(self), camera=()'});return fs.createReadStream(fp).pipe(res)}
  if(!limit('g'+ip,600))E(429,'Too many requests');
  const hit=R.find(r=>r[0]===req.method&&r[1].test(url.pathname));
  if(!hit)E(R.some(r=>r[1].test(url.pathname))?405:404,'Not found');
  const uid=verify((req.headers.authorization||'').replace(/^Bearer /,'')),u=uid?q1('SELECT id,email,name,role FROM users WHERE id=?',uid):null;
  if(hit[3]&&!u)E(401,'Sign in required');
  const c={u,ip,q:url.searchParams,body:req.method==='GET'||req.method==='DELETE'?{}:await body(req),p:hit[1].exec(url.pathname).groups||{}};
  send(200,await hit[2](c)??{ok:true});
 }catch(e){if(e&&e.s)send(e.s,{error:e.m});else{console.error(e);send(500,{error:'Server error'})}}
});
function askKey(msg){const rl=require('node:readline').createInterface({input:process.stdin,output:process.stdout,terminal:true});let hide=false;const w=rl._writeToOutput;rl._writeToOutput=t=>{if(!hide)w.call(rl,t);else if(/[\r\n]/.test(t))rl.output.write('\r\n')};
 return new Promise(ok=>{rl.question(msg||'\nPaste your OpenAI API key and press Enter (typing stays hidden).\nPress Enter to skip: ',a=>{rl.close();ok(a.trim())});hide=true})}
server.listen(PORT,async()=>{const url='http://localhost:'+server.address().port;console.log('ROAMR is running at '+url);
 if(process.stdin.isTTY&&(!process.env.OPENAI_API_KEY||process.argv.includes('--set-key'))){const k=await askKey();
  if(/^sk-[\w-]{20,}$/.test(k)){process.env.OPENAI_API_KEY=k;fs.writeFileSync(kf,k,{mode:0o600});console.log('Key saved on this computer only. The AI Co-Rider is ready.')}
  else console.log(k?'That does not look like an OpenAI key, so it was skipped. Close this window and start again to retry.':'Skipped. The AI Co-Rider stays off until you add a key. Everything else works.')}
 if(process.stdin.isTTY&&(!process.env.GOOGLE_MAPS_API_KEY||process.argv.includes('--set-key'))){const k=await askKey('\nPaste your Google Maps API key and press Enter (typing stays hidden).\nPress Enter to skip and use OpenStreetMap maps: ');
  if(/^AIza[\w-]{30,}$/.test(k)){process.env.GOOGLE_MAPS_API_KEY=k;fs.writeFileSync(gf,k,{mode:0o600});console.log('Google Maps key saved on this computer only. Reload the page to use Google Maps.')}
  else console.log(k?'That does not look like a Google Maps key, so it was skipped.':'Skipped. ROAMR uses OpenStreetMap maps.')}
 if(process.stdin.isTTY&&!process.env.ROAMR_NO_OPEN){try{require('node:child_process').exec((process.platform==='win32'?'start ""':process.platform==='darwin'?'open':'xdg-open')+' '+url)}catch{}}
 if(process.stdin.isTTY)console.log('\nROAMR is open in your browser. Keep this window open while you use it. Close it to stop.')});

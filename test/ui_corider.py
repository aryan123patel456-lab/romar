"""Browser test for the AI Co-Rider UI. WebRTC, microphone and OpenAI endpoints are stubbed (no key, no internet).
It verifies OUR client logic: session setup, tools, safety ducking, mute, reconnect, errors. It cannot verify real OpenAI audio."""
import json,os,re,subprocess,sys,tempfile,time
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));PORT=4322
srv=subprocess.Popen(['node','server.js'],cwd=ROOT,env={**os.environ,'PORT':str(PORT),'DATA_DIR':tempfile.mkdtemp()},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1.5)
LSTUB="""const O=()=>new Proxy(function(){},{get:(t,k)=>k==='getZoom'?()=>10:k==='getCenter'?()=>({lat:22.5,lng:79}):t[k]!==undefined?t[k]:()=>O(),apply:()=>O()});
window.L={map:()=>O(),tileLayer:()=>O(),marker:()=>O(),circleMarker:()=>O(),circle:()=>O(),polyline:()=>O(),layerGroup:()=>O(),divIcon:()=>({}),latLngBounds:()=>O(),control:new Proxy({},{get:()=>()=>O()}),DomEvent:{disableClickPropagation(){}}};"""
INIT="""(()=>{window.__sent=[];window.__pcs=[];const track={enabled:true,readyState:'live',stop(){this.readyState='ended'},kind:'audio'};window.__track=track;
const stream={getAudioTracks:()=>[track],getTracks:()=>[track]};window.__gumFail=null;
navigator.mediaDevices.getUserMedia=async c=>{window.__gum=c;if(window.__gumFail){const e=new Error('x');e.name=window.__gumFail;throw e}track.readyState='live';return stream};
navigator.mediaDevices.enumerateDevices=async()=>[{kind:'audioinput',deviceId:'bt1',label:'Helmet Intercom (BT)'},{kind:'audiooutput',deviceId:'spk1',label:'Helmet Speaker'}];
class DC{constructor(){this.readyState='connecting';setTimeout(()=>{this.readyState='open';this.onopen&&this.onopen()},30);window.__dc=this}send(m){window.__sent.push(JSON.parse(m))}close(){this.readyState='closed'}}
class PC{constructor(){this.connectionState='new';window.__pc=this;window.__pcs.push(this)}createDataChannel(){return new DC()}addTrack(){}createOffer(){return Promise.resolve({type:'offer',sdp:'v=0 offer'})}setLocalDescription(){return Promise.resolve()}setRemoteDescription(d){window.__answer=d;return Promise.resolve()}close(){this.connectionState='closed'}}
window.RTCPeerConnection=PC;Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{cancel(){},speak(u){window.__spoke=(window.__spoke||[]).concat(u.text);setTimeout(()=>u.onend&&u.onend(),150)}}});window.SpeechSynthesisUtterance=function(t){this.text=t};window.__emit=o=>window.__dc.onmessage({data:JSON.stringify(o)});})();"""
J=lambda o:dict(status=200,content_type='application/json',body=json.dumps(o))
S={'configured':True};posted=[];calls_req=[]
def api(r):
    u=r.request.url
    if '/api/corider/status' in u:return r.fulfill(**J({'configured':S['configured'],'model':'gpt-realtime-2.1'}))
    if u.endswith('/api/corider/session'):posted.append(json.loads(r.request.post_data or '{}'));return r.fulfill(**J({'value':'ek_x','model':'gpt-realtime-2.1','expires_at':1}))
    if u.endswith('/api/corider/instructions'):return r.fulfill(**J({'instructions':'x'}))
    if '/api/geo/reverse' in u:return r.fulfill(**J({'place':'Hijli, Kharagpur'}))
    if '/api/geo/nearby' in u:return r.fulfill(**J({'items':[{'n':'Near Pump','ll':[22.46,87.32],'d':1100,'info':'IOCL'},{'n':'Far Pump','ll':[22.5,87.3],'d':5700,'info':''}],'radiusKm':3,'source':'OpenStreetMap'}))
    r.continue_()
errs=[];ok=[]
def check(n,c):(ok if c else errs).append(n if c else 'FAIL: '+n)
def sent(pg,pred):return [m for m in pg.evaluate('window.__sent') if pred(m)]
try:
  with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':390,'height':800},geolocation={'latitude':22.45,'longitude':87.32,'accuracy':15},permissions=['geolocation','microphone'],bypass_csp=True,service_workers='block')
    ctx.route('**/leaflet.min.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=LSTUB))
    ctx.route(re.compile(r'.*(leaflet\.min\.css|fonts\.g|tile\.openstreetmap).*'),lambda r:r.abort())
    ctx.route('https://api.openai.com/v1/realtime/calls',lambda r:(calls_req.append({'auth':r.request.headers.get('authorization'),'ct':r.request.headers.get('content-type'),'body':r.request.post_data}),r.fulfill(status=200,content_type='application/sdp',body='v=0 answer')))
    ctx.add_init_script("localStorage.setItem('onb','1')");ctx.add_init_script(INIT)
    pg=ctx.new_page();pg.route('**/api/**',api)
    pg.on('pageerror',lambda e:errs.append('PAGEERROR: '+str(e)))
    pg.on('console',lambda m:m.type=='error' and not re.search('Failed to load|ERR_|net::',m.text) and errs.append('CONSOLE: '+m.text))
    pg.goto(f'http://localhost:{PORT}/');pg.wait_for_selector('#chatFab')
    # not signed in -> clear message, nothing sent
    pg.click('#chatFab');pg.click('#crGo');check('asks to sign in first','Sign in' in pg.inner_text('#crMsg') and pg.inner_text('#crTag')=='Error');pg.click('#crClose')
    pg.click('#tabs [data-t=profile]');pg.fill('#ae','rider@test.in');pg.fill('#ap','password123');pg.click('#reg');pg.wait_for_selector('#so',timeout=8000)
    pg.click('#chatFab');check('Co-Rider panel opens',pg.is_visible('#crSheet'));check('mic and speaker devices listed','Helmet Intercom' in pg.inner_html('#crMic') and 'Helmet Speaker' in pg.inner_html('#crSpk'))
    pg.select_option('#crLang','hinglish');pg.click('#crTop .chip >> nth=5');pg.select_option('#crFreq','low')
    pg.click('#crGo');pg.wait_for_function("document.querySelector('#crTag').textContent==='Listening'",timeout=8000)
    check('session minted with chosen preferences',posted and posted[0]['prefs']['lang']=='hinglish' and posted[0]['prefs']['freq']=='low' and 'Music & entertainment' in posted[0]['prefs']['topics'])
    check('SDP exchange uses the ephemeral token only',calls_req and calls_req[0]['auth']=='Bearer ek_x' and calls_req[0]['ct']=='application/sdp' and calls_req[0]['body']=='v=0 offer' and pg.evaluate('window.__answer.sdp')=='v=0 answer')
    check('mic requested with echo cancellation and noise suppression',pg.evaluate('window.__gum.audio.echoCancellation')==True and pg.evaluate('window.__gum.audio.noiseSuppression')==True)
    check('greeting requested on connect',len(sent(pg,lambda m:m['type']=='response.create'))==1)
    pg.evaluate("window.__emit({type:'response.created',response:{}})");pg.wait_for_function("document.querySelector('#crTag').textContent==='Speaking'");check('speaking indicator',pg.get_attribute('#crOrb','class')=='orb speak')
    pg.evaluate("window.__emit({type:'response.output_audio_transcript.done',transcript:'Namaste rider!'});window.__emit({type:'conversation.item.input_audio_transcription.completed',transcript:'tell me about Darjeeling'});window.__emit({type:'response.done',response:{status:'completed',output:[]}})")
    check('conversation history for this ride','Namaste rider!' in pg.inner_text('#crHist') and 'Darjeeling' in pg.inner_text('#crHist'));check('back to listening',pg.inner_text('#crTag')=='Listening')
    # tools: real data only
    pg.evaluate("window.__emit({type:'response.done',response:{status:'completed',output:[{type:'function_call',name:'get_route_status',call_id:'c1',arguments:'{}'}]}})");pg.wait_for_timeout(300)
    o=sent(pg,lambda m:m['type']=='conversation.item.create' and m['item']['type']=='function_call_output' and m['item']['call_id']=='c1')
    check('route tool returns "no route", not invented numbers',len(o)==1 and json.loads(o[0]['item']['output'])=={'navigating':False,'note':'No route is set.'})
    pg.evaluate("window.__emit({type:'response.done',response:{status:'completed',output:[{type:'function_call',name:'get_route_status',call_id:'c1',arguments:'{}'}]}})");pg.wait_for_timeout(200)
    check('duplicate call ids are not run twice',len(sent(pg,lambda m:m['type']=='conversation.item.create' and m['item']['type']=='function_call_output' and m['item']['call_id']=='c1'))==1)
    pg.evaluate("window.__emit({type:'response.done',response:{status:'completed',output:[{type:'function_call',name:'find_nearby',call_id:'c2',arguments:'{\"category\":\"Petrol pumps\"}'}]}})");pg.wait_for_function("window.__sent.some(m=>m.item&&m.item.call_id==='c2')",timeout=8000)
    o=json.loads(sent(pg,lambda m:m.get('item',{}).get('call_id')=='c2')[0]['item']['output']);check('nearby tool returns real service results',o['results'][0]['name']=='Near Pump' and o['results'][0]['distance_m']==1100 and len(o['results'])==2)
    pg.evaluate("window.__emit({type:'response.done',response:{status:'completed',output:[{type:'function_call',name:'get_current_location',call_id:'c3',arguments:'{}'},{type:'function_call',name:'no_such_tool',call_id:'c4',arguments:'{}'}]}})");pg.wait_for_function("window.__sent.some(m=>m.item&&m.item.call_id==='c4')",timeout=8000)
    loc=json.loads(sent(pg,lambda m:m.get('item',{}).get('call_id')=='c3')[0]['item']['output']);check('location tool gives the GPS fix',loc.get('lat')==22.45 and loc.get('place')=='Hijli, Kharagpur')
    check('unknown tool returns an error',json.loads(sent(pg,lambda m:m.get('item',{}).get('call_id')=='c4')[0]['item']['output'])=={'error':'Unknown tool'})
    pg.evaluate("window.__emit({type:'response.done',response:{status:'completed',output:[{type:'function_call',name:'pause_talking',call_id:'c5',arguments:'{\"minutes\":10}'}]}})");pg.wait_for_timeout(200);check('quiet request honoured',pg.evaluate('CR.quietUntil-Date.now()')>9*60000)
    # mute
    pg.click('#crMute');check('mute disables the mic track and shows Muted',pg.inner_text('#crTag')=='Muted' and pg.evaluate('window.__track.enabled')==False);pg.click('#crMute');check('unmute',pg.evaluate('window.__track.enabled')==True and pg.inner_text('#crTag')=='Listening')
    # safety: navigation voice wins
    pg.evaluate("window.__emit({type:'response.created',response:{}})");n0=len(pg.evaluate('window.__sent'))
    pg.evaluate("say('Turn left now')");pg.wait_for_timeout(30);check('navigation prompt cuts off and ducks the Co-Rider',len(sent(pg,lambda m:m['type']=='response.cancel'))>=1 and len(sent(pg,lambda m:m['type']=='output_audio_buffer.clear'))>=1 and pg.evaluate('CR.au.volume')==0.1)
    pg.wait_for_timeout(400);check('Co-Rider volume restored after the prompt',pg.evaluate('CR.au.volume')==1)
    pg.evaluate("window.__emit({type:'response.done',response:{status:'completed',output:[]}})")
    pg.click('#crClose');pg.click('#tabs [data-t=home]');pg.click('#sosBtn');check('SOS pauses the Co-Rider',pg.evaluate('CR.pauseUntil-Date.now()')>60000);pg.click('#closeSos')
    # reconnect keeps context
    pg.evaluate("window.__pc.connectionState='disconnected';window.__pc.onconnectionstatechange()");pg.wait_for_function("window.__pcs.length===2",timeout=8000);pg.wait_for_function("document.querySelector('#crTag').textContent==='Listening'",timeout=8000)
    check('reconnected with a new session and earlier context',len(posted)==2 and len(sent(pg,lambda m:m['type']=='conversation.item.create' and m['item'].get('role')=='system' and 'Earlier in this ride' in m['item']['content'][0]['text']))==1)
    # end
    pg.click('#chatFab');pg.click('#crGo');check('end conversation',pg.inner_text('#crTag')=='Not connected' and pg.evaluate('window.__pc.connectionState')=='closed' and pg.evaluate('window.__track.readyState')=='ended')
    # error states
    S['configured']=False;pg.click('#crGo');pg.wait_for_function("document.querySelector('#crTag').textContent==='Error'");check('missing server key is explained','OPENAI_API_KEY' in pg.inner_text('#crMsg'))
    S['configured']=True;pg.evaluate("window.__gumFail='NotAllowedError'");pg.click('#crGo');pg.wait_for_function("document.querySelector('#crMsg').textContent.includes('Microphone permission')");check('mic permission denied is explained',True)
    pg.evaluate("window.__gumFail=null");pg.screenshot(path='/tmp/corider.png');b.close()
except Exception as e:errs.append('EXC: '+str(e)[:400])
finally:srv.kill()
print('PASSED:',len(ok));print('\n'.join(errs) or 'CO-RIDER UI TESTS PASSED');sys.exit(1 if errs else 0)

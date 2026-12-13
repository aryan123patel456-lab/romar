"""Browser test (Playwright + Chromium). Leaflet is replaced by a stub so no internet is needed; map-data APIs are stubbed,
auth, hazards, groups and community run against the real server."""
import json,os,subprocess,sys,tempfile,time,re
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));PORT=4321
srv=subprocess.Popen(['node','server.js'],cwd=ROOT,env={**os.environ,'PORT':str(PORT),'DATA_DIR':tempfile.mkdtemp()},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.5)
STUB="""const O=()=>new Proxy(function(){},{get:(t,k)=>k==='getZoom'?()=>10:k==='getCenter'?()=>({lat:22.5,lng:79}):t[k]!==undefined?t[k]:()=>O(),apply:()=>O()});
window.L={map:()=>O(),tileLayer:()=>O(),marker:()=>O(),circleMarker:()=>O(),circle:()=>O(),polyline:()=>O(),layerGroup:()=>O(),divIcon:()=>({}),latLngBounds:()=>O(),control:new Proxy({},{get:()=>()=>O()}),DomEvent:{disableClickPropagation(){}}};"""
J=lambda o:dict(status=200,content_type='application/json',body=json.dumps(o))
ROUTE=[{'km':12,'min':15,'line':[[22.45,87.32],[22.46,87.32],[22.5,87.3]],'steps':[{'t':'depart','m':'','n':'Main Rd','d':600,'ll':[22.45,87.32]},{'t':'turn','m':'left','n':'Station Rd','d':400,'ll':[22.46,87.32]},{'t':'arrive','m':'','n':'','d':0,'ll':[22.5,87.3]}]}]
def api(r):
    u=r.request.url
    if 'localhost' not in u:return r.fallback()
    if '/api/geo/reverse' in u:return r.fulfill(**J({'place':'Hijli, Kharagpur, West Bengal'}))
    if '/api/geo/nearby' in u:return r.fulfill(**J({'items':[{'n':'Near Pump','ll':[22.46,87.32],'d':1100,'info':'IOCL'},{'n':'Far Pump','ll':[22.5,87.3],'d':5700,'info':''}],'radiusKm':3,'source':'OpenStreetMap'}))
    if '/api/geo/route' in u:return r.fulfill(**J(ROUTE))
    if '/api/geo/search' in u:return r.fulfill(status=502,content_type='application/json',body=json.dumps({'error':'down'}))
    if u.endswith('/api/chat'):return r.fulfill(**J({'source':'none','reply':None}))
    r.continue_()
errs=[];ok=[]
def check(name,cond):
    ok.append(name) if cond else errs.append('FAIL: '+name)
try:
  with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':390,'height':800},geolocation={'latitude':22.45,'longitude':87.32,'accuracy':15},permissions=['geolocation'],bypass_csp=True,service_workers='block')
    ctx.route('**/leaflet.min.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=STUB))
    ctx.route(re.compile(r'.*(leaflet\.min\.css|fonts\.g|tile\.openstreetmap).*'),lambda r:r.abort())
    ctx.add_init_script("localStorage.setItem('onb','1')")
    ctx.route('https://photon.komoot.io/**',lambda r:r.fulfill(headers={'access-control-allow-origin':'*'},**J({'features':[{'geometry':{'coordinates':[87.55,21.63]},'properties':{'name':'Digha','district':'Purba Medinipur','state':'West Bengal','countrycode':'IN'}}]})))
    pg=ctx.new_page();pg.route('**/api/**',api)
    pg.on('pageerror',lambda e:errs.append('PAGEERROR: '+str(e)))
    pg.on('console',lambda m:m.type=='error' and not re.search('Failed to load|ERR_|net::',m.text) and errs.append('CONSOLE: '+m.text))
    pg.goto(f'http://localhost:{PORT}/');pg.wait_for_selector('#liveB')
    check('accent colour is saffron on graphite',pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()")=='#FFB020' and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()")=='#16181B')
    pg.click('#liveB');pg.wait_for_function("document.querySelector('#gpsT2').textContent.includes('GPS live')",timeout=8000);check('live GPS badge',True)
    pg.wait_for_function("document.querySelector('#loc').textContent.includes('Hijli')",timeout=8000);check('place name from reverse geocode',True)
    pg.click('#qn .chip >> text=Petrol pumps');pg.wait_for_function("document.querySelector('#svcR').textContent.includes('Near Pump')",timeout=8000);check('petrol pumps listed with distance','1.1 km' in pg.inner_text('#svcR'))
    pg.click('#svcR [data-a=nav]');pg.wait_for_selector('#rAct:not([hidden])');check('navigate calculates a route','Recommended' in pg.inner_text('#routes'))
    pg.click('#startNav');pg.wait_for_function("document.querySelector('#nb').textContent.includes('km left')",timeout=8000);t=pg.inner_text('#nb');check('turn-by-turn banner',('Turn left' in t) and 'Station Rd' in t)
    ctx.set_geolocation({'latitude':22.4595,'longitude':87.32,'accuracy':10});pg.wait_for_timeout(600);check('banner updates as you move','m' in pg.inner_text('#nb'))
    pg.click('#nEnd');check('navigation stops',pg.is_hidden('#nb') and 'navm' not in (pg.get_attribute('#explore','class') or ''))
    pg.click('#chatFab');pg.click('#crText')
    for q,exp in [('where am i','Hijli'),('nearest petrol pump','Near Pump'),('tell me a joke','two tired'),('I feel tired','do not push on'),('I had an accident','112')]:
        n=pg.locator('#chMsgs .m.a').count();pg.fill('#chIn',q);pg.press('#chIn','Enter');pg.wait_for_function(f"document.querySelectorAll('#chMsgs .m.a').length>{n}",timeout=8000);check('companion: '+q,exp in pg.locator('#chMsgs .m.a').last.inner_text())
    pg.click('#chX');pg.click('#tabs [data-t=profile]')
    pg.fill('#ae','rider@test.in');pg.fill('#ap','password123');pg.fill('#an','Test Rider');pg.click('#reg');pg.wait_for_selector('#so',timeout=8000);check('account created in UI',True)
    pg.click('#tabs [data-t=explore]');pg.click('#hzB');pg.select_option('#hzT','Pothole');pg.click('#hzOk');pg.wait_for_function("document.querySelector('#toast').textContent.includes('Reported')",timeout=8000);check('hazard saved to server',True)
    pg.click('#tabs [data-t=rides]');pg.click('#rtabs [data-r=grp]');pg.fill('#gn','Digha run');pg.click('#gc');pg.wait_for_function("document.querySelector('#gl').textContent.includes('RMR-')",timeout=8000);check('group ride created with code',True)
    pg.click('#tabs [data-t=community]');pg.fill('#pt','Smooth highway to Digha');pg.click('#pp');pg.wait_for_function("document.querySelector('#posts').textContent.includes('Smooth highway')",timeout=8000);check('community post',True)
    pg.click('#tabs [data-t=explore]');pg.wait_for_timeout(300)
    x=pg.evaluate("(()=>{const i=document.querySelector('#q');i.value='kharag';i.dispatchEvent(new Event('input'));return document.querySelector('#qr').textContent})()");check('offline suggestions appear instantly while typing','Kharagpur' in x and 'Approximate offline' in x)
    pg.fill('#q','Digha');pg.press('#q','Enter');pg.wait_for_function("document.querySelector('#qr').textContent.includes('Purba Medinipur')",timeout=12000);check('search falls back to the browser when the server cannot search','Approximate' not in pg.inner_text('#qr'))
    pg.click('#qr [data-a=dest]');check('search result becomes destination and hides the list','Digha' in pg.inner_text('#stops') and pg.is_hidden('#qr'))
    pg.evaluate("dropPin([22.40,87.30])");check('long-press pin',pg.evaluate('window.__pp.ll')==[22.4,87.3])
    pg.evaluate("pinAct('me')");check('manual location when GPS is unavailable',pg.inner_text('#gpsT')=='Manual location' and '22.40000' in pg.inner_text('#coord'))
    pg.evaluate("dropPin([22.46,87.32])");pg.evaluate("pinAct('dest')");pg.wait_for_function("document.querySelector('#routes').textContent.includes('Recommended')",timeout=8000);check('directions from a dropped pin',True)
    pg.click('#bLy');check('map style switch saved',pg.evaluate("localStorage.getItem('tiles')")=='standard')
    pg.click('#grab');check('bottom sheet expands','half' in pg.get_attribute('#xs','class') or 'full' in pg.get_attribute('#xs','class'))
    pg.click('#tabs [data-t=profile]');pg.click('#dg');pg.wait_for_function("document.querySelector('#dgOut').textContent.includes('Map tiles')",timeout=40000);t=pg.inner_text('#dgOut');check('diagnostics report GPS, server, services and tiles',all(x in t for x in ['Secure page','Location permission','ROAMR server','Browser to Photon search','Map tiles']))
    ctx2=b.new_context(viewport={'width':390,'height':800},geolocation={'latitude':22.45,'longitude':87.32,'accuracy':15},permissions=['geolocation'],bypass_csp=True,service_workers='block')
    ctx2.route('**/leaflet.min.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=STUB));ctx2.route(re.compile(r'.*(leaflet\.min\.css|fonts\.g|basemaps|tile\.openstreetmap).*'),lambda r:r.abort())
    p2=ctx2.new_page();p2.route('**/api/**',api);p2.goto(f'http://localhost:{PORT}/');p2.wait_for_selector('#onb:not([hidden])');check('first-run onboarding',True)
    p2.click('#obGo');p2.wait_for_function("document.querySelector('#gpsT2').textContent.includes('GPS live')",timeout=8000);check('onboarding asks for location and starts GPS',p2.is_hidden('#onb'))
    pg.click('#tabs [data-t=home]');pg.wait_for_timeout(500);pg.screenshot(path='/tmp/home.png');b.close()
except Exception as e:errs.append('EXC: '+str(e)[:300])
finally:srv.kill()
print('PASSED:',len(ok));print('\n'.join(errs) or 'UI TESTS PASSED');sys.exit(1 if errs else 0)

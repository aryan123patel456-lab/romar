"""Browser test of the Google Maps engine. google.maps is replaced by a stand-in, so this checks OUR adapter and fallbacks,
not Google's real service (no key and no internet needed)."""
import os,re,subprocess,sys,tempfile,time
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));PORT=4323;KEY='AIza'+'x'*35
srv=subprocess.Popen(['node','server.js'],cwd=ROOT,env={**os.environ,'PORT':str(PORT),'DATA_DIR':tempfile.mkdtemp(),'GOOGLE_MAPS_API_KEY':KEY},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1.5)
GSTUB=open(os.path.join(ROOT,'test/fixtures/google-stub.js')).read()
LSTUB=open(os.path.join(ROOT,'test/ui.py')).read().split('STUB="""')[1].split('"""')[0]
errs=[];ok=[]
def check(n,c):(ok if c else errs).append(n if c else 'FAIL: '+n)
try:
  with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':390,'height':800},geolocation={'latitude':22.45,'longitude':87.32,'accuracy':15},permissions=['geolocation'],bypass_csp=True,service_workers='block')
    ctx.add_init_script("localStorage.setItem('onb','1')")
    ctx.route(re.compile(r'https://maps\.googleapis\.com/maps/api/js.*'),lambda r:r.fulfill(status=200,content_type='text/javascript',body=GSTUB))
    ctx.route('**/leaflet.min.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=LSTUB))
    ctx.route(re.compile(r'.*(leaflet\.min\.css|fonts\.g|photon|nominatim|open-meteo|overpass|osrm|basemaps|tile\.openstreetmap).*'),lambda r:r.abort())
    pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append('PAGEERROR: '+str(e)))
    html=pg.request.get(f'http://localhost:{PORT}/').text();check('the key is not written into the page',KEY not in html and KEY not in pg.request.get(f'http://localhost:{PORT}/gmaps-shim.js').text())
    pg.goto(f'http://localhost:{PORT}/');pg.wait_for_selector('#map[data-gm]',state='attached',timeout=8000)
    check('Google engine active',pg.evaluate('window.GM===true && L.__shim===true') and 'gm' in pg.get_attribute('#explore','class'))
    pg.click('#liveB');pg.wait_for_function("document.querySelector('#loc').textContent.includes('Hijli, Kharagpur, West Bengal')",timeout=8000);check('place name from Google reverse geocoding',True)
    pg.click('#tabs [data-t=explore]');pg.wait_for_timeout(300);check('traffic button available',pg.is_visible('#bTr'));pg.click('#bTr');check('live traffic layer on',pg.evaluate('window.__gm.traffic')==True)
    pg.fill('#q','Kharagpur');pg.press('#q','Enter');pg.wait_for_function("document.querySelector('#qr').textContent.includes('Kharagpur, West Bengal') && !document.querySelector('#qr').textContent.includes('Approximate')",timeout=8000);check('search answered by Google geocoder',True)
    pg.click('#qr [data-a=dest]');pg.click('#useLoc');pg.click('#go');pg.wait_for_function("document.querySelector('#routes').textContent.includes('Google two-wheeler route')",timeout=8000)
    check('two-wheeler routing requested',pg.evaluate('window.__gm.ds.travelMode')=='TWO_WHEELER' and pg.evaluate('window.__gm.ds.avoidTolls')==False and pg.evaluate('window.__gm.polylines')>=1)
    pg.click('#prefs .chip >> text=Avoid tolls');pg.click('#go');pg.wait_for_timeout(300);check('avoid tolls passed to Google',pg.evaluate('window.__gm.ds.avoidTolls')==True)
    pg.click('#startNav');pg.wait_for_function("document.querySelector('#nb').textContent.includes('Station Rd')",timeout=8000);t=pg.inner_text('#nb');check('turn instruction from Google steps','Turn left onto Station Rd' in t and 'Pass by' not in t);pg.click('#nEnd')
    pg.evaluate("document.getElementById('map').dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',clientX:100,clientY:300,bubbles:true}))");pg.wait_for_timeout(800);check('long-press drops a pin on the Google map',pg.evaluate('window.__pp&&window.__pp.ll')==[22.4,87.3])
    pg.click('#bLy');pg.click('#bLy');check('map style switch uses Google map types','hybrid' in pg.evaluate('window.__gm.types'))
    pg.click('#tabs [data-t=profile]');check('engine selector shows Google',pg.input_value('#eng')=='google')
    pg.click('#dg');pg.wait_for_function("document.querySelector('#dgOut').textContent.includes('Map tiles')",timeout=40000);t=pg.inner_text('#dgOut');check('diagnostics test the Google APIs','Google Geocoding API' in t and 'Google Directions' in t)
    pg.evaluate('window.gm_authFailure()');pg.wait_for_function("localStorage.getItem('engine')==='osm' && window.GM===false",timeout=10000);check('bad key or billing problem falls back to OpenStreetMap',True)
    b.close()
except Exception as e:errs.append('EXC: '+str(e)[:400])
finally:srv.kill()
print('PASSED:',len(ok));print('\n'.join(errs) or 'GOOGLE ENGINE TESTS PASSED');sys.exit(1 if errs else 0)

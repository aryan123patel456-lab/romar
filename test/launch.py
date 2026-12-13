import pty,os,subprocess,time,select,urllib.request,json,tempfile,stat
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OK='sk-proj-FAKEKEYFORTESTING1234567890abcdef';GK='AIza'+'z'*35
def run(d,send):
    m,s=pty.openpty();p=subprocess.Popen(['node','server.js'],cwd=ROOT,stdin=s,stdout=s,stderr=s,close_fds=True,env={**os.environ,'PORT':'4411','DATA_DIR':d,'ROAMR_NO_OPEN':'1','OPENAI_API_KEY':'','GOOGLE_MAPS_API_KEY':''})
    out='';t=time.time();done=set()
    while time.time()-t<8:
        if select.select([m],[],[],.2)[0]:
            try:out+=os.read(m,4096).decode(errors='ignore')
            except OSError:break
        for k,tag,val in (('o','Press Enter to skip: ',OK),('g','Press Enter to skip and use OpenStreetMap maps: ',GK)):
            if send and k not in done and tag in out[sum(len(x) for x in []):] and out.count(tag)>(1 if k=='o' and False else 0):
                pass
        if send and 'o' not in done and 'Paste your OpenAI' in out and out.rstrip().endswith('Press Enter to skip:'):time.sleep(.3);os.write(m,(OK+'\r').encode());done.add('o');out+='<<sent-o>>'
        if send and 'o' in done and 'g' not in done and 'Paste your Google Maps' in out and out.rstrip().endswith('use OpenStreetMap maps:'):time.sleep(.3);os.write(m,(GK+'\r').encode());done.add('g');out+='<<sent-g>>'
        if 'Keep this window open' in out:break
    cfg=json.load(urllib.request.urlopen('http://localhost:4411/api/config'));st=json.load(urllib.request.urlopen('http://localhost:4411/api/corider/status'));p.kill();return out,cfg,st
d=tempfile.mkdtemp()
o,cfg,st=run(d,True)
assert OK not in o.replace('<<sent-o>>','') and GK not in o,'keys must not echo'
assert st['configured'] is True and cfg['googleKey']==GK,'both keys active'
for f,k in (('.openai_key',OK),('.google_key',GK)):
    fp=os.path.join(d,f);assert open(fp).read()==k and stat.S_IMODE(os.stat(fp).st_mode)==0o600,f
time.sleep(.5);o2,cfg2,st2=run(d,False);assert 'Paste your' not in o2 and cfg2['googleKey']==GK and st2['configured'] is True,'second run is silent'
print('LAUNCH PROMPT TESTS PASSED')

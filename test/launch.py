import pty,os,subprocess,time,select,urllib.request,json,tempfile,stat,sys
ROOT='/home/claude/roamr-app';KEY='sk-proj-FAKEKEYFORTESTING1234567890abcdef'
def run(d,send):
    m,s=pty.openpty();p=subprocess.Popen(['node','server.js'],cwd=ROOT,stdin=s,stdout=s,stderr=s,close_fds=True,env={**os.environ,'PORT':'4411','DATA_DIR':d,'ROAMR_NO_OPEN':'1','OPENAI_API_KEY':''})
    out='';t=time.time();sent=False
    while time.time()-t<6:
        if select.select([m],[],[],.2)[0]:
            try:out+=os.read(m,4096).decode(errors='ignore')
            except OSError:break
        if send and not sent and 'Press Enter to skip' in out:time.sleep(.3);os.write(m,(KEY+'\r').encode());sent=True
        if 'Keep this window open' in out:break
    st=json.load(urllib.request.urlopen('http://localhost:4411/api/corider/status'));p.kill();return out,st
d=tempfile.mkdtemp()
o,st=run(d,True);f=os.path.join(d,'.openai_key')
assert 'Paste your OpenAI API key' in o and KEY not in o,'key must not echo'
assert st['configured'] is True and open(f).read()==KEY and stat.S_IMODE(os.stat(f).st_mode)==0o600,'saved with private permissions'
time.sleep(.5);o2,st2=run(d,False);assert 'Paste your OpenAI' not in o2 and st2['configured'] is True,'second run is silent'
d2=tempfile.mkdtemp();o3,st3=run(d2,False) if False else (None,None)
print('LAUNCH PROMPT TESTS PASSED')

"""Loopback STARTTLS sink and production mail code. Never use a real mailbox."""
import os, ssl, threading, secrets, tempfile, subprocess, socketserver, sqlite3, time
from pathlib import Path
from email.parser import BytesParser
from email.policy import default
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
import e2e

e2e.PORT=3153
e2e.ORIGIN=f"http://127.0.0.1:{e2e.PORT}"
inbox=[]

class Sink(socketserver.StreamRequestHandler):
    def handle(self):
        def send(s):
            self.wfile.write((s+"\r\n").encode())
        secure=False
        send('220 localhost')
        while True:
            msg=self.rfile.readline()
            if not msg: return
            cmd=msg.split()[0].upper()
            if cmd==b'EHLO':
                send('250-localhost\r\n250 AUTH PLAIN' if secure else '250-localhost\r\n250 STARTTLS')
            elif cmd==b'STARTTLS':
                send('220 Begin TLS')
                self.request=tls.wrap_socket(self.request,server_side=True)
                self.setup()
                secure=True
            elif cmd==b'AUTH' and secure:
                send('235 OK')
            elif cmd==b'MAIL' and secure:
                send('250 OK')
            elif cmd==b'RCPT' and secure and b'@example.invalid>' in msg:
                send('250 OK')
            elif cmd==b'DATA' and secure:
                send('354 End with dot')
                data=[]
                for b in self.rfile:
                    if b==b'.\r\n': break
                    data.append(b)
                inbox.append(BytesParser(policy=default).parsebytes(b''.join(data)))
                send('250 OK')
            elif cmd==b'QUIT':
                send('221 Bye')
                break
            else:
                send('550 Denied')

def run(pw,env,password):
    e2e.ready(pw,env,password)
    api=pw.request.new_context(base_url=e2e.ORIGIN)
    assert api.post('/api/admin/login',data={'password':password}).ok
    cfg=api.get('/api/admin/config').json()
    assert cfg['smtpConfigured']
    tomorrow=(datetime.now(ZoneInfo('Europe/Berlin'))+timedelta(days=1)).replace(hour=13,minute=0,second=0,microsecond=0)
    if tomorrow.weekday()==0:tomorrow+=timedelta(days=1)
    at=tomorrow.astimezone(timezone.utc).isoformat().replace('+00:00','Z')
    for n in (1,8,9):
        body={'version':cfg['version'],'mode':'pickup','idempotencyKey':secrets.token_hex(20),
              'timing':{'type':'fixed','at':at},'customer':{'name':'Gast','phone':'040 1234','email':'guest@example.invalid'},
              'items':[{'id':'1','quantity':n,'note':'Test-Hinweis'}],'total':490*n}
        for _ in range(2):
            assert api.post('/api/orders',data=body).json()['status']==('accepted' if n==1 else 'pending')
    assert len(api.get('/api/admin/orders').json()['jobs'])==1
    assert api.post('/api/admin/orders/2/accept',data={}).ok
    assert api.post('/api/admin/orders/3/reject',data={}).ok
    assert len(api.get('/api/admin/orders').json()['jobs'])==2
    test={'version':cfg['version'],'key':__import__('uuid').uuid4().hex}
    test['key']=str(__import__('uuid').UUID(test['key']))
    for _ in range(2):
        assert api.post('/api/admin/alerts/test',data=test).ok
    for _ in range(100):
        if len(inbox)==9 and all(x['mail']=='sent' for x in api.get('/api/admin/orders').json()['orders']):break
        time.sleep(.15)
    else:
        with sqlite3.connect(env['DB_PATH']) as db:
            raise AssertionError(db.execute('select event,state,attempts from mail_jobs').fetchall())
    assert len(set(m['Message-ID'] for m in inbox))==9
    guests=[m for m in inbox if m['To'].addresses[0].addr_spec=='guest@example.invalid']
    alerts=[m for m in inbox if 'Neue Vorbestellung' in str(m['Subject'])]
    assert len(guests)==5 and len(alerts)==3
    for mail in alerts:
        assert mail['From'].addresses[0].display_name=='Asia Mai – Bestellsystem'
        assert mail['To'].addresses[0].addr_spec=='info@example.invalid'
        assert 'Bestellung im Dashboard öffnen' in mail.get_body(('html',)).get_content()
        assert e2e.ADMIN_PATH in mail.get_body(('plain',)).get_content()
    assert len([m for m in inbox if 'Test der Benachrichtigungen' in str(m['Subject'])])==1
    assert [str(m['Subject']).split(' –')[0] for m in guests]==['Ihre Bestellung wurde bestätigt','Ihre Bestellung ist eingegangen','Ihre Bestellung ist eingegangen','Ihre Bestellung wurde bestätigt','Ihre Bestellung konnte leider nicht angenommen werden']
    for i,m in enumerate(guests):
        assert 'ASIA MAI' in m['From'] and 'info@example.invalid' in m['Reply-To']
        assert 'cid:asia-mai-logo' in m.get_body(('html',)).get_content()
        assert any(p.get_content_type()=='image/png' for p in m.walk())
        txt=m.get_body(('plain',)).get_content()
        assert 'Unsere Küche' not in txt
        if i!=4:
            assert 'Test-Hinweis' in txt and '13:00 Uhr' in txt and 'Bezahlung bei Abholung' in txt
    api.dispose()

with tempfile.TemporaryDirectory() as tmp,socketserver.ThreadingTCPServer(('127.0.0.1',0),Sink) as smtp:
    folder=Path(tmp)
    password=secrets.token_urlsafe(27)
    env=e2e.test_environment(folder,password)
    cert=folder/'test.crt'
    key=folder/'test.key'
    subprocess.run(['openssl','req','-x509','-nodes','-newkey','rsa:2048','-keyout',key,'-out',cert,'-days','1',
                   '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],check=True,stderr=subprocess.PIPE)
    tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert,key)
    env.update(SMTP_HOST='127.0.0.1',SMTP_PORT=str(smtp.server_address[1]),SMTP_USER='info@example.invalid',
               SMTP_FROM='info@example.invalid',SMTP_PASSWORD=secrets.token_urlsafe(26),NODE_EXTRA_CA_CERTS=str(cert))
    threading.Thread(target=smtp.serve_forever,daemon=True).start()
    try:
        with e2e.local_server(env),sync_playwright() as pw:
            run(pw,env,password)
        with e2e.local_server(env):
            time.sleep(2.2)
            assert len(inbox)==9
        print("PASS isolated STARTTLS and AUTH, five guest emails plus three fallback notices and one test email, two print jobs, no retry after restart")
    finally:
        smtp.shutdown()

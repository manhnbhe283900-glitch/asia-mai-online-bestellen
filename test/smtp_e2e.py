"""Loopback STARTTLS sink and production mail code. Never use a real mailbox."""
import os, shutil, ssl, threading, secrets, tempfile, subprocess, socketserver, sqlite3, time
from pathlib import Path
from uuid import uuid4
from email.parser import BytesParser
from email.policy import default
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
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
    test={'version':cfg['version'],'key':str(uuid4())}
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
    print("PASS isolated STARTTLS and AUTH, five guest emails plus three fallback notices and one test email, two print jobs")
    body['idempotencyKey']=secrets.token_hex(20)
    assert api.post('/api/orders',data=body).json()['status']=='pending'
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'))
    desk=browser.new_page(storage_state=api.storage_state())
    desk.set_default_timeout(10000)
    desk.goto(e2e.ORIGIN+e2e.ADMIN_PATH+'/#order-4')
    desk.get_by_text('Andere Abholzeit vorschlagen',exact=True).click()
    choice=(tomorrow+timedelta(minutes=30)).astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
    desk.get_by_label('Neue Abholzeit',exact=True).select_option(value=choice)
    desk.get_by_role('button',name='Vorschlag senden',exact=True).click()
    desk.get_by_role('button',name='Bestätigen',exact=True).click()
    accept=desk.get_by_role('button',name='Annehmen',exact=True)
    expect(accept).to_be_disabled()
    for _ in range(100):
        offers=[m for m in inbox if 'Vorschlag für Ihre Abholzeit' in str(m['Subject'])]
        if offers: break
        time.sleep(.15)
    assert len(offers)==1
    link=offers[0].get_body(('plain',)).get_content().splitlines()[-1]
    assert link.startswith(e2e.ORIGIN+'/#abholzeit-')
    phone=browser.new_page(viewport={'width':390,'height':844})
    phone.set_default_timeout(10000)
    phone.goto(link)
    expect(phone.get_by_text('13:30 Uhr',exact=False)).to_be_visible()
    phone.get_by_role('button',name='Neue Zeit bestätigen').click()
    expect(phone.get_by_role('status')).to_contain_text('zugestimmt')
    expect(accept).to_be_enabled()
    state=api.get('/api/admin/orders').json()
    assert len(state['jobs'])==2 and state['orders'][0]['dueAt']==choice and state['orders'][0]['status']=='pending'
    accept.click()
    for _ in range(100):
        if len(inbox)>=13: break
        time.sleep(.15)
    assert len(api.get('/api/admin/orders').json()['jobs'])==3
    assert len(set(m['Message-ID'] for m in inbox))==13
    assert '13:30 Uhr' in inbox[-1].get_body(('plain',)).get_content()
    browser.close()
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
            assert len(inbox)==13
        print("PASS fourth order, proposal from desktop, guest reply on phone, staff-only acceptance and third print job, no replay after restart")
    finally:
        smtp.shutdown()

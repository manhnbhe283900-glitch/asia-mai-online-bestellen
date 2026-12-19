#!/bin/bash
# Locate an existing self-test using IMAPS only. Never invoke the sender.
set -euo pipefail
set +x
[[ $EUID -eq 0 && ${1:-} =~ ^[0-9a-f]{8}$ && $# == 1 ]] || { echo 'Usage: mail-find.sh FIRST_8_HEX_OF_TEST_ID'; exit 1; }
systemd-run --quiet --collect --wait --pipe -p User=asia-mai -p WorkingDirectory=/ \
  -p EnvironmentFile=/etc/asia-mai/smtp.env -p NoNewPrivileges=yes -p ProtectSystem=strict \
  -p InaccessiblePaths=/var/lib/asia-mai -p RuntimeMaxSec=90 \
  /opt/asia-mai-node/bin/node --input-type=module - "$1" <<'NODE'
import {connect} from 'node:tls'
import {createInterface} from 'node:readline'
const {SMTP_HOST:host, SMTP_USER:user, SMTP_FROM:from, SMTP_PASSWORD:pass}=process.env
if(!/^mx[0-9]+\.netcup\.net$/.test(host)||!pass||user!==from||!/^info@[a-z0-9-]+\.de$/.test(user)) process.exit(1)
const prefix=process.argv[2]
let stage='TLS', n=0
const s=connect({host,port:993,servername:host,rejectUnauthorized:true,minVersion:'TLSv1.2'})
s.setTimeout(12000,()=>s.destroy(Error('timeout')))
s.on('error',()=>{})
const lines=createInterface({input:s,crlfDelay:Infinity})
lines.on('error',()=>lines.close())
const it=lines[Symbol.asyncIterator]()
async function read(){
  const {done,value}=await it.next()
  if(done||value.length>65536)throw Error()
  return value
}
async function command(op,login=false){
  const tag='A'+(++n)
  s.write(tag+' '+op+'\r\n')
  const rows=[]
  for(;;){
    const l=await read()
    if(login&&l.startsWith('+')){
      login=false
      s.write(Buffer.from('\0'+user+'\0'+pass).toString('base64')+'\r\n')
    }else if(l.startsWith(tag+' ')){
      if(!l.startsWith(tag+' OK'))throw Error()
      return rows
    }else if(l.startsWith('* ')) rows.push(l)
  }
}
try {
  if(!/^\* OK/i.test(await read()))throw Error()
  console.log('IMAPS TLS OK')
  stage='AUTH'
  await command('AUTHENTICATE PLAIN',true)
  console.log('IMAP LOGIN OK')
  stage='LIST'
  const boxes=new Map([['INBOX','INBOX']])
  for(const l of await command('LIST "" "*"')){
    const m=l.match(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/i)
    if(!m||/\\Noselect/i.test(m[1]))continue
    const name=m[2].replace(/^"|"$/g,'')
    if(!/^[a-z0-9_.\- /&]+$/i.test(name)||/^inbox$/i.test(name))continue
    if(/junk|spam|unerw.nsch|bulk/i.test(m[1]+' '+name))boxes.set(name,'SPAM')
    else if(/trash|deleted|papierkorb/i.test(m[1]+' '+name))boxes.set(name,'TRASH')
  }
  if(![...boxes.values()].includes('SPAM'))console.log('SPAM FOLDER NOT LISTED')
  for(const [name,label] of boxes){
    stage=label+' EXAMINE'
    await command('EXAMINE "' + name + '"')
    stage=label+' SEARCH'
    async function found(key){
      const rows=await command('UID SEARCH '+key)
      if(!rows.some(l=>/^\* SEARCH(?: |$)/i.test(l)))throw Error()
      return rows.some(l=>/^\* SEARCH +[1-9]/i.test(l))
    }
    const subject=await found('SUBJECT "ASIA MAI - SMTP-Test '+prefix+'"')
    const id=await found('HEADER Message-ID "'+prefix+'"')
    const other=!subject&&!id&&await found('SUBJECT "ASIA MAI - SMTP-Test"')
    console.log(label,'subject='+subject,'message-id='+id,other?'OTHER TEST SUBJECT FOUND':'')
  }
  s.end('LOGOUT1 LOGOUT\r\n')
} catch {
  console.error('IMAP CHECK FAILED AT '+stage)
  process.exitCode=2
} finally {
  lines.close()
  s.destroy()
}
NODE

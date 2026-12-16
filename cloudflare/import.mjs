import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';

const [, ,dir,mode='--check']=process.argv;
if(!dir||!['--check','--apply-staging'].includes(mode))throw Error('Indica la directory e --check o --apply-staging');
const hash=data=>createHash('sha256').update(data).digest('hex');
const rows=readFileSync(join(dir,'rows.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
const objects=new Set();
const tables=['accounts','campaigns','trainers','members','notes','messages','resources','audio_files'];
const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON;'+readFileSync(new URL('./migrations/0001_core.sql',import.meta.url),'utf8'));
const commands=[];
for(const [table,params] of rows){
  if(!tables.includes(table)||!Array.isArray(params))throw Error('Tabella o campi non validi');
  const sql='INSERT INTO '+table+' VALUES ('+params.map(()=>'?').join(',')+')';
  db.prepare(sql).run(...params);
  if(table==='resources'||table==='audio_files')objects.add(params.at(-2));
  if(table==='notes'&&hash(params[3])!==params[4])throw Error('Versione NOTE incoerente');
  commands.push({sql,params});
}
const bytes=key=>readFileSync(join(dir,'objects',key));
for(const key of objects){
  if(!/^[a-f0-9]{64}$/.test(key)||hash(bytes(key))!==key)throw Error('Oggetto mancante o corrotto');
}
console.log(rows.length+' righe verificate, '+objects.size+' oggetti verificati.');
if(mode==='--check')process.exit(0);
if(existsSync(join(dir,"incomplete")))throw Error("Esportazione di sola prova");
const {CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account,STAGING_D1_ID:id}=process.env;
if(!token||!/^[a-f0-9]{32}$/.test(account)||!/^[-a-f0-9]{36}$/.test(id))throw Error('Configurazione Cloudflare incompleta');
async function api(path,method='GET',body){
  const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{
    method,redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':Buffer.isBuffer(body)?'application/octet-stream':'application/json'},body});
  if(!res.ok)throw Error('Cloudflare HTTP '+res.status);
  return res;
}
const dest='/d1/database/'+id;
if((await (await api(dest)).json()).result?.name!=='pokelar-staging')throw Error('Database inatteso');
async function query(sql,params=[]){
  const data=await (await api(dest+'/query','POST',JSON.stringify({sql,params}))).json();
  if(!data.success||!data.result?.[0]?.success)throw Error('Importazione D1 interrotta');
  return data.result[0].results;
}
for(const table of tables)if((await query('SELECT 1 FROM '+table+' LIMIT 1')).length)throw Error('Usa un database di staging vuoto');
for(const key of objects){
  const path='/r2/buckets/pokelar-staging-private/objects/'+key;
  await api(path,'PUT',bytes(key));
  if(hash(Buffer.from(await (await api(path)).arrayBuffer()))!==key)throw Error('Verifica R2 fallita');
}
// Keep credentials disabled until all rows have been verified.
for(const {sql,params} of commands){
  if(sql.startsWith('INSERT INTO accounts '))params[6]=0;
  await query(sql,params);
}
for(const table of tables){
  const sql='SELECT count(*) n FROM '+table;
  if((await query(sql))[0].n!==db.prepare(sql).get().n)throw Error('Conteggio D1 errato');
}
await query('UPDATE accounts SET active=1');
console.log('Importazione in staging completata.');

import {readFileSync} from 'node:fs';
const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
const account=config.account_id,db=config.d1_databases[0].database_id;
if(!/^[a-f0-9]{32}$/.test(account)||!/^[-a-f0-9]{36}$/.test(db))throw Error('Configurazione non valida');
const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+db+'/query',{
  method:'POST',redirect:'error',headers:{Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
  body:JSON.stringify({sql:"SELECT 1 FROM accounts WHERE active=1 AND (SELECT count(*) FROM imports WHERE name IN ('stock','equipment'))<2 LIMIT 1"})
});
const data=await res.json();
if(!res.ok||!data.result?.[0]?.success)throw Error('Controllo staging fallito');
console.log(data.result[0].results.length?'stock':'no');

import {buildRequest, maxQuantity, receiptState, type Catalog, type CatalogItem} from '../ts/distribution';
let n=0;const eq=(a:unknown,b:unknown)=>{n++;if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(`Mismatch ${JSON.stringify(a)} vs ${JSON.stringify(b)}`)};
function fails(f:()=>unknown){let failed=false;try{f()}catch{failed=true}eq(failed,true)}
const row:CatalogItem={id:31,itemId:41,name:'Demo',stock:4,remainingLimit:2,unitPrice:10};
const catalog:Catalog={stationId:21,mode:'request',items:[row]};const key='synthetic_key_000001';
eq(maxQuantity(row),2);eq(maxQuantity({...row,stock:null,remainingLimit:null}),99);eq(maxQuantity({...row,stock:0}),0);eq(maxQuantity({...row,stock:-1}),0);eq(maxQuantity({...row,stock:1.5}),0);eq(maxQuantity({...row,remainingLimit:NaN}),0);
const r=buildRequest(catalog,31,2,'BORSA',key);eq(r,{requestKey:key,stationId:21,rowId:31,quantity:2,section:'BORSA',expectedUnitPrice:10});eq(buildRequest(catalog,31,2,'BORSA',key),r);
for(const q of [0,-1,3,1.5,NaN])fails(()=>buildRequest(catalog,31,q,'BORSA',key));fails(()=>buildRequest(catalog,32,1,'BORSA',key));fails(()=>buildRequest(catalog,31,1,'BORSA','x'));fails(()=>buildRequest({...catalog,stationId:0},31,1,'BORSA',key));fails(()=>buildRequest({...catalog,items:[{...row,unitPrice:-1}]},31,1,'BORSA',key));
for(const status of ['pending','applied','rejected','cancelled'] as const){const s=receiptState(r,{ok:true,requestKey:key,status});eq(s.status,status);eq(s.refreshInventory,status==='applied')}
fails(()=>receiptState(r,{ok:true,requestKey:'other',status:'applied'}));fails(()=>receiptState(r,{ok:true,requestKey:key,status:'approved'}));fails(()=>receiptState(r,{ok:false,requestKey:key,status:'applied'}));fails(()=>receiptState(r,null));
console.log(`TypeScript: ${n} assertions passed`);

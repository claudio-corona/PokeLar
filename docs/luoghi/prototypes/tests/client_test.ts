import {LocationClient,LocationApiError} from '../ts/client';
let n=0;
function eq(a:unknown,b:unknown,label:string){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label);n++;}
async function rejects(f:()=>Promise<unknown>,label:string){try{await f();}catch{n++;return;}throw Error(label);}
async function main(){
  const calls:{url:string;init?:RequestInit}[]=[];
  let response=()=>new Response(JSON.stringify({ok:true,status:'pending',requestId:1}),{status:202,headers:{'Content-Type':'application/json'}});
  const mock:typeof fetch=async (input,init)=>{calls.push({url:String(input),init});return response();};
  const client=new LocationClient('https://example.invalid',()=> 'synthetic-test',mock);
  const action={type:'collect_loot',requestKey:'test',expectedPositionRevision:8,lootId:41} as const;
  eq(await client.submit(action),{ok:true,status:'pending',requestId:1},'pending');eq(calls[0].url,'https://example.invalid/api/locations/me/actions','path');eq(JSON.parse(String(calls[0].init?.body)),action,'body');eq(calls[0].init?.redirect,'error','no redirect');eq(calls[0].init?.cache,'no-store','cache');
  response=()=>new Response(JSON.stringify({ok:true,unchanged:true}));await client.scene('a?&b');eq(calls.at(-1)?.url,'https://example.invalid/api/locations/me?version=a%3F%26b','encode version');
  const count=calls.length;for(const url of ['https://evil.invalid/api/locations/maps/1/image','//evil.invalid','/api/media/asset/1','/api/locations/maps/1/image?x=1'])await rejects(()=>client.mapImage(url),'reject path');eq(calls.length,count,'no token leak');
  response=()=>new Response('data',{headers:{'Content-Type':'image/png'}});eq((await client.mapImage('/api/locations/maps/1/image')).type,'image/png','allowed mime');
  response=()=>new Response('<svg/>',{headers:{'Content-Type':'image/svg+xml'}});await rejects(()=>client.mapImage('/api/locations/maps/1/image'),'SVG rejected');
  response=()=>new Response('secret details',{status:403});try{await client.scene();throw Error('not denied');}catch(e){eq(e instanceof LocationApiError&&e.status===403,true,'403');}
  await rejects(()=>new LocationClient('https://example.invalid',()=>null,mock).scene(),'no token');await rejects(()=>client.resolve(0,'approve'),'invalid ID');
  console.log(`Client: ${n} assertions passed`);
}
void main().catch(e=>{console.error(e);throw e;});

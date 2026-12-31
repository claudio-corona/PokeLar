import {itemMedicine,slugText} from './battle-medicine-rules.ts';
import {Hono} from 'hono';
import {ok,headers,type ApiEnv} from './http.ts';
import {fail} from './auth.ts';
import {masterMapAsset} from './locations.ts';
import {projection} from './devices.ts';
import {readTarget} from './target.ts';

export const resourcesRouter=new Hono<ApiEnv>();

resourcesRouter.get('/media/asset/:id',async(c,next)=>{
  const raw=c.req.path.split('/').at(-1)??'';
  if(c.req.raw.method!=='GET'||!/^[1-9]\d{0,14}$/.test(raw))return next();
  const image=await masterMapAsset(c.env.DB,c.env.MEDIA,c.get('member'),Number(raw));
  return image??next();
});

// Last read-only fallback for snapshots exported for this exact user and context.
resourcesRouter.get('*',async(c,next)=>{
  if(c.req.raw.method!=='GET')return next();
  const env=c.env,db=env.DB,m=c.get('member'),campaign=m.campaignId;
  const {account}=c.get('session'),path=c.req.path;
  const resource=await db.prepare(`SELECT object_key,mime FROM resources
    WHERE campaign=? AND account=? AND context=? AND route=?`).bind(campaign,account.id,m.revision,path).first<{object_key:string;mime:string}>();
  if(resource){
    const obj=await env.MEDIA.get(resource.object_key);
    if(!obj)fail(503,'RESOURCE_MISSING');
    if(path==='/master/bootstrap'){
      const data=await obj.json<{encyclopedias?:{items?:{dbId:number;id:string;imageUrl:string|null}[]}}>();
      const catalog=data.encyclopedias;
      if(Array.isArray(catalog?.items)&&await db.prepare("SELECT 1 FROM imports WHERE name='catalogMetadata'").first()){
        // D1 owns shared models. Imported icons still use the original account's media grants.
        const original=new Map(catalog.items.map(i=>[i.dbId,i]));
        const rows=await db.prepare("SELECT record FROM catalog_metadata WHERE kind='items' ORDER BY record->>'$.name' COLLATE NOCASE,id").all<{record:string}>();
        catalog.items=rows.results.map(({record})=>{
          const {modelRevision,...item}=JSON.parse(record);
          const old=original.get(item.dbId);
          const category=slugText(item.category??'');
          const isPokeball=['pokeballs','poke-balls','poke-ball','pokeball','sfere-poke'].includes(category)||
            (category==='customized'&&/(?:^|-)ball$/.test(item.id));
          const medicine=item.useProfile?.effects?.some?.((e:{requiresRest?:boolean})=>e?.requiresRest)?null:itemMedicine(item.name);
          const imageUrl=item.imageUrl??(old?.id===item.id?old?.imageUrl:null);
          return {...item,imageUrl:imageUrl||null,isFromCatalog:true,isPokeball,medicine,description:item.description??'',effect:item.effect??''};
        });
      }
      return ok({...data,...await projection(db,m),dexTarget:(await readTarget(db,m)).dexTarget});
    }
    return new Response(obj.body,{headers:{...headers,'content-type':resource.mime,'content-length':String(obj.size)}});
  }
  return next();
});

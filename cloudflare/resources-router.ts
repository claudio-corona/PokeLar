import {itemMedicine,slugText} from './battle-medicine-rules.ts';
import {Hono} from 'hono';
import {ok,headers,type ApiEnv} from './http.ts';
import {fail} from './auth.ts';
import {masterMapAsset} from './locations.ts';
import {projection} from './devices.ts';
import {readTarget} from './target.ts';
import {availableLegacyItemAssets,isLegacyItemAssetUrl,legacyItemAssetResponse} from './legacy-item-media.ts';

export const resourcesRouter=new Hono<ApiEnv>();

resourcesRouter.get('/media/asset/:id',async(c,next)=>{
  const raw=c.req.path.split('/').at(-1)??'';
  if(c.req.raw.method!=='GET'||!/^[1-9]\d{0,14}$/.test(raw))return next();
  const image=await masterMapAsset(c.env.DB,c.env.MEDIA,c.get('member'),Number(raw));
  if(image)return image;
  const itemImage=await legacyItemAssetResponse(c.env.DB,c.env.MEDIA,c.get('member'),c.get('session').account.id,raw);
  return itemImage??next();
});

// Last read-only fallback for snapshots exported for this exact user and context.
resourcesRouter.get('*',async(c,next)=>{
  if(c.req.raw.method!=='GET')return next();
  const env=c.env,db=env.DB,m=c.get('member'),campaign=m.campaignId;
  const {account}=c.get('session'),path=c.req.path;
  const exact=await db.prepare(`SELECT object_key,mime FROM resources
    WHERE campaign=? AND account=? AND context=? AND route=?`).bind(campaign,account.id,m.revision,path).first<{object_key:string;mime:string}>();
  // Shared campaign catalogs may be served from a same-campaign snapshot when an account
  // revision changed or a player joined after export; private/media routes remain strictly scoped.
  const resource=exact??(path==='/master/bootstrap'
    ? await db.prepare(`SELECT object_key,mime FROM resources
        WHERE campaign=? AND route='/master/bootstrap'
        ORDER BY (account=?) DESC,
          EXISTS(SELECT 1 FROM active_members am WHERE am.campaign=resources.campaign AND am.account=resources.account AND am.role=?) DESC,
          (context=?) DESC, rowid DESC
        LIMIT 1`).bind(campaign,account.id,m.role,m.revision).first<{object_key:string;mime:string}>()
    : null);
  if(resource){
    const obj=await env.MEDIA.get(resource.object_key);
    if(!obj)fail(503,'RESOURCE_MISSING');
    if(path==='/master/bootstrap'){
      const data=await obj.json<{
        campaignConfig?:Record<string,unknown>|null;
        encyclopedias?:{items?:{dbId:number;id:string;imageUrl:string|null}[]};
      }>();
      const catalog=data.encyclopedias;
      if(Array.isArray(catalog?.items)&&await db.prepare("SELECT 1 FROM imports WHERE name='catalogMetadata'").first()){
        // D1 owns shared models. Shared legacy /api/media/asset item icons are allowed
        // from same-campaign image resources; all other private media stays exact-scoped.
        const original=new Map(catalog.items.map(i=>[i.dbId,i]));
        const legacyAssets=exact?new Set<string>():await availableLegacyItemAssets(
          db,campaign,catalog.items.map(i=>i.imageUrl).filter(isLegacyItemAssetUrl)
        );
        const rows=await db.prepare("SELECT record FROM catalog_metadata WHERE kind='items' ORDER BY record->>'$.name' COLLATE NOCASE,id").all<{record:string}>();
        catalog.items=rows.results.map(({record})=>{
          const {modelRevision,...item}=JSON.parse(record);
          const old=original.get(item.dbId);
          const category=slugText(item.category??'');
          const isPokeball=['pokeballs','poke-balls','poke-ball','pokeball','sfere-poke'].includes(category)||
            (category==='customized'&&/(?:^|-)ball$/.test(item.id));
          const medicine=item.useProfile?.effects?.some?.((e:{requiresRest?:boolean})=>e?.requiresRest)?null:itemMedicine(item.name);
          const fallbackIcon=old?.id===item.id&&old?.imageUrl&&
            (exact||!isLegacyItemAssetUrl(old.imageUrl)||legacyAssets.has(old.imageUrl))?old.imageUrl:null;
          const imageUrl=item.imageUrl??fallbackIcon;
          return {...item,imageUrl:imageUrl||null,isFromCatalog:true,isPokeball,medicine,description:item.description??'',effect:item.effect??''};
        });
      }
      const campaignConfig=data.campaignConfig&&typeof data.campaignConfig==='object'
        ? (m.role==='master'?data.campaignConfig:{...data.campaignConfig,settings:[],updatedByEmail:null})
        : data.campaignConfig??null;
      const base=exact?{...data,campaignConfig}:{campaignConfig,encyclopedias:data.encyclopedias??null};
      let live:{moduleDefinitions:unknown[];moduleResponses:Record<string,unknown>;dexTarget:unknown};
      try{
        const [proj,target]=await Promise.all([projection(db,m),readTarget(db,m)]);
        live={...proj,dexTarget:target.dexTarget};
      }catch(error){
        const code=error instanceof Response&&error.status===403
          ? (await error.clone().json().catch(()=>null) as {code?:string}|null)?.code
          : null;
        if(m.role==='trainer'&&code==='DEVICE_OFF')live={moduleDefinitions:[],moduleResponses:{},dexTarget:null};
        else throw error;
      }
      return ok({...base,...live});
    }
    return new Response(obj.body,{headers:{...headers,'content-type':resource.mime,'content-length':String(obj.size)}});
  }
  return next();
});

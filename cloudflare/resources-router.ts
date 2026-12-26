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
      const data=await obj.json<object>();
      return ok({...data,...await projection(db,m),dexTarget:(await readTarget(db,m)).dexTarget});
    }
    if(path==='/admin/trainers'&&m.role==='master'){
      const data=await obj.json<{trainers:{id:number;hp_current:number;will_current:number}[]}>();
      const rows=await db.prepare(`SELECT trainer,json_extract(state,'$.trainer.hpCurrent') hp,
        (SELECT count(*) FROM json_each(state,'$.pokemon') WHERE value->>'$.values.isReserve'=0) active,
        (SELECT count(*) FROM json_each(state,'$.pokemon') WHERE value->>'$.values.isReserve'=1) reserve,
        json_extract(state,'$.trainer.willCurrent') will FROM roster WHERE campaign=?`).bind(campaign).all<{trainer:number;hp:number;will:number;active:number;reserve:number}>();
      const index=new Map(rows.results.map(r=>[r.trainer,r]));
      for(const t of data.trainers){
        const current=index.get(t.id);
        if(current){t.hp_current=current.hp;t.will_current=current.will;Object.assign(t,{team_count:current.active,reserve_count:current.reserve});}
      }
      return ok(data);
    }
    return new Response(obj.body,{headers:{...headers,'content-type':resource.mime,'content-length':String(obj.size)}});
  }
  return next();
});

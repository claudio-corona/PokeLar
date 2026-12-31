import {headers} from './http.ts';
import type {Member} from './auth.ts';

const ITEM_ASSET_RE=/^\/api\/media\/asset\/([1-9]\d{0,14})$/;
const ALLOWED_MIMES="('image/png','image/jpeg','image/webp','image/gif')";

export type BootstrapItem={dbId:number;id?:string;imageUrl?:string|null};

export function isLegacyItemAssetUrl(value:unknown):value is string{
  return typeof value==='string'&&ITEM_ASSET_RE.test(value.trim());
}

/** Read item icon metadata from the caller's exact /master/bootstrap snapshot,
 * falling back to another snapshot in the same campaign when the caller's
 * context revision changed or they joined after export. Never crosses campaigns. */
export async function campaignBootstrapItems(
  db:D1Database,
  media:R2Bucket|undefined,
  m:Member,
  account:string
):Promise<Map<number,BootstrapItem>>{
  const out=new Map<number,BootstrapItem>();
  if(!media)return out;
  const row=await db.prepare(`SELECT object_key FROM resources
    WHERE campaign=? AND route='/master/bootstrap'
    ORDER BY (account=? AND context=?) DESC,
      (account=?) DESC,
      EXISTS(SELECT 1 FROM active_members am WHERE am.campaign=resources.campaign AND am.account=resources.account AND am.role=?) DESC,
      (context=?) DESC, rowid DESC
    LIMIT 1`)
    .bind(m.campaignId,account,m.revision,account,m.role,m.revision)
    .first<{object_key:string}>();
  if(!row)return out;
  const obj=await media.get(row.object_key);
  if(!obj)return out;
  const data=await obj.json<{encyclopedias?:{items?:BootstrapItem[]}}>().catch(()=>null);
  for(const item of data?.encyclopedias?.items??[]){
    if(item&&typeof item.dbId==='number')out.set(item.dbId,item);
  }
  return out;
}

/** Return the set of legacy /api/media/asset/:id item URLs that are backed by an
 * image resource in the same campaign. */
export async function availableLegacyItemAssets(
  db:D1Database,
  campaignId:string,
  urls:string[]
):Promise<Set<string>>{
  const routes=[...new Set(urls.map(u=>u.trim()).filter(isLegacyItemAssetUrl).map(u=>u.slice(4)))];
  const out=new Set<string>();
  if(!routes.length)return out;
  const {results}=await db.prepare(`SELECT DISTINCT route FROM resources
    WHERE campaign=? AND mime IN ${ALLOWED_MIMES}
      AND route IN (SELECT value FROM json_each(?))`)
    .bind(campaignId,JSON.stringify(routes))
    .all<{route:string}>();
  for(const row of results)out.add('/api'+row.route);
  return out;
}

/** Serve a legacy /api/media/asset/:id icon to any active member of the same
 * campaign only when it is actively referenced as a shared catalog item icon
 * (never private portraits, screensavers, or reserved maps) and stored with an
 * allowed image MIME type. */
export async function legacyItemAssetResponse(
  db:D1Database,
  media:R2Bucket,
  m:Member,
  account:string,
  rawId:string
):Promise<Response|null>{
  if(!/^[1-9]\d{0,14}$/.test(rawId))return null;
  const url='/api/media/asset/'+rawId;
  const route='/media/asset/'+rawId;
  const file=await db.prepare(`SELECT object_key,mime FROM resources
    WHERE campaign=? AND route=? AND mime IN ${ALLOWED_MIMES}
    ORDER BY (account=? AND context=?) DESC, (account=?) DESC, (context=?) DESC, rowid DESC
    LIMIT 1`)
    .bind(m.campaignId,route,account,m.revision,account,m.revision)
    .first<{object_key:string;mime:string}>();
  if(!file)return null;

  const direct=await db.prepare(`SELECT 1 FROM catalog_metadata
    WHERE kind='items' AND record->>'$.imageUrl'=? LIMIT 1`)
    .bind(url).first();
  let authorized=Boolean(direct);
  if(!authorized){
    const items=await campaignBootstrapItems(db,media,m,account);
    const matching=[...items.values()].filter(i=>i.imageUrl===url);
    for(const item of matching){
      const meta=await db.prepare(`SELECT record->>'$.id' slug,record->>'$.imageUrl' imageUrl
        FROM catalog_metadata WHERE kind='items' AND id=?`)
        .bind(item.dbId).first<{slug:string|null;imageUrl:string|null}>();
      if(!meta)continue;
      if(meta.slug&&item.id&&meta.slug!==item.id)continue;
      if(!meta.imageUrl||meta.imageUrl===url){
        authorized=true;
        break;
      }
    }
  }
  if(!authorized)return null;

  const obj=await media.get(file.object_key);
  if(!obj)return null;
  return new Response(obj.body,{
    headers:{
      ...headers,
      'content-type':file.mime,
      'content-length':String(obj.size),
      'cache-control':'private, no-store'
    }
  });
}
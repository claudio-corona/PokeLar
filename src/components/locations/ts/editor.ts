import type {Id,Point} from './contracts';
/** Master-only local drafts. No implicit persistence; server validates again. */
export interface EditorArea {id:Id;locationId:Id;polygon:Point[];defaultVisible:boolean}
export interface EditorPoint {id:Id;kind:'poi'|'link_from'|'link_to';label:string;locationId:Id;mapId:Id|null;point:Point|null}
export interface EditorMap {id:Id;revision:string;areas:EditorArea[];points:EditorPoint[]}
export type EditorDraft =
 | {kind:'area';mapId:Id;baseRevision:string;areaId:Id|null;locationId:Id;polygon:Point[];defaultVisible:boolean}
 | {kind:'point';mapId:Id;baseRevision:string;item:EditorPoint;point:Point|null};
export type EditorChange =
 | {type:'delete_area';mapId:Id;baseRevision:string;areaId:Id}
 | {type:'save_area';mapId:Id;baseRevision:string;areaId:Id|null;locationId:Id;polygon:Point[];defaultVisible:boolean}
 | {type:'place_point';mapId:Id;baseRevision:string;kind:EditorPoint['kind'];id:Id;locationId:Id;point:Point};
const validId=(v:number)=>Number.isSafeInteger(v)&&v>0;
export function normalized(p:Point):Point {
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)throw new Error('INVALID_POINT');
 return {x:Math.round(p.x*1e8)/1e8,y:Math.round(p.y*1e8)/1e8};
}
type Grid=[bigint,bigint];
const grid=(p:Point):Grid=>[BigInt(Math.round(p.x*1e8)),BigInt(Math.round(p.y*1e8))];
const cross=(a:Grid,b:Grid,c:Grid)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const between=(a:bigint,b:bigint,c:bigint)=>(a<=c&&c<=b)||(b<=c&&c<=a);
const on=(a:Grid,b:Grid,c:Grid)=>cross(a,b,c)===0n&&between(a[0],b[0],c[0])&&between(a[1],b[1],c[1]);
const opp=(a:bigint,b:bigint)=>(a>0n&&b<0n)||(a<0n&&b>0n);
const intersects=(a:Grid,b:Grid,c:Grid,d:Grid)=>opp(cross(a,b,c),cross(a,b,d))&&opp(cross(c,d,a),cross(c,d,b))||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
export function validatePolygon(points:Point[]):Point[]{
 if(points.length<3||points.length>128)throw new Error('INVALID_POLYGON_SIZE');
 const norm=points.map(normalized),g=norm.map(grid),n=g.length;
 if(new Set(g.map(v=>v.join(':'))).size!==n)throw new Error('DUPLICATE_VERTEX');
 let area=0n;
 for(let i=0;i<n;i++){
  const a=g[i],b=g[(i+1)%n],c=g[(i+2)%n];area+=a[0]*b[1]-b[0]*a[1];
  if(cross(a,b,c)===0n&&(on(a,b,c)||on(b,c,a)))throw new Error('OVERLAPPING_EDGES');
  for(let j=i+1;j<n;j++)if(j!==i+1&&!(i===0&&j===n-1)&&intersects(a,b,g[j],g[(j+1)%n]))throw new Error('SELF_INTERSECTION');
 }
 if(area===0n)throw new Error('ZERO_AREA');return norm;
}
export function startArea(map:EditorMap,locationId:Id,areaId:Id|null=null):EditorDraft{
 if(!validId(map.id)||!validId(locationId))throw new Error('INVALID_ID');
 const old=areaId===null?null:map.areas.find(a=>a.id===areaId);
 if(areaId!==null&&(!old||old.locationId!==locationId))throw new Error('AREA_NOT_FOUND');
 return {kind:'area',mapId:map.id,baseRevision:map.revision,areaId,locationId,polygon:old?.polygon.map(normalized)??[],defaultVisible:old?.defaultVisible??false};
}
export function startPoint(map:EditorMap,item:EditorPoint):EditorDraft{
 if(!validId(map.id)||!validId(item.id)||!validId(item.locationId)||!map.points.some(p=>p.id===item.id&&p.kind===item.kind&&p.locationId===item.locationId&&p.mapId===item.mapId)||item.mapId!==null&&item.mapId!==map.id)throw new Error('POINT_NOT_IN_EDITOR');
 return {kind:'point',mapId:map.id,baseRevision:map.revision,item:{...item},point:item.point?normalized(item.point):null};
}
export function addPoint(draft:EditorDraft,p:Point):EditorDraft{
 const point=normalized(p);if(draft.kind==='point')return {...draft,point};
 if(draft.polygon.length>=128)throw new Error('TOO_MANY_VERTICES');
 if(draft.polygon.some(v=>v.x===point.x&&v.y===point.y))throw new Error('DUPLICATE_VERTEX');
 return {...draft,polygon:[...draft.polygon,point]};
}
export function undoVertex(draft:EditorDraft):EditorDraft{return draft.kind==='area'?{...draft,polygon:draft.polygon.slice(0,-1)}:{...draft,point:draft.item.point};}
export function buildChange(d:EditorDraft,map:EditorMap):EditorChange{
 if(d.mapId!==map.id||d.baseRevision!==map.revision)throw new Error('STALE_EDITOR');
 if(d.kind==='area')return {type:'save_area',mapId:d.mapId,baseRevision:d.baseRevision,areaId:d.areaId,locationId:d.locationId,polygon:validatePolygon(d.polygon),defaultVisible:d.defaultVisible};
 if(!d.point)throw new Error('MISSING_POINT');
 return {type:'place_point',mapId:d.mapId,baseRevision:d.baseRevision,kind:d.item.kind,id:d.item.id,locationId:d.item.locationId,point:normalized(d.point)};
}

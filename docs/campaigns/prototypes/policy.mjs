// Pure candidate reference; no DB, HTTP, auth token verification or writes.
export function createPolicy(){
  const allowed=new Set(["read","write","secret","catalog","player","managePlayers"]);
  const isActive=(u)=>u?.status==="active";
  const get=(rows,id)=>rows.find(r=>r.id===id);
  const admin=(state,uid)=>{const u=get(state.users,uid);return isActive(u)&&u.platformRole==="admin"};
  const member=(state,uid,cid)=>state.memberships.find(m=>m.userId===uid&&m.campaignId===cid);
  function context(state,uid,cid){
    const u=get(state.users,uid),c=get(state.campaigns,cid),m=member(state,uid,cid);
    if(!isActive(u)||!c||!m||m.status!=="active"||!["active","archived"].includes(c.status)||!["master","trainer"].includes(m.role))return null;
    if(m.role==="trainer"){
      const p=get(state.trainers,m.trainerId);
      if(c.status!=="active"||!p||p.campaignId!==cid||p.type!=="PG"||p.archived)return null;
    }
    return {userId:uid,campaignId:cid,role:m.role,trainerId:m.role==="trainer"?m.trainerId:null,accountRevision:u.revision,membershipRevision:m.revision,lifecycleRevision:c.revision,archived:c.status==="archived"};
  }
  function login(state,uid){
    const u=get(state.users,uid);
    if(!isActive(u))return {mode:"denied",admin:false,campaignIds:[]};
    const ids=state.campaigns.filter(c=>context(state,uid,c.id)).map(c=>c.id);
    return {mode:ids.length===0?"none":ids.length===1?"direct":"select",admin:admin(state,uid),campaignIds:ids};
  }
  function fresh(state,ctx){
    if(!ctx)return false;
    const c=context(state,ctx.userId,ctx.campaignId);
    return c!==null&&Object.keys(c).every(k=>c[k]===ctx[k]);
  }
  function can(state,ctx,cap){
    if(!allowed.has(cap)||!fresh(state,ctx))return false;
    if(cap==="read"||cap==="catalog")return true;
    if(cap==="secret")return ctx.role==="master";
    if(ctx.archived)return false;
    if(cap==="player")return ctx.role==="trainer";
    return ctx.role==="master";
  }
  function scoped(state,ctx,row,cap="read"){
    return can(state,ctx,cap)&&row!=null&&row.campaignId===ctx.campaignId;
  }
  function ownPG(state,ctx,pg){
    return can(state,ctx,"player")&&scoped(state,ctx,pg)&&pg.id===ctx.trainerId;
  }
  function nominate(state,uid,cid,target){
    return admin(state,uid)&&get(state.campaigns,cid)?.status==="active"&&isActive(get(state.users,target));
  }
  function assign(state,ctx,targetUserId,pgId){
    const m=member(state,targetUserId,ctx?.campaignId),p=get(state.trainers,pgId);
    return can(state,ctx,"managePlayers")&&m?.role==="trainer"&&["active","pending"].includes(m.status)&&isActive(get(state.users,targetUserId))&&p?.type==="PG"&&!p.archived&&scoped(state,ctx,p);
  }
  function itemVisible(state,ctx,item){
    return can(state,ctx,"catalog")&&item!=null&&((item.scope==="official"&&item.campaignId===null)||(item.scope==="campaign"&&item.campaignId===ctx.campaignId));
  }
  function editItem(state,uid,ctx,item){
    if(!item||ctx&&ctx.userId!==uid)return false;
    return item.scope==="official"&&item.campaignId===null?admin(state,uid):item.scope==="campaign"&&scoped(state,ctx,item,"write");
  }
  function catalog(state,ctx){
    return state.items.filter(i=>itemVisible(state,ctx,i)).map(i=>({id:i.id,slug:i.slug,name:i.name,scope:i.scope,campaignId:i.campaignId}));
  }
  const clone=v=>JSON.parse(JSON.stringify(v));
  function copyModel(state,uid,source,dest,newSlug,newId,expectedRevision){
    if(!admin(state,uid)||source?.scope!=="campaign"||source.kind!=="inventory"||source.campaignId===dest||source.revision!==expectedRevision||typeof newSlug!=="string"||!newSlug.trim()||typeof newId!=="string"||!newId||get(state.items,newId))return null;
    const a=context(state,uid,source.campaignId),b=context(state,uid,dest);
    if(!can(state,a,"write")||!can(state,b,"write")||get(state.items,source.id)!==source)return null;
    if(state.items.some(i=>i.slug===newSlug&&(i.scope==="official"||i.campaignId===dest)))return null;
    // Prototype supports only a sanitized definition with no unresolved local references.
    if(source.unresolvedReferences!==false||source.definition===undefined)return null;
    return {id:newId,slug:newSlug,name:source.name,scope:"campaign",campaignId:dest,kind:"inventory",revision:0,unresolvedReferences:false,definition:clone(source.definition)};
  }
  function duplicateDistribution(state,ctx,station,newId,expectedRevision){
    if(!scoped(state,ctx,station,"write")||station?.kind!=="distribution"||!Array.isArray(station.stock)||station.revision!==expectedRevision||!newId||newId===station.id||state.stations.some(s=>s.id===newId))return null;
    const seen=new Set(),rows=[];
    for(const row of station.stock){
      const item=get(state.items,row.itemId);
      if(!itemVisible(state,ctx,item)||seen.has(row.itemId)||!(row.quantity===null||Number.isSafeInteger(row.quantity)&&row.quantity>=0)||!row.config)return null;
      seen.add(row.itemId);rows.push({itemId:row.itemId,quantity:row.quantity,config:clone(row.config)});
    }
    return {id:newId,campaignId:station.campaignId,kind:"distribution",revision:0,modelId:station.modelId,locationId:null,policy:clone(station.policy),stock:rows};
  }
  function receiptReplay(state,ctx,receipt,requestKey,payloadHash){
    return can(state,ctx,"player")&&receipt?.campaignId===ctx.campaignId&&receipt.trainerId===ctx.trainerId&&receipt.actorUserId===ctx.userId&&receipt.requestKey===requestKey&&receipt.payloadHash===payloadHash&&receipt.status==="terminal";
  }
  function lifecycle(state,uid,cid,action,expectedRevision,gate){
    const c=get(state.campaigns,cid);
    if(!admin(state,uid)||!c||c.revision!==expectedRevision)return null;
    if(action==="archive"&&c.status==="active"&&gate?.quiescent===true)return "archived";
    if(action==="reopen"&&c.status==="archived")return "active";
    if(action==="delete"&&["active","archived"].includes(c.status)&&gate?.quiescent===true&&gate?.confirmed===true&&gate?.manifestVerified===true)return "deleting";
    return null;
  }
  function deletionPlan(state,uid,cid,rows,references,expectedRevision,gate){
    if(lifecycle(state,uid,cid,"delete",expectedRevision,gate)!=="deleting"||!Array.isArray(rows)||!Array.isArray(references))return null;
    // Illustrative normalized manifest only, not a DB deletion implementation.
    if(rows.some(r=>!["global","campaign"].includes(r.scope)||(r.scope==="campaign"&&!get(state.campaigns,r.campaignId))||(r.scope==="global"&&r.campaignId!==null)))return null;
    const target=new Set(rows.filter(r=>r.scope==="campaign"&&r.campaignId===cid).map(r=>r.id));
    if(references.some(r=>target.has(r.to)&&!target.has(r.from)))return null;
    return {campaignId:cid,deleteIds:[...target],preserveIds:rows.filter(r=>!target.has(r.id)).map(r=>r.id)};
  }
  return {admin,context,login,fresh,can,scoped,ownPG,nominate,assign,itemVisible,editItem,catalog,copyModel,duplicateDistribution,receiptReplay,lifecycle,deletionPlan};
}

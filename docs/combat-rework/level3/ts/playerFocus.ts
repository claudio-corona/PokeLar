import type {BattleStatus} from './abilityVisibility';
export type Member={key:string;own:boolean;active:boolean;hp?:number};
export type Reaction={id:string;targetKey?:string};
export type Snapshot={battleId:number;revision:number;status:BattleStatus;suspended?:boolean;activeKey:string|null;members:readonly Member[];reactions:readonly Reaction[]};
export type Focus={battleId:number;actorKey:string|null;targetKey:string|null;inspectedKey:string|null;followTurn:boolean;dirty:boolean;stale:boolean;seenTurn:string|null;seenRevision:number;reaction: {id:string;targetKey:string}|null};
const valid=(s:Snapshot,k:string|null)=>s.members.some(m=>m.key===k&&m.own&&m.active&&(m.hp===undefined||m.hp>0));
const activeOwn=(s:Snapshot)=>valid(s,s.activeKey)?s.activeKey:null;
const firstOwn=(s:Snapshot)=>s.members.find(m=>valid(s,m.key))?.key??null;
export function initialFocus(s:Snapshot):Focus{return {battleId:s.battleId,actorKey:activeOwn(s)??firstOwn(s),targetKey:null,inspectedKey:null,followTurn:true,dirty:false,stale:false,seenTurn:s.activeKey,seenRevision:s.revision,reaction:null};}
export function reconcile(f:Focus,s:Snapshot):Focus{
  if(f.battleId!==s.battleId)return initialFocus(s);
  const changed=s.activeKey!==f.seenTurn,revisionChanged=s.revision!==f.seenRevision;
  const reaction=f.reaction;
  const reactionValid=!!reaction&&valid(s,reaction.targetKey)&&s.reactions.some(r=>r.id===reaction.id&&r.targetKey===reaction.targetKey);
  const stale=f.stale||(f.dirty&&(changed||revisionChanged||!valid(s,f.actorKey)))||!!reaction&&!reactionValid;
  let actorKey=f.actorKey;
  if(!f.dirty&&!reaction){if(!valid(s,actorKey))actorKey=activeOwn(s)??firstOwn(s);else if(changed&&f.followTurn&&activeOwn(s))actorKey=activeOwn(s);}
  return {...f,actorKey,stale,seenTurn:s.activeKey,seenRevision:s.revision};
}
export function selectActor(f:Focus,s:Snapshot,key:string):Focus{
  if(!valid(s,key)||f.dirty||f.reaction)return f;
  return {...f,actorKey:key,targetKey:null,inspectedKey:null,stale:false};
}
export function inspectOrTarget(f:Focus,s:Snapshot,key:string,asTarget:boolean):Focus{
  if(!s.members.some(m=>m.key===key))return f;
  return asTarget?{...f,targetKey:key}:{...f,inspectedKey:key};
}
export function beginReaction(f:Focus,s:Snapshot,id:string,targetKey:string):Focus{
  // Explicit choice; caller must preserve or confirm discard of dirty ordinary form first.
  if(f.dirty||f.reaction||s.status!=='active'||s.suspended||!valid(s,targetKey)||!s.reactions.some(r=>r.id===id&&r.targetKey===targetKey))return f;
  return {...f,reaction:{id,targetKey},stale:false};
}
export function finish(f:Focus,s:Snapshot):Focus{
  return {...initialFocus(s),followTurn:f.followTurn,actorKey:(!f.followTurn&&valid(s,f.actorKey))?f.actorKey:activeOwn(s)??(valid(s,f.actorKey)?f.actorKey:firstOwn(s))};
}
/** Local gate only; engine-projected permission required, no inference from activeKey. */
export function canSubmit(f:Focus,s:Snapshot,serverAllows:boolean,allowDraft=false):boolean{
  if(f.battleId!==s.battleId||f.stale||f.seenRevision!==s.revision||s.suspended||!serverAllows)return false;
  if(s.status!=='active'&&!(allowDraft&&s.status==='draft'&&!f.reaction))return false;
  if(f.reaction){const r=f.reaction;return valid(s,r.targetKey)&&s.reactions.some(x=>x.id===r.id&&x.targetKey===r.targetKey);}
  return valid(s,f.actorKey);
}
/** Explicitly acknowledge a fresh server permission for the SAME draft actor/reaction.
 * Adapter must revalidate move, selected targets, costs and rolls first. */
export function acknowledgeRevalidation(f:Focus,s:Snapshot,serverAllows:boolean):Focus{
  if(f.battleId!==s.battleId||!serverAllows||s.status!=='active'||s.suspended)return f;
  if(f.reaction){const r=f.reaction;if(!valid(s,r.targetKey)||!s.reactions.some(x=>x.id===r.id&&x.targetKey===r.targetKey))return f;}
  else if(!valid(s,f.actorKey))return f;
  return {...f,stale:false,seenRevision:s.revision,seenTurn:s.activeKey};
}

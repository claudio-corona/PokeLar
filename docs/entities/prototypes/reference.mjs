function assert(ok,msg){if(!ok)throw Error(msg)}

function evaluateSimplePuzzle(kind,p,s,inventory={}){
  const fail=(reason)=>({ok:false,reason});
  const pass=()=>({ok:true});
  const finite=x=>typeof x==="number"&&Number.isFinite(x);
  const sameKeys=(a,b)=>a&&typeof a==="object"&&!Array.isArray(a)&&Object.keys(a).length===b.length&&b.every(k=>Object.hasOwn(a,k));
  const nonempty=a=>Array.isArray(a)&&a.length>0;
  const exact=(a,b)=>nonempty(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
  if(kind==="memory_sequence"||kind==="genetic_recomposition")return exact(p.expected,s.sequence)?pass():fail("sequence");
  if(kind==="cipher_decode"){const norm=x=>typeof x==="string"?x.trim().toUpperCase():"";return norm(p.phrase)&&norm(p.phrase)===norm(s.decodedText)?pass():fail("phrase")}
  if(kind==="mastermind"){
    if(!nonempty(p.solution)||!nonempty(p.symbols)||!Array.isArray(s.guess)||s.guess.length!==p.solution.length||[...s.guess,...p.solution].some(x=>!p.symbols.includes(x)))return fail("symbols");
    let exact=0,partial=0;const left=[],right=[];
    for(let i=0;i<p.solution.length;i++)if(p.solution[i]===s.guess[i])exact++;else{left.push(p.solution[i]);right.push(s.guess[i])}
    for(const g of right){const i=left.indexOf(g);if(i>=0){partial++;left.splice(i,1)}}
    return {ok:exact===p.solution.length,exact,partial};
  }
  if(kind==="data_reconstruction")return Number.isSafeInteger(p.length)&&p.length>0&&Array.isArray(s.order)&&s.order.length===p.length&&s.order.every((v,i)=>v===i)?pass():fail("order");
  if(kind==="frequency_sync")return finite(p.tolerance)&&p.tolerance>=0&&["frequency","amplitude","phase"].every(k=>finite(s[k])&&finite(p.target[k])&&Math.abs(s[k]-p.target[k])<=p.tolerance)?pass():fail("frequency");
  if(kind==="flow_balancing"){
    if(!nonempty(p.circuits)||!finite(p.budget)||p.budget<0||!sameKeys(s.allocations,p.circuits.map(c=>c.id)))return fail("configuration");
    let total=0;for(const c of p.circuits){const v=s.allocations[c.id];if(!finite(v)||!finite(c.min)||!finite(c.max)||c.min<0||c.max<c.min||v<c.min||v>c.max||(c.target!==undefined&&v!==c.target))return fail("allocation");total+=v}
    return total<=p.budget?pass():fail("budget");
  }
  if(kind==="system_repair"){
    if(!nonempty(p.slots))return fail("configuration");
    const required=p.slots.filter(x=>x.damaged);
    if(!required.length||!sameKeys(s.installed,required.map(x=>x.id)))return fail("slots");
    const used={};
    for(const slot of required){const id=s.installed[slot.id],item=Object.hasOwn(inventory,id)?inventory[id]:null;if(!item||item.state!=="intact"||!Number.isSafeInteger(item.available)||item.available<1||!(item.catalogId===slot.catalogId||(slot.tag&&item.tags?.includes(slot.tag))))return fail("item");used[id]=(used[id]||0)+1;if(used[id]>item.available)return fail("quantity")}
    return pass();
  }
  // These modes must not be decided from client counters. No fake temporal verification.
  if(kind==="energy_stabilization"||kind==="timing_precision")return {ok:false,reason:"server-evidence-or-master-required"};
  return fail("unsupported");
}

function evaluateCircuitFixture(grid,overrides={},inventory={}){
  const bad=reason=>({ok:false,reason});
  if(!Number.isInteger(grid.rows)||!Number.isInteger(grid.cols)||grid.rows<1||grid.cols<1||grid.rows*grid.cols>256||!Array.isArray(grid.cells))return bad("grid");
  const map=new Map(),types=["source","destination","conductor","switch","damaged","empty","slot","elemental_cell","resistor","converter","battery","accumulator","diverter"],dirs=["N","E","S","W"],deltas=[[-1,0],[0,1],[1,0],[0,-1]],rotations=[0,90,180,270];
  const energies=["standard","psico","fuoco","elettro"];const finite=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
  for(const raw of grid.cells){
    const key=`${raw.row},${raw.col}`;if(!Number.isInteger(raw.row)||!Number.isInteger(raw.col)||raw.row<0||raw.col<0||raw.row>=grid.rows||raw.col>=grid.cols||map.has(key)||!types.includes(raw.type)||!rotations.includes(raw.rotation))return bad("cell");
    const o=Object.hasOwn(overrides,key)?overrides[key]:{};if(!o||typeof o!=="object"||Object.keys(o).some(k=>!["rotation","switchClosed","insertedItemId"].includes(k))||raw.locked&&Object.keys(o).length)return bad("override");
    if(o.rotation!==undefined&&(!rotations.includes(o.rotation)||["empty","damaged","source","destination"].includes(raw.type)))return bad("rotation");
    if(o.switchClosed!==undefined&&(raw.type!=="switch"||typeof o.switchClosed!=="boolean"))return bad("switch");
    if(o.insertedItemId!==undefined&&!["slot","elemental_cell"].includes(raw.type))return bad("slot");
    const c={...raw,...o};
    if([c.energyType,c.requiredType,c.convertToType].some(x=>x!==undefined&&!energies.includes(x))||[c.energyAmount,c.requiredAmount].some(x=>x!==undefined&&!finite(x)))return bad("energy");
    if(c.shape&&!["straight","corner","tee","cross"].includes(c.shape))return bad("shape");
    if(c.insertedItemId!==undefined){const i=Object.hasOwn(inventory,c.insertedItemId)?inventory[c.insertedItemId]:null;if(!i||i.available<1||i.state!=="intact"||!finite(i.energyOutput)||i.energyOutput<=0||!energies.includes(i.energyType)||c.acceptedTag&&!i.tags?.includes(c.acceptedTag))return bad("item")}
    let ports;
    if(["empty","damaged"].includes(c.type)||c.type==="switch"&&c.switchClosed===false||["slot","elemental_cell"].includes(c.type)&&!c.insertedItemId)ports=[];
    else if(["source","destination","slot","elemental_cell"].includes(c.type)||c.shape==="cross")ports=[0,1,2,3];
    else {const basis=c.type==="diverter"||c.shape==="corner"?[0,1]:c.type==="switch"?[0,2]:c.shape==="tee"?[0,1,2]:!c.shape&&["resistor","converter","battery","accumulator"].includes(c.type)?[0,1,2,3]:[0,2];ports=basis.map(n=>(n+c.rotation/90)%4)}
    map.set(key,{...c,ports});
  }
  if(Object.keys(overrides).some(k=>!map.has(k)))return bad("unknown-cell");
  const sources=[...map.entries()].filter(([,c])=>c.type==="source"||(["slot","elemental_cell"].includes(c.type)&&c.insertedItemId));
  const targets=[...map.entries()].filter(([,c])=>c.type==="destination");
  if(sources.length!==1||!targets.length)return bad("unsupported-source-count-or-no-target");
  const [start,src]=sources[0];const item=src.insertedItemId?inventory[src.insertedItemId]:null;
  const reached=new Map();let cycle=false;
  function walk(key,parent,power,type){
    if(reached.has(key)){cycle=true;return}
    const c=map.get(key);reached.set(key,{power,type});
    if(c.type==="destination")return;
    if(c.type==="converter"&&c.convertToType)type=c.convertToType;
    if(c.type==="resistor")power=Math.max(10,power-20);
    if(["battery","accumulator"].includes(c.type))power=Math.min(200,power+25);
    for(const d of c.ports){const [dr,dc]=deltas[d],k=`${c.row+dr},${c.col+dc}`;if(k!==parent&&map.get(k)?.ports.includes((d+2)%4))walk(k,key,power,type)}
  }
  walk(start,null,item?.energyOutput??src.energyAmount??100,item?.energyType??src.energyType??"standard");
  if(cycle)return bad("unsupported-cycle");
  let satisfied=0;for(const [k,c] of targets){const r=reached.get(k);if(r&&r.power>=(c.requiredAmount??40)&&(!c.requiredType||c.requiredType==="standard"||r.type===c.requiredType))satisfied++}
  return {ok:satisfied===targets.length,satisfied,total:targets.length};
}

function checkMachineFixture(config,attempt,inventory={}){
  const bad=reason=>({ok:false,reason});const ids=config.elements.map(x=>x.id);
  if(new Set(ids).size!==ids.length)return bad("duplicate");
  const byId=new Map(config.elements.map(e=>[e.id,e]));
  if(Object.keys(attempt.values||{}).some(k=>!byId.has(k)))return bad("unknown-control");
  const stack=new Set(),memo=new Map(),used={};let invalid=false;
  for(const e of config.elements){
    if(e.linkedKnobId&&byId.get(e.linkedKnobId)?.type!=="knob")return bad("link");
    if((e.requiresElementIds||[]).some(id=>!byId.has(id)))return bad("prerequisite");
    if(e.type==="slot"&&attempt.slots?.[e.id]){const k=attempt.slots[e.id];used[k]=(used[k]||0)+1}
  }
  if(Object.entries(used).some(([k,n])=>!Object.hasOwn(inventory,k)||inventory[k].available<n))return bad("quantity");
  function ready(id){
    if(memo.has(id))return memo.get(id);if(stack.has(id)){invalid=true;return false}stack.add(id);const e=byId.get(id);let ok=true;
    for(const d of e.requiresElementIds||[])if(!ready(d))ok=false;
    if(e.type==="lever")ok=ok&&attempt.values?.[id]===true;
    if(e.type==="knob"){const v=attempt.values?.[id];ok=ok&&typeof v==="number"&&Number.isFinite(v)&&v>=e.min&&v<=e.max}
    if(e.type==="gauge")ok=ok&&ready(e.linkedKnobId);
    if(e.type==="slot"){const k=attempt.slots?.[id],i=k&&Object.hasOwn(inventory,k)?inventory[k]:null;ok=ok&&!!i&&i.state==="intact"&&(i.catalogId===e.catalogId||e.tag&&i.tags?.includes(e.tag))}
    if(e.type==="circuit")ok=ok&&attempt.circuitResults?.[id]===true; // trusted result from independent server validation, not raw client payload
    stack.delete(id);memo.set(id,ok);return ok;
  }
  for(const e of config.elements)ready(e.id);
  if(invalid)return bad("cycle");
  return {ok:config.elements.filter(e=>e.requiredForStart).every(e=>memo.get(e.id)===true),ready:Object.fromEntries(memo)};
}

function documentPolicy(ctx,doc,now){
  const access=ctx.authenticated===true&&ctx.sameRoom===true&&ctx.entityAccess===true&&ctx.activeBattle!==true&&ctx.revoked!==true;
  const visible=access&&doc.titleAuthorized===true;
  const reading=visible&&doc.readAuthorized===true&&(doc.expiresAt===undefined||now<doc.expiresAt);
  return {visible,read:reading,copyRequest:reading&&doc.copyAllowed===true,acquired:ctx.archiveAssigned===true}; // acquisition existing ACL independent of terminal
}

function approveOutcome(state,request,ctx){
  // Simplified transaction oracle, no real DB or permission implementation.
  if(ctx.role!=="master")return {ok:false,reason:"role",state};
  if(Object.hasOwn(state.receipts,request.id))return state.receipts[request.id]===request.signature?{ok:true,replay:true,state}:{ok:false,reason:"conflict",state};
  if(!ctx.authorized||ctx.revision!==state.revision||request.revision!==state.revision||request.status!=="pending")return {ok:false,reason:"stale",state};
  if(!["approve","reject"].includes(request.decision))return {ok:false,reason:"decision",state};
  if(request.decision==="reject")return {ok:true,state:{...state,receipts:{...state.receipts,[request.id]:request.signature}}};
  if(!["on","off"].includes(request.power)||!Number.isSafeInteger(request.consume)||request.consume<0||request.consume>state.quantity)return {ok:false,reason:"effect",state};
  return {ok:true,state:{...state,power:request.power,quantity:state.quantity-request.consume,revision:state.revision+1,receipts:{...state.receipts,[request.id]:request.signature}}};
}

export {assert,evaluateSimplePuzzle,evaluateCircuitFixture,checkMachineFixture,documentPolicy,approveOutcome};

// Pure TypeScript port of foraging rules from public/api/campaign_cf_rules.php.
// Zero DB/PDO/network/filesystem/implicit RNG access and zero input mutation.

import {evaluateCraftRoll,type CraftRollResult} from './battle-craft-rules.ts';

export type ForageSlot={
  d10:number;
  quantity:number;
  slug?:string;
  group?:string;
};

export type ForageData={
  profiles:Readonly<Record<string,{activity:string;tiers:Readonly<Record<string,readonly ForageSlot[]>>}>>;
  activity_rules:Readonly<Record<string,{max_ut:number;attribute:string;skill:string}>>;
  targeted:{min_ut:number;max_ut:number};
  rare_policy:{never_random_slugs:readonly string[]};
  rare_families:Readonly<Record<string,{slugs:readonly string[];groups:readonly string[]}>>;
  groups:Readonly<Record<string,readonly string[]>>;
  time_bonus_by_ut:Readonly<Record<string,number>>;
};

export type ForageTierRow={
  slot:number;
  quantity:number;
  members:string[];
};

export type ForagePlan={
  profile:string;
  activity:string;
  costUT:number;
  target:string|null;
  targetMinimum:number|null;
  attribute:string;
  skill:string;
  timeBonus:number;
  remainingAfter:number|null;
  tiers:Record<number,ForageTierRow[]>;
};

export type ForageDraw={
  tier:number;
  slot:number|null;
  slug:string|null;
  quantity:number;
};

export function planForage(opts:{
  data:ForageData;
  profile:string;
  activity:string;
  ut:number;
  target?:string|null;
  enabledRare?:readonly string[];
  excluded?:readonly string[];
  remaining?:number|null;
}):{ok:true;plan:ForagePlan}|{ok:false;code:400|409;reason:string}{
  const {data,profile,activity,ut,target=null,enabledRare=[],excluded=[],remaining=null}=opts;
  const p=data.profiles[profile];
  const rule=data.activity_rules[activity];
  if(
    !p||!rule||p.activity!==activity||
    !Number.isInteger(ut)||ut<1||ut>rule.max_ut||
    (target!==null&&(ut<data.targeted.min_ut||ut>data.targeted.max_ut))
  ){
    return {ok:false,code:400,reason:'Ricerca non disponibile.'};
  }
  if(remaining!==null&&(remaining<0||ut>remaining)){
    return {ok:false,code:409,reason:'Risorse del luogo esaurite.'};
  }
  if(enabledRare.some((fam)=>!Object.prototype.hasOwnProperty.call(data.rare_families,fam))){
    return {ok:false,code:400,reason:'Famiglia rara non valida.'};
  }

  const blocked=new Set<string>([...excluded,...data.rare_policy.never_random_slugs]);
  const enabledSet=new Set<string>(enabledRare);
  const rareBySlug=new Map<string,string[]>();
  for(const [family,def] of Object.entries(data.rare_families)){
    const members=[...def.slugs];
    for(const g of def.groups){
      members.push(...(data.groups[g]??[]));
    }
    for(const slug of members){
      const list=rareBySlug.get(slug)??[];
      list.push(family);
      rareBySlug.set(slug,list);
    }
  }

  const tiers:Record<number,ForageTierRow[]>={};
  let targetMinimum:number|null=null;
  let any=false;

  for(const [tierKey,rows] of Object.entries(p.tiers)){
    const tierNum=Number.parseInt(tierKey,10);
    const eligible:ForageTierRow[]=[];
    for(const slot of rows){
      let members=slot.group!==undefined?[...(data.groups[slot.group]??[])]:[String(slot.slug??'')];
      members=members.filter((slug)=>{
        if(!slug||blocked.has(slug)) return false;
        const requiredFamilies=rareBySlug.get(slug)??[];
        return requiredFamilies.every((fam)=>enabledSet.has(fam));
      });
      if(target!==null){
        members=members.includes(target)?[target]:[];
      }
      if(members.length>0){
        eligible.push({slot:slot.d10,quantity:slot.quantity,members});
      }
    }
    tiers[tierNum]=eligible;
    if(eligible.length>0){
      any=true;
      if(target!==null&&targetMinimum===null) targetMinimum=tierNum;
    }
  }

  if(!any){
    return {ok:false,code:409,reason:'Nessuna risorsa disponibile per la ricerca.'};
  }

  return {
    ok:true,
    plan:{
      profile,
      activity,
      costUT:ut,
      target,
      targetMinimum,
      attribute:rule.attribute,
      skill:rule.skill,
      timeBonus:data.time_bonus_by_ut[String(ut)]??0,
      remainingAfter:remaining===null?null:remaining-ut,
      tiers,
    },
  };
}

export function resolveForageOutcome(opts:{
  plan:ForagePlan;
  pool:number;
  mode:string;
  evidence:unknown;
  draw:(max:number)=>number;
  willBonusSuccesses?:number;
}):{
  ok:false;code:400|500;reason:string
}|{
  ok:true;
  roll:CraftRollResult;
  draws:ForageDraw[];
  outputs:Record<string,number>;
  remainingAfter:number|null;
  status:'succeeded'|'failed';
}{
  const {plan,pool,mode,evidence,draw,willBonusSuccesses=0}=opts;
  const evaluated=evaluateCraftRoll(pool,mode,evidence);
  if(!evaluated.ok) return evaluated;
  const successes=(evaluated.roll.successes??0)+Math.max(0,willBonusSuccesses);
  const roll:CraftRollResult={...evaluated.roll,successes};
  const loot=drawForageLoot(successes,plan,draw);
  if(!loot.ok)return loot;
  return {...loot,roll,remainingAfter:plan.remainingAfter,
    status:Object.keys(loot.outputs).length?'succeeded':'failed'};
}

// The random source returns a one-based index. Digital rolls stay on the Worker.
export function drawForageLoot(successes:number,plan:Pick<ForagePlan,'costUT'|'target'|'tiers'>,draw:(max:number)=>number){
  let tier=Math.min(6,successes);
  const loot:Record<string,number>={};
  const draws:ForageDraw[]=[];

  if(tier>0){
    if(plan.target!==null){
      while(tier>0&&!(plan.tiers[tier]?.length)) tier--;
    }
    const rows=tier>0?(plan.tiers[tier]??[]):[];
    for(let i=0;i<plan.costUT;i++){
      if(!rows.length){
        draws.push({tier:Math.min(6,successes),slot:null,slug:null,quantity:0});
        continue;
      }
      const rowPick=draw(rows.length);
      if(!Number.isInteger(rowPick)||rowPick<1||rowPick>rows.length){
        return {ok:false,code:500,reason:'Invalid random source'} as const;
      }
      const row=rows[rowPick-1];
      let slugPick=1;
      if(row.members.length>1){
        slugPick=draw(row.members.length);
        if(!Number.isInteger(slugPick)||slugPick<1||slugPick>row.members.length){
          return {ok:false,code:500,reason:'Invalid random source'} as const;
        }
      }
      const slug=row.members[slugPick-1];
      loot[slug]=(loot[slug]??0)+row.quantity;
      draws.push({tier,slot:row.slot,slug,quantity:row.quantity});
    }
  }

  return {ok:true as const,outputs:loot,draws};
}

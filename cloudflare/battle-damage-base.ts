// Pure TypeScript port of pokelar_battle_damage_base from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey} from './battle-rules.ts';
import {isSupportMove} from './battle-held-passives.ts';
import {battleFormulaPool} from './battle-formulas.ts';
import {logSimpleBase,type BaseBreakdownEntry} from './battle-log-details.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';

export type DamageBaseResult={
  base:number|null;
  lucky:{power:number;included:number}|null;
  baseTrace:BaseBreakdownEntry[];
};

export function computeDamageBase(opts:{
  state:{
    round?:number;
    terrainSuppressed?:boolean;
    damageMode?:string;
    effects?:Readonly<Record<string,{kind?:string;name?:string;fieldRule?:{moveType?:string}}>>;
    participants?:Readonly<Record<string,{pokemonId?:number|null}>>;
    combatEffects?:Readonly<Record<string,{recordedMoves?:Readonly<Record<string,number>>}>>;
    closeout?:Readonly<Record<string,{powerZero?:Readonly<Record<string,boolean>>}>>;
    typePowerSuppressedMoveTypes?:readonly string[];
  };
  move:{
    type?:string;
    category?:string;
    damageFormula?:string|null;
    typelessManeuver?:boolean;
    closeoutBidePool?:unknown;
  };
  rules:MoveMechanicsRules&{
    power?:number|string|null;
    heldPowerNeedsMaster?:boolean;
    heldPowerDelta?:number;
    closeoutMode?:Readonly<Record<string,string>>;
  };
  attacker:Record<string,unknown>&{
    dbId?:number|null;
    stats?:Readonly<Record<string,number|string|null|undefined>>;
  };
}):DamageBaseResult{
  const {state,move,rules,attacker}=opts;
  if(rules.heldPowerNeedsMaster){
    return {base:null,lucky:null,baseTrace:[]};
  }
  let formula=move.damageFormula??null;
  let power:number|string|null=rules.power??null;
  const moveType=typeKey(String(move.type??''));
  let suppressPower=activeTerrainType(state)==='fairy'&&moveType==='dragon';
  if(moveType&&state.typePowerSuppressedMoveTypes?.includes(moveType)){
    suppressPower=true;
  }
  if(suppressPower&&formula){
    formula=formula.replace(/(?<![\p{L}\p{N}])\d+(?![\p{L}\p{N}])/gu,'0');
    power=0;
  }

  let base=battleFormulaPool(formula,attacker,power);
  let effectivePower:number|string|null=power;

  if(!suppressPower){
    for(const override of listMoveMechanics(rules,'powerOverride')){
      const condSlug=(override.condition as {slug?:string}|undefined)?.slug;
      const newPower=override.power;
      if(!condSlug||typeof newPower!=='number') continue;
      for(const [key,participant] of Object.entries(state.participants??{})){
        if((participant.pokemonId??null)!==(attacker.dbId??null)) continue;
        if(state.combatEffects?.[key]?.recordedMoves?.[condSlug]===state.round){
          if(base!==null&&power!==null&&power!==''&&Number.isFinite(Number(power))){
            base+=newPower-Number(power);
            effectivePower=newPower;
          }
          break;
        }
      }
    }
  }

  const lowerFormula=(formula??'').toLowerCase();
  if(base!==null&&!lowerFormula.includes('potenza')&&!lowerFormula.includes('power')){
    base+=rules.heldPowerDelta??0;
  }

  let lucky:{power:number;included:number}|null=null;
  const effPowerStr=effectivePower===null?'':String(effectivePower);
  const hasCloseoutPool=Boolean(rules.closeoutMode?.closeoutPool||listMoveMechanics(rules,'closeoutPool').length);
  if(
    (state.damageMode??'standard')==='lucky'&&
    base!==null&&
    /^\d+$/.test(effPowerStr)&&
    !move.typelessManeuver&&
    !isSupportMove(move)&&
    move.closeoutBidePool===undefined&&
    !hasCloseoutPool&&
    formula
  ){
    const parts=/^(.+?)\s*\+\s*(?:\d+|potenza|power)\s*$/iu.exec(formula);
    if(parts){
      const dice=battleFormulaPool(parts[1],attacker);
      if(dice!==null){
        const dbKey=String(attacker.dbId??0);
        const zero=Boolean(moveType&&state.closeout?.[dbKey]?.powerZero?.[moveType]);
        lucky={power:suppressPower||zero?0:Number(effPowerStr),included:base-dice};
      }
    }
  }

  const baseTrace=logSimpleBase(formula,attacker,power,base);
  return {base,lucky,baseTrace};
}

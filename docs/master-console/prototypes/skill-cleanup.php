<?php
declare(strict_types=1);
// Isolated candidate from v2. Caller must supply the canonical skill resolver.
// No DB, API, side effects or application includes. Warnings require full rollback.
function pokelar_removed_pokemon_skill(string $key): bool {
    return in_array(pokelar_skill_key($key), ['empathy','medicine'], true);
}
function pokelar_filter_removed_pokemon_skills(array $skills): array {
    return array_filter($skills, static fn($key):bool=>!pokelar_removed_pokemon_skill((string)$key), ARRAY_FILTER_USE_KEY);
}
function pokelar_plan_pokemon_skill_cleanup(array $skills, array $state): array {
    $removed=[]; $refund=0; $warnings=[];
    foreach (['empathy','medicine'] as $id) {
        $matches=[];
        foreach ($skills as $key=>$v) if (pokelar_skill_key((string)$key)===$id) $matches[(string)$key]=$v;
        $allocated=$state['allocated']['skills']??[];
        $allocationMatches=[];
        foreach ($allocated as $key=>$v) if(pokelar_skill_key((string)$key)===$id) $allocationMatches[(string)$key]=$v;
        if (!$matches&&!$allocationMatches) continue;
        $raw=$matches[$id]??($matches?reset($matches):null);
        $allocation=$allocationMatches[$id]??($allocationMatches?reset($allocationMatches):0);
        if (($raw!==null&&!preg_match('/^\d+$/D',(string)$raw))||!preg_match('/^\d+$/D',(string)$allocation)||($raw===null&&(int)$allocation>0)||(int)$allocation>(int)$raw||count(array_unique(array_map('strval',$matches)))>1||count(array_unique(array_map('strval',$allocationMatches)))>1) {
            $warnings[]="Valori discordanti per $id: verifica manuale.";continue;
        }
        $refund+=(int)$raw; $removed[$id]=['stored'=>$matches,'allocated'=>$allocationMatches,'refund'=>(int)$raw];
        foreach(array_keys($matches) as $k) unset($skills[$k]);
        foreach(array_keys($allocationMatches) as $k) unset($state['allocated']['skills'][$k]);
    }
    if($refund>0){$state['pending']=($state['pending']??[])+['attributes'=>0,'social'=>0,'skills'=>0];$state['pending']['skills']=(int)$state['pending']['skills']+$refund;}
    return ['skills'=>$skills,'state'=>$state,'refund'=>$refund,'removed'=>$removed,'warnings'=>$warnings];
}

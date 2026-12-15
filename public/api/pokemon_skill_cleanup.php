<?php
declare(strict_types=1);

// MC02: canonical aliases stay available to trainers and for legacy audit.
function pokelar_removed_pokemon_skill(string $key): bool
{
    return in_array(pokelar_skill_key($key),['empathy','medicine'],true);
}

function pokelar_filter_removed_pokemon_skills(array $skills): array
{
    return array_filter($skills,static fn($key):bool=>!pokelar_removed_pokemon_skill((string)$key),ARRAY_FILTER_USE_KEY);
}

function pokelar_assert_pokemon_skill_input(mixed $skills): void
{
    if (!is_array($skills)) throw new DomainException('Competenze Pokémon non valide.');
    if (pokelar_filter_removed_pokemon_skills($skills)!==$skills)
        throw new DomainException('Empatia e Medicina sono competenze degli Allenatori, non dei Pokémon.');
}

function pokelar_skill_cleanup_uint(mixed $value): ?int
{
    if (is_int($value)) return $value>=0 ? $value : null;
    if (!is_string($value)||!preg_match('/^(0|[1-9][0-9]*)$/D',$value)) return null;
    $int=filter_var($value,FILTER_VALIDATE_INT,['options'=>['min_range'=>0]]);
    return $int===false ? null : $int;
}

// Pure planner. Any ambiguity makes the ENTIRE plan a no-op, not a partial
// removal. No automatic migration or conversion of Mega allocations.
function pokelar_plan_pokemon_skill_cleanup(array $skills,array $state): array
{
    $originalSkills=$skills;$originalState=$state;
    $refund=0;$removed=[];$warnings=[];
    $failed=static fn(array $errors):array=>['skills'=>$originalSkills,'state'=>$originalState,'refund'=>0,'removed'=>[],'warnings'=>$errors];
    foreach (['allocated','pending','baseBreakdown'] as $bucket) {
        if (array_key_exists($bucket,$state)&&!is_array($state[$bucket])) return $failed(['Struttura progressione non valida: '.$bucket]);
    }
    foreach (['allocated','baseBreakdown'] as $bucket) {
        if (array_key_exists('skills',$state[$bucket]??[])&&!is_array($state[$bucket]['skills'])) return $failed(['Struttura competenze non valida: '.$bucket]);
    }
    $pending=pokelar_skill_cleanup_uint($state['pending']['skills']??0);
    if ($pending===null || array_key_exists('skills',$state['pending']??[])&&$state['pending']['skills']===null)
        return $failed(['Riserva punti competenze non valida.']);
    foreach (['empathy','medicine'] as $id) {
        $matches=[];$alloc=[];$origins=[];
        foreach ($skills as $key=>$v) if (pokelar_skill_key((string)$key)===$id) $matches[$key]=$v;
        foreach ($state['allocated']['skills']??[] as $key=>$v) if (pokelar_skill_key((string)$key)===$id) $alloc[$key]=$v;
        foreach ($state['baseBreakdown']['skills']??[] as $key=>$v) if (pokelar_skill_key((string)$key)===$id) $origins[$key]=$v;
        if (!$matches&&!$alloc&&!$origins) continue;
        $values=array_map('pokelar_skill_cleanup_uint',$matches);
        $allocValues=array_map('pokelar_skill_cleanup_uint',$alloc);
        $raw=$values?reset($values):null;$allocated=$allocValues?reset($allocValues):0;
        if (in_array(null,$values,true)||in_array(null,$allocValues,true)||
            count(array_unique($values,SORT_REGULAR))>1||count(array_unique($allocValues,SORT_REGULAR))>1||
            ($raw===null&&($allocated>0||$origins))||$allocated>($raw??0)) {
            $warnings[]='Valori discordanti per '.$id.': verifica manuale.';continue;
        }
        // An explicitly recorded non-rank source is not automatically
        // converted to rank points. Preserve it until provenance is reviewed.
        foreach ($origins as $origin) {
            if (!is_array($origin)||array_diff(array_keys($origin),['age','master'])||
                array_filter($origin,static fn($v)=>pokelar_skill_cleanup_uint($v)!==0)) {
                $warnings[]='Origine dei punti da riconciliare per '.$id.'.';continue 2;
            }
        }
        if (($raw??0)>PHP_INT_MAX-$refund || $pending>PHP_INT_MAX-$refund-($raw??0)) return $failed(['Riserva punti fuori limite.']);
        $refund+=$raw??0;
        $removed[$id]=['stored'=>$matches,'allocated'=>$alloc,'refund'=>$raw??0];
        foreach (array_keys($matches) as $key) unset($skills[$key]);
        foreach (array_keys($alloc) as $key) unset($state['allocated']['skills'][$key]);
        foreach (array_keys($origins) as $key) unset($state['baseBreakdown']['skills'][$key]);
    }
    if ($warnings) return $failed($warnings);
    // Saved alternate form allocations need a separate redistribution, never
    // credit their points to the normal form. Active training needs review.
    if (isset($state['megaProfiles'])&&!is_array($state['megaProfiles'])) return $failed(['Profili Mega non leggibili.']);
    if (isset($state['training'])&&!is_array($state['training'])) return $failed(['Allenamento non leggibile.']);
    foreach ($state['megaProfiles']??[] as $profile) {
        if (!is_array($profile)||!is_array($profile['allocation']['skills']??[])) return $failed(['Profilo Mega non leggibile.']);
        $formSkills=$profile['allocation']['skills']??[];
        if (pokelar_filter_removed_pokemon_skills($formSkills)!==$formSkills) $warnings[]='Profilo Mega da riconciliare prima della bonifica.';
    }
    $test=$state['training']['pokemonTest']??null;
    if (in_array($state['training']['phase']??null,['pokemon','trainer'],true)&&is_array($test)&&is_string($test[1]??null)&&pokelar_removed_pokemon_skill($test[1])) $warnings[]='Allenamento Pokémon da riconciliare.';
    if ($warnings) return $failed(array_values(array_unique($warnings)));
    if ($refund>0) {
        $state['pending']=($state['pending']??[])+['attributes'=>0,'social'=>0,'skills'=>0];
        $state['pending']['skills']=$pending+$refund;
    }
    return ['skills'=>$skills,'state'=>$state,'refund'=>$refund,'removed'=>$removed,'warnings'=>[]];
}

function pokelar_pokemon_skill_cleanup_row(array $row): array
{
    $decode=static function(mixed $raw):array {
        if ($raw===null||$raw==='') return [];
        try {$decoded=json_decode($raw,true,512,JSON_THROW_ON_ERROR);} catch (JsonException|TypeError) {throw new DomainException('JSON scheda non valido: verifica MC02.');}
        if (!is_array($decoded)||($decoded&&array_is_list($decoded))) throw new DomainException('JSON scheda non valido: verifica MC02.');
        return $decoded;
    };
    return pokelar_plan_pokemon_skill_cleanup($decode($row['skills_json']??null),$decode($row['progression_json']??null));
}

// Normal editor/progression writes may not erase legacy points before the
// approved maintenance procedure has reconciled them.
function pokelar_assert_pokemon_skill_cleanup_ready(array $row): void
{
    $plan=pokelar_pokemon_skill_cleanup_row($row);
    if ($plan['warnings']||$plan['removed']) throw new DomainException('Competenze storiche da riconciliare (MC02). Nessun punto è stato modificato.',409);
}

/** A full editor DTO contains the visible skills even for unrelated changes.
 * Preserve the stored JSON, including historical hidden skills, for a no-op.
 * The Master editor also uses this check on its original visible snapshot. */
function pokelar_pokemon_skills_unchanged(array $row,mixed $input):bool
{
    if(!is_array($input))return false;
    $raw=$row['skills_json']??null;
    if($raw===null||$raw==='')$stored=[];
    else {
        try{$stored=json_decode($raw,true,512,JSON_THROW_ON_ERROR);}
        catch(JsonException|TypeError){return false;}
        if(!is_array($stored)||($stored&&array_is_list($stored)))return false;
    }
    $visible=pokelar_filter_removed_pokemon_skills($stored);
    ksort($visible);ksort($input);
    return $visible===$input;
}

// Only the visible part of the locked record can be replaced. MC02 remains
// responsible for any refund or change to historical allocations.
function pokelar_merge_visible_pokemon_skills(array $row,mixed $expected,mixed $input): array
{
    pokelar_assert_pokemon_skill_input($input);
    if (!pokelar_pokemon_skills_unchanged($row,$expected)) {
        throw new DomainException('Le skill sono cambiate o non sono leggibili. Riapri la scheda prima di salvare.',409);
    }
    $stored=pokelar_json_decode_array($row['skills_json']??null);
    $historical=array_diff_key($stored,pokelar_filter_removed_pokemon_skills($stored));
    return $input + $historical;
}

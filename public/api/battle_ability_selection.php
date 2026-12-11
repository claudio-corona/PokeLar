<?php
declare(strict_types=1);

function pokelar_battle_selected_abilities(array $state,int $pokemon): array
{
    $ability=$state['abilitySelections'][$pokemon]['ability'] ?? null;
    return is_array($ability) ? [array_replace($ability,['isActive'=>true])] : [];
}

function pokelar_battle_ability_options(PDO $pdo,int $pokemon): array
{
    // These are possessed abilities. The sheet's on/off flags do not choose a battle ability.
    return array_values(array_filter(pokelar_fetch_pokemon_abilities(pokelar_prepare_pokemon_abilities($pdo),$pokemon),
        static fn($ability)=>trim($ability['name'])!==''));
}

function pokelar_battle_abilities_ready(array $state): bool
{
    foreach ($state['participants'] ?? [] as $member) {
        if (!empty($member['pokemonId']) && !pokelar_battle_selected_abilities($state,(int)$member['pokemonId'])) return false;
    }
    return true;
}

function pokelar_battle_require_ability(array $state,int $pokemon): void
{
    if (!pokelar_battle_selected_abilities($state,$pokemon)) throw new DomainException('Scegli l’abilità del Pokémon per questa lotta prima di farlo entrare in campo.');
}

function pokelar_battle_select_ability(PDO $pdo,array &$state,array $actor,string $status,array $body,?string $scope=null): array
{
    if (!in_array($status,['draft','active','paused'],true)) throw new DomainException('La selezione delle abilità è conclusa.');
    $id=$body['pokemonId'] ?? null;$choice=$body['abilityId'] ?? null;
    if (!is_int($id) || $id<1 || !is_int($choice) || $choice<1) throw new DomainException('Scegli un Pokémon e una sua abilità.');
    $q=$pdo->prepare('SELECT p.id,p.trainer_id,p.name,t.trainer_type FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id'.
        ($scope!==null?' AND t.campaign_id=p.campaign_id':'').' WHERE p.id=?'.
        ($scope!==null?' AND p.campaign_id=? AND (p.trainer_id IS NULL OR (t.id IS NOT NULL AND t.is_archived=0))':'').' FOR UPDATE');
    $q->execute([$id,...($scope!==null?[$scope]:[])]);$pokemon=$q->fetch();
    if (!$pokemon) throw new DomainException('Pokémon non disponibile.',$scope!==null?404:0);
    $registered=(bool)array_filter($state['participants'] ?? [],static fn($m)=>(int)($m['pokemonId'] ?? 0)===$id);
    $owner=(int)($pokemon['trainer_id'] ?? 0);$player=$pokemon['trainer_type']==='PG';
    $represented=(bool)array_filter($state['participants'] ?? [],static fn($m)=>(int)($m['trainerId'] ?? 0)===$owner);
    $authorized=$player ? $owner>0 && $owner===(int)($actor['trainer_id'] ?? 0) && $represented : ($actor['role'] ?? '')==='master' && $registered;
    if (!$authorized) throw new DomainException($player ? 'L’abilità dei Pokémon di un PG viene scelta dal loro giocatore.' : 'Il Master sceglie per PNG e Pokémon selvatici.',403);
    $previous=$state['abilitySelections'][$id]['ability'] ?? null;
    if ($previous && $status!=='draft') {
        if ((int)$previous['id']!==$choice) throw new DomainException('L’abilità scelta è bloccata per tutta la lotta, anche dopo un ritiro.');
        return ['kind'=>'select_ability','key'=>null,'trainerId'=>$owner ?: null,'label'=>'Abilità già selezionata','public'=>false];
    }
    $ability=null;
    foreach (pokelar_battle_ability_options($pdo,$id) as $candidate) if ($candidate['id']===$choice) {$ability=$candidate;break;}
    if (!$ability) throw new DomainException('Questa abilità non è posseduta dal Pokémon.');
    $state['abilitySelections'][$id]=['ability'=>array_replace($ability,['isActive'=>true]),'selectedBy'=>(int)($actor['id'] ?? 0)];
    return ['kind'=>'select_ability','key'=>null,'trainerId'=>$owner ?: null,'label'=>$pokemon['name'].' · abilità scelta: '.$ability['name'],'public'=>false];
}

function pokelar_battle_ability_selection_view(PDO $pdo,array $state,bool $master,int $trainer,string $status,?string $scope=null): array
{
    $required=[];
    foreach ($state['participants'] ?? [] as $member) if (!empty($member['pokemonId'])) $required[(int)$member['pokemonId']]=true;
    $ids=$required;
    if (!$master && $trainer>0) {
        $q=$pdo->prepare('SELECT id FROM trainer_pokemon WHERE trainer_id=? AND is_reserve=0'.($scope!==null?' AND campaign_id=?':''));
        $q->execute([$trainer,...($scope!==null?[$scope]:[])]);
        foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $id) $ids[(int)$id]=true;
    }
    $q=$pdo->prepare("SELECT p.id,COALESCE(NULLIF(p.nickname,''),p.name) AS name,p.trainer_id,t.trainer_type FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id".
        ($scope!==null?' AND t.campaign_id=p.campaign_id':'').' WHERE p.id=?'.
        ($scope!==null?' AND p.campaign_id=? AND (p.trainer_id IS NULL OR t.id IS NOT NULL)':''));
    $rows=[];
    foreach (array_keys($ids) as $id) {
        $q->execute([$id,...($scope!==null?[$scope]:[])]);$p=$q->fetch();if (!$p) continue;
        $own=(int)($p['trainer_id'] ?? 0)===$trainer && $trainer>0;
        if (!$master && !$own) continue;
        $can=$p['trainer_type']==='PG' ? $own : $master;
        $selected=$state['abilitySelections'][$id]['ability'] ?? null;
        $rows[]=['pokemonId'=>$id,'name'=>$p['name'],'required'=>isset($required[$id]),'canSelect'=>$can,
            'locked'=>$status!=='draft' && $selected!==null,'selectedId'=>$selected['id'] ?? null,'selectedName'=>$selected['name'] ?? null,
            'options'=>$can ? array_map(static fn($a)=>['id'=>$a['id'],'name'=>$a['name']],pokelar_battle_ability_options($pdo,$id)) : []];
    }
    return $rows;
}

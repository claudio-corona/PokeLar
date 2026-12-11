<?php
declare(strict_types=1);
// Campaign-local maintenance. Never erase configuration, stock or resource ledgers.
function pokelar_campaign_cleanup(PDO $pdo,array $ctx,array $b):array{
 if(($ctx['role']??null)!=='master'||empty($ctx['write'])||!$pdo->inTransaction())throw new DomainException('Accesso riservato al Master.',403);
 $scope=$ctx['campaignId'];$domain=$b['domain']??'';$reset=($b['mode']??'')==='reset';
 if(array_diff(array_keys($b),['domain','mode','confirmation'])||!in_array($b['mode']??null,['history','reset'],true)||($b['confirmation']??null)!=='PULISCI '.$scope)throw new DomainException('Conferma di pulizia non valida.',400);
 $groups=['locations'=>['location_action_requests'],'entities'=>['entity_operations'],'activities'=>['cf_invite_proposals','as_collaboration_invites','as_training_entries','as_training_batches','as_repair_links','as_session_control','as_session_steps','as_participants','as_operations'],'battles'=>['battle_encounters']];
 if(!isset($groups[$domain]))throw new DomainException('Ambito non valido.',400);
 if($reset){
  if($domain==='locations')$pdo->prepare("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND status='pending'")->execute([$scope]);
  if($domain==='entities')$pdo->prepare("UPDATE entity_operations SET status='cancelled',open_key=NULL WHERE campaign_id=? AND status='pending'")->execute([$scope]);
  if($domain==='battles')$pdo->prepare("UPDATE battle_encounters SET status='ended',revision=revision+1 WHERE campaign_id=? AND status<>'ended'")->execute([$scope]);
  if($domain==='activities'){
   if(pokelar_table_exists($pdo,'as_repair_links'))$pdo->prepare("UPDATE entity_operations e JOIN as_repair_links l ON l.entity_operation_id=e.id AND l.campaign_id=e.campaign_id SET e.status='cancelled',e.open_key=NULL WHERE e.campaign_id=? AND e.status='pending'")->execute([$scope]);
   if(pokelar_table_exists($pdo,'as_collaboration_invites'))$pdo->prepare("UPDATE as_collaboration_invites SET status='cancelled' WHERE campaign_id=? AND status IN ('pending','accepted')")->execute([$scope]);
   if(pokelar_table_exists($pdo,'as_operations'))$pdo->prepare("UPDATE as_operations SET status='failed',result_json=JSON_OBJECT('maintenanceReset',true) WHERE campaign_id=? AND status='started'")->execute([$scope]);
   if(pokelar_table_exists($pdo,'as_participants'))$pdo->prepare('UPDATE as_participants SET open_trainer_id=NULL WHERE campaign_id=?')->execute([$scope]);
   if(pokelar_table_exists($pdo,'as_training_entries'))$pdo->prepare("UPDATE as_training_entries SET status='declined',approval_json=NULL WHERE campaign_id=? AND status IN ('requested','approved')")->execute([$scope]);
  }
 }
 if($reset&&$domain==='entities'&&pokelar_table_exists($pdo,'as_repair_links')){
  $pdo->prepare("UPDATE as_operations o JOIN as_repair_links l ON l.operation_id=o.id AND l.campaign_id=o.campaign_id JOIN entity_operations e ON e.id=l.entity_operation_id SET o.status='failed',o.result_json=JSON_OBJECT('maintenanceReset',true) WHERE o.campaign_id=? AND o.status='started' AND e.status='cancelled'")->execute([$scope]);
  $pdo->prepare("UPDATE as_participants p JOIN as_operations o ON o.id=p.operation_id AND o.campaign_id=p.campaign_id SET p.open_trainer_id=NULL WHERE p.campaign_id=? AND o.status<>'started'")->execute([$scope]);
 }
 if($domain==='activities'){
  // Legacy training stores the pending request on the Pokémon, outside the AS tables.
  $q=$pdo->prepare('SELECT id,progression_json FROM trainer_pokemon WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);
  foreach($q->fetchAll(PDO::FETCH_ASSOC) as $pokemon){
   $state=json_decode($pokemon['progression_json']??'{}',true,512,JSON_THROW_ON_ERROR);if(!is_array($state))$state=[];
   if($reset){unset($state['trainingRequest'],$state['training']);}
   elseif(in_array($state['training']['phase']??null,['complete','failed'],true))unset($state['training']);
   $pdo->prepare('UPDATE trainer_pokemon SET progression_json=? WHERE campaign_id=? AND id=?')->execute([json_encode($state,JSON_THROW_ON_ERROR),$scope,$pokemon['id']]);
  }
  if(pokelar_table_exists($pdo,'pokemon_training_history'))$pdo->prepare('DELETE h FROM pokemon_training_history h JOIN trainer_pokemon p ON p.id=h.pokemon_id WHERE p.campaign_id=?')->execute([$scope]);
 }
 $deleted=[];
 foreach($groups[$domain] as $table){
  if(!pokelar_table_exists($pdo,$table))continue;
  $filter=match($table){'location_action_requests'=>"t.status<>'pending'",'entity_operations'=>"t.status<>'pending'",'battle_encounters'=>"t.status='ended'",'as_operations'=>"t.status<>'started'",'as_collaboration_invites'=>"(t.status IN ('declined','cancelled') OR EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign_id=t.campaign_id AND o.id=t.operation_id AND o.status<>'started'))",'as_training_entries'=>"(t.status='declined' OR EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign_id=t.campaign_id AND o.id=t.operation_id AND o.status<>'started'))",'as_training_batches'=>'1=1',default=>"EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign_id=t.campaign_id AND o.id=t.operation_id AND o.status<>'started')"};
  if($table==='cf_invite_proposals')continue; // retained when linked; never break recipe proposals.
  // Retain every row referenced by another ledger/configuration. No disabled FK checks.
  $q=$pdo->prepare('SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME=? ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION');$q->execute([$table]);$refs=[];
  foreach($q->fetchAll(PDO::FETCH_ASSOC) as $r){$key=$r['TABLE_NAME'].':'.$r['CONSTRAINT_NAME'];$refs[$key]['table']=$r['TABLE_NAME'];$refs[$key]['conditions'][]='r.`'.$r['COLUMN_NAME'].'`=t.`'.$r['REFERENCED_COLUMN_NAME'].'`';}
  foreach($refs as $ref)$filter.=' AND NOT EXISTS(SELECT 1 FROM `'.$ref['table'].'` r WHERE '.implode(' AND ',$ref['conditions']).')';
  $q=$pdo->prepare('DELETE t FROM `'.$table.'` t WHERE t.campaign_id=? AND ('.$filter.')');$q->execute([$scope]);$deleted[$table]=$q->rowCount();
 }
 if(pokelar_table_exists($pdo,'location_runtime'))$pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
 return ['ok'=>true,'deleted'=>$deleted,'message'=>'Pulizia completata. Conservati configurazioni, risorse, limiti giornalieri e record ancora referenziati.'];
}

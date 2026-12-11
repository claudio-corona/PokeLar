<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_distribution.php';
require_once __DIR__.'/distribution_engine/v03/php/Service.php';
use Pokelar\Prototype\DistributionV03\{Store,Service};
use Pokelar\Prototype\DistributionV02\{Rules,Denied};
final class PokelarDistributionStore implements Store {
    private string $scope;
    private ?array $player=null;
    private array $presence=[];
    private int $entityRevision=0;
    private ?array $event=null;
    public function __construct(private PDO $pdo,private array $ctx){
        if(!$pdo->inTransaction()||!pokelar_distribution_ready($pdo)||!pokelar_entity_operations_ready($pdo))throw new DomainException('Distribuzione non disponibile.',409);
        $this->scope=$ctx['campaignId'];
    }
    private function rows(string $sql,array $args):array{return pokelar_distribution_rows($this->pdo,$sql,$args);}
    public function transaction(callable $work):mixed{
        // Host owns CAM transaction; savepoint guarantees rollback even for a
        // caller that catches an exception. Campaign root serializes writers.
        $this->rows('SELECT id FROM campaign_config WHERE id=? FOR UPDATE',[$this->scope]);
        $this->pdo->exec('SAVEPOINT distribution_operation');
        try{$r=$work();$this->pdo->exec('RELEASE SAVEPOINT distribution_operation');return $r;}
        catch(Throwable $x){$this->pdo->exec('ROLLBACK TO SAVEPOINT distribution_operation');$this->pdo->exec('RELEASE SAVEPOINT distribution_operation');throw $x;}
    }
    public function actorAuthorized(array $actor):bool{
        if($actor['role']==='master')return $this->ctx['role']==='master'&&!empty($this->ctx['write'])&&(string)$actor['userId']===(string)$this->ctx['userId'];
        if($this->ctx['role']==='trainer'&&((string)$actor['userId']!==(string)$this->ctx['userId']||(string)$actor['trainerId']!==(string)$this->ctx['trainerId']))return false;
        try{$p=pokelar_entity_op_actor($this->pdo,$this->scope,$actor['trainerId'],(string)$actor['userId']);}
        catch(DomainException){return false;}
        if($this->ctx['role']==='trainer'&&$p['revision']!==$this->ctx['revision'])return false;
        $this->player=$p;return true;
    }
    public function trainer(int $id):?array{
        $r=$this->rows("SELECT t.*,p.location_id FROM trainers t LEFT JOIN location_positions p ON p.trainer_id=t.id AND p.campaign_id=t.campaign_id WHERE t.campaign_id=? AND t.id=? FOR UPDATE",[$this->scope,$id])[0]??null;
        if(!$r)return null;
        return ['id'=>$id,'type'=>$r['trainer_type'],'active'=>!(bool)$r['is_archived'],'locationId'=>$r['location_id']===null?null:(int)$r['location_id'],'money'=>(int)$r['pokedollars'],'inBattle'=>(bool)$this->rows("SELECT 1 FROM battle_encounters e JOIN battle_memberships m ON m.battle_id=e.id WHERE e.campaign_id=? AND m.trainer_id=? AND e.status IN ('active','paused') LIMIT 1",[$this->scope,$id])];
    }
    public function station(int $id,int $trainer):?array{
        $s=$this->rows("SELECT s.*,e.category,e.poi_id,e.state_json,e.revision AS entity_revision FROM distribution_stations s JOIN entity_instances e ON e.campaign_id=s.campaign_id AND e.id=s.entity_id WHERE s.campaign_id=? AND s.entity_id=? FOR UPDATE",[$this->scope,$id])[0]??null;
        // Staged legacy origins are intentionally not writable until cutover.
        if(!$s||$s['legacy_source']!==null||$s['category']!=='distribution'||$s['poi_id']===null||!$this->player)return null;
        try{$this->presence=(new \Pokelar\Locations\Runtime($this->pdo,$this->player))->interactionPresence((int)$s['poi_id']);}
        catch(\Pokelar\Locations\ApiProblem){return null;}
        $state=pokelar_entity_state('distribution',json_decode($s['state_json'],true,512,JSON_THROW_ON_ERROR));$this->entityRevision=(int)$s['entity_revision'];
        return ['id'=>$id,'kind'=>'distribution','available'=>$state['integrity']!=='destroyed'&&$state['access']==='free'&&$state['power']==='on'&&pokelar_device_powered($this->pdo,$trainer,$this->scope),'authorized'=>true,'locationId'=>$this->presence['locationId'],'policyRevision'=>(int)$s['revision'],'operations'=>json_decode($s['operations_json'],true,512,JSON_THROW_ON_ERROR),'acceptUnlisted'=>(bool)$s['accept_unlisted']];
    }
    private function model(int $id):?array{
        if(!pokelar_cam_item_access($this->pdo,['campaignId'=>$this->scope],$id))return null;
        return $this->rows('SELECT * FROM items WHERE id=? FOR UPDATE',[$id])[0]??null;
    }
    private function dto(array $r):?array{
        if($r['legacy_source']!==null||!($m=$this->model((int)$r['item_id'])))return null;
        return ['id'=>(int)$r['id'],'stationId'=>(int)$r['entity_id'],'itemId'=>(int)$r['item_id'],'name'=>$m['name'],'stock'=>$r['stock_qty']===null?null:(int)$r['stock_qty'],'available'=>(bool)$r['available'],'buyPrice'=>$r['buy_price']===null?null:(int)$r['buy_price'],'sellPrice'=>$r['sell_price']===null?null:(int)$r['sell_price'],'deliveries'=>$r['delivery']==='both'?['bag','consume']:[$r['delivery']],'consumeSupported'=>false];
    }
    private function presentation(array $item):array{
        $safe=[];
        foreach(['category'=>'category','description'=>'description','effect'=>'effect','image_url'=>'imageUrl'] as $column=>$field)
            if(is_string($item[$column]??null)&&trim($item[$column])!=='')$safe[$field]=$item[$column];
        return $safe;
    }
    public function catalogRows(int $station,int $trainer):array{
        $out=[];
        foreach($this->rows('SELECT * FROM distribution_stock WHERE campaign_id=? AND entity_id=? ORDER BY id FOR UPDATE',[$this->scope,$station]) as $raw){
            $row=$this->dto($raw);
            if($row&&($item=$this->model($row['itemId'])))$out[]=$row+$this->presentation($item);
        }
        return $out;
    }
    public function selection(int $trainer,array $input):array{
        $owned=null;$raw=null;$item=null;$inv=null;$in=in_array($input['operation'],['withdraw','purchase'],true);
        if($in){
            $raw=$this->rows('SELECT * FROM distribution_stock WHERE campaign_id=? AND entity_id=? AND id=? FOR UPDATE',[$this->scope,$input['stationId'],$input['rowId']])[0]??null;
            if(!$raw||!($row=$this->dto($raw)))throw new Denied('unavailable');
            $item=$this->model($row['itemId']);
        }else{
            pokelar_lock_trainer_inventory($this->pdo,$trainer,$this->scope);
            $inv=$this->rows('SELECT * FROM trainer_inventory WHERE trainer_id=? AND id=? FOR UPDATE',[$trainer,$input['inventoryId']])[0]??null;
            if(!$inv||$inv['item_id']===null||!($item=$this->model((int)$inv['item_id'])))throw new Denied('unavailable');
            $raw=$this->rows('SELECT * FROM distribution_stock WHERE campaign_id=? AND entity_id=? AND item_id=? FOR UPDATE',[$this->scope,$input['stationId'],$inv['item_id']])[0]??null;
            $row=$raw?$this->dto($raw):null;if($raw&&!$row)throw new Denied('unavailable');
            $owner=$this->rows('SELECT * FROM trainers WHERE campaign_id=? AND id=? FOR UPDATE',[$this->scope,$trainer])[0];
            $units=pokelar_json_decode_array($inv['units_json']);
            // Quantity-only station cannot preserve noncanonical unit metadata.
            // Admit intact ordinary items, and canonical full-dose nonserialized units.
            $capacity=$item['default_max_uses']??$item['healing_units']??null;
            $intact=(int)$inv['used_count']===0&&!$units&&($inv['max_uses']===null?null:(int)$inv['max_uses'])===($capacity===null?null:(int)$capacity);
            $allowed=pokelar_inventory_reserved($this->pdo,(int)$inv['id'],0,$this->scope)===0&&(int)(pokelar_progression_state($owner)['megaDevice']??0)!==(int)$inv['id']&&!pokelar_catalog_mega_equipment($this->pdo,(int)$item['id'],$item['name'],$this->scope);
            $owned=['id'=>(int)$inv['id'],'trainerId'=>$trainer,'itemId'=>(int)$item['id'],'transferableQty'=>(int)$inv['quantity'],'selectedQty'=>$input['quantity'],'transferAllowed'=>$allowed,'selectedIntact'=>$intact,'catalogVerified'=>true];
        }
        if(!$item)throw new Denied('unavailable');
        // Include position/auth revisions and item metadata; exclude mutable
        // station stock and money so contention is replanned, not reserved.
        $binding=hash('sha256',pokelar_entity_json([$this->player['revision'],$this->presence,$this->entityRevision,$row?array_diff_key($row,['stock'=>true]):null,$item,$inv]));
        return ['row'=>$row,'owned'=>$owned,'binding'=>$binding];
    }
    public function owned(int $station,array $actor):array{
        return $this->transaction(function()use($station,$actor){
            if(!$this->actorAuthorized($actor))throw new Denied('forbidden');
            $tid=$actor['trainerId'];$s=$this->station($station,$tid);
            if(!$s)throw new Denied('unavailable');
            Rules::catalog($this->trainer($tid),$s,[]);
            $out=[];
            foreach($this->rows('SELECT id,item_name FROM trainer_inventory WHERE trainer_id=? AND quantity>0 ORDER BY id',[$tid]) as $r){
                try{$selection=$this->selection($tid,['operation'=>'deposit','stationId'=>$station,'inventoryId'=>(int)$r['id'],'quantity'=>1]);}catch(Denied){continue;}
                $o=$selection['owned'];if(!$o['transferAllowed']||!$o['selectedIntact'])continue;
                $item=$this->model($o['itemId']);
                if($item)$out[]=['inventoryId'=>$o['id'],'itemId'=>$o['itemId'],'name'=>$r['item_name'],'intact'=>true,'transferableQty'=>$o['transferableQty']]+$this->presentation($item);
            }
            return $out;
        });
    }
    public function receipt(int $trainer,string $key):?array{
        $r=$this->rows('SELECT * FROM entity_operations WHERE campaign_id=? AND trainer_id=? AND request_key=? FOR UPDATE',[$this->scope,$trainer,$key])[0]??null;
        if(!$r)return null;
        if($r['interaction_type']!=='distribution')throw new Denied('request_conflict');
        $config=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);
        return array_replace($config['receipt'],['status'=>$r['status']]);
    }
    public function saveReceipt(array $receipt):void{
        $i=$receipt['input'];$r=$this->rows('SELECT id FROM entity_operations WHERE campaign_id=? AND trainer_id=? AND request_key=? FOR UPDATE',[$this->scope,$receipt['trainerId'],$i['requestKey']])[0]??null;
        $config=pokelar_entity_json(['receipt'=>$receipt]);$result=$this->event===null?null:pokelar_entity_json($this->event);
        if($r){$this->pdo->prepare('UPDATE entity_operations SET config_json=?,status=?,result_json=COALESCE(?,result_json),open_key=NULL WHERE campaign_id=? AND id=?')->execute([$config,$receipt['status'],$result,$this->scope,$r['id']]);}
        else{$this->pdo->prepare("INSERT INTO entity_operations(campaign_id,entity_id,trainer_id,requester_user_id,context_revision,request_key,payload_hash,interaction_type,entity_revision,presence_json,config_json,status,result_json) VALUES(?,?,?,?,?,?,?,'distribution',?,?,?,?,?)")->execute([$this->scope,$i['stationId'],$receipt['trainerId'],$receipt['userId'],$this->player['revision'],$i['requestKey'],$receipt['hash'],$this->entityRevision,pokelar_entity_json($this->presence),$config,$receipt['status'],$result]);}
        $this->pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$this->scope]);
    }
    public function writeStock(array $plan):int{
        if($plan['createStockRow']){
            $this->pdo->prepare('INSERT INTO distribution_stock(campaign_id,entity_id,item_id,stock_qty,available) VALUES(?,?,?,?,1)')->execute([$this->scope,$plan['stationId'],$plan['itemId'],$plan['stockAfter']]);return (int)$this->pdo->lastInsertId();
        }
        $this->pdo->prepare('UPDATE distribution_stock SET stock_qty=?,revision=revision+1 WHERE campaign_id=? AND entity_id=? AND id=? AND legacy_source IS NULL')->execute([$plan['stockAfter'],$this->scope,$plan['stationId'],$plan['rowId']]);return $plan['rowId'];
    }
    public function changeMoney(int $trainer,int $delta):void{
        $q=$this->pdo->prepare('UPDATE trainers SET pokedollars=pokedollars+? WHERE campaign_id=? AND id=? AND pokedollars+? BETWEEN 0 AND 2147483647');
        $q->execute([$delta,$this->scope,$trainer,$delta]);if($q->rowCount()!==1)throw new Denied('money_overflow');
    }
    public function changeInventory(array $plan):void{
        $tid=$plan['trainerId'];$delta=$plan['inventoryDelta'];$item=$this->model($plan['itemId']);
        if(!$item)throw new Denied('unavailable');
        if($delta>0){
            $cap=$item['default_max_uses']??$item['healing_units']??null;
            // Do not create malformed nonstackable bundles.
            if(!(bool)$item['is_stackable']&&$delta!==1)throw new Denied('nonstackable_quantity');
            pokelar_append_inventory($this->pdo,$tid,['item_id'=>$item['id'],'item_name'=>$item['name'],'category'=>$item['category'],'description'=>$item['description'],'image_url'=>$item['image_url'],'max_uses'=>$cap],$delta,'BORSA',null,$this->scope);
        }else{
            $inv=$this->rows('SELECT * FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE',[$plan['inventoryId'],$tid])[0]??null;
            if(!$inv)throw new Denied('unavailable');$left=(int)$inv['quantity']+$delta;
            if($left<0||pokelar_inventory_reserved($this->pdo,(int)$inv['id'],0,$this->scope))throw new Denied('insufficient_inventory');
            // Canonical existing administrator inventory writer, not an HTTP call.
            $actor=['role'=>$this->ctx['role'],'id'=>$this->ctx['userId'],'email'=>'','trainer_id'=>$tid];
            [$status,$payload]=pokelar_admin_roster_service($this->pdo,$actor,$left===0?'DELETE':'PATCH','/admin/inventory/'.$inv['id'],$left===0?[]:['quantity'=>$left],$this->scope);
            if($status>=400)throw new Denied('inventory_write_failed');
        }
    }
    public function consume(array $plan):void{throw new Denied('effect_unavailable');}
    public function campaignHour():?int{$r=$this->rows('SELECT campaign_hour FROM campaign_config WHERE id=?',[$this->scope])[0];return $r['campaign_hour']===null?null:(int)$r['campaign_hour'];}
    public function appendHistory(array $event):void{
        $this->event=$event;pokelar_cam_admin_audit($this->pdo,(string)$event['actorUserId'],$this->scope,'distribution.'.$event['operation'],'entity',(string)$event['stationId'],$event);
    }
}
function pokelar_distribution_actor(array $ctx):array{return ['role'=>$ctx['role'],'active'=>true,'userId'=>(int)$ctx['userId'],'trainerId'=>(int)($ctx['trainerId']??0)];}
function pokelar_distribution_service(PDO $pdo,array $ctx,array $b):array{
    $store=new PokelarDistributionStore($pdo,$ctx);$service=new Service($store);$actor=pokelar_distribution_actor($ctx);
    try{
        if(($b['action']??null)==='catalog'&&$ctx['role']==='trainer'&&count($b)===2&&isset($b['stationId']))return ['ok'=>true]+$service->catalog($actor,pokelar_entity_id($b['stationId']));
        if(($b['action']??null)==='owned'&&$ctx['role']==='trainer'&&count($b)===2&&isset($b['stationId']))return ['ok'=>true,'owned'=>$store->owned(pokelar_entity_id($b['stationId']),$actor)];
        if(($b['action']??null)==='receipt'&&$ctx['role']==='trainer'&&count($b)===2&&is_string($b['requestKey']??null)&&preg_match('/^[A-Za-z0-9_-]{16,64}$/D',$b['requestKey'])){
            if(!$store->actorAuthorized($actor))throw new Denied('forbidden');
            $receipt=$store->receipt($actor['trainerId'],$b['requestKey']);
            if($receipt&&$receipt['userId']!==$actor['userId'])throw new Denied('forbidden');
            return ['ok'=>true,'requestKey'=>$b['requestKey'],'status'=>$receipt['status']??null];
        }
        if(empty($ctx['write']))throw new Denied('forbidden');
        if(($b['action']??null)==='submit'&&$ctx['role']==='trainer'){unset($b['action']);return ['ok'=>true]+$service->submit($actor,$b);}
        if(($b['action']??null)==='resolve'&&$ctx['role']==='master'&&!array_diff(array_keys($b),['action','id','decision'])){
            $id=pokelar_entity_id($b['id']??null);$r=pokelar_distribution_rows($pdo,"SELECT * FROM entity_operations WHERE campaign_id=? AND id=? AND interaction_type='distribution' FOR UPDATE",[$ctx['campaignId'],$id])[0]??null;
            if(!$r)throw new Denied('unavailable');
            return ['ok'=>true]+$service->resolve($actor,(int)$r['trainer_id'],$r['request_key'],$b['decision']??'');
        }
        throw new Denied('invalid_input');
    }catch(Denied $x){throw new DomainException($x->getMessage(),match($x->getMessage()){'forbidden'=>403,'unavailable'=>404,'invalid_input'=>400,default=>409});}
}
// Explicit Master setup of nonlegacy stations only; legacy associations
// remain read-only until coordinated migration. No automatic replenishment.
function pokelar_distribution_configure(PDO $pdo,array $ctx,array $b):array{
    require_once __DIR__.'/distribution_admin.php';
    if(($b['action']??null)==='inspect')return pokelar_distribution_inspect($pdo,$ctx,$b);
    if(($b['action']??null)==='restock')return pokelar_distribution_stock_admin($pdo,$ctx,$b);
    if(($b['action']??null)==='edit_row')return pokelar_distribution_edit_row($pdo,$ctx,$b);
    if(($b['action']??null)==='remove_row')return pokelar_distribution_remove_row($pdo,$ctx,$b);
    if(($b['action']??null)==='preflight'&&count($b)===1)return ['ok'=>true,'sources'=>pokelar_distribution_preflight($pdo,$ctx)];
    if(($b['action']??null)==='bind'&&!array_diff(array_keys($b),['action','stationId','source','expectedRevision'])&&is_string($b['source']??null)&&is_int($b['expectedRevision']??null))return pokelar_distribution_bind($pdo,$ctx,pokelar_entity_id($b['stationId']??null),$b['source'],$b['expectedRevision']);
    if(($b['action']??null)==='associate'){ $id=pokelar_entity_id($b['stationId']??null);unset($b['action'],$b['stationId']);return pokelar_distribution_associate_row($pdo,$ctx,$id,$b);}
    $scope=pokelar_distribution_private($pdo,$ctx,true);$id=pokelar_entity_id($b['stationId']??null);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    if($e['category']!=='distribution'||$e['poi_id']===null)throw new DomainException('Distribuzione non collocata.',409);
    $s=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE',[$scope,$id])[0]??null;
    if($s&&$s['legacy_source']!==null)throw new DomainException('Migrazione legacy non completata.',409);
    if(($b['action']??null)==='policy'){
        if(array_diff(array_keys($b),['action','stationId','expectedRevision','operations','acceptUnlisted'])||!array_key_exists('expectedRevision',$b)||!is_array($b['operations']??null)||array_diff(array_keys($b['operations']),Rules::OPS)||array_diff(Rules::OPS,array_keys($b['operations']))||array_diff($b['operations'],['disabled','free','request'])||!is_bool($b['acceptUnlisted']??null))throw new DomainException('Policy non valida.',400);
        if(($s?(int)$s['revision']:null)!==$b['expectedRevision'])throw new DomainException('Configurazione cambiata.',409);
        $pdo->prepare('INSERT INTO distribution_stations(campaign_id,entity_id,operations_json,accept_unlisted) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE operations_json=VALUES(operations_json),accept_unlisted=VALUES(accept_unlisted),revision=revision+1')->execute([$scope,$id,pokelar_entity_json($b['operations']),(int)$b['acceptUnlisted']]);
    }elseif(($b['action']??null)==='add_row'){
        if(!$s||array_diff(array_keys($b),['action','stationId','itemId','stock','buyPrice','sellPrice','delivery'])||array_diff(['itemId','stock','buyPrice','sellPrice','delivery'],array_keys($b)))throw new DomainException('Riga non valida.',400);
        foreach(['stock','buyPrice','sellPrice'] as $k)if($b[$k]!==null&&(!is_int($b[$k])||$b[$k]<0||$b[$k]>2147483647))throw new DomainException('Quantità o prezzo non valido.',400);
        if(!in_array($b['delivery'],['bag','consume','both'],true)||!is_int($b['itemId'])||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$b['itemId']))throw new DomainException('Articolo non disponibile.',404);
        $pdo->prepare('INSERT INTO distribution_stock(campaign_id,entity_id,item_id,stock_qty,available,buy_price,sell_price,delivery) VALUES(?,?,?,?,1,?,?,?)')->execute([$scope,$id,$b['itemId'],$b['stock'],$b['buyPrice'],$b['sellPrice'],$b['delivery']]);
    }else throw new DomainException('Operazione non valida.',400);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'distribution.configure','entity',(string)$id,['action'=>$b['action']]);
    return ['ok'=>true];
}

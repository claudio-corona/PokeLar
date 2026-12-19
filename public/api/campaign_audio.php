<?php
declare(strict_types=1);

function audio_rows(PDO $db,string $sql,array $args):array {
    $q=$db->prepare($sql);
    $q->execute($args);
    return $q->fetchAll(PDO::FETCH_ASSOC);
}

function audio_now():int {return (int)round(microtime(true)*1000);}

function audio_check(bool $ok,string $reason='Configurazione audio non valida.'):void {
    if(!$ok)throw new DomainException($reason,422);
}

function audio_upload(PDO $db,string $scope,array $b,array $tracks):array {
    $id=$b['id']??bin2hex(random_bytes(16));
    $part=$b['part']??null;
    audio_check(is_string($id)&&preg_match('/^[a-f0-9]{32}$/D',$id)&&!isset($tracks[$id])&&is_int($part)&&$part>=0&&$part<128);
    $data=base64_decode((string)($b['data']??''),true);
    audio_check($data!==false&&strlen($data)>0&&strlen($data)<=524288);
    if(!$part){
        audio_check(!isset($b['id']));
        $mime=match(true){
            str_starts_with($data,'RIFF')&&substr($data,8,4)==='WAVE'=>'audio/wav',
            str_starts_with($data,'OggS')&&(str_contains($data,'vorbis')||str_contains($data,'OpusHead'))=>'audio/ogg',
            str_starts_with($data,'ID3')||preg_match('/^\xff[\xe0-\xff]/',$data)=>'audio/mpeg',
            default=>null,
        };
        audio_check($mime!==null,'Formato non riconosciuto. Usa MP3, WAV o OGG.');
        foreach(audio_rows($db,'SELECT DISTINCT track FROM campaign_audio_parts WHERE campaign_id=? AND uploaded<NOW()-INTERVAL 1 DAY',[$scope]) as $old){
            if(!isset($tracks[$old['track']]))$db->prepare('DELETE FROM campaign_audio_parts WHERE campaign_id=? AND track=?')->execute([$scope,$old['track']]);
        }
    }else{
        $mime=audio_rows($db,'SELECT mime FROM campaign_audio_parts WHERE campaign_id=? AND track=? AND part=?',[$scope,$id,$part-1])[0]['mime']??null;
        audio_check($mime!==null);
    }
    $db->prepare('INSERT INTO campaign_audio_parts(campaign_id,track,part,payload,mime) VALUES (?,?,?,?,?)')->execute([$scope,$id,$part,$data,$mime]);
    return ['id'=>$id];
}

// A shared clock also determines playlist order, including after a reconnect.
function audio_cue(array $state,array $cue,int $now):?array {
    $source=$cue['source']??'';
    $list=$state['lists'][$source]??null;
    $ids=$list['items']??[$source];
    $tracks=$state['tracks']??[];
    $start=(int)($cue['start']??$state['epoch']??$now);
    if(!empty($list['shuffle']))usort($ids,fn($a,$b)=>strcmp(hash('sha256',$source.($cue['seed']??$start).$a),hash('sha256',$source.($cue['seed']??$start).$b)));
    $ids=array_values(array_filter($ids,fn($id)=>isset($tracks[$id])));
    if(!$ids)return null;
    $durations=array_map(fn($id)=>max(1,(int)$tracks[$id]['duration']),$ids);
    $total=array_sum($durations);
    $elapsed=max(0,(int)($cue['paused']??($now-$start)));
    $loop=$cue['loop']??$list['loop']??$tracks[$source]['loop']??false;
    // Keep short, non-looping events available for one polling interval.
    $short=!$loop&&!empty($cue['event'])&&$total<2500;
    if(!$loop&&$elapsed>=($short?2500:$total))return null;
    if($short)$elapsed=0;
    $pos=$elapsed%$total;
    foreach($ids as $i=>$id){
        $duration=$durations[$i];
        if($pos<$duration)break;
        $pos-=$duration;
    }
    $track=$tracks[$id];
    return ['id'=>$id,'event'=>$short,'start'=>$start,'offset'=>$pos,'duration'=>$duration,'elapsed'=>$elapsed,
        'paused'=>isset($cue['paused']),'volume'=>(int)($cue['volume']??100)*(int)$track['volume']/10000,
        'loop'=>$loop&&count($ids)===1,'fadeIn'=>(float)($cue['fadeIn']??$list['fadeIn']??$track['fadeIn']),
        'fadeOut'=>(float)($cue['fadeOut']??$list['fadeOut']??$track['fadeOut']),
        'next'=>$elapsed-$pos+$duration,'previous'=>($elapsed-$pos+$total-$durations[($i+count($ids)-1)%count($ids)])%$total,
        'total'=>$total];
}

// Location clocks change only on a change of source. Crossing a room boundary
// within the same soundscape must not restart a track, even after reconnecting.
function audio_location(PDO $db,string $scope,int $tid,array $s,int $location,array $parents,int $now):array {
    $seen=$scene=[];
    while($location&&!isset($seen[$location])){
        $seen[$location]=true;
        $scene=$s['places'][$location]??[];
        if(($scene['mode']??'inherit')!=='inherit')break;
        $location=(int)($parents[$location]??0);
    }
    $row=audio_rows($db,'SELECT clocks FROM campaign_audio_clocks WHERE campaign_id=? AND trainer_id=?',[$scope,$tid]);
    $old=json_decode($row[0]['clocks']??'[]',true);
    $clocks=$base=[];
    if(($scene['mode']??'')==='custom'){
        foreach(['music','ambient'] as $ch){
            $source=$scene[$ch]??'';
            if(!$source)continue;
            $prior=$old[$ch]??[];
            $start=($prior['source']??'')===$source?max($s['epoch'],$prior['start']):$now;
            $clocks[$ch]=['source'=>$source,'start'=>$start];
            $base[$ch]=$clocks[$ch]+$scene;
            if(!empty($scene['loop']))$base[$ch]['start']=$s['epoch'];
        }
    }
    if($old!==$clocks){
        $db->prepare('INSERT INTO campaign_audio_clocks(campaign_id,trainer_id,clocks) VALUES(?,?,?)
            ON DUPLICATE KEY UPDATE clocks=VALUES(clocks)')->execute([$scope,$tid,json_encode($clocks)]);
    }
    return $base;
}

function audio_project(array $s,int $now,?int $tid,?int $location,array $base,array $encounters):array {
    $out=[];
    if($tid)foreach($encounters as $e){
        $rule=$s['battles'][$e['id']]??[];
        if($e['status']==='draft'||empty($rule['enabled']))continue;
        if($e['status']==='ended'){
            $jingle=$rule[$e['ending']??'']??'';
            $cue=['event'=>true,'source'=>$jingle,'loop'=>false,'start'=>(int)$e['ended']];
            if(!$jingle||!audio_cue($s,$cue,$now))continue;
        }else $cue=['source'=>$rule['music']??'','start'=>(int)$e['started']];
        if(!$cue['source'])continue;
        $base['music']=$cue;
        break;
    }
    foreach(['music','ambient','fx'] as $ch){
        $cue=$s['channels'][$ch]??[];
        if($ch==='fx')$cue['event']=true;
        $target=$cue['target']??'all';
        $applies=$tid===null||match($target){
            'all'=>true,'pg'=>in_array($tid,$cue['ids']??[],true),
            'place'=>(int)($cue['place']??0)===$location,
            'battle'=>in_array((int)($cue['battle']??0),array_map('intval',array_column($encounters,'id')),true),
            default=>false
        };
        $play=$applies?audio_cue($s,$cue,$now):null;
        if(!$play&&isset($base[$ch]))$play=audio_cue($s,$base[$ch],$now);
        if(!$play)continue;
        $play['volume']*=($s['mix']['master']??80)*($s['mix'][$ch]??100)*($s['levels'][$tid]??100)/1000000;
        if($tid!==null)unset($play['previous'],$play['next'],$play['total'],$play['elapsed']);
        $out[$ch]=$play;
    }
    return $out;
}

// Folders are library metadata only: track IDs, binary parts and playback stay unchanged.
function audio_validate_folders(array $state):void {
    $folders=$state['folders']??[];
    audio_check(is_array($folders)&&count($folders)<=1000,'Troppe cartelle o configurazione non valida.');
    foreach($folders as $id=>$folder){
        audio_check(preg_match('/^[a-f0-9]{32}$/D',(string)$id)&&is_array($folder));
        $name=$folder['name']??null;
        $parent=$folder['parent']??null;
        audio_check(is_string($name)&&trim($name)!==''&&strlen($name)<=400,'Nome cartella non valido.');
        audio_check(is_string($parent)&&($parent===''||isset($folders[$parent])),'Cartella superiore non valida.');
    }
    foreach($folders as $id=>$folder){
        $seen=[$id=>true];
        $parent=$folder['parent'];
        while($parent!==''){
            audio_check(!isset($seen[$parent]),'La cartella non può contenere se stessa.');
            $seen[$parent]=true;
            $parent=$folders[$parent]['parent'];
        }
    }
    foreach($state['tracks'] as $track){
        $folder=$track['folderId']??'';
        audio_check(is_string($folder)&&($folder===''||isset($folders[$folder])),'La cartella della traccia non esiste.');
    }
}

function audio_request(PDO $db,array $ctx,string $op,array $body):array {
    if(!pokelar_table_exists($db,'campaign_audio')||!pokelar_table_exists($db,'campaign_audio_parts')||!pokelar_table_exists($db,'campaign_audio_clocks'))return ['ready'=>false];
    $scope=$ctx['campaignId'];
    $master=$ctx['role']==='master';
    $write=$op==='save'||$op==='chunk';
    if($write){
        audio_check($master&&!empty($ctx['write']));
        $db->prepare("INSERT IGNORE INTO campaign_audio(campaign_id,config) VALUES(?,'{}')")->execute([$scope]);
    }
    $row=audio_rows($db,'SELECT revision,config FROM campaign_audio WHERE campaign_id=?'.($write?' FOR UPDATE':''),[$scope])[0]??[];
    $rev=(int)($row['revision']??0);
    $s=json_decode($row['config']??'{}',true,32,JSON_THROW_ON_ERROR);
    $tracks=$s['tracks']??[];
    if($op==='chunk')return audio_upload($db,$scope,$body,$tracks);
    $now=audio_now();
    if($op==='save'){
        if(($body['revision']??null)!==$rev)throw new DomainException('Audio modificato da un altro Master. Riapri e riprova.',409);
        $next=$body['state']??null;
        audio_check(is_array($next)&&strlen(json_encode($next))<=2000000);
        foreach(['tracks','lists','places','battles','mix','levels','channels','pads'] as $key)audio_check(is_array($next[$key]??null));
        audio_check(in_array($next['mode']??null,['manual','place'],true));
        foreach(['levels','mix'] as $key)foreach($next[$key] as $volume)
            audio_check(is_int($volume)&&$volume>=0&&$volume<=100);
        foreach(['tracks','lists','places','pads','channels'] as $key)foreach($next[$key] as $entry){
            audio_check(is_array($entry));
            foreach(['volume'=>100,'fadeIn'=>60,'fadeOut'=>60] as $field=>$limit){
                $value=$entry[$field]??0;
                audio_check(is_numeric($value)&&$value>=0&&$value<=$limit);
            }
            if(in_array($key,['tracks','lists','pads'],true))
                audio_check(is_string($entry['name']??null)&&trim($entry['name'])!=='','Indica il nome.');
        }
        foreach($next['channels'] as $ch=>$cue){
            audio_check(in_array($ch,['music','ambient','fx'],true)&&is_int($cue['start']??null));
            audio_check(in_array($cue['target']??null,['all','pg','place','battle','master'],true));
        }
        foreach($next['tracks'] as $id=>$t){
            audio_check(preg_match('/^[a-f0-9]{32}$/D',(string)$id)&&is_array($t)&&is_string($t['name']??null)&&is_int($t['duration']??null)&&$t['duration']>0&&$t['duration']<=86400000);
            if(isset($tracks[$id]))audio_check($t['duration']===$tracks[$id]['duration']&&$t['parts']===$tracks[$id]['parts']);
            else audio_check((int)audio_rows($db,'SELECT COUNT(*) AS n FROM campaign_audio_parts WHERE campaign_id=? AND track=?',[$scope,$id])[0]['n']===($t['parts']??0)&&$t['parts']>0);
        }
        audio_validate_folders($next);
        foreach($next['lists'] as $l){
            audio_check(is_array($l['items']??null)&&array_is_list($l['items'])&&count($l['items'])<=500);
            foreach($l['items'] as $id)audio_check(is_string($id)&&isset($next['tracks'][$id]));
        }
        foreach(['places','battles','channels','pads'] as $key)foreach($next[$key] as $entry){
            audio_check(is_array($entry)&&is_array($entry['ids']??[]));
            foreach(['source','music','ambient','victory','defeat'] as $field)audio_check(is_string($entry[$field]??''));
        }
        foreach(array_diff_key($tracks,$next['tracks']) as $id=>$_)$db->prepare('DELETE FROM campaign_audio_parts WHERE campaign_id=? AND track=?')->execute([$scope,$id]);
        $next['epoch']=($next['mode']??'')!==($s['mode']??'manual')?$now:($s['epoch']??$now);
        $s=$next;
        $db->prepare('UPDATE campaign_audio SET revision=revision+1,config=? WHERE campaign_id=?')->execute([json_encode($s,JSON_THROW_ON_ERROR),$scope]);
        ++$rev;
    }
    $id=$master?null:(int)($ctx['trainerId']??0);
    $base=$encounters=[];
    $location=null;
    if(!$master){
        audio_check($id>0);
        if(($s['mode']??'')==='place'||in_array('place',array_column($s['channels']??[],'target'),true)){
            $location=(int)(audio_rows($db,'SELECT location_id FROM location_positions WHERE campaign_id=? AND trainer_id=? AND pokemon_id IS NULL',[$scope,$id])[0]['location_id']??0);
            if(($s['mode']??'')==='place'&&($ctx['campaignStatus']??'active')==='active'){
                $parents=array_column(audio_rows($db,'SELECT id,parent_id FROM locations WHERE campaign_id=?',[$scope]),'parent_id','id');
                $base=audio_location($db,$scope,$id,$s,$location,$parents,$now);
            }
        }
        if(!empty($s['battles'])||in_array('battle',array_column($s['channels']??[],'target'),true)){
            $encounters=audio_rows($db,"SELECT b.id,b.status,JSON_VALUE(b.state_json,'$.audioEnding') ending,
              JSON_VALUE(b.state_json,'$.audioEnded') ended,COALESCE(JSON_VALUE(b.state_json,'$.audioStarted'),UNIX_TIMESTAMP(b.updated_at)*1000) started
              FROM battle_encounters b JOIN battle_memberships m ON b.id=m.battle_id WHERE b.campaign_id=? AND m.trainer_id=? ORDER BY b.updated_at DESC",[$scope,$id]);
        }
    }
    $play=audio_project($s,$now,$id,$location,$base,$encounters);
    if(str_starts_with($op,'file/')){
        $track=substr($op,5);
        if(!isset($s['tracks'][$track])||(!$master&&!in_array($track,array_column($play,'id'),true)))throw new DomainException('Audio non disponibile.',404);
        $q=$db->prepare('SELECT mime,payload FROM campaign_audio_parts WHERE campaign_id=? AND track=? ORDER BY part');
        $q->execute([$scope,$track]);
        $bytes='';
        while($part=$q->fetch(PDO::FETCH_ASSOC)){$bytes.=$part['payload'];$mime=$part['mime'];}
        audio_check($bytes!=='');
        return ['bytes'=>$bytes,'mime'=>$mime];
    }
    $out=['ready'=>true,'now'=>$now,'play'=>$play];
    if(!$master)return $out;
    // Playback and destination lists can change independently of the mixer configuration.
    $out['revision']=$rev;
    if($op==='state'&&($_GET['knownRevision']??null)===(string)$rev)$out['sameConfig']=true;
    else $out['state']=$s;
    return $out+['people'=>audio_rows($db,"SELECT id,name FROM trainers WHERE campaign_id=? AND trainer_type='PG' AND is_archived=0 ORDER BY name",[$scope]),
        'locations'=>audio_rows($db,'SELECT id,name FROM locations WHERE campaign_id=? ORDER BY name',[$scope]),
        'encounters'=>audio_rows($db,'SELECT id,name,status FROM battle_encounters WHERE campaign_id=? ORDER BY id DESC',[$scope])];
}

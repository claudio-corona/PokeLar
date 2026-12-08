<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
require $argv[2].'/bootstrap.php';
require $argv[2].'/campaign_auth.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_r00_test','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
$cfg=pokelar_load_config();$cfg['GOOGLE_OAUTH_CLIENT_ID']='fixture-client';
function verify(bool $ok,string $why):void{if(!$ok)throw new RuntimeException($why);}
function deny(callable $fn,string $code):void{try{$fn();}catch(PokelarCamDenied $e){verify($e->reason===$code,'expected '.$code.' got '.$e->reason);return;}throw new RuntimeException('Unexpected auth acceptance '.$code);}
function provider(array $p,array $i=[],int $status=200):callable{
    return static function($url,$bearer)use($p,$i,$status){
        if(str_starts_with($url,'https://oauth2.googleapis.com/tokeninfo?access_token=')){
            verify($bearer===null,'tokeninfo bearer');return ['status'=>200,'data'=>array_replace(['aud'=>'fixture-client','sub'=>$p['sub'],'expires_in'=>'3600'],$i)];
        }
        verify($url==='https://www.googleapis.com/oauth2/v3/userinfo'&&$bearer==='fixture-token','userinfo transport');
        return ['status'=>$status,'data'=>$p];
    };
}
$q=$pdo->prepare('SELECT id,email,google_sub FROM app_users WHERE email=?');
$q->execute(['player@fixture.test']);$a=$q->fetch();
$p=['sub'=>$a['google_sub'],'email'=>$a['email'],'email_verified'=>true,'name'=>'Fixture verified'];
$exchange=fn($p,$i=[],$status=200)=>pokelar_cam_exchange_google($pdo,$cfg,'fixture-token',provider($p,$i,$status));
deny(fn()=>$exchange($p,['aud'=>'wrong']),'INVALID_CLIENT_ID');
deny(fn()=>$exchange($p,['aud'=>'','azp'=>'']),'INVALID_CLIENT_ID');
deny(fn()=>$exchange($p,['azp'=>'other']),'INVALID_CLIENT_ID');
deny(fn()=>$exchange($p,['expires_in'=>'0']),'INVALID_GOOGLE_TOKEN');
deny(fn()=>$exchange($p,['sub'=>'different']),'UNVERIFIED_IDENTITY');
deny(fn()=>$exchange(array_replace($p,['email_verified'=>false])),'UNVERIFIED_IDENTITY');
deny(fn()=>$exchange($p,[],401),'INVALID_GOOGLE_TOKEN');
deny(fn()=>$exchange(array_replace($p,['sub'=>'wrong'])),'ACCOUNT_NOT_AVAILABLE');
deny(fn()=>$exchange(array_replace($p,['email'=>'unknown@fixture.test','sub'=>'unknown'])),'ACCOUNT_NOT_AVAILABLE');
$master=$pdo->query("SELECT email,google_sub FROM app_users WHERE email='master@fixture.test'")->fetch();
$m=['email'=>$master['email'],'sub'=>$master['google_sub'],'email_verified'=>true,'name'=>'Fixture Master'];
$pdo->exec("UPDATE app_users SET status='disabled' WHERE email='master@fixture.test'");
deny(fn()=>$exchange($m),'ACCOUNT_DISABLED');
verify($pdo->query("SELECT status FROM app_users WHERE email='master@fixture.test'")->fetchColumn()==='disabled','allowlist resurrected');
$pdo->exec("UPDATE app_users SET status='active' WHERE email='master@fixture.test'");
$out=$exchange($p);$claims=pokelar_verify_session($cfg,$out['sessionToken']);
verify($out['sessionKind']==='campaign'&&$out['account']['id']===(string)$a['id']&&$out['platformRole']==='standard','metadata');
verify(count($out['campaigns'])===2&&$out['selectedCampaignId']===null,'two memberships selector');
verify(!isset($claims['role'])&&$claims['googleSub']===$p['sub']&&$claims['authRevision']==='0','signed claims');
verify($pdo->query("SELECT COUNT(*) FROM app_users WHERE email='unknown@fixture.test'")->fetchColumn()==0,'unknown account created');
echo json_encode(['token'=>$out['sessionToken'],'session'=>$out],JSON_THROW_ON_ERROR);

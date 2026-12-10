<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

foreach(['ApiProblem','Geometry','LocationRules','ArchiveInput','WriteDatabase','LocationArchiveRepository'] as $file)require_once __DIR__.'/'.$file.'.php';
// Internal service only. Caller must already hold the authenticated CAM
// transaction and its campaign root lock (same order as existing writers).
// No route is enabled until original media/redaction and legacy writers pass L3.
function archiveForContext(\PDO $pdo,array $ctx,callable $inspectPrivateAsset):LocationArchiveRepository{
    if(!$pdo->inTransaction()||($ctx['role']??null)!=='master'||!is_string($ctx['campaignId']??null))throw new \LogicException('Master CAM transaction required');
    $scope=$ctx['campaignId'];
    $q=$pdo->prepare('SELECT status FROM campaign_config WHERE id=? FOR UPDATE');$q->execute([$scope]);
    $status=$q->fetchColumn();$readOnly=!($ctx['write']??false);
    if(!in_array($status,['active','archived'],true)||(!$readOnly&&$status!=='active'))throw new ApiProblem(403,'READ_ONLY_OR_INACTIVE');
    $q=$pdo->prepare('SELECT revision FROM location_runtime WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);
    if($q->fetchColumn()===false)throw new ApiProblem(409,'RUNTIME_NOT_READY');
    return new LocationArchiveRepository(new PdoLocationDatabase($pdo,static function(\PDO $p,callable $work){if(!$p->inTransaction())throw new \LogicException('TRANSACTION_REQUIRED');return $work();}),$scope,$inspectPrivateAsset,$readOnly);
}

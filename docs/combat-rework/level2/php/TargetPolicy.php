<?php
declare(strict_types=1);
namespace Pokelar\CombatRework;
use DomainException;

/** Fixed-action targeting. Dynamic move/item rules remain in existing engine. */
final class TargetPolicy
{
    public static function fixed(string $kind): ?array
    {
        return match($kind) {
            'grapple','ambush'=>['mode'=>'enemy','min'=>1,'max'=>1],
            'cover-an-ally'=>['mode'=>'ally_under_attack','min'=>1,'max'=>1],
            'stabilize-an-ally'=>['mode'=>'ally','min'=>1,'max'=>1],
            'struggle'=>['mode'=>'single_other','min'=>1,'max'=>1],
            'capture'=>['mode'=>'wild_pokemon','min'=>1,'max'=>1],
            'help-another','flee','evade','clash','specialClash','noDefense','pass','recharge','search_cover','reach_cover','leave_cover','enter_arena','exit_arena','release_grapple'=>['mode'=>'implicit','min'=>0,'max'=>0],
            default=>null,
        };
    }
    /** Eligibility of ONE target; domain callback returns reason code or null after existing rules. */
    public static function reason(string $mode,array $actor,array $target,callable $domain): ?string
    {
        if (empty($target['active'])) return 'NOT_ACTIVE';
        if ($target['key']===$actor['key']) return 'SELF_NOT_ALLOWED';
        $ally=$target['team']===$actor['team'];
        if (($mode==='enemy' && $ally) || (in_array($mode,['ally','ally_under_attack'],true) && !$ally)) return 'WRONG_TEAM';
        if (in_array($mode,['enemy','single_other'],true) && empty($target['pokemonId']) && empty($target['inArena'])) return 'TRAINER_PROTECTED';
        if ($mode==='wild_pokemon' && (empty($target['pokemonId']) || !empty($target['trainerId']))) return 'NOT_COMPATIBLE';
        if (!in_array($mode,['enemy','ally','ally_under_attack','single_other','wild_pokemon'],true)) return 'NOT_COMPATIBLE';
        return $domain($actor,$target,$mode);
    }
    /** No coercion/deduplication of malformed or duplicate keys. Dynamic actions must delegate. */
    public static function validate(string $kind,array $actor,array $targets,array $members,callable $domain): void
    {
        $rule=self::fixed($kind);
        if ($rule===null) throw new DomainException('Usare il validatore specifico dell’azione.');
        if (!array_is_list($targets) || count($targets)<$rule['min'] || count($targets)>$rule['max']) throw new DomainException('Numero di bersagli non valido.');
        $seen=[];
        foreach ($targets as $key) {
            if (!is_string($key) || isset($seen[$key]) || !isset($members[$key])) throw new DomainException('Bersaglio non valido.');
            $seen[$key]=true;
            if (($reason=self::reason($rule['mode'],$actor,$members[$key],$domain))!==null) throw new DomainException($reason);
        }
    }
    /** Trusted server grant: store on pending action; never accept grant itself from player. */
    public static function grant(bool $master,string $requestId,string $actorKey,string $actionId,string $targetKey,string $reason): array
    {
        if (!$master || trim($reason)==='' || in_array('',[$requestId,$actorKey,$actionId,$targetKey],true)) throw new DomainException('Eccezione di portata non autorizzata.');
        return compact('requestId','actorKey','actionId','targetKey','reason');
    }
    public static function matches(?array $grant,string $requestId,string $actorKey,string $actionId,string $targetKey): bool
    {
        return $grant!==null && ($grant['requestId'] ?? null)===$requestId && ($grant['actorKey'] ?? null)===$actorKey &&
            ($grant['actionId'] ?? null)===$actionId && ($grant['targetKey'] ?? null)===$targetKey;
    }
    /** charge callback returns ['allowed'=>bool,'vulnerable'=>bool] from EXISTING charge rules.
     * Only call after ownership/type/team/rank/zone/HP validation. Never override those rules here.
     */
    public static function reach(array $actor,array $target,callable $charge,?array $trustedGrant,string $requestId,string $actionId): array
    {
        if ($actor['key']===$target['key']) return ['allowed'=>true,'vulnerable'=>false,'reason'=>null,'overridden'=>false];
        $manual=!empty($target['manualOutOfRange']) || in_array($target['key'],$actor['outOfRange'] ?? [],true);
        $automatic=$charge($target);
        $allowed=!$manual && $automatic['allowed'];
        $override=!$allowed && self::matches($trustedGrant,$requestId,$actor['key'],$actionId,$target['key']);
        return ['allowed'=>$allowed || $override,'vulnerable'=>($allowed || $override) && $automatic['allowed'] && $automatic['vulnerable'],
            'reason'=>($allowed || $override) ? null : 'OUT_OF_RANGE','overridden'=>$override];
    }
    /** Recall must identify a fielded owned Pokémon, not the trainer actor. */
    public static function recall(array $trainer,array $member,callable $blockReason): void
    {
        if (empty($trainer['trainerId']) || !empty($trainer['pokemonId']) || empty($trainer['active']) || empty($member['pokemonId']) || empty($member['active']) ||
            ($member['trainerId'] ?? null)!==$trainer['trainerId']) throw new DomainException('Scegli un tuo Pokémon schierato.');
        if ($reason=$blockReason($member)) throw new DomainException($reason);
    }
}

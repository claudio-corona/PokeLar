<?php
declare(strict_types=1);
require __DIR__.'/device_rules.php';
$count = 0;
function same(mixed $actual, mixed $expected): void {
    global $count;
    if ($actual !== $expected) throw new RuntimeException('Unexpected result: '.var_export($actual,true));
    ++$count;
}
function reject(callable $fn): void {
    try { $fn(); } catch (DomainException) { same(true,true); return; }
    throw new RuntimeException('Expected rejection');
}
$b = fn($charge,$old,$new,$type='PG',$archived=false,$rate=8) => pokelar_device_battery_after($charge,$type,$archived,$old,$new,$rate);
same($b(100,0,8),92);
same($b(100,0,24),76);
same($b(100,0,72),28);
same($b(100,0,104),0);
same($b(2,0,8),0);
same($b(0,0,24),0);
same($b(64,8,8),64);
same($b(100,null,240),100);
same($b(100,0,24,'PNG'),100);
same($b(null,0,24,'PNG'),null);
same($b(72,0,24,'PG',true),72);
same($b(null,0,24),null);
same($b(92,8,16),84);
same($b(100,16,24),92);
same($b(80,0,24,'PG',false,5),65);
same($b(100,0,PHP_INT_MAX),0);
reject(fn()=>$b(101,0,8));
reject(fn()=>$b(-1,0,8));
reject(fn()=>$b(100,8,0));
reject(fn()=>$b(100,null,-8));
reject(fn()=>$b(100,0,8,'PG',false,0));
reject(fn()=>$b(100,0,8,'PG',false,101));
for ($level=1;$level<=3;++$level) for ($required=1;$required<=3;++$required) same(pokelar_device_access_level_met($level,$required),$level >= $required);
reject(fn()=>pokelar_device_access_level_met(0,1));
reject(fn()=>pokelar_device_access_level_met(3,4));
echo "OK $count checks\n";

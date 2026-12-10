<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


final class Geometry
{
    public static function coordinate(mixed $v): float
    {
        if ((!is_int($v)&&!is_float($v))||!is_finite((float)$v)||$v<0||$v>1) throw new \InvalidArgumentException('INVALID_COORDINATE');
        $n=round((float)$v,8);
        return $n==0.0?0.0:$n;
    }
    private static function grid(array $p): array
    {
        if (!array_key_exists('x',$p)||!array_key_exists('y',$p)) throw new \InvalidArgumentException('INVALID_POINT');
        return [(int)round(self::coordinate($p['x'])*100000000),(int)round(self::coordinate($p['y'])*100000000)];
    }
    private static function cross(array $a,array $b,array $c): int
    {
        return ($b[0]-$a[0])*($c[1]-$a[1])-($b[1]-$a[1])*($c[0]-$a[0]);
    }
    private static function on(array $a,array $b,array $p): bool
    {
        return self::cross($a,$b,$p)===0 && $p[0]>=min($a[0],$b[0]) && $p[0]<=max($a[0],$b[0]) && $p[1]>=min($a[1],$b[1]) && $p[1]<=max($a[1],$b[1]);
    }
    private static function intersects(array $a,array $b,array $c,array $d): bool
    {
        $u=self::cross($a,$b,$c);$v=self::cross($a,$b,$d);$w=self::cross($c,$d,$a);$z=self::cross($c,$d,$b);
        return (($u>0&&$v<0)||($u<0&&$v>0)) && (($w>0&&$z<0)||($w<0&&$z>0)) || self::on($a,$b,$c)||self::on($a,$b,$d)||self::on($c,$d,$a)||self::on($c,$d,$b);
    }
    /** Candidate resource limit 128 vertices, not a game rule. Require 64-bit PHP. */
    public static function polygon(array $input): array
    {
        if (PHP_INT_SIZE<8) throw new \RuntimeException('64_BIT_PHP_REQUIRED');
        if (!array_is_list($input)||count($input)<3||count($input)>128) throw new \InvalidArgumentException('INVALID_POLYGON_SIZE');
        $g=[];$seen=[];$area=0;$n=count($input);
        foreach ($input as $p) {
            if (!is_array($p)) throw new \InvalidArgumentException('INVALID_POINT');
            $xy=self::grid($p);$key=implode(':',$xy);
            if (isset($seen[$key])) throw new \InvalidArgumentException('DUPLICATE_VERTEX');
            $seen[$key]=true;$g[]=$xy;
        }
        for($i=0;$i<$n;$i++){
            $a=$g[$i];$b=$g[($i+1)%$n];$c=$g[($i+2)%$n];
            $area+=$a[0]*$b[1]-$b[0]*$a[1];
            // Reject adjacent edges that overlap by backtracking.
            if(self::cross($a,$b,$c)===0 && (self::on($a,$b,$c)||self::on($b,$c,$a))) throw new \InvalidArgumentException('OVERLAPPING_EDGES');
            for($j=$i+1;$j<$n;$j++){
                if($j===$i+1||($i===0&&$j===$n-1)) continue;
                if(self::intersects($a,$b,$g[$j],$g[($j+1)%$n])) throw new \InvalidArgumentException('SELF_INTERSECTION');
            }
        }
        if($area===0) throw new \InvalidArgumentException('ZERO_AREA');
        return array_map(fn($p)=>['x'=>$p[0]/100000000,'y'=>$p[1]/100000000],$g);
    }
    /** Edge counts as inside. The caller must resolve overlapping rooms and hidden precedence. */
    public static function contains(array $polygon,array $point): bool
    {
        $g=array_map(self::grid(...),self::polygon($polygon));$p=self::grid($point);$inside=false;$n=count($g);
        for($i=0;$i<$n;$i++){
            $a=$g[$i];$b=$g[($i+1)%$n];
            if(self::on($a,$b,$p))return true;
            if(($a[1]>$p[1])!==($b[1]>$p[1])){
                $cross=self::cross($a,$b,$p);
                if(($b[1]>$a[1]&&$cross>0)||($b[1]<$a[1]&&$cross<0))$inside=!$inside;
            }
        }
        return $inside;
    }
    /** Validates ancestry from a complete, server-loaded parent map. Missing rows fail closed. */
    public static function canReparent(int $child,?int $parent,array $parents): bool
    {
        if($child<1||!array_key_exists($child,$parents))return false;
        $seen=[$child=>true];
        while($parent!==null){
            if($parent<1||isset($seen[$parent])||!array_key_exists($parent,$parents))return false;
            $seen[$parent]=true;$next=$parents[$parent];
            if($next!==null&&!is_int($next))return false;
            $parent=$next;
        }
        return true;
    }
}

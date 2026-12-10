<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** Candidate conservative pixel mask. Inputs are complete SERVER-resolved ACL facts,
 * never client polygons or permission flags. No auth, storage or HTTP route here. */
final class MapRedaction
{
    // Technical safety limits, not game rules. Confirm PHP limits/load in staging.
    public const MAX_PIXELS = 12000000;
    public const MAX_EDGES = 4096;
    private const EPS = 1e-7;
    private array $areas = [];
    public function __construct(private int $width, private int $height, private string $coverage, array $areas)
    {
        if($width<1||$height<1||$width>8192||$height>8192||$width*$height>self::MAX_PIXELS)throw new \InvalidArgumentException('INVALID_IMAGE_SIZE');
        if(!in_array($coverage,['full','partial','hidden'],true))throw new \InvalidArgumentException('INVALID_COVERAGE');
        $edges=0;
        foreach($areas as $area){
            if(!is_array($area)||!is_bool($area['visible']??null)||!is_array($area['polygon']??null))throw new \InvalidArgumentException('INVALID_AREA_POLICY');
            $p=Geometry::polygon($area['polygon']);$edges+=count($p);
            if($edges>self::MAX_EDGES)throw new \InvalidArgumentException('TOO_MANY_EDGES');
            $this->areas[]=['visible'=>$area['visible'],'polygon'=>array_map(fn($v)=>[$v['x']*$width,$v['y']*$height],$p)];
        }
    }
    /** Inclusive integer spans. No pixels on visible polygon edges are copied;
     * any pixel intersecting a hidden boundary is covered. Hidden wins overlaps.
     * Small extra edge occlusion is intentional, avoiding disclosure by rounding. */
    public function allowedRow(int $row):array
    {
        if($row<0||$row>=$this->height)throw new \InvalidArgumentException('INVALID_ROW');
        if($this->coverage==='hidden')return [];
        $allowed=$this->coverage==='full'?[[0,$this->width-1]]:[];$blocked=[];
        foreach($this->areas as $area){
            [$inside,$boundary]=$this->polygonRow($area['polygon'],$row);
            if($area['visible']){
                if($this->coverage==='partial')$allowed=array_merge($allowed,self::subtract($inside,$boundary));
            }else{$blocked=array_merge($blocked,$inside,$boundary);}
        }
        return self::subtract(self::merge($allowed),self::merge($blocked));
    }
    private function clip(float $a,float $b,bool $touch):?array
    {
        // Pixel center in interval, or whole pixel cell intersects interval.
        $lo=max(0,(int)ceil($a-($touch?1:0.5)-self::EPS));
        $hi=min($this->width-1,(int)floor($b-($touch?0:0.5)+self::EPS));
        return $lo<=$hi?[$lo,$hi]:null;
    }
    private function polygonRow(array $p,int $row):array
    {
        $center=$row+.5;$cross=[];$boundary=[];$n=count($p);
        for($i=0;$i<$n;$i++){
            [$ax,$ay]=$p[$i];[$bx,$by]=$p[($i+1)%$n];
            if(($ay>$center)!==($by>$center))$cross[]=$ax+($center-$ay)*($bx-$ax)/($by-$ay);
            $low=max(min($ay,$by),$row-self::EPS);$high=min(max($ay,$by),$row+1+self::EPS);
            if($low>$high)continue;
            if(abs($by-$ay)<self::EPS){$x0=$ax;$x1=$bx;}
            else{$x0=$ax+($low-$ay)*($bx-$ax)/($by-$ay);$x1=$ax+($high-$ay)*($bx-$ax)/($by-$ay);}
            $span=$this->clip(min($x0,$x1),max($x0,$x1),true);if($span!==null)$boundary[]=$span;
        }
        sort($cross,SORT_NUMERIC);if(count($cross)%2!==0)throw new \RuntimeException('INVALID_SCANLINE');
        $inside=[];for($i=0;$i<count($cross);$i+=2){$s=$this->clip($cross[$i],$cross[$i+1],false);if($s!==null)$inside[]=$s;}
        return [self::merge($inside),self::merge($boundary)];
    }
    private static function merge(array $spans):array
    {
        usort($spans,fn($a,$b)=>$a[0]<=>$b[0]);$out=[];
        foreach($spans as [$a,$b]){$i=count($out)-1;if($i>=0&&$a<=$out[$i][1]+1)$out[$i][1]=max($b,$out[$i][1]);else $out[]=[$a,$b];}return $out;
    }
    private static function subtract(array $allowed,array $blocked):array
    {
        $out=[];foreach($allowed as [$a,$b]){foreach($blocked as [$c,$d]){if($d<$a)continue;if($c>$b)break;if($c>$a)$out[]=[$a,min($b,$c-1)];$a=max($a,$d+1);if($a>$b)break;}if($a<=$b)$out[]=[$a,$b];}return $out;
    }
}

/** Optional GD adapter. Never returns original bytes, even for full coverage.
 * Call after authorization and with verified, private, normalized asset bytes.
 * No EXIF/ICC/filename copied. Return value contains new opaque PNG only.
 * No fallback if decoder/encoder fails. Do not send response until successful. */
final class MapPngRenderer
{
    public static function render(string $original,int $width,int $height,string $coverage,array $areas):string
    {
        $mask=new MapRedaction($width,$height,$coverage,$areas);
        if(!extension_loaded('gd'))throw new \RuntimeException('GD_UNAVAILABLE');
        if(strlen($original)>20*1024*1024)throw new \InvalidArgumentException('IMAGE_TOO_LARGE');
        $info=@getimagesizefromstring($original);
        if($info===false||$info[0]!==$width||$info[1]!==$height||!in_array($info[2],[IMAGETYPE_PNG,IMAGETYPE_JPEG,IMAGETYPE_WEBP],true))throw new \InvalidArgumentException('INVALID_SOURCE_IMAGE');
        $src=@imagecreatefromstring($original);if($src===false)throw new \RuntimeException('IMAGE_DECODE_FAILED');
        $dst=imagecreatetruecolor($width,$height);if($dst===false)throw new \RuntimeException('IMAGE_ALLOC_FAILED');
        $background=imagecolorallocate($dst,16,24,32);
        if($background===false||!imagefill($dst,0,0,$background)||!imagealphablending($dst,true)||!imagesavealpha($dst,false))throw new \RuntimeException('IMAGE_INIT_FAILED');
        for($y=0;$y<$height;$y++)foreach($mask->allowedRow($y) as [$lo,$hi])if(!imagecopy($dst,$src,$lo,$y,$lo,$y,$hi-$lo+1,1))throw new \RuntimeException('IMAGE_COPY_FAILED');
        ob_start();try{if(!imagepng($dst,null,6))throw new \RuntimeException('IMAGE_ENCODE_FAILED');$png=ob_get_contents();}finally{ob_end_clean();}
        if(!is_string($png)||!str_starts_with($png,"\x89PNG\r\n\x1a\n")||!str_ends_with($png,"\x00\x00\x00\x00IEND\xaeB`\x82"))throw new \RuntimeException('IMAGE_ENCODE_FAILED');
        return $png;
    }
}

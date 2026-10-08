<?php
declare(strict_types=1);
namespace Weact;

final class ImageProcessor
{
    public const VERSION='webp-v1';
    public const LIMIT=20971520;
    public static function process(string $bytes,string $declaredMime): array
    {
        if (strlen($bytes)<12 || strlen($bytes)>self::LIMIT) { throw new \DomainException('Image byte limit'); }
        $mime=(new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
        if (!in_array($mime,['image/jpeg','image/png','image/webp'],true) || $mime!==$declaredMime) { throw new \DomainException('Image MIME mismatch'); }
        $info=@getimagesizefromstring($bytes);
        if (!$info || $info[0]<1 || $info[1]<1 || $info[0]*$info[1]>40000000 || max($info[0],$info[1])>16384) { throw new \DomainException('Image pixel limit'); }
        if ($mime==='image/png') { self::checkChunks($bytes,8,true); }
        if ($mime==='image/webp') { self::checkChunks($bytes,12,false); }
        \Imagick::setResourceLimit(\Imagick::RESOURCETYPE_MEMORY,256*1024*1024);
        \Imagick::setResourceLimit(\Imagick::RESOURCETYPE_MAP,256*1024*1024);
        \Imagick::setResourceLimit(\Imagick::RESOURCETYPE_DISK,0);
        \Imagick::setResourceLimit(\Imagick::RESOURCETYPE_THREAD,1);
        \Imagick::setResourceLimit(\Imagick::RESOURCETYPE_TIME,20);
        $source=new \Imagick();
        try {
            $source->readImageBlob($bytes);
            if ($source->getNumberImages()!==1) { throw new \DomainException('Animated images unsupported'); }
            self::orient($source);
            $source->transformImageColorspace(\Imagick::COLORSPACE_SRGB);
            $source->stripImage();
            $width=$source->getImageWidth(); $height=$source->getImageHeight();
            $result=[];
            foreach (['card_320'=>320,'card_640'=>640,'detail_960'=>960,'detail_1600'=>1600] as $name=>$target) {
                $image=clone $source;
                if (str_starts_with($name,'card_')) {
                    $side=min($width,$height);
                    $image->cropImage($side,$side,intdiv($width-$side,2),intdiv($height-$side,2));
                    $image->setImagePage(0,0,0,0);
                    $size=min($target,$side); $image->resizeImage($size,$size,\Imagick::FILTER_LANCZOS,1);
                } else {
                    $size=min($target,$width);
                    $image->resizeImage($size,max(1,(int)round($height*$size/$width)),\Imagick::FILTER_LANCZOS,1);
                }
                $image->stripImage(); $image->setImageFormat('webp'); $image->setImageCompressionQuality(82);
                $encoded=$image->getImageBlob();
                if (!$encoded || (new \finfo(FILEINFO_MIME_TYPE))->buffer($encoded)!=='image/webp') { throw new \RuntimeException('WebP encoding failed'); }
                $result[$name]=['bytes'=>$encoded,'width'=>$image->getImageWidth(),'height'=>$image->getImageHeight(),
                                'sha256'=>hash('sha256',$encoded),'mime'=>'image/webp'];
                $image->clear();
            }
            return $result;
        } catch (\ImagickException $e) { throw new \DomainException('Image decoding failed'); }
        finally { $source->clear(); }
    }
    private static function checkChunks(string $bytes,int $offset,bool $png): void
    {
        $total=strlen($bytes);
        while ($offset+8<=$total) {
            $length=unpack($png?'N':'V',substr($bytes,$offset+($png?0:4),4))[1];
            $type=substr($bytes,$offset+($png?4:0),4);
            if (($png && $type==='acTL') || (!$png && in_array($type,['ANIM','ANMF'],true))) { throw new \DomainException('Animated images unsupported'); }
            if ($length>$total-$offset-8) { throw new \DomainException('Truncated image'); }
            $offset+=8+$length+($png?4:($length%2));
        }
    }
    private static function orient(\Imagick $image): void
    {
        $orientation=$image->getImageOrientation();
        if (in_array($orientation,[2,5,7],true)) { $image->flopImage(); }
        if ($orientation===4) { $image->flipImage(); }
        $angle=[3=>180,5=>270,6=>90,7=>90,8=>270][$orientation]??0;
        if ($angle) { $image->rotateImage('transparent',$angle); }
        $image->setImageOrientation(\Imagick::ORIENTATION_TOPLEFT);
    }
}

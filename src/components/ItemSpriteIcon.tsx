import {ProtectedImage} from './ProtectedImage';
import {useState} from 'react';
import {Package} from 'lucide-react';
import {resolveMergedItemImageUrl} from '../services/pokeApiItemService';
import {itemThumbnail} from '../services/itemThumbnail';

export function ItemSpriteIcon({ src, alt }: { src?: string; alt: string }) {
  const image = resolveMergedItemImageUrl(alt, src);
  const [failed, setFailed] = useState<string[]>([]);
  const url = image && [itemThumbnail(image), image, resolveMergedItemImageUrl(alt)].find(candidate => candidate && !failed.includes(candidate));

  if (!url) {
    return <Package className="w-5 h-5 text-slate-500" />;
  }

  const isArtwork = url.startsWith('/assets/aistudio/');

  return (
    <ProtectedImage
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      className="w-full h-full object-contain"
      style={{ imageRendering: isArtwork ? 'auto' : 'pixelated' }}
      loading="lazy"
      onError={() => setFailed(old => [...old, url])}
    />
  );
}

import type {ImgHTMLAttributes} from 'react';
import {getBackendSessionToken} from '../services/googleAuth';
import {isProtectedLocationAsset} from '../services/locationMedia';
import {useLocationMedia} from './touchscreen/useLocationMedia';

// Keep the original image presentation; authenticated assets are fetched
// with campaign headers and displayed through a temporary object URL.
export function ProtectedImage({src,...props}:ImgHTMLAttributes<HTMLImageElement>){
  const protectedSource=typeof src==='string'&&isProtectedLocationAsset(src)?src:null;
  const media=useLocationMedia(protectedSource,getBackendSessionToken(),0);
  // Avoid firing an image error while the authenticated blob is still loading.
  // Remount the image when its source changes, clearing old DOM error state.
  if(protectedSource&&!media.url)return <span role="img" aria-label={props.alt??'Immagine'} title={media.error??'Caricamento immagine'} className={props.className}>{media.error?'Immagine non disponibile':''}</span>;
  return <img key={protectedSource??src} {...props} src={protectedSource?media.url!:src}/>;
}

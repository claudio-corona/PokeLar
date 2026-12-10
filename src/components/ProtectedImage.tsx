import type {ImgHTMLAttributes} from 'react';
import {getBackendSessionToken} from '../services/googleAuth';
import {isProtectedLocationAsset} from '../services/locationMedia';
import {useLocationMedia} from './touchscreen/useLocationMedia';

// Keep the original image presentation; authenticated assets are fetched
// with campaign headers and displayed through a temporary object URL.
export function ProtectedImage({src,...props}:ImgHTMLAttributes<HTMLImageElement>){
  const protectedSource=typeof src==='string'&&isProtectedLocationAsset(src)?src:null;
  const media=useLocationMedia(protectedSource,getBackendSessionToken(),0);
  return <img {...props} src={protectedSource?(media.url??undefined):src}/>;
}

import { getCampaignClient } from './googleAuth';
import { CampaignSessionError } from './campaignSession';
import type { UploadedMediaAsset } from '../types/pokelar';
const API_BASE = ((import.meta as any)?.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export class ApiError extends Error {
  constructor(message:string,public status=0,public code?:string){super(message);this.name='ApiError';}
}
function normalize(error:unknown):never{
  if(error instanceof CampaignSessionError)throw new ApiError(error.message,error.status,error.code);
  if(error instanceof TypeError)throw new ApiError('Connessione al server non disponibile.',0,'NETWORK_ERROR');
  throw error;
}
export async function apiRequest<T=any>(path:string,options:{method?:'GET'|'POST'|'PUT'|'PATCH'|'DELETE';body?:unknown;auth?:boolean}={}):Promise<T>{
  try{
    if(options.auth===false){
      if(path!=='/api/health'||(options.method??'GET')!=='GET')throw new Error('Rotta pubblica non disponibile.');
      const r=await fetch(API_BASE+path,{cache:'no-store',redirect:'error'});
      const v=await r.json();if(!r.ok||v?.ok===false)throw new ApiError(v?.error||'Backend non disponibile.',r.status,v?.code);
      return v as T;
    }
    return await getCampaignClient().scoped<T>(path,options.method??'GET',options.body);
  }catch(e){normalize(e);}
}
export async function uploadFileToApi(path:string,file:File,kind:'trainer_avatar'|'species_sprite'|'item_icon'|'location_image'|'screensaver'|'archive_doc'|'general'):Promise<UploadedMediaAsset>{
  try{
    // Do not fall back to unconverted global upload routes.
    if(kind==='species_sprite'||kind==='general')throw new ApiError('Tipo di upload non disponibile per questa campagna.',403);
    return await getCampaignClient().upload(path,file,kind);
  }catch(e){normalize(e);}
}

import {unzipSync,strFromU8,strToU8,zipSync} from 'three/addons/libs/fflate.module.js';
import {setLibrary,type Drive3dSurfaceItem} from './vtt/drive3dCatalog';
import {POKEMON_MAP,type PokemonSpecies} from './vtt/pokemonData';

let contents:Record<string,Uint8Array>={};
let pending=false;
export function libraryDirty(){return pending}
export function readAsset(key:string){return contents[key]}
export function readMetadata<T>(key:string):T[]{
  return contents[key]?JSON.parse(strFromU8(contents[key])):[];
}
export function stageAsset(key:string,value?:Uint8Array){
  if(value)contents[key]=value;
  else delete contents[key];
  pending=true;
}
export function stageMetadata(key:string,rows:unknown[]){
  stageAsset(key,strToU8(JSON.stringify(rows)));
}
export function libraryFile(){
  const files={'library.json':strToU8('{"archives":{},"items":[],"surfaces":[]}'),...contents};
  return new File([new Uint8Array(zipSync(files,{level:0}))],'MapStudio.zip',{type:'application/zip'});
}
const urls=new Map<string,string>();
export function assetUrl(path:string){return urls.get(path)||''}
export function clearLibrary(){
  for(const url of urls.values())URL.revokeObjectURL(url);
  urls.clear();contents={};pending=false;
  for(const id of Object.keys(POKEMON_MAP))delete POKEMON_MAP[Number(id)];
  setLibrary({archives:{},items:[],surfaces:[]});
}
export function unpack(bytes:ArrayBuffer,preserveImports=false){
  let total=0;
  const files=unzipSync(new Uint8Array(bytes),{filter(entry){
    if((total+=entry.originalSize)>100_000_000)throw Error('Libreria troppo grande');
    return true;
  }});
  if(preserveImports){
    for(const [path,item] of Object.entries(contents)){
      if(path.startsWith('objects/')||['surfaces.json','imports.json','overrides.json'].includes(path))files[path]=new Uint8Array(item);
    }
  }
  if(!files['library.json'])throw Error('Seleziona lo ZIP MapStudio con library.json');
  const data=JSON.parse(strFromU8(files['library.json']));
  if(!Array.isArray(data.items)||!Array.isArray(data.surfaces)||!data.archives)throw Error('Catalogo non valido');
  // Index only colour materials from the supplied private environment archives.
  const surfaces:Drive3dSurfaceItem[]=data.surfaces;
  for(const [archiveId,archive] of Object.entries(data.archives)){
    const bytes=files['archives/'+archiveId+'.zip'];
    if(!bytes||!surfaces.some(s=>s.archiveId===archiveId))continue;
    const known=new Set(surfaces.filter(s=>s.archiveId===archiveId).map(s=>s.texturePath.split('/').pop()));
    unzipSync(bytes,{filter({name}){
      const file=name.split('/').pop()!;
      if(known.has(file)||! /^(floor|wall|wood|carpet|grass|rock|snow)\d+[_-].+\.png$/i.test(file)||/_[a-z]\.png$/i.test(file)||name.includes('__MACOSX'))return false;
      known.add(file);
      const wall=/^wall/i.test(file);
      const id='surface:'+archiveId+':'+file;
      surfaces.push({id,archiveId,texturePath:name,surfaceKind:wall?'wall':'floor',
        name:(wall?'Parete':'Pavimento')+' · '+(archive as {label:string}).label+' · '+file.replace(/\.png$/i,'').replaceAll('_',' '),
        subtitle:'Libreria privata',...(/^floor02/i.test(file)?{suggestedTerrain:'lab_grate' as const}:{})});
      return false;
    }});
  }
  const looks:PokemonSpecies[]=files['appearance.json']?JSON.parse(strFromU8(files['appearance.json'])):[];
  return Object.assign(()=>{
    clearLibrary();
    contents=files;setLibrary(data);
    for(const entry of looks)POKEMON_MAP[entry.dexId]=entry;
    for(const [path,content] of Object.entries(files)){
      const type=path.endsWith('.png')?'image/png':path.endsWith('.glb')?'model/gltf-binary':path.endsWith('.ogg')?'audio/ogg':path.endsWith('.zip')?'application/zip':'';
      if(type)urls.set(path,URL.createObjectURL(new Blob([new Uint8Array(content)],{type})));
    }
  },{file:()=>new File([new Uint8Array(zipSync(files,{level:0}))],'MapStudio.zip',{type:'application/zip'})});
}

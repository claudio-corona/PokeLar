import {unzipSync,strFromU8,strToU8,zipSync} from 'three/addons/libs/fflate.module.js';
import {setLibrary} from './vtt/drive3dCatalog';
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
export function unpack(bytes:ArrayBuffer){
  let total=0;
  const files=unzipSync(new Uint8Array(bytes),{filter(entry){
    if((total+=entry.originalSize)>100_000_000)throw Error('Libreria troppo grande');
    return true;
  }});
  if(!files['library.json'])throw Error('Seleziona lo ZIP MapStudio con library.json');
  const data=JSON.parse(strFromU8(files['library.json']));
  if(!Array.isArray(data.items)||!Array.isArray(data.surfaces)||!data.archives)throw Error('Catalogo non valido');
  const looks:PokemonSpecies[]=files['appearance.json']?JSON.parse(strFromU8(files['appearance.json'])):[];
  return ()=>{
    clearLibrary();
    contents=files;setLibrary(data);
    for(const entry of looks)POKEMON_MAP[entry.dexId]=entry;
    for(const [path,content] of Object.entries(files)){
      const type=path.endsWith('.png')?'image/png':path.endsWith('.glb')?'model/gltf-binary':path.endsWith('.ogg')?'audio/ogg':path.endsWith('.zip')?'application/zip':'';
      if(type)urls.set(path,URL.createObjectURL(new Blob([new Uint8Array(content)],{type})));
    }
  };
}

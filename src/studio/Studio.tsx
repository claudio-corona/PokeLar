import {useCallback,useEffect,useRef,useState,useMemo} from 'react';
import {visiblePoll} from '../services/visiblePoll';
import type {StudioProps} from './StudioButton';
import StudioEditor from './StudioEditor';
import {BiomeType,type VttMapDocument} from './vtt/schema';
import {generateMapByBiome} from './vtt/generators';
import {clearLibrary,unpack,libraryDirty,libraryFile} from './library';
import {resetModels} from './vtt/customMapAssets';
import {resetSprites} from './vtt/driveAssets';
import {pokemonAssets,resetPokemon,type StudioSpecies} from './vtt/pokemonAssets';

type Actor={key:string;name:string;self:boolean;dexId:number;x:number;y:number;rotation:number;hidden:boolean;at:number};
type State={mapRevision:number;revision:number;library:number;map:VttMapDocument;actors:Actor[];published:boolean;movable:boolean;species?:StudioSpecies[]};
function fresh(){
  const map=generateMapByBiome(BiomeType.FOREST);
  map.pokemon=[];delete map.events;delete map.zones;
  return map;
}
const button='rounded border border-cyan-800 bg-slate-900 px-3 py-1 text-cyan-200 disabled:opacity-40';
export default function Studio({client,location,master,onClose}:StudioProps&{onClose:()=>void}){
  const path='/api/studio/'+location;
  const [state,setState]=useState<State>(),[preview,setPreview]=useState(!master),[error,setError]=useState('');
  const [selected,select]=useState(''),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false);
  const draft=useRef<VttMapDocument|undefined>(undefined),current=useRef<State|undefined>(undefined),seq=useRef(0),lock=useRef(false);
  const edited=useCallback((map:VttMapDocument)=>{draft.current=map;setDirty(map!==current.current?.map)},[]);
  const read=useCallback(async(force=false)=>{
    if(!force&&(lock.current||master&&!preview&&current.current))return;
    const generation=++seq.current;
    try{
      const prev=current.current;
      const next=await client.scoped<State>(path+(master&&!prev?'?catalog=1':''));
      if(generation!==seq.current)return;
      if(prev&&!force&&next.revision===prev.revision&&next.library===prev.library&&next.movable===prev.movable&&
         JSON.stringify(next.actors)===JSON.stringify(prev.actors)&&JSON.stringify(next.map)===JSON.stringify(prev.map))return;
      if(next.library!==prev?.library){
        if(next.library){
          const url=await client.media(path+'/library');
          try{
            const bytes=await (await fetch(url)).arrayBuffer();
            if(generation!==seq.current)return;
            unpack(bytes)();
          }finally{URL.revokeObjectURL(url)}
        }else clearLibrary();
        resetModels();resetSprites();resetPokemon();
      }
      next.species??=prev?.species;
      if(next.species&&(!master||next.library!==prev?.library))pokemonAssets.setSpecies(next.species);
      next.map??=prev?.map??fresh();
      current.current=next;draft.current=next.map;setState(next);setDirty(false);
    }catch(e){
      if(generation!==seq.current)return;
      if(!master){setState(undefined);current.current=undefined;clearLibrary()}
      setError(String(e));
    }
  },[client,path,master,preview]);
  useEffect(()=>{const stop=visiblePoll(()=>read(),4000,0,'scene');return()=>{stop();seq.current++}},[read]);
  useEffect(()=>()=>{clearLibrary();resetModels();resetSprites();resetPokemon()},[]);
  async function upload(file:File){
    if(file.size>45000000)throw Error('Massimo 45 MB');
    unpack(await file.arrayBuffer());
    await client.scoped(path+'/library?revision='+state!.library,'POST',file);
  }
  async function write(body:unknown){
    if(lock.current||!state)return;
    lock.current=true;seq.current++;setBusy(true);setError('');
    try{
      if(body instanceof File){
        await upload(body);
      }else{
        if(!preview&&libraryDirty()){
          if(!confirm('Salvare anche gli asset importati nella libreria privata della campagna? I giocatori autorizzati potranno scaricarli.'))return;
          await upload(libraryFile());
        }
        await client.scoped(path,'POST',{mapRevision:state.mapRevision,revision:state.revision,...body as object});
      }
      await read(true);
    }catch(e){setError(String(e))}
    finally{lock.current=false;setBusy(false)}
  }
  const actor=master?state?.actors.find(a=>a.key===selected)??state?.actors[0]:state?.actors.find(a=>a.self);
  useEffect(()=>{
    if(!preview)return;
    const steps:Record<string,[number,number]>={ArrowUp:[0,-1],KeyW:[0,-1],ArrowDown:[0,1],KeyS:[0,1],
      ArrowLeft:[-1,0],KeyA:[-1,0],ArrowRight:[1,0],KeyD:[1,0]};
    const move=(event:KeyboardEvent)=>{
      if(event.altKey||event.metaKey||event.ctrlKey||!steps[event.code]||(event.target as HTMLElement)?.closest('select,input,textarea'))return;
      event.stopImmediatePropagation();event.preventDefault();
      if(!actor||!state?.movable||lock.current||event.repeat)return;
      const [dx,dy]=steps[event.code];
      void write({key:actor.key,dx,dy});
    };
    window.addEventListener('keydown',move,true);
    return ()=>window.removeEventListener('keydown',move,true);
  });
  const [walking,setWalking]=useState(false);
  useEffect(()=>{
    if(!preview||!state)return;
    const moving=state.actors.some(a=>Date.now()-a.at<1500);
    setWalking(moving);
    if(moving){const timer=setTimeout(()=>setWalking(false),700);return()=>clearTimeout(timer)}
  },[state,preview]);
  const scene=useMemo(()=>state&&preview?{...state.map,
    spawn:actor?{x:actor.x,y:actor.y,yaw:actor.rotation}:state.map.spawn,
    pokemon:[...(state.map.pokemon??[]),...state.actors.filter(a=>a.key!==actor?.key).map(a=>({
    id:'actor-'+a.key,x:a.x,y:a.y,dexId:a.dexId,rotation:a.rotation,nickname:a.name,animMode:walking&&Date.now()-a.at<1300?'walk' as const:'idle' as const
  }))]}:draft.current,[state,preview,walking,actor]);
  return <>
    <header className="flex flex-wrap items-center gap-2 border-b border-slate-700 p-2 text-sm">
      <strong>Map Studio {dirty?'· modifiche da salvare':''}</strong>
      {master&&state&&<>
        <button className={button} disabled={busy||dirty||!state.revision} onClick={()=>{if(!preview&&libraryDirty()){setError("Salva prima gli asset della campagna.");return}setPreview(!preview)}}>{preview?'Modifica':'Esplora'}</button>
        {!preview&&<>
          <button className={button} disabled={busy} onClick={()=>write({map:draft.current,published:state.published})}>Salva {state.published?'e aggiorna':'bozza'}</button>
          <button className={button} disabled={busy} onClick={()=>write({map:draft.current,published:!state.published})}>{state.published?'Rendi privata':'Condividi nel luogo'}</button>
          <label className={button}>{state.library?'Sostituisci libreria':'Importa libreria ZIP'}<input type="file" className="sr-only" accept=".zip" disabled={busy||dirty} onChange={e=>{
            const file=e.target.files?.[0];e.target.value='';
            if(file&&confirm('Caricare su R2 la libreria grafica per questa campagna? I giocatori con accesso alla mappa potranno scaricarla.'))void write(file);
          }}/></label>
        </>}
        {preview&&actor&&<><select className={button} value={actor.key} onChange={e=>select(e.target.value)}>{state.actors.map(a=><option key={a.key} value={a.key}>{a.name}</option>)}</select>
          <button className={button} disabled={busy} onClick={()=>write({key:actor.key,hidden:!actor.hidden})}>{actor.hidden?'Ripristina visibilità':'Nascondi'}</button></>}
      </>}
      {preview&&actor&&state?.movable&&([[-1,0],[0,-1],[0,1],[1,0]]).map(([dx,dy],i)=><button className={button} key={i} disabled={busy} onClick={()=>write({key:actor.key,dx,dy})}>{'←↑↓→'[i]}</button>)}
      {preview&&state?.actors.filter(a=>a.dexId>0).map(a=><button key={a.key} className={button} onClick={async()=>{if(!(await pokemonAssets.playCry(a.dexId)).ok)setError('Verso non disponibile nella libreria.')}}>♪ {a.name}</button>)}
      <button className={button+' ml-auto'} disabled={busy} onClick={()=>{if(!(dirty||libraryDirty())||confirm('Uscire senza salvare le modifiche?'))onClose()}}>Chiudi</button>
    </header>
    {error&&<p role="alert" className="p-2 text-amber-300">{error}</p>}
    <div className="min-h-0 flex-1">{state&&scene?<StudioEditor key={state.library+':'+preview+':'+(preview?'live':state.revision)} preview={preview} initial={scene} onEdit={edited}/>:!error&&'Caricamento…'}</div>
  </>;
}

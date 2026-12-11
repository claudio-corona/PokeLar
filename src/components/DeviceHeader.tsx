import {createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState,type ButtonHTMLAttributes,type MouseEvent,type ReactNode} from 'react';
import {ArrowLeft,RefreshCw} from 'lucide-react';

type Kind='back'|'refresh';
type Action={kind:Kind;disabled:boolean;click:(event:MouseEvent<HTMLButtonElement>)=>void};
const HeaderContext=createContext<{actions:Map<string,Action>;register:(id:string,action:Action)=>()=>void}|null>(null);
const ScopeContext=createContext(true);

export function DeviceHeaderProvider({children}:{children:ReactNode}){
  const [actions,setActions]=useState(()=>new Map<string,Action>());
  const register=useCallback((id:string,action:Action)=>{
    setActions(old=>new Map(old).set(id,action));
    return()=>setActions(old=>{if(old.get(id)!==action)return old;const next=new Map(old);next.delete(id);return next;});
  },[]);
  const value=useMemo(()=>({actions,register}),[actions,register]);
  return <HeaderContext.Provider value={value}>{children}</HeaderContext.Provider>;
}
// Hidden activity panels retain state but cannot register toolbar actions.
export function DeviceHeaderScope({active,children}:{active:boolean;children:ReactNode}){
  const parent=useContext(ScopeContext);
  return <ScopeContext.Provider value={parent&&active}>{children}</ScopeContext.Provider>;
}
export function DeviceHeaderButton({kind,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{kind:Kind}){
  const context=useContext(HeaderContext),active=useContext(ScopeContext),id=useId();
  const register=context?.register;
  const handler=useRef(props.onClick);handler.current=props.onClick;
  const disabled=!!props.disabled;
  useEffect(()=>{
    if(!register||!active)return;
    return register(id,{kind,disabled,click:event=>handler.current?.(event)});
  },[register,active,id,kind,disabled]);
  if(context&&active)return null;
  return <button type="button" {...props}/>;
}
export function DeviceHeaderControls(){
  const context=useContext(HeaderContext);
  const actions=[...(context?.actions.values()??[])];
  const backs=actions.filter(a=>a.kind==='back'),back=backs[backs.length-1];
  const refresh=actions.filter(a=>a.kind==='refresh');
  return <>
    {back&&<button type="button" aria-label="Indietro" title="Indietro" disabled={back.disabled} className="silph-tasto-pokelar disabled:opacity-50" onClick={back.click}><ArrowLeft className="size-3.5"/></button>}
    {refresh.length>0&&<button type="button" aria-label="Aggiorna" title="Aggiorna schermata" disabled={refresh.every(a=>a.disabled)} className="silph-tasto-pokelar disabled:opacity-50" onClick={event=>{for(const action of refresh)if(!action.disabled)action.click(event);}}><RefreshCw className="size-3.5"/></button>}
  </>;
}

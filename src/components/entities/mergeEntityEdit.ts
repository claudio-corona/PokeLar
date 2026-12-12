// Merge only the Master's actual edits onto the latest entity revision.
// Lists (interactions, puzzles, machine elements) are atomic: conflicting
// edits must be reviewed rather than silently reordering or dropping rows.
const object=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function same(a:unknown,b:unknown):boolean{
 if(Object.is(a,b))return true;
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>same(v,b[i]));
 if(object(a)&&object(b)){const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&same(a[k],b[k]));}
 return false;
}
const fieldName=(path:string)=>path.startsWith('config.interactions')?'le prove e le interazioni':path.startsWith('config.machinery')?'il macchinario':path.startsWith('config')?'la configurazione':path.startsWith('initialState')?'lo stato iniziale':path.startsWith('state')?'lo stato attuale':path==='poiId'?'la collocazione':'il modello associato';
export function mergeEntityEdit(base:unknown,draft:unknown,current:unknown,path=''):unknown{
 if(same(base,draft))return current;
 if(same(base,current)||same(draft,current))return draft;
 if(object(base)&&object(draft)&&object(current)){
  const result:Record<string,unknown>={};
  for(const key of new Set([...Object.keys(base),...Object.keys(draft),...Object.keys(current)])){
   const value=mergeEntityEdit(base[key],draft[key],current[key],path?path+'.'+key:key);
   if(value!==undefined)result[key]=value;
  }
  return result;
 }
 throw new Error('Sono cambiati anche '+fieldName(path)+'. La tua bozza è conservata: confrontala con i dati aggiornati prima di salvare.');
}

/** One read per channel. Mutation epochs fence off responses started before a write.
 * Reads never acquire the action lock: clicks during polling execute immediately. */
export class SceneSync {
  private epoch=0;
  private closed=false;
  private flight?:{epoch:number;promise:Promise<void>};
  isActive(){return !this.closed;}
  activate(){this.closed=false;++this.epoch;}
  invalidate(){++this.epoch;}
  dispose(){this.closed=true;++this.epoch;}
  read<T>(fetchValue:()=>Promise<T>,apply:(value:T)=>void,failed:(error:unknown)=>void):Promise<void>{
    if(this.closed)return Promise.resolve();
    const epoch=this.epoch;
    if(this.flight){
      if(this.flight.epoch===epoch)return this.flight.promise;
      return this.flight.promise.catch(()=>{}).then(()=>this.read(fetchValue,apply,failed));
    }
    const current=()=>!this.closed&&epoch===this.epoch;
    const promise=Promise.resolve().then(fetchValue).then(value=>{if(current())apply(value);},error=>{if(current())failed(error);})
      .finally(()=>{if(this.flight?.promise===promise)this.flight=undefined;});
    this.flight={epoch,promise};
    return promise;
  }
}
/** Structural sharing for JSON DTOs; retain unchanged branches as well as snapshots. */
export function sameScene<T>(old:T,next:T):T{
  if(old===next)return old;
  if(!old||!next||typeof old!=='object'||typeof next!=='object')return next;
  if(Array.isArray(old)&&Array.isArray(next)){
    const values=next.map((value,i)=>sameScene(old[i],value));
    return (old.length===values.length&&values.every((value,i)=>value===old[i])?old:values) as T;
  }
  if(Object.getPrototypeOf(old)!==Object.prototype||Object.getPrototypeOf(next)!==Object.prototype)return next;
  const before=old as Record<string,unknown>,after=next as Record<string,unknown>,keys=Object.keys(after);
  const entries=keys.map(key=>[key,sameScene(before[key],after[key])] as const);
  const unchanged=Object.keys(before).length===keys.length&&entries.every(([key,value])=>Object.prototype.hasOwnProperty.call(before,key)&&before[key]===value);
  return unchanged?old:Object.fromEntries(entries) as T;
}

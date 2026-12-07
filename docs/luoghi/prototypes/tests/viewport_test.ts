import {fit,project,unproject,pan,zoomAt,centerOn,beginGesture,updateGesture,isTap} from '../ts/viewport';
import type {LocationAction,PublicPresence} from '../ts/contracts';
let count=0;
function check(ok:boolean,label:string):void {if(!ok)throw new Error(label);count++;}
const close=(a:number,b:number)=>Math.abs(a-b)<1e-7;
const image={width:1600,height:900},screen={width:400,height:800};
const v=fit(image,screen),p={x:.4,y:.7};
const a=project(v,p); const b=unproject(v,a)!;
check(close(b.x,p.x)&&close(b.y,p.y),'roundtrip');
check(unproject(v,{x:4,y:4})===null,'letterbox');
const z=zoomAt(v,a,2,.1,10); const c=project(z,p);
check(close(c.x,a.x)&&close(c.y,a.y),'zoom anchor');
const moved=pan(z,{x:30,y:-12});const d=project(moved,p);
check(close(d.x,c.x+30)&&close(d.y,c.y-12),'pan');
const centered=centerOn(moved,screen,p),e=project(centered,p);
check(close(e.x,screen.width/2)&&close(e.y,screen.height/2),'center');
for(const size of [screen,{width:1200,height:600},{width:720,height:720}]){
  const f=fit(image,size);for(const q of [{x:0,y:0},{x:1,y:1},p]){const r=unproject(f,project(f,q))!;check(close(q.x,r.x)&&close(q.y,r.y),'resize roundtrip');}
}
let g=beginGesture({x:0,y:0});check(isTap(g),'tap');g=updateGesture(g,{x:20,y:0},1);g=updateGesture(g,{x:0,y:0},1);check(!isTap(g),'drag remains non-tap');
let multi=beginGesture({x:1,y:1});multi=updateGesture(multi,{x:1,y:1},2);multi=updateGesture(multi,{x:1,y:1},1);check(!isTap(multi),'pinch remains non-tap');
check(!isTap(beginGesture({x:0,y:0}),true),'cancelled');
const action:LocationAction={requestKey:'x',type:'pokemon_command',expectedPositionRevision:1,pokemonId:2,command:'goto',target:{mapId:31,x:.5,y:.5}};
const marker:PublicPresence={publicKey:'demo',label:'Presenza sconosciuta',visibility:'unknown',anonymousKind:'presence',x:.5,y:.5};
check(action.command==='goto'&&marker.visibility==='unknown','DTO sample');
// @ts-expect-error goto requires target
const invalid:LocationAction={requestKey:'x',type:'pokemon_command',expectedPositionRevision:1,pokemonId:2,command:'goto'};
// @ts-expect-error unknown must not carry an avatar
const leaked:PublicPresence={...marker,avatarUrl:'/private'};
void invalid;void leaked;
console.log(`TS: ${count} assertions passed; compile-time negative cases checked`);

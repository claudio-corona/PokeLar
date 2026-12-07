import {presets,changePreset} from '../ts/fieldForm';
import {previewField,statusLabels} from '../ts/fieldPreview';
let n=0;
const check=(condition:boolean,label:string)=>{if(!condition)throw Error(label);n++};
check(presets.length===30,'30 presets');
check(new Set(presets.map(x=>x.id)).size===30,'unique IDs');
for(const p of presets){
  const v=previewField(changePreset(p.id),'')!;
  check(Boolean(v)&&v.id===p.id,'identity');
  check(v.description.trim().length>20,'summary');
  check(v.source.trim().length>10,'source');
  check(p.details.engineReferences.length>0,'evidence');
  check(v.effects.length>0&&v.notes.length>0,'details');
  check(v.status===(p.baselineSupport==='manual'?'manual':'unknown'),'no automatic claim');
  check(v.duration==='Fino alla rimozione','duration default');
  for(const effect of v.effects){check(effect.text.trim().length>10,'effect');check(Object.hasOwn(statusLabels,effect.baseline),'status');}
  for(const other of presets){const next=previewField(changePreset(other.id,{...changePreset(p.id),rounds:4,secret:true}),'Lato A')!;check(next.id===other.id&&next.description===other.description&&next.duration==='4 round'&&next.secret,'preview switch');}
}
check(previewField({...changePreset('neve'),rounds:0},'')!.duration==='Durata non valida','invalid duration');
check(previewField({...changePreset('fog'),penalty:3},'')!.penalty===3,'visibility');
check(previewField({...changePreset('pioggia'),penalty:3},'')!.penalty===null,'no stale penalty');
check(previewField(changePreset('reflect'),'Lato B')!.scope==='Lato B','team label');
check(previewField(changePreset('reflect'),'')!.scope==='Da selezionare','team unset');
check(previewField(changePreset('pioggia'),'',{pioggia:'automatic'})!.status==='automatic','verified integration status');
check(previewField(changePreset('annotation'),'',{annotation:'automatic'})!.status==='manual','annotation never automatic');
check(previewField({...changePreset('pioggia'),presetId:'invalid'},'')===null,'unknown preset');
console.log(`Field preview: ${n} assertions passed`);

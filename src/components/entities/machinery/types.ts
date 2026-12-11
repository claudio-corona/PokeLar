import type {CircuitGridConfig} from '../circuitTypes';
export const machineKinds={button:'Pulsante',lever:'Leva',knob:'Manopola',display:'Display',gauge:'Indicatore',item_slot:'Slot oggetto',circuit_grid:'Griglia circuitale',stability_meter:'Indicatore di stabilità'};
export type MachineryElementType=keyof typeof machineKinds;
export type MachineryElement={id:string;type:MachineryElementType;label:string;displayText:string;linkedKnobId:string|null;requiresElementIds:string[];requiredForStart:boolean;itemId:number|null;x:number;y:number;width:number;height:number};
export type MachineryConfig={elements:(Omit<MachineryElement,'x'|'y'|'width'|'height'>&Partial<Pick<MachineryElement,'x'|'y'|'width'|'height'>>)[];requiredStabilityMin:number;requiredStabilityMax:number;circuitGrid:CircuitGridConfig|null;startupSequenceText:string;completionMessage:string;backgroundImageUrl?:string|null;installed?:Record<string,number>};
export type MachineInput={machineValues:Record<string,number|boolean>;circuitOverrides:Record<string,{rotation?:0|90|180|270;switchClosed?:boolean}>};
export type MachineComponent={id:number;name:string;free:number};
export function normalizeMachine(c:MachineryConfig):Omit<MachineryConfig,'elements'>&{elements:MachineryElement[]}{
 const rows=Math.max(1,Math.ceil(c.elements.length/3)),step=Math.min(22,100/rows);
 return {...c,elements:c.elements.map((e,i)=>({...e,x:e.x??(i%3)*32+2,y:e.y??Math.floor(i/3)*step+1,width:e.width??28,height:e.height??Math.max(8,Math.min(20,step-2))}))};
}
export const initialMachine=():MachineryConfig=>({elements:[],requiredStabilityMin:40,requiredStabilityMax:60,circuitGrid:null,startupSequenceText:'',completionMessage:''});

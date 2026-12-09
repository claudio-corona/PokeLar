import {pokelarAudio} from '../../../utils/audio';
export const soundEngine={play:(kind:string)=>{if(kind==='access_granted')pokelarAudio.playSuccessChirp();else if(kind==='access_denied')pokelarAudio.playFailBeep();else pokelarAudio.playClick();}};

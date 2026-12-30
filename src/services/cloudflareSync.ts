import {refreshChannel,setPushConnected} from './visiblePoll';

const channels=['com','audio','archive','inventory','scene'];

// One hibernatable connection per selected campaign and tab. A ticket expires in 30s.
export function connectCampaign(ticket:()=>Promise<{ticket:string}>) {
  let socket:WebSocket|undefined, timer:number|undefined, stopped=false, retry=1000;
  let attempt=0, requesting=false;
  function reset(){
    ++attempt;
    requesting=false;
    window.clearTimeout(timer);
    const previous=socket;
    socket=undefined;
    previous?.close();
    setPushConnected(false);
  }
  function later(){
    reset();
    if(stopped||document.hidden||!navigator.onLine)return;
    timer=window.setTimeout(open,retry+Math.random()*500);
    retry=Math.min(retry*2,60000);
  }
  async function open(){
    if(stopped||socket||requesting||document.hidden||!navigator.onLine)return;
    window.clearTimeout(timer);
    const current=++attempt;
    requesting=true;
    try{
      const data=await ticket();
      if(current!==attempt)return;
      requesting=false;
      const url=new URL('/api/sync/connect',location.href);
      url.protocol=location.protocol==='https:'?'wss:':'ws:';
      const ws=socket=new WebSocket(url,['pokelar',data.ticket]);
      ws.onopen=()=>{
        if(current!==attempt)return;
        retry=1000;
        setPushConnected(true);
        channels.forEach(refreshChannel);
        timer=window.setTimeout(()=>ws.close(),540000);
      };
      ws.onmessage=e=>{if(current===attempt&&channels.includes(e.data))refreshChannel(e.data);};
      ws.onclose=()=>{if(current===attempt)later();};
    }catch{if(current===attempt)later();}
  }
  function resume(event:PageTransitionEvent){
    if(event.persisted){reset();void open();}
  }
  window.addEventListener('offline',reset);
  window.addEventListener('online',open);
  window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',open);
  void open();
  return ()=>{
    stopped=true;
    window.removeEventListener('offline',reset);
    window.removeEventListener('online',open);
    window.removeEventListener('pageshow',resume);
    document.removeEventListener('visibilitychange',open);
    reset();
  };
}

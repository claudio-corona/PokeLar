import {refreshChannel,setPushConnected} from './visiblePoll';

// One hibernatable connection per selected campaign and tab. A ticket expires in 30s.
export function connectCampaign(ticket:()=>Promise<{ticket:string}>) {
  let socket:WebSocket|undefined, timer:number|undefined, stopped=false, retry=1000;
  function later(){
    setPushConnected(false);
    if(stopped)return;
    timer=window.setTimeout(open,retry+Math.random()*500);
    retry=Math.min(retry*2,60000);
  }
  async function open(){
    if(stopped)return;
    if(document.hidden||!navigator.onLine){later();return;}
    try{
      const data=await ticket();
      if(stopped)return;
      const url=new URL('/api/sync/connect',location.href);
      url.protocol=location.protocol==='https:'?'wss:':'ws:';
      const ws=socket=new WebSocket(url,['pokelar',data.ticket]);
      ws.onopen=()=>{
        if(stopped)return;
        retry=1000;
        setPushConnected(true);
        refreshChannel('com');
        refreshChannel('audio');
        refreshChannel('archive');
        refreshChannel('inventory');
        refreshChannel('scene');
        timer=window.setTimeout(()=>ws.close(),540000);
      };
      ws.onmessage=e=>{if(!stopped && ['com','audio','archive','inventory','scene'].includes(e.data))refreshChannel(e.data);};
      ws.onclose=()=>{if(!stopped){window.clearTimeout(timer);later();}};
    }catch{if(!stopped)later();}
  }
  void open();
  return ()=>{stopped=true;window.clearTimeout(timer);socket?.close();setPushConnected(false);};
}

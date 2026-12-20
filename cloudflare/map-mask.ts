type Point={x:number;y:number};
export type MaskArea={polygon:Point[];visible:boolean};
type Span=[number,number];
const epsilon=1e-7;
const signature=[137,80,78,71,13,10,26,10];
const encoder=new TextEncoder();
const decoder=new TextDecoder();

function merge(spans:Span[]):Span[]{
  const merged:Span[]=[];
  for(const [lo,hi] of spans.sort((a,b)=>a[0]-b[0])){
    const last=merged.at(-1);
    if(last&&lo<=last[1]+1)last[1]=Math.max(last[1],hi);
    else merged.push([lo,hi]);
  }
  return merged;
}
function subtract(allowed:Span[],blocked:Span[]){
  const result:Span[]=[];
  for(let [lo,hi] of allowed){
    for(const [start,end] of blocked){
      if(end<lo)continue;
      if(start>hi)break;
      if(start>lo)result.push([lo,start-1]);
      lo=Math.max(lo,end+1);
      if(lo>hi)break;
    }
    if(lo<=hi)result.push([lo,hi]);
  }
  return result;
}
function spans(polygon:Point[],row:number,width:number){
  const center=row+0.5,crossings:number[]=[],edges:Span[]=[];
  const clip=(a:number,b:number,touch:boolean):Span|null=>{
    const lo=Math.max(0,Math.ceil(a-(touch?1:0.5)-epsilon));
    const hi=Math.min(width-1,Math.floor(b-(touch?0:0.5)+epsilon));
    return lo<=hi?[lo,hi]:null;
  };
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length];
    const xAt=(y:number)=>a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y);
    if((a.y>center)!==(b.y>center))crossings.push(xAt(center));
    const lo=Math.max(Math.min(a.y,b.y),row-epsilon),hi=Math.min(Math.max(a.y,b.y),row+1+epsilon);
    if(lo>hi)continue;
    const [x,y]=Math.abs(b.y-a.y)<epsilon?[a.x,b.x]:[xAt(lo),xAt(hi)];
    const edge=clip(Math.min(x,y),Math.max(x,y),true);
    if(edge)edges.push(edge);
  }
  crossings.sort((a,b)=>a-b);
  if(crossings.length%2)throw Error('Invalid map polygon');
  const inside:Span[]=[];
  for(let i=0;i<crossings.length;i+=2){
    const span=clip(crossings[i],crossings[i+1],false);
    if(span)inside.push(span);
  }
  return {inside:merge(inside),edges:merge(edges)};
}
export function maskAllows(point:Point,width:number,height:number,full:boolean,areas:MaskArea[]){
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x<0||point.x>1||point.y<0||point.y>1)return false;
  const px=Math.min(width-1,Math.floor(point.x*width)),py=Math.min(height-1,Math.floor(point.y*height));
  return allowedRow(py,width,full,scaleAreas(areas,width,height)).some(([lo,hi])=>px>=lo&&px<=hi);
}
function scaleAreas(areas:MaskArea[],width:number,height:number){
  if(areas.reduce((count,area)=>count+area.polygon.length,0)>4096)throw Error('Too many map edges');
  return areas.map(area=>{
    if(area.polygon.length<3||area.polygon.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>1||p.y>1))
      throw Error('Invalid map polygon');
    return {...area,polygon:area.polygon.map(p=>({x:p.x*width,y:p.y*height}))};
  });
}
function allowedRow(row:number,width:number,full:boolean,areas:MaskArea[]){
  const allowed:Span[]=full?[[0,width-1]]:[],blocked:Span[]=[];
  for(const area of areas){
    const {inside,edges}=spans(area.polygon,row,width);
    if(!area.visible)blocked.push(...inside,...edges);
    else if(!full)allowed.push(...subtract(inside,edges));
  }
  return subtract(merge(allowed),merge(blocked));
}

function concat(parts:Uint8Array[]){
  const out=new Uint8Array(parts.reduce((size,part)=>size+part.length,0));
  let offset=0;
  for(const part of parts){out.set(part,offset);offset+=part.length;}
  return out;
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let crc=i;
  for(let bit=0;bit<8;bit++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;
  return crc;
});
function chunk(type:string,data:Uint8Array){
  const bytes=new Uint8Array(data.length+12),view=new DataView(bytes.buffer);
  view.setUint32(0,data.length);
  bytes.set(encoder.encode(type),4);
  bytes.set(data,8);
  let crc=0xffffffff;
  for(let i=4;i<bytes.length-4;i++)crc=crcTable[(crc^bytes[i])&255]^(crc>>>8);
  view.setUint32(bytes.length-4,(crc^0xffffffff)>>>0);
  return bytes;
}
function predictor(filter:number,a:number,b:number,c:number){
  switch(filter){
    case 0:return 0;
    case 1:return a;
    case 2:return b;
    case 3:return (a+b)>>1;
    case 4:{
      const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
      return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
    }
    default:throw Error('Invalid PNG row filter');
  }
}

export async function redactMapPng(source:ArrayBuffer,width:number,height:number,full:boolean,areas:MaskArea[]){
  if(width<1||height<1||width>8192||height>8192||width*height>12_000_000||source.byteLength>48_000_000)
    throw Error('Invalid map dimensions');
  const bytes=new Uint8Array(source),view=new DataView(source);
  if(signature.some((value,i)=>bytes[i]!==value))throw Error('Invalid map PNG');
  let header:Uint8Array|undefined;
  const compressed:Uint8Array[]=[];
  for(let at=8;at+12<=bytes.length;){
    const length=view.getUint32(at),end=at+length+12;
    if(end>bytes.length)throw Error('Invalid PNG chunk');
    const type=decoder.decode(bytes.subarray(at+4,at+8));
    if(type==='IHDR')header=bytes.subarray(at+8,end-4);
    if(type==='IDAT')compressed.push(bytes.subarray(at+8,end-4));
    if(type==='IEND')break;
    at=end;
  }
  if(!header||header.length!==13||!compressed.length)throw Error('Incomplete map PNG');
  const dimensions=new DataView(header.buffer,header.byteOffset,header.byteLength);
  if(dimensions.getUint32(0)!==width||dimensions.getUint32(4)!==height||
    header[8]!==8||(header[9]!==2&&header[9]!==6)||header[10]!==0||header[11]!==0||header[12]!==0)
    throw Error('Unexpected map PNG format');
  const channels=header[9]===6?4:3;
  const stride=width*channels+1;
  const outputStride=width*3+1;
  const read=new Blob(compressed).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const raw=new Uint8Array(stride*height);
  let offset=0;
  while(true){
    const {done,value}=await read.read();
    if(done)break;
    if(offset+value.length>raw.length){await read.cancel();throw Error('Oversized PNG data');}
    raw.set(value,offset);offset+=value.length;
  }
  if(offset!==raw.length)throw Error('Invalid PNG data size');

  const polygons=scaleAreas(areas,width,height);
  const output=new Uint8Array(outputStride*height);
  for(let row=0;row<height;row++){
    const start=row*stride,filter=raw[start];
    for(let i=1;i<stride;i++){
      const index=start+i,left=i>channels?raw[index-channels]:0,up=row?raw[index-stride]:0;
      const diagonal=row&&i>channels?raw[index-stride-channels]:0;
      raw[index]+=predictor(filter,left,up,diagonal);

    }
    const offset=row*outputStride+1;
    for(let i=offset;i<offset+width*3;i+=3){output[i]=16;output[i+1]=24;output[i+2]=32;}
    for(const [lo,hi] of allowedRow(row,width,full,polygons)){
      if(channels===3){output.set(raw.subarray(start+1+lo*3,start+1+(hi+1)*3),offset+lo*3);continue;}
      for(let pixel=lo;pixel<=hi;pixel++){
        const source=start+1+pixel*channels,target=offset+pixel*3;
        const alpha=channels===4?raw[source+3]/255:1;
        for(let channel=0;channel<3;channel++)
          output[target+channel]=Math.round(raw[source+channel]*alpha+output[target+channel]*(1-alpha));
      }
    }
  }
  const stream=new Blob([output]).stream().pipeThrough(new CompressionStream('deflate'));
  const idat=new Uint8Array(await new Response(stream).arrayBuffer());
  const rgbHeader=header.slice();
  rgbHeader[9]=2;
  return concat([Uint8Array.from(signature),chunk('IHDR',rgbHeader),chunk('IDAT',idat),chunk('IEND',new Uint8Array())]);
}

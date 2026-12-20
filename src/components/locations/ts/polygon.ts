type Point={x:number;y:number};
export function normalized(p:Point):Point {
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)throw new Error('INVALID_POINT');
 return {x:Math.round(p.x*1e8)/1e8,y:Math.round(p.y*1e8)/1e8};
}
type Grid=[bigint,bigint];
const grid=(p:Point):Grid=>[BigInt(Math.round(p.x*1e8)),BigInt(Math.round(p.y*1e8))];
const cross=(a:Grid,b:Grid,c:Grid)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const between=(a:bigint,b:bigint,c:bigint)=>(a<=c&&c<=b)||(b<=c&&c<=a);
const on=(a:Grid,b:Grid,c:Grid)=>cross(a,b,c)===0n&&between(a[0],b[0],c[0])&&between(a[1],b[1],c[1]);
const opp=(a:bigint,b:bigint)=>(a>0n&&b<0n)||(a<0n&&b>0n);
const intersects=(a:Grid,b:Grid,c:Grid,d:Grid)=>opp(cross(a,b,c),cross(a,b,d))&&opp(cross(c,d,a),cross(c,d,b))||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
export function validatePolygon(points:Point[]):Point[]{
 if(points.length<3||points.length>128)throw new Error('INVALID_POLYGON_SIZE');
 const norm=points.map(normalized),g=norm.map(grid),n=g.length;
 if(new Set(g.map(v=>v.join(':'))).size!==n)throw new Error('DUPLICATE_VERTEX');
 let area=0n;
 for(let i=0;i<n;i++){
  const a=g[i],b=g[(i+1)%n],c=g[(i+2)%n];area+=a[0]*b[1]-b[0]*a[1];
  if(cross(a,b,c)===0n&&(on(a,b,c)||on(b,c,a)))throw new Error('OVERLAPPING_EDGES');
  for(let j=i+1;j<n;j++)if(j!==i+1&&!(i===0&&j===n-1)&&intersects(a,b,g[j],g[(j+1)%n]))throw new Error('SELF_INTERSECTION');
 }
 if(area===0n)throw new Error('ZERO_AREA');return norm;
}

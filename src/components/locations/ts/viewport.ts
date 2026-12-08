import type { Point } from './contracts';
/** All dimensions are CSS pixels. Translation is relative to viewport top-left.
 * Image coordinates stay independent of screen size and zoom. */
export interface Size { width: number; height: number }
export interface Viewport { scale: number; offset: Point; image: Size }
const finite = (...v: number[]) => v.every(Number.isFinite);
function assertSize(s: Size): void {
  if (!finite(s.width,s.height)||s.width<=0||s.height<=0) throw new RangeError('INVALID_SIZE');
}
function assertView(v: Viewport): void {
  assertSize(v.image);
  if (!finite(v.scale,v.offset.x,v.offset.y)||v.scale<=0) throw new RangeError('INVALID_VIEW');
}
export function fit(image: Size, container: Size): Viewport {
  assertSize(image); assertSize(container);
  const scale=Math.min(container.width/image.width,container.height/image.height);
  return {image:{...image},scale,offset:{x:(container.width-image.width*scale)/2,y:(container.height-image.height*scale)/2}};
}
export function project(view: Viewport, point: Point): Point {
  assertView(view);
  if (!finite(point.x,point.y)||point.x<0||point.x>1||point.y<0||point.y>1) throw new RangeError('INVALID_POINT');
  return {x:view.offset.x+point.x*view.image.width*view.scale,y:view.offset.y+point.y*view.image.height*view.scale};
}
export function unproject(view: Viewport, screen: Point): Point | null {
  assertView(view);
  if(!finite(screen.x,screen.y))return null;
  const x=(screen.x-view.offset.x)/(view.image.width*view.scale), y=(screen.y-view.offset.y)/(view.image.height*view.scale);
  // Letterbox is not walkable. Tolerance for floating-point round-trip at edges.
  const eps=1e-10;
  if(x < -eps || x > 1+eps || y < -eps || y > 1+eps)return null;
  const normalize=(v:number)=>Math.round(Math.max(0,Math.min(1,v))*1e8)/1e8;
  return {x:normalize(x),y:normalize(y)};
}
export function pan(view: Viewport, delta: Point): Viewport {
  assertView(view);if(!finite(delta.x,delta.y))throw new RangeError('INVALID_DELTA');
  return {...view,offset:{x:view.offset.x+delta.x,y:view.offset.y+delta.y}};
}
/** Limits passed by UI; zoom anchor remains fixed. No navigation or game action. */
export function zoomAt(view: Viewport, anchor: Point, factor: number, min: number, max: number): Viewport {
  assertView(view);
  if(!finite(anchor.x,anchor.y,factor,min,max)||factor<=0||min<=0||max<min)throw new RangeError('INVALID_ZOOM');
  const scale=Math.max(min,Math.min(max,view.scale*factor));const ratio=scale/view.scale;
  return {...view,scale,offset:{x:anchor.x-(anchor.x-view.offset.x)*ratio,y:anchor.y-(anchor.y-view.offset.y)*ratio}};
}
export function centerOn(view: Viewport, container: Size, point: Point): Viewport {
  assertSize(container); const p=project(view,point);
  return pan(view,{x:container.width/2-p.x,y:container.height/2-p.y});
}
/** UI helper: once a gesture crosses threshold or uses multiple pointers, it cannot become a tap. */
export interface Gesture { start: Point; moved: boolean; multi: boolean }
export function beginGesture(point: Point): Gesture { return {start:{...point},moved:false,multi:false}; }
export function updateGesture(g: Gesture, point: Point, pointerCount: number, threshold=6): Gesture {
  if(!finite(point.x,point.y,pointerCount,threshold)||threshold<0||!Number.isInteger(pointerCount)||pointerCount<1)throw new RangeError('INVALID_GESTURE');
  return {...g,moved:g.moved||Math.hypot(point.x-g.start.x,point.y-g.start.y)>threshold,multi:g.multi||pointerCount>1};
}
export function isTap(g: Gesture, cancelled=false): boolean { return !cancelled&&!g.moved&&!g.multi; }

export const WORLD_SIZE = 1780;
export const MAX_SCALE = 2.4;
export function sectorBounds(index) {
  return {x:80+(index%3)*560,y:80+Math.floor(index/3)*560,width:500,height:500};
}
export function overview(width,height) {
  const scale=Math.max(0.05,Math.min((width-32)/WORLD_SIZE,(height-32)/WORLD_SIZE));
  return {x:(width-WORLD_SIZE*scale)/2,y:(height-WORLD_SIZE*scale)/2,scale};
}
export function constrain(camera,width,height) {
  const scale=Math.max(overview(width,height).scale*0.65,Math.min(MAX_SCALE,camera.scale));
  const edge=48;
  const limit=(value,size)=>Math.max(Math.min(edge,size-WORLD_SIZE*scale-edge),Math.min(Math.max(edge,size-WORLD_SIZE*scale-edge),value));
  return {x:limit(camera.x,width),y:limit(camera.y,height),scale};
}
export function worldPoint(camera,point) {
  return {x:(point.x-camera.x)/camera.scale,y:(point.y-camera.y)/camera.scale};
}
export function zoomAt(camera,scale,point,width,height) {
  const anchor=worldPoint(camera,point);
  scale=Math.max(overview(width,height).scale*0.65,Math.min(MAX_SCALE,scale));
  return constrain({x:point.x-anchor.x*scale,y:point.y-anchor.y*scale,scale},width,height);
}
export function focusBounds(bounds,width,height) {
  const scale=Math.min(MAX_SCALE,(width-48)/bounds.width,(height-64)/bounds.height);
  return constrain({x:width/2-(bounds.x+bounds.width/2)*scale,y:height/2-(bounds.y+bounds.height/2)*scale,scale},width,height);
}

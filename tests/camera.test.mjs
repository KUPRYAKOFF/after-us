import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_SIZE,MAX_SCALE,overview,constrain,worldPoint,zoomAt,focusBounds,sectorBounds} from '../js/camera.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<0.00001,`${a} != ${b}`);
test('overview contains every sector on desktop and narrow phone screens',()=>{
  for(const [width,height] of [[1100,720],[290,460],[1440,560]]){
    const camera=overview(width,height);
    assert.ok(camera.x>=0&&camera.y>=0);
    assert.ok(camera.x+WORLD_SIZE*camera.scale<=width);
    assert.ok(camera.y+WORLD_SIZE*camera.scale<=height);
    const rectangles=Array.from({length:9},(_,i)=>sectorBounds(i));
    for(const a of rectangles){assert.ok(a.x>=0&&a.y>=0&&a.x+a.width<WORLD_SIZE&&a.y+a.height<WORLD_SIZE);}
    for(let i=0;i<9;i++)for(let j=i+1;j<9;j++){const a=rectangles[i],b=rectangles[j];assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);}
  }
});
test('wheel zoom preserves the world point beneath the pointer, including a round trip',()=>{
  const camera={x:-300,y:-250,scale:1},pointer={x:420,y:300};
  const anchor=worldPoint(camera,pointer),zoomed=zoomAt(camera,1.6,pointer,1100,720);
  near(worldPoint(zoomed,pointer).x,anchor.x);near(worldPoint(zoomed,pointer).y,anchor.y);
  const restored=zoomAt(zoomed,1,pointer,1100,720);near(restored.x,camera.x);near(restored.y,camera.y);
});
test('extreme zoom and pan cannot lose the cemetery outside the viewport',()=>{
  for(const [width,height] of [[1100,720],[290,460]])for(const scale of [0.00001,100])for(const offset of [-1e8,1e8]){
    const camera=constrain({x:offset,y:-offset,scale},width,height);
    assert.ok(camera.scale<=MAX_SCALE&&camera.scale>=overview(width,height).scale*0.65);
    assert.ok(camera.x<width&&camera.y<height);
    assert.ok(camera.x+WORLD_SIZE*camera.scale>0&&camera.y+WORLD_SIZE*camera.scale>0);
  }
});
test('sector shortcuts frame all four corners without changing the address geometry',()=>{
  for(const [width,height] of [[1100,720],[290,460]])for(let i=0;i<9;i++){
    const bounds=sectorBounds(i),camera=focusBounds(bounds,width,height);
    assert.ok(bounds.x*camera.scale+camera.x>=0);
    assert.ok(bounds.y*camera.scale+camera.y>=0);
    assert.ok((bounds.x+bounds.width)*camera.scale+camera.x<=width);
    assert.ok((bounds.y+bounds.height)*camera.scale+camera.y<=height);
  }
});

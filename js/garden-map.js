import {SECTORS,LETTERS,plotLabel,escapeHtml as e} from './domain.js';
import {t} from './i18n.js';
import {overview,constrain,worldPoint,zoomAt,focusBounds,sectorBounds} from './camera.js';

export class GardenMap {
  constructor({viewport,world,onPlot,onSector}) {
    Object.assign(this,{viewport,world,onPlot,onSector});
    this.camera={x:0,y:0,scale:1};this.width=0;this.height=0;this.isOverview=true;
    this.pointers=new Map();this.suppressUntil=0;this.query='';this.active=null;
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(viewport);
    viewport.addEventListener('wheel',event=>{
      event.preventDefault();this.isOverview=false;
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?this.height:1);
      this.camera=zoomAt(this.camera,this.camera.scale*Math.exp(-Math.max(-250,Math.min(250,delta))*0.004),this.point(event),this.width,this.height);this.paint();
    },{passive:false});
    viewport.addEventListener('pointerdown',event=>this.down(event));
    viewport.addEventListener('pointermove',event=>this.move(event));
    for(const type of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(type,event=>this.up(event));
    for(const type of ['pointerup','pointercancel'])window.addEventListener(type,event=>this.up(event));
    window.addEventListener('blur',()=>{this.pointers.clear();this.start=null;this.pinch=null;viewport.classList.remove('is-dragging');});
    viewport.addEventListener('click',event=>{
      if(event.detail!==0&&performance.now()<this.suppressUntil){event.preventDefault();event.stopPropagation();return;}
      const plot=event.target.closest('[data-map-plot]');
      if(plot&&!plot.disabled)this.onPlot(plot.dataset.sectorId,plot.dataset.mapPlot,plot.dataset.graveId);
      const sector=event.target.closest('[data-focus-sector]');
      if(sector){this.focusSector(sector.dataset.focusSector);this.onSector(sector.dataset.focusSector);}
    },true);
    viewport.addEventListener('keydown',event=>{
      if(event.target!==viewport)return;
      const shifts={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};
      if(shifts[event.key]){event.preventDefault();const [x,y]=shifts[event.key];this.pan(x,y);}
      if(['+','=','-','_','0','Home'].includes(event.key)){event.preventDefault();if(['0','Home'].includes(event.key))this.fit();else this.zoom(['-','_'].includes(event.key)?1/1.35:1.35);}
    });
    viewport.addEventListener('focusin',event=>{
      if(!event.target.matches('[data-map-plot]'))return;
      const a=event.target.getBoundingClientRect(),b=viewport.getBoundingClientRect();
      if(a.left<b.left+12||a.top<b.top+12||a.right>b.right-12||a.bottom>b.bottom-12){
        const point=worldPoint(this.camera,{x:(a.left+a.right)/2-b.left,y:(a.top+a.bottom)/2-b.top});
        this.isOverview=false;this.camera=constrain({...this.camera,x:this.width/2-point.x*this.camera.scale,y:this.height/2-point.y*this.camera.scale},this.width,this.height);this.paint();
      }
    });
    document.querySelector('#map-zoom-in').addEventListener('click',()=>this.zoom(1.35));
    document.querySelector('#map-zoom-out').addEventListener('click',()=>this.zoom(1/1.35));
    document.querySelector('#map-fit').addEventListener('click',()=>this.fit());
    document.querySelectorAll('[data-camera-pan]').forEach(button=>button.addEventListener('click',()=>{const [x,y]=button.dataset.cameraPan.split(',').map(Number);this.pan(x,y);}));
  }
  point(event){const rect=this.viewport.getBoundingClientRect();return{x:event.clientX-rect.left,y:event.clientY-rect.top};}
  resize(){
    const {width,height}=this.viewport.getBoundingClientRect();if(!width||!height)return;
    const center=worldPoint(this.camera,{x:this.width/2,y:this.height/2});
    this.width=width;this.height=height;
    this.camera=this.isOverview?overview(width,height):constrain({...this.camera,x:width/2-center.x*this.camera.scale,y:height/2-center.y*this.camera.scale},width,height);this.paint();
  }
  paint(){
    cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>{
      const {x,y,scale}=this.camera;this.world.style.transform=`translate(${x}px,${y}px) scale(${scale})`;
      this.world.classList.toggle('show-details',scale>=0.72);
      document.querySelector('#map-scale').textContent=`${Math.round(scale/overview(this.width,this.height).scale*100)}%`;
    });
  }
  fit(){this.isOverview=true;this.camera=overview(this.width,this.height);this.setActive(null);this.paint();this.onSector(null);}
  zoom(factor){this.isOverview=false;this.camera=zoomAt(this.camera,this.camera.scale*factor,{x:this.width/2,y:this.height/2},this.width,this.height);this.paint();}
  pan(x,y){this.isOverview=false;this.camera=constrain({...this.camera,x:this.camera.x+x,y:this.camera.y+y},this.width,this.height);this.paint();}
  focusSector(id){const index=SECTORS.findIndex(s=>s.id===id);if(index<0)return;this.isOverview=false;this.camera=focusBounds(sectorBounds(index),this.width,this.height);this.setActive(id);this.paint();}
  setActive(id){this.active=id;this.world.querySelectorAll('[data-map-sector]').forEach(el=>el.classList.toggle('active-sector',el.dataset.mapSector===id));}
  down(event){
    if(event.pointerType==='mouse'&&event.button!==0)return;
    if(this.pointers.size>=2)return;
    this.pointers.set(event.pointerId,this.point(event));
    if(this.pointers.size===1){this.start={point:this.point(event),camera:{...this.camera}};this.dragged=false;}
    if(this.pointers.size===2){
      const [a,b]=[...this.pointers.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      this.pinch={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),anchor:worldPoint(this.camera,mid),scale:this.camera.scale};
      this.dragged=true;for(const id of this.pointers.keys())this.viewport.setPointerCapture(id);
    }
  }
  move(event){
    if(!this.pointers.has(event.pointerId))return;
    const point=this.point(event);this.pointers.set(event.pointerId,point);
    if(this.pointers.size===2&&this.pinch){
      const [a,b]=[...this.pointers.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      const scale=Math.max(overview(this.width,this.height).scale*0.65,Math.min(2.4,this.pinch.scale*Math.hypot(a.x-b.x,a.y-b.y)/this.pinch.distance));
      this.camera=constrain({x:mid.x-this.pinch.anchor.x*scale,y:mid.y-this.pinch.anchor.y*scale,scale},this.width,this.height);
    }else if(this.pointers.size===1&&this.start){
      const x=point.x-this.start.point.x,y=point.y-this.start.point.y;
      if(!this.dragged&&Math.hypot(x,y)<7)return;
      this.dragged=true;this.viewport.setPointerCapture(event.pointerId);
      this.camera=constrain({...this.start.camera,x:this.start.camera.x+x,y:this.start.camera.y+y},this.width,this.height);
    }else return;
    event.preventDefault();this.isOverview=false;this.viewport.classList.add('is-dragging');this.paint();
  }
  up(event){
    if(!this.pointers.has(event.pointerId))return;
    this.pointers.delete(event.pointerId);this.pinch=null;
    if(this.dragged)this.suppressUntil=performance.now()+400;
    if(this.pointers.size===1)this.start={point:[...this.pointers.values()][0],camera:{...this.camera}};
    else{this.start=null;this.viewport.classList.remove('is-dragging');}
  }
  setData(graves,plots,loaded){
    if(this.graves===graves&&this.plots===plots&&this.loaded===loaded)return;
    Object.assign(this,{graves,plots,loaded});
    const records=new Map(graves.map(g=>[`${g.sector_id}/${plotLabel(g.plot_row,g.plot_column)}`,g]));
    const occupied=new Set(plots.filter(p=>p.occupied).map(p=>`${p.sector_id}/${plotLabel(p.plot_row,p.plot_column)}`));
    const paths='<div class="garden-path vertical path-one"></div><div class="garden-path vertical path-two"></div><div class="garden-path horizontal path-one"></div><div class="garden-path horizontal path-two"></div><div class="garden-compass" aria-hidden="true">✧<span>САД ПАМЯТИ</span></div>';
    this.world.innerHTML=paths+SECTORS.map((sector,index)=>{
      let buttons='<span class="garden-axis" aria-hidden="true"></span>'+Array.from({length:5},(_,i)=>`<span class="garden-axis" aria-hidden="true">${i+1}</span>`).join('');
      for(let row=0;row<5;row++){
        buttons+=`<span class="garden-axis" aria-hidden="true">${LETTERS[row]}</span>`;
        for(let column=1;column<=5;column++){
          const address=plotLabel(row,column),key=`${sector.id}/${address}`,grave=records.get(key),reserved=occupied.has(key)&&!grave;
          const description=grave?`${sector.name}, ${address}: ${grave.author_name} и ${grave.partner_name}`:`${sector.name}, ${address}: ${t(reserved?'map.unavailable':'map.emptyPlot')}`;
          buttons+=`<button class="garden-plot ${grave?'occupied':reserved?'reserved':'empty'}" data-map-plot="${address}" data-sector-id="${sector.id}" ${grave?`data-grave-id="${e(grave.id)}"`:''} aria-label="${e(description)}" title="${e(description)}" ${!loaded||reserved?'disabled':''}><span class="plot-mark" aria-hidden="true">${grave?'❀':reserved?'×':'·'}</span><span class="plot-address" aria-hidden="true">${address}</span>${grave?`<span class="plot-names" aria-hidden="true">${e(grave.author_name)}<br>${e(grave.partner_name)}</span>`:''}</button>`;
        }
      }
      const count=plots.filter(p=>p.sector_id===sector.id&&p.occupied).length;
      return `<section class="garden-sector" data-map-sector="${sector.id}" aria-label="${e(sector.name)}"><div class="garden-sector-heading"><span class="garden-sector-symbol" aria-hidden="true">${sector.symbol}</span><div><button class="garden-sector-name" data-focus-sector="${sector.id}">${e(sector.name)}</button><p>${e(sector.line)}</p></div><span class="garden-free">${loaded?25-count:25}<small>${t('map.free')}</small></span></div><div class="garden-plots" role="group" aria-label="${e(sector.name)} · A1–E5">${buttons}</div></section>`;
    }).join('');
    this.world.querySelectorAll('[data-map-sector]').forEach((el,index)=>{const {x,y}=sectorBounds(index);el.style.left=`${x}px`;el.style.top=`${y}px`;});
    this.world.setAttribute('aria-label',t('map.worldLabel',{count:225}));
    this.setActive(this.active);this.setQuery(this.query);
  }
  setQuery(value){
    this.query=value.trim().toLocaleLowerCase('ru');
    const matches=new Set((this.graves||[]).filter(g=>`${g.author_name} ${g.partner_name} ${plotLabel(g.plot_row,g.plot_column)}`.toLocaleLowerCase('ru').includes(this.query)).map(g=>g.id));
    this.world.querySelectorAll('[data-map-plot]').forEach(button=>button.classList.toggle('match',!!this.query&&(button.dataset.mapPlot.toLowerCase()===this.query||matches.has(button.dataset.graveId))));
  }
}

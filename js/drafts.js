import {charCount,escapeHtml} from './domain.js';
import {t,formatDate} from './i18n.js';
const limits={author_name:80,partner_name:80,start_date:10,end_date:10,epitaph:160,story:12000,sector_id:40,plot:3};
export function sanitizeDraft(value={}) { return Object.fromEntries(Object.entries(limits).map(([key,max])=>[key,Array.from(typeof value[key]==='string'?value[key]:'').slice(0,max).join('')])); }
export function draftHasContent(value) { return ['author_name','partner_name','start_date','end_date','epitaph','story'].some(key=>value[key]?.trim()); }
export function draftTitle(value) { return [value.author_name,value.partner_name].filter(Boolean).join(' & ') || value.epitaph || t('draft.untitled'); }
function browserStorage(){try{return globalThis.localStorage;}catch{return{getItem(){return null;},setItem(){throw new Error(t('draft.storageError'));},removeItem(){}};}}
export class LocalDraftStore {
  constructor(storage,key='after-us:guest-draft:v1'){this.storage=storage;this.key=key;}
  read(){try{const data=JSON.parse(this.storage.getItem(this.key)||'null');return data&&typeof data==='object'?{...data,content:sanitizeDraft(data.content)}:null;}catch{return null;}}
  write(data){try{this.storage.setItem(this.key,JSON.stringify(data));}catch{throw new Error(t('draft.storageError'));}}
  clear(){try{this.storage.removeItem(this.key);}catch{}}
}
export class DraftManager {
  constructor({api,state,toast,storage=browserStorage(),readContent}) {
    Object.assign(this,{api,state,toast});this.form=document.querySelector('#create-form');this.active=null;this.persisted=false;this.queue=Promise.resolve();this.revision=0;this.timer=null;
    this.storage=storage;this.readContent=readContent;this.local=new LocalDraftStore(storage);
    this.form.addEventListener('input',event=>{if(event.target.name==='consent')return;this.changed();});
    this.form.addEventListener('change',event=>{if(event.target.name==='sector_id')this.changed();});
    document.querySelector('#save-draft').addEventListener('click',()=>this.flush(true));
    document.querySelector('#new-draft').addEventListener('click',()=>this.newDraft());
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')this.flush();});
  }
  recovery(){return this.state.user?new LocalDraftStore(this.storage,`after-us:draft-recovery:${this.state.user.id}`):this.local;}
  content(){return sanitizeDraft(this.readContent?this.readContent():Object.fromEntries(new FormData(this.form)));}
  status(text){document.querySelector('#draft-status').textContent=text;}
  rules(){document.querySelector('#draft-rules').textContent=t(this.state.user?'draft.rules':'draft.localRules');}
  changed(){
    const content=this.content();if(!draftHasContent(content))return;
    this.revision++;
    try{this.recovery().write({id:this.active,persisted:this.persisted,content,updated_at:new Date().toISOString()});}catch(error){this.status(error.message);return;}
    if(!this.state.user){this.status(t('draft.savedLocal'));return;}
    clearTimeout(this.timer);this.status(t('draft.saving'));this.timer=setTimeout(()=>this.flush(),900);
  }
  async flush(explicit=false){
    clearTimeout(this.timer);const content=this.content();
    if(!draftHasContent(content)){if(explicit)this.status(t('draft.empty'));return false;}
    if(!this.state.user){try{this.local.write({content,updated_at:new Date().toISOString()});this.status(t('draft.savedLocal'));return true;}catch(error){this.status(error.message);return false;}}
    if(!this.state.profile){this.status(t('draft.needsName'));return false;}
    if(!this.active)this.active=crypto.randomUUID();
    const id=this.active,userId=this.state.user.id,revision=this.revision;
    try{this.recovery().write({id,persisted:this.persisted,content,updated_at:new Date().toISOString()});}catch(error){this.status(error.message);return false;}
    const operation=this.queue.catch(()=>{}).then(async()=>{
      if(this.state.user?.id!==userId)return false;
      try{
        const saved=await this.api.saveDraft(id,content,this.persisted);
        if(this.active===id && this.state.user?.id===userId){this.persisted=true;this.status(t('draft.savedCloud',{date:formatDate(saved.expires_at)}));if(revision===this.revision)this.recovery().clear();}
        return true;
      }catch(error){this.status(error.message?.includes('draft_limit')?t('draft.limit'):error.message?.includes('draft_expired')?t('draft.expired'):error.message);return false;}
    });
    this.queue=operation;return operation;
  }
  restore(draft){this.active=draft.id||null;this.persisted=!!draft.id;this.form.reset();const content=sanitizeDraft(draft.content);for(const [key,value]of Object.entries(content)){if(this.form.elements[key])this.form.elements[key].value=value;}this.revision++;this.rules();this.status(t('draft.restored'));}
  async open(plot,sector){
    this.rules();
    if(!draftHasContent(this.content())){
      const recovery=this.recovery().read();
      if(recovery&&draftHasContent(recovery.content)){this.restore(recovery);this.persisted=!!recovery.persisted;}
      else if(this.state.user&&this.state.profile){try{const list=await this.api.drafts();if(list.length)this.restore(list[0]);else if(this.local.read())this.restore({content:this.local.read().content});}catch(error){this.status(error.message);}}
      else if(!this.state.user&&this.local.read())this.restore(this.local.read());
    }
    if(plot){this.form.elements.plot.value=plot;this.form.elements.sector_id.value=sector;}
    else if(!this.form.elements.sector_id.value)this.form.elements.sector_id.value=sector;
  }
  async newDraft(){if(draftHasContent(this.content())&&!await this.flush())return;clearTimeout(this.timer);await this.queue;this.active=null;this.persisted=false;this.form.reset();this.status('');this.rules();}
  async published(){clearTimeout(this.timer);await this.queue;if(this.state.user&&this.active&&this.persisted){try{await this.api.deleteDraft(this.active);}catch{this.toast(t('draft.publishCleanup'));}}this.recovery().clear();if(!this.state.user)this.local.clear();this.active=null;this.persisted=false;this.form.reset();this.status('');}
  reset(){clearTimeout(this.timer);this.active=null;this.persisted=false;this.form.reset();this.status('');this.revision++;}
  card(draft){return `<article class="activity-card"><h3>${escapeHtml(draftTitle(draft.content))}</h3><p>${t('draft.until',{date:formatDate(draft.expires_at)})}</p><div class="inline-actions"><button class="button outline small" data-draft-open="${draft.id}">${t('draft.open')}</button><button class="text-button danger" data-draft-delete="${draft.id}">${t('common.remove')}</button></div></article>`;}
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalDraftStore,sanitizeDraft,draftHasContent,DraftManager} from '../js/drafts.js';
import {donationUrl} from '../js/domain.js';
import {t,setLocale,getLocale} from '../js/i18n.js';
function storage(){const values=new Map();return{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};}
test('guest drafts survive a new store instance and malformed storage is ignored',()=>{
  const disk=storage(),first=new LocalDraftStore(disk);first.write({content:{author_name:'Аня',story:'Личная история'}});
  assert.equal(new LocalDraftStore(disk).read().content.story,'Личная история');
  disk.setItem(first.key,'invalid json');assert.equal(first.read(),null);
});
test('draft content excludes unknown/private fields and caps Unicode fields',()=>{
  const content=sanitizeDraft({author_name:'🌷'.repeat(90),story:'x'.repeat(13000),owner_id:'forged',__proto__:{admin:true}});
  assert.equal(Array.from(content.author_name).length,80);assert.equal(content.story.length,12000);assert.equal('owner_id'in content,false);assert.equal(draftHasContent({sector_id:'quiet-rain',plot:'A1'}),false);
});
test('browser draft recovery is separated between accounts and guests',()=>{
  const disk=storage();const guest=new LocalDraftStore(disk),a=new LocalDraftStore(disk,'after-us:draft-recovery:a'),b=new LocalDraftStore(disk,'after-us:draft-recovery:b');
  guest.write({content:{author_name:'Guest'}});a.write({content:{author_name:'Alice'}});
  assert.equal(b.read(),null);assert.equal(guest.read().content.author_name,'Guest');a.clear();assert.equal(a.read(),null);assert.ok(guest.read());
});
test('translations fall back to Russian and interpolate values',()=>{
  setLocale('en');assert.equal(t('common.save'),'Save');assert.equal(t('draft.until',{date:'tomorrow'}),'Хранится до tomorrow');setLocale('ru');assert.equal(getLocale(),'ru');assert.throws(()=>setLocale('unknown'));
});
test('donation URL accepts only HTTPS without credentials or whitespace',()=>{
  assert.equal(donationUrl(''), '');assert.equal(donationUrl(' https://example.com/donate '),'https://example.com/donate');
  for(const value of ['javascript:alert(1)','http://example.com','https://owner:secret@example.com','https://example.com/ bad','https://localhost'])assert.throws(()=>donationUrl(value));
});
test('cloud autosaves serialize one draft ID and preserve recovery after failed writes',async()=>{
  const elements=new Map();for(const key of ['#create-form','#save-draft','#new-draft','#draft-status','#draft-rules'])elements.set(key,{addEventListener(){},reset(){},textContent:''});
  globalThis.document={querySelector:key=>elements.get(key),addEventListener(){}};
  const disk=storage(),state={user:{id:'alice'},profile:{display_name:'Alice'}};let content={author_name:'Alice'};let active=0,maxActive=0;const ids=[];
  const manager=new DraftManager({state,storage:disk,readContent:()=>content,toast(){},api:{saveDraft:async(id,data)=>{active++;maxActive=Math.max(active,maxActive);ids.push(id);await new Promise(resolve=>setTimeout(resolve,5));active--;return{id,expires_at:'2027-01-05T00:00:00Z'};}}});
  await Promise.all([manager.flush(),manager.flush()]);assert.equal(new Set(ids).size,1);assert.equal(maxActive,1);assert.equal(manager.persisted,true);assert.equal(manager.recovery().read(),null);
  content={author_name:'Alice',story:'Unsynced change'};manager.api.saveDraft=async()=>{throw new Error('offline');};assert.equal(await manager.flush(),false);assert.equal(manager.recovery().read().content.story,'Unsynced change');
  state.user={id:'bob'};assert.equal(manager.recovery().read(),null);delete globalThis.document;
});

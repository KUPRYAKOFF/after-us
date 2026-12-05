import {escapeHtml as e,charCount,flowerState,FLOWERS,donationUrl} from './domain.js';
import {t,formatDate} from './i18n.js';
import {draftHasContent} from './drafts.js';
export class AccountFeatures {
  constructor({api,state,toast,openDialog,createDialog,navigateGrave,card,bindCards,drafts,refresh}) {
    Object.assign(this,{api,state,toast,openDialog,createDialog,navigateGrave,card,bindCards,drafts,refresh});this.tab='graves';this.authRevision=0;this.viewRevision=0;this.access={admin:false,owner:false};this.settings={donation_url:''};
    document.querySelector('#name-dialog').addEventListener('cancel',event=>event.preventDefault());
    document.querySelector('#name-form').addEventListener('submit',event=>{event.preventDefault();this.completeName(event.currentTarget);});
    document.querySelector('#cancel-signup').addEventListener('click',()=>this.logout());
    document.querySelectorAll('[data-donate]').forEach(button=>button.addEventListener('click',()=>this.donate()));
    document.querySelector('#admin-link').addEventListener('click',()=>{location.hash='admin';});
  }
  async syncAuth(session){
    const revision=++this.authRevision;const oldId=this.state.user?.id;this.state.user=session?.user||null;
    if(oldId!==this.state.user?.id){this.drafts.reset();this.viewRevision++;this.state.profile=null;document.querySelector('#name-form').reset();for(const id of ['profile-dialog','admin-dialog']){const dialog=document.querySelector(`#${id}`);dialog.close();}document.querySelector('#profile-content').innerHTML='';document.querySelector('#admin-content').innerHTML='';}
    this.access={admin:false,owner:false};document.querySelector('#admin-link').hidden=true;
    document.querySelector('#login').textContent=t(this.state.user?'account.title':'account.login');
    if(!this.state.user){if(document.querySelector('#name-dialog').open)document.querySelector('#name-dialog').close();return;}
    try{
      const [profile,access]=await Promise.all([this.api.profile(this.state.user.id),this.api.adminAccess()]);
      if(revision!==this.authRevision)return;
      this.state.profile=profile;this.access=access;document.querySelector('#admin-link').hidden=!access.admin;
      if(!profile)this.openName();
    }catch(error){if(revision===this.authRevision)this.toast(error.message);}
  }
  openName(){document.querySelector('#name-form .form-error').textContent='';this.openDialog('#name-dialog');}
  async requireProfile(){if(!this.state.user||this.state.profile)return true;this.openName();return false;}
  async completeName(form){
    const button=form.querySelector('[type=submit]');if(button.disabled)return;button.disabled=true;
    try{
      const name=form.elements.display_name.value.trim();if(charCount(name)<1||charCount(name)>80)throw new Error(t('account.nameRequired'));
      if(!this.state.user)throw new Error(t('account.loginHint'));
      this.state.profile=await this.api.saveProfile(this.state.user.id,name);this.access=await this.api.adminAccess();document.querySelector('#admin-link').hidden=!this.access.admin;document.querySelector('#name-dialog').close();form.reset();this.toast(t('account.profileSaved'));
      await this.drafts.flush();if(location.hash==='#mine')await this.open();
    }catch(error){form.querySelector('.form-error').textContent=error.message;}finally{button.disabled=false;}
  }
  async logout(){
    if(this.state.user&&this.state.profile&&draftHasContent(this.drafts.content())&&!await this.drafts.flush())return;
    try{await this.api.logout();await this.syncAuth(null);this.drafts.reset();for(const id of ['profile-dialog','admin-dialog','create-dialog','name-dialog'])document.querySelector(`#${id}`).close();history.replaceState(null,'',location.pathname+'#cemetery');this.toast('Вы вышли из аккаунта.');}catch(error){this.toast(error.message);}
  }
  async open(){
    if(this.state.user&&!this.state.profile){this.openName();return;}
    const revision=++this.viewRevision;this.openDialog('#profile-dialog');const root=document.querySelector('#profile-content');
    if(!this.state.user){root.innerHTML=`<h2 id="profile-title">${t('account.title')}</h2><p class="muted">${t('account.loginHint')}</p><button class="button primary full" id="account-login">${t('account.login')}</button>`;root.querySelector('#account-login').addEventListener('click',async()=>{try{await this.api.google();}catch(error){this.toast(error.message);}});return;}
    if(!this.state.profile){this.openName();return;}
    const userId=this.state.user.id;
    root.innerHTML=`<div class="eyebrow">${e(this.state.profile.display_name)}</div><h2 id="profile-title">${t('account.title')}</h2><div class="account-tabs" role="tablist" aria-label="${t('account.title')}">${['graves','notes','flowers','reports','drafts'].map(tab=>`<button role="tab" aria-selected="${this.tab===tab}" data-account-tab="${tab}">${t(`account.${tab}`)}</button>`).join('')}</div><div id="account-panel" role="tabpanel"><p class="muted">${t('common.loading')}</p></div><div class="account-bottom">${this.access.admin?`<button class="text-button" id="account-admin">${t('admin.title')}</button>`:''}<button class="text-button" id="edit-name">${t('account.savedName')}: ${e(this.state.profile.display_name)}</button><button class="text-button" id="account-logout">${t('account.logout')}</button></div>`;
    root.querySelector('#account-admin')?.addEventListener('click',()=>{root.closest('dialog').close();location.hash='admin';});
    root.querySelector('#edit-name').addEventListener('click',()=>{this.openName();document.querySelector('#name-form [name=display_name]').value=this.state.profile.display_name;});
    root.querySelector('#account-logout').addEventListener('click',()=>this.logout());
    root.querySelectorAll('[data-account-tab]').forEach(button=>button.addEventListener('click',()=>{this.tab=button.dataset.accountTab;this.open();}));
    try{
      let rows;if(this.tab==='graves')rows=await this.api.myGraves(userId);else if(this.tab==='drafts')rows=await this.api.drafts();else if(this.tab==='reports')rows=await this.api.myReports(userId);else rows=await this.api.myFlowers(userId,0,this.tab==='notes');
      if(revision!==this.viewRevision||this.state.user?.id!==userId)return;
      const panel=root.querySelector('#account-panel');
      if(this.tab==='drafts'){
        panel.innerHTML=`<p class="small-text muted">${t('draft.rules')}</p><div class="profile-list">${rows.map(d=>this.drafts.card(d)).join('')||`<p class="muted">${t('account.empty')}</p>`}</div><button class="button outline full" id="account-new-draft">${t('draft.new')} (${rows.length}/5)</button>${this.drafts.local.read()?`<div class="local-import"><p>${t('draft.localFound')}</p><button class="button outline small" id="import-draft">${t('draft.import')}</button></div>`:''}`;
        panel.querySelector('#account-new-draft').addEventListener('click',async()=>{if(rows.length>=5){this.toast(t('draft.limit'));return;}await this.drafts.newDraft();root.closest('dialog').close();this.createDialog();});
        panel.querySelectorAll('[data-draft-open]').forEach(button=>button.addEventListener('click',()=>{this.drafts.restore(rows.find(d=>d.id===button.dataset.draftOpen));root.closest('dialog').close();this.createDialog();}));
        panel.querySelectorAll('[data-draft-delete]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm(t('draft.deleteConfirm')))return;try{if(this.drafts.active===button.dataset.draftDelete){clearTimeout(this.drafts.timer);await this.drafts.queue;}await this.api.deleteDraft(button.dataset.draftDelete);if(this.drafts.active===button.dataset.draftDelete){this.drafts.recovery().clear();this.drafts.reset();}this.toast(t('draft.deleted'));this.open();}catch(error){this.toast(error.message);}}));
        panel.querySelector('#import-draft')?.addEventListener('click',async()=>{if(rows.length>=5){this.toast(t('draft.limit'));return;}this.drafts.restore({content:this.drafts.local.read().content});if(await this.drafts.flush()){this.drafts.local.clear();this.open();}});
      }else if(this.tab==='graves'){
        panel.innerHTML=`<div class="profile-list">${rows.map(g=>`<div>${g.hidden?`<p class="small-text">${t('admin.hidden')}</p>`:''}${this.card(g)}</div>`).join('')||`<p class="muted">${t('account.empty')}</p>`}</div>`;this.bindCards(panel);
      }else{
        const render=items=>items.map(item=>this.activityCard(item,this.tab)).join('');
        panel.innerHTML=`<div class="profile-list" id="activity-list">${render(rows)||`<p class="muted">${t('account.empty')}</p>`}</div>${rows.length===100?`<button class="button outline full" id="more-activity">${t('common.more')}</button>`:''}`;
        let offset=rows.length;panel.querySelector('#more-activity')?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{const more=this.tab==='reports'?await this.api.myReports(userId,offset):await this.api.myFlowers(userId,offset,this.tab==='notes');if(this.state.user?.id!==userId||revision!==this.viewRevision)return;offset+=more.length;panel.querySelector('#activity-list').insertAdjacentHTML('beforeend',render(more));this.bindActivities(panel);if(more.length<100)button.remove();}catch(error){this.toast(error.message);}finally{button.disabled=false;}});
        this.bindActivities(panel);
      }
    }catch(error){if(revision===this.viewRevision)root.querySelector('#account-panel').textContent=error.message;}
  }
  activityCard(item,tab){
    const grave=item.graves;const title=grave?`${grave.author_name} & ${grave.partner_name}`:t('account.unavailable');
    return `<article class="activity-card"><div class="activity-heading"><h3>${e(title)}</h3><time>${formatDate(item.created_at)}</time></div>${tab==='reports'?`<p>${e(item.category)} · ${t('account.reportStatus',{status:t(`report.${item.status}`)})}</p>${item.details?`<p class="preserve-text">${e(item.details)}</p>`:''}`:`<span class="bouquet ${flowerState(item.created_at)}" aria-hidden="true">${FLOWERS[item.kind]?.symbol||'🌼'}</span>${item.note?`<p class="preserve-text">${e(item.note)}</p>`:''}`} ${grave?`<button class="text-button" data-activity-grave="${e(grave.id)}">${t('account.openGrave')}</button>`:''}</article>`;
  }
  bindActivities(root){root.querySelectorAll('[data-activity-grave]').forEach(button=>{button.onclick=()=>{document.querySelector('#profile-dialog').close();this.navigateGrave(button.dataset.activityGrave);};});}
  async donate(){
    const root=document.querySelector('#donation-content');root.innerHTML=`<h2 id="donation-title">${t('donation.title')}</h2><p class="muted">${t('common.loading')}</p>`;this.openDialog('#donation-dialog');
    try{this.settings=await this.api.settings();const url=donationUrl(this.settings.donation_url);root.innerHTML=`<h2 id="donation-title">${t('donation.title')}</h2><p class="muted">${t('donation.description')}</p>${url?`<a class="button primary full" href="${e(url)}" target="_blank" rel="noopener noreferrer">${t('donation.continue')}</a><p class="small-text muted">${e(new URL(url).hostname)}</p>`:`<p class="muted">${t('donation.pending')}</p>`}`;}catch(error){root.innerHTML=`<h2 id="donation-title">${t('donation.title')}</h2><p class="muted">${e(error.message)}</p>`;}
  }
  async admin(){
    if(this.state.user&&!this.state.profile){this.openName();return;}
    const userId=this.state.user?.id;
    this.openDialog('#admin-dialog');const root=document.querySelector('#admin-content');root.innerHTML=`<h2 id="admin-title">${t('admin.title')}</h2><p class="muted">${t('common.loading')}</p>`;
    if(!this.state.user){root.innerHTML=`<h2 id="admin-title">${t('admin.title')}</h2><p class="muted">${t('admin.denied')}</p>`;return;}
    if(!this.state.profile){this.openName();return;}
    try{
      const data=await this.api.adminDashboard();if(this.state.user?.id!==userId)return;
      root.innerHTML=`<h2 id="admin-title">${t('admin.title')}</h2><section class="admin-section"><h3>${t('admin.settings')}</h3><form id="donation-settings"><label>${t('admin.donationUrl')}<input name="url" type="url" maxlength="2048" value="${e(data.donation_url)}" placeholder="https://…"><small>${t('admin.urlHint')}</small></label><p class="form-error" role="alert"></p><button class="button primary" type="submit">${t('common.save')}</button></form></section><section class="admin-section"><h3>${t('admin.reports')} (${data.reports.length})</h3><div class="profile-list">${data.reports.map(r=>{const g=data.graves.find(g=>g.id===r.grave_id);return `<article class="activity-card"><h4>${e(g?`${g.author_name} & ${g.partner_name}`:r.grave_id)}</h4><p>${e(r.category)} · ${formatDate(r.created_at)}</p><p class="preserve-text">${e(r.details)}</p><label>${t('account.reportStatus',{status:''})}<select data-report-state="${r.id}">${['open','resolved','dismissed'].map(s=>`<option value="${s}" ${s===r.status?'selected':''}>${t(`report.${s}`)}</option>`).join('')}</select></label>${g?`<button class="button outline small" data-visibility="${g.id}" data-hidden="${!g.hidden}">${t(g.hidden?'admin.restore':'admin.hide')}</button>`:''}</article>`;}).join('')||`<p class="muted">${t('account.empty')}</p>`}</div></section><section class="admin-section"><h3>${t('admin.graves')} (${data.graves.length})</h3><div class="profile-list">${data.graves.map(g=>`<article class="activity-card"><h4>${e(g.author_name)} & ${e(g.partner_name)}</h4><p>${t(g.hidden?'admin.hidden':'admin.visible')}</p><button class="button outline small" data-visibility="${g.id}" data-hidden="${!g.hidden}">${t(g.hidden?'admin.restore':'admin.hide')}</button></article>`).join('')}</div></section>${data.owner?`<section class="admin-section"><h3>${t('admin.accounts')}</h3><div class="profile-list">${data.accounts.map(a=>`<div class="allowlist-row"><span>${e(a.email)} ${a.is_owner?`<small>${t('admin.owner')}</small>`:''}</span>${!a.is_owner?`<button class="text-button danger" data-remove-admin="${e(a.email)}">${t('common.remove')}</button>`:''}</div>`).join('')}</div><form id="add-admin-form"><label>${t('admin.email')}<input name="email" type="email" required maxlength="254" autocomplete="off"></label><p class="form-error" role="alert"></p><button type="submit" class="button outline full">${t('admin.add')}</button></form></section>`:''}`;
      root.querySelector('#donation-settings').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;try{await this.adminSubmit(form,'donation',{url:donationUrl(form.elements.url.value)});}catch(error){form.querySelector('.form-error').textContent=error.message;}});
      root.querySelectorAll('[data-visibility]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{await this.api.adminChange('visibility',{id:button.dataset.visibility,hidden:button.dataset.hidden==='true'});await this.refresh();await this.admin();}catch(error){this.toast(error.message);button.disabled=false;}}));
      root.querySelectorAll('[data-report-state]').forEach(select=>select.addEventListener('change',async()=>{try{await this.api.adminChange('report_status',{id:select.dataset.reportState,status:select.value});this.toast(t('admin.saved'));}catch(error){this.toast(error.message);this.admin();}}));
      root.querySelector('#add-admin-form')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;await this.adminSubmit(form,'add_admin',{email:form.elements.email.value.trim()});});
      root.querySelectorAll('[data-remove-admin]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm(t('admin.removeConfirm',{email:button.dataset.removeAdmin})))return;button.disabled=true;try{await this.api.adminChange('remove_admin',{email:button.dataset.removeAdmin});await this.admin();}catch(error){this.toast(error.message);button.disabled=false;}}));
    }catch(error){root.innerHTML=`<h2 id="admin-title">${t('admin.title')}</h2><p class="muted">${e(error.message?.includes('admin_required')?t('admin.denied'):error.message)}</p>`;}
  }
  async adminSubmit(form,action,payload){const button=form.querySelector('[type=submit]');button.disabled=true;form.querySelector('.form-error').textContent='';try{await this.api.adminChange(action,payload);this.toast(t('admin.saved'));if(action==='add_admin')await this.admin();}catch(error){form.querySelector('.form-error').textContent=error.message;}finally{button.disabled=false;}}
}

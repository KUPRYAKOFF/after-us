import { config } from '../config.js';
import {t} from './i18n.js';
let client;
export function db() {
  if (!client) {
    if (!window.supabase) throw new Error('Не удалось загрузить соединение с садом. Обновите страницу.');
    client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } });
  }
  return client;
}
export function friendly(error) {
  if(error?.message?.includes('draft_limit'))return t('draft.limit');
  if(error?.message?.includes('draft_expired'))return t('draft.expired');
  if(error?.message?.includes('admin_required'))return t('admin.denied');
  if(error?.message?.includes('owner_required'))return t('admin.ownerOnly');
  if (error?.code === '23505') return 'Это место уже заняли. Выберите другое.';
  if (error?.message?.includes('rate_limit')) return 'Слишком много действий подряд. Пожалуйста, вернитесь через час.';
  if (error?.message?.includes('Failed to fetch')) return 'Не удалось связаться с садом. Проверьте соединение и попробуйте ещё раз.';
  if (error?.code === '42501') return 'Это действие сейчас недоступно. Обновите страницу и попробуйте ещё раз.';
  return error?.message || 'Что-то пошло не так. Попробуйте ещё раз.';
}
async function unwrap(query) { const { data, error } = await query; if (error) throw error; return data; }
export const api = {
  graves: () => unwrap(db().from('graves').select('id,author_name,partner_name,start_date,end_date,epitaph,sector_id,plot_row,plot_column,created_at,owner_id').eq('hidden',false).order('created_at', { ascending: false }).limit(6000)),
  plots: () => unwrap(db().from('plots').select('*').limit(1000)),
  grave: id => unwrap(db().from('graves').select('*').eq('id', id).maybeSingle()),
  createGrave: data => unwrap(db().from('graves').insert(data).select('id').single()),
  flowers: id => unwrap(db().from('flowers').select('*,profiles(display_name)').eq('grave_id', id).order('created_at', { ascending: false }).order('id').limit(100)),
  moreFlowers: (id, offset) => unwrap(db().from('flowers').select('*,profiles(display_name)').eq('grave_id', id).order('created_at', { ascending: false }).order('id').range(offset, offset + 99)),
  placeFlowers: data => unwrap(db().from('flowers').insert(data)),
  report: data => unwrap(db().from('reports').insert(data)),
  profile: id => unwrap(db().from('profiles').select('id,display_name').eq('id', id).maybeSingle()),
  session: async () => { const { data, error } = await db().auth.getSession(); if (error) throw error; return data.session; },
  saveProfile: (id,display_name) => unwrap(db().from('profiles').upsert({id,display_name}).select('id,display_name').single()),
  myGraves: id => unwrap(db().from('graves').select('*').eq('owner_id',id).order('created_at',{ascending:false}).limit(1000)),
  myFlowers: (id,offset=0,notesOnly=false) => {let q=db().from('flowers').select('*,graves(id,author_name,partner_name,sector_id,plot_row,plot_column)').eq('author_id',id);if(notesOnly)q=q.neq('note','');return unwrap(q.order('created_at',{ascending:false}).order('id').range(offset,offset+99));},
  myReports: (id,offset=0) => unwrap(db().from('reports').select('*,graves(id,author_name,partner_name)').eq('reporter_id',id).order('created_at',{ascending:false}).order('id').range(offset,offset+99)),
  drafts: () => unwrap(db().from('grave_drafts').select('*').order('updated_at',{ascending:false})),
  saveDraft: async(id,content,persisted=false) => {
    if(!persisted){const {data,error}=await db().from('grave_drafts').insert({id,content}).select().single();if(!error)return data;if(error.code!=='23505')throw error;}
    const saved=await unwrap(db().from('grave_drafts').update({content}).eq('id',id).select().maybeSingle());if(!saved)throw new Error('draft_expired');return saved;
  },
  deleteDraft: id => unwrap(db().from('grave_drafts').delete().eq('id',id)),
  settings: () => unwrap(db().from('site_settings').select('donation_url').eq('id',true).single()),
  adminAccess: () => unwrap(db().rpc('my_admin_access')),
  adminDashboard: () => unwrap(db().rpc('admin_dashboard')),
  adminChange: (action,payload) => unwrap(db().rpc('admin_change',{action,payload})),
  google: async () => {
    if (!config.googleEnabled) throw new Error(t('auth.notConfigured'));
    const { error } = await db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: new URL('./', location.href).href } });
    if (error) throw error;
  },
  logout: async () => { const { error } = await db().auth.signOut(); if (error) throw error; },
};

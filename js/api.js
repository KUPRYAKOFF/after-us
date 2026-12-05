import { config } from '../config.js';
let client;
export function db() {
  if (!client) {
    if (!window.supabase) throw new Error('Не удалось загрузить соединение с садом. Обновите страницу.');
    client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } });
  }
  return client;
}
export function friendly(error) {
  if (error?.code === '23505') return 'Это место уже заняли. Выберите другое.';
  if (error?.message?.includes('rate_limit')) return 'Слишком много действий подряд. Пожалуйста, вернитесь через час.';
  if (error?.message?.includes('Failed to fetch')) return 'Не удалось связаться с садом. Проверьте соединение и попробуйте ещё раз.';
  if (error?.code === '42501') return 'Это действие сейчас недоступно. Обновите страницу и попробуйте ещё раз.';
  return error?.message || 'Что-то пошло не так. Попробуйте ещё раз.';
}
async function unwrap(query) { const { data, error } = await query; if (error) throw error; return data; }
export const api = {
  graves: () => unwrap(db().from('graves').select('id,author_name,partner_name,start_date,end_date,epitaph,sector_id,plot_row,plot_column,created_at,owner_id').order('created_at', { ascending: false }).limit(6000)),
  plots: () => unwrap(db().from('plots').select('*').limit(1000)),
  grave: id => unwrap(db().from('graves').select('*').eq('id', id).maybeSingle()),
  createGrave: data => unwrap(db().from('graves').insert(data).select('id').single()),
  flowers: id => unwrap(db().from('flowers').select('*,profiles(display_name)').eq('grave_id', id).order('created_at', { ascending: false }).order('id').limit(100)),
  moreFlowers: (id, offset) => unwrap(db().from('flowers').select('*,profiles(display_name)').eq('grave_id', id).order('created_at', { ascending: false }).order('id').range(offset, offset + 99)),
  placeFlowers: data => unwrap(db().from('flowers').insert(data)),
  report: data => unwrap(db().from('reports').insert(data)),
  profile: id => unwrap(db().from('profiles').select('id,display_name').eq('id', id).maybeSingle()),
  session: async () => { const { data, error } = await db().auth.getSession(); if (error) throw error; return data.session; },
  ensureProfile: user => unwrap(db().from('profiles').upsert({ id: user.id, display_name: String(user.user_metadata?.full_name || user.user_metadata?.name || 'Посетитель').slice(0, 80) })),
  google: async () => {
    if (!config.googleEnabled) throw new Error('Вход через Google скоро появится. Сейчас можно создать могилу и оставить цветы без регистрации.');
    const { error } = await db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: new URL('./', location.href).href } });
    if (error) throw error;
  },
  logout: async () => { const { error } = await db().auth.signOut(); if (error) throw error; },
};

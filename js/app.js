import { SECTORS, CATEGORIES, LETTERS, FLOWERS, plotLabel, parsePlot, flowerState, charCount, validateGrave, validateNote, escapeHtml as e, dateLabel, sectorName } from './domain.js';
import { api, db, friendly } from './api.js';
import {DraftManager} from './drafts.js';
import {AccountFeatures} from './account.js';
import {translateDOM} from './i18n.js';
const $ = selector => document.querySelector(selector);
const state = { graves: [], plots: [], sector: SECTORS[0].id, user: null, profile:null, current: null, flowers: [], loaded: false, request: 0 };
let toastTimer;
function toast(message) { const notice = $('#toast'); const topDialog = [...document.querySelectorAll('dialog[open]')].at(-1); (topDialog || document.body).append(notice); notice.textContent = message; notice.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { notice.hidden = true; }, 6500); }
function openDialog(selector) { const dialog = $(selector); if (!dialog.open) dialog.showModal(); }
const draftManager=new DraftManager({api,state,toast});
const features=new AccountFeatures({api,state,toast,openDialog,createDialog,navigateGrave,card,bindCards,drafts:draftManager,refresh});
translateDOM();
function closeDialog(dialog) { if(dialog.id==='create-dialog')draftManager.flush();dialog.close(); if (['grave-dialog','profile-dialog','admin-dialog'].includes(dialog.id)) history.replaceState(null, '', location.pathname + location.search + '#cemetery'); }
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeDialog(button.closest('dialog'))));
document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('cancel', () => { if (['grave-dialog', 'profile-dialog'].includes(dialog.id)) history.replaceState(null, '', location.pathname + location.search + '#cemetery'); }));
$('#create-sector').innerHTML = SECTORS.map(s => `<option value="${s.id}">${e(s.name)}</option>`).join('');
$('#report-category').innerHTML = CATEGORIES.map(c => `<option>${e(c)}</option>`).join('');
function renderSectors() {
  $('#sectors').innerHTML = SECTORS.map(s => {
    const count = state.plots.filter(p => p.sector_id === s.id && p.occupied).length;
    return `<button class="sector ${state.sector === s.id ? 'selected' : ''}" data-sector="${s.id}" aria-pressed="${state.sector === s.id}"><div class="sector-top"><span class="sector-symbol" aria-hidden="true">${s.symbol}</span><span class="sector-count">${state.loaded ? `${25 - count} свободных мест` : '25 мест'}</span></div><h3>${s.name}</h3><p>${s.line}</p></button>`;
  }).join('');
  document.querySelectorAll('[data-sector]').forEach(button => button.addEventListener('click', () => { state.sector = button.dataset.sector; $('#search').value = ''; renderSectors(); renderMap(); }));
}
function renderMap() {
  $('#map-title').textContent = sectorName(state.sector);
  const plots = new Map(state.graves.filter(g => g.sector_id === state.sector).map(g => [plotLabel(g.plot_row, g.plot_column), g]));
  const occupied = new Set(state.plots.filter(p => p.sector_id === state.sector && p.occupied).map(p => plotLabel(p.plot_row,p.plot_column)));
  const query = $('#search').value.trim().toLocaleLowerCase('ru');
  let html = '<span class="axis" aria-hidden="true"></span>' + Array.from({ length: 5 }, (_, i) => `<span class="axis" aria-hidden="true">${i + 1}</span>`).join('');
  for (let row = 0; row < 5; row++) {
    html += `<span class="axis" aria-hidden="true">${LETTERS[row]}</span>`;
    for (let column = 1; column <= 5; column++) {
      const label = plotLabel(row, column), grave = plots.get(label);
      const match = query && (label.toLowerCase() === query || (grave && `${grave.author_name} ${grave.partner_name}`.toLowerCase().includes(query)));
      const reserved = occupied.has(label) && !grave;
      const description = grave ? `${label}: ${grave.author_name} и ${grave.partner_name}` : reserved ? `Место ${label} недоступно` : `Свободное место ${label}`;
      html += `<button class="plot ${grave ? 'occupied' : reserved ? 'reserved' : 'empty'} ${match ? 'match' : ''}" data-plot="${label}" ${grave ? `data-grave="${e(grave.id)}"` : ''} aria-label="${e(description)}" title="${e(description)}" ${!state.loaded || reserved ? 'disabled' : ''}></button>`;
    }
  }
  $('#plot-grid').innerHTML = html;
  $('#plot-grid').querySelectorAll('[data-plot]').forEach(button => button.addEventListener('click', () => button.dataset.grave ? navigateGrave(button.dataset.grave) : createDialog(button.dataset.plot)));
  const matches = query ? state.graves.filter(g => `${g.author_name} ${g.partner_name} ${plotLabel(g.plot_row, g.plot_column)}`.toLocaleLowerCase('ru').includes(query)) : [];
  $('#search-results').innerHTML = query ? (matches.length ? matches.slice(0, 60).map(card).join('') : '<p class="empty-message">Такой истории пока нет. Можно выбрать свободное место на карте.</p>') : '';
  bindCards($('#search-results'));
}
function card(g) { return `<button class="history-card" data-open-grave="${e(g.id)}"><strong>${e(g.author_name)} <span aria-hidden="true">&</span> ${e(g.partner_name)}</strong><small>Сектор ${e(sectorName(g.sector_id))} · ${plotLabel(g.plot_row, g.plot_column)}</small>${g.epitaph ? `<p>«${e(g.epitaph)}»</p>` : ''}</button>`; }
function bindCards(root) { root.querySelectorAll('[data-open-grave]').forEach(button => button.addEventListener('click', () => { if ($('#profile-dialog').open) $('#profile-dialog').close(); navigateGrave(button.dataset.openGrave); })); }
$('#search').addEventListener('input', renderMap);
async function refresh() {
  try { [state.graves,state.plots] = await Promise.all([api.graves(),api.plots()]); state.loaded = true; $('#load-status').textContent = state.graves.length ? `${state.graves.length} историй в саду. Выберите надгробие или свободное место.` : 'В саду пока тихо. Первая история может быть вашей.'; $('#load-status').classList.remove('error'); renderSectors(); renderMap(); }
  catch (error) { state.loaded = false; $('#load-status').classList.add('error'); $('#load-status').textContent = friendly(error); const button = document.createElement('button'); button.textContent = 'Попробовать снова'; button.className = 'text-button retry'; button.addEventListener('click', refresh); $('#load-status').append(button); renderMap(); }
}
async function createDialog(plot) {
  const form = $('#create-form');
  await draftManager.open(plot,state.sector);
  if(state.profile&&!form.elements.author_name.value)form.elements.author_name.value=state.profile.display_name;
  form.querySelector('.form-error').textContent = '';
  $('#create-owner-note').textContent = state.user ? 'История будет привязана к вашему аккаунту и появится в разделе «Мои могилы».' : 'Без входа история останется в саду, но не будет привязана к вашему аккаунту.';
  openDialog('#create-dialog');
}
document.querySelectorAll('[data-create]').forEach(button => button.addEventListener('click', () => createDialog()));
async function submission(form, work) {
  const button = form.querySelector('button[type=submit]');
  if (button.disabled) return;
  button.disabled = true; form.setAttribute('aria-busy', 'true'); form.querySelector('.form-error').textContent = '';
  try { await work(); }
  catch (error) { form.querySelector('.form-error').textContent = friendly(error); }
  finally { button.disabled = false; form.removeAttribute('aria-busy'); }
}
$('#create-form').addEventListener('submit', event => {
  event.preventDefault(); const form = event.currentTarget;
  submission(form, async () => {
    const data = Object.fromEntries(new FormData(form));
    const record = validateGrave({ author_name: data.author_name.trim(), partner_name: data.partner_name.trim(), start_date: data.start_date, end_date: data.end_date, epitaph: data.epitaph.trim(), story: data.story.trim(), sector_id: data.sector_id, ...parsePlot(data.plot) });
    if (state.plots.some(p=>p.sector_id===record.sector_id && p.plot_row===record.plot_row && p.plot_column===record.plot_column && p.occupied)) throw new Error('Это место уже занято или недоступно. Выберите другое.');
    if (!form.elements.consent.checked) throw new Error('Подтвердите, что понимаете публичность истории.');
    if (!await features.requireProfile())return;
    await draftManager.flush();
    const created = await api.createGrave(record);
    $('#create-dialog').close(); await draftManager.published(); state.sector = record.sector_id;
    await refresh(); navigateGrave(created.id); toast('У вашей истории теперь есть место. Берегите себя.');
  });
});
function navigateGrave(id) { const hash = `#grave=${encodeURIComponent(id)}`; if (location.hash === hash) showGrave(id); else location.hash = hash; }
async function showGrave(id) {
  const request = ++state.request;
  $('#grave-content').innerHTML = '<p class="muted" role="status">Находим историю…</p>'; openDialog('#grave-dialog');
  try {
    const grave = await api.grave(id);
    if (request !== state.request) return;
    if (!grave) { $('#grave-content').innerHTML = '<h2 id="grave-title">Тихое место</h2><p class="muted">История не найдена или скрыта по обращению.</p>'; state.current = null; return; }
    state.current = grave;
    $('#grave-content').innerHTML = `<div class="memorial"><p class="grave-address">Сектор ${e(sectorName(grave.sector_id))} · место ${plotLabel(grave.plot_row, grave.plot_column)}</p><div class="tombstone"><span aria-hidden="true">❀</span><h2 id="grave-title">${e(grave.author_name)}<span>&</span>${e(grave.partner_name)}</h2><p class="dates">${dateLabel(grave.start_date)}<br>— ${dateLabel(grave.end_date)}</p>${grave.epitaph ? `<p class="epitaph">«${e(grave.epitaph)}»</p>` : ''}</div><div class="grave-tools"><button id="share">Ссылка на историю</button>${grave.owner_id ? `<button class="profile-link" data-profile="${e(grave.owner_id)}">Аккаунт автора</button>` : '<span>Опубликовано без аккаунта</span>'}<button id="report">Пожаловаться</button></div></div><section class="story-section"><h3>То, что было между нами</h3><p class="story-text">${e(grave.story || 'Иногда всё уже сказано.')}</p></section><div class="customization"><span>Надгробие, шрифты, оградки и декор</span><span class="soon">Позже</span></div><section class="flowers-section"><h3>Оставить немного тепла</h3><p class="small-text">Цветы будут свежими три дня и увянут через неделю. Записка останется здесь.</p><form id="flowers-form"><div class="flower-types" role="radiogroup" aria-label="Выберите цветы">${Object.entries(FLOWERS).map(([key, f], i) => `<label class="flower-type"><input type="radio" name="kind" value="${key}" ${i === 0 ? 'checked' : ''}><span aria-hidden="true">${f.symbol}</span>${f.label}</label>`).join('')}</div>${state.user ? '' : '<label>Ваше имя <span class="optional">необязательно</span><input name="visitor_name" maxlength="80" placeholder="Гость"></label>'}<label>Записка <span class="optional">необязательно</span><textarea name="note" id="note-input" rows="3" maxlength="800" aria-describedby="note-count" placeholder="Несколько слов поддержки…"></textarea></label><div class="note-counter" id="note-count">0 / 400</div><p class="form-error" role="alert"></p><button class="button primary full" type="submit">Возложить цветы</button></form><div id="notes" class="note-list" aria-live="polite"><p class="muted">Загружаем записки…</p></div></section>`;
    $('#share').addEventListener('click', async () => { try { await navigator.clipboard.writeText(new URL(`#grave=${grave.id}`, location.href).href); toast('Ссылка скопирована.'); } catch { toast(`Адрес истории: ${location.href}`); } });
    $('#report').addEventListener('click', () => { $('#report-form').reset(); $('#report-form .form-error').textContent = ''; openDialog('#report-dialog'); });
    $('#note-input').addEventListener('input', event => { $('#note-count').textContent = `${charCount(event.target.value)} / 400`; });
    $('#flowers-form').addEventListener('submit', event => {
      event.preventDefault(); const form = event.currentTarget;
      submission(form, async () => {
        const data = Object.fromEntries(new FormData(form)); validateNote(data.note.trim());
        if (!await features.requireProfile())return;
        await api.placeFlowers({ grave_id: grave.id, kind: data.kind, note: data.note.trim(), visitor_name: (data.visitor_name || 'Гость').trim() || 'Гость' });
        form.reset(); $('#note-count').textContent = '0 / 400'; toast('Цветы оставлены. Ваши слова останутся здесь.'); await loadFlowers(grave.id);
      });
    });
    bindProfiles($('#grave-content')); await loadFlowers(id);
  } catch (error) { if (request === state.request) { $('#grave-content').innerHTML = `<h2 id="grave-title">Не удалось открыть историю</h2><p class="muted">${e(friendly(error))}</p>`; } }
}
async function loadFlowers(id, more = false) {
  try {
    const batch = more ? await api.moreFlowers(id, state.flowers.length) : await api.flowers(id);
    if (state.current?.id !== id || !$('#notes')) return;
    state.flowers = more ? [...state.flowers, ...batch] : batch;
    renderNotes(batch.length === 100);
  } catch (error) { if ($('#notes')) { $('#notes').innerHTML = `<p class="muted">${e(friendly(error))}</p><button class="button outline small" id="retry-notes">Повторить загрузку записок</button>`; $('#retry-notes').addEventListener('click', () => loadFlowers(id)); } }
}
function renderNotes(hasMore = false) {
  $('#notes').innerHTML = state.flowers.length ? state.flowers.map(f => {
    const age = flowerState(f.created_at), status = { fresh: 'Свежие цветы', fading: 'Цветы увядают', wilted: 'Увядшие цветы' }[age];
    const name = f.profiles?.display_name || f.visitor_name || 'Гость';
    return `<article class="note"><span class="bouquet ${age}" role="img" aria-label="${status}">${FLOWERS[f.kind]?.symbol || '🌼'}</span><div><div class="note-header">${f.author_id ? `<button class="profile-link" data-profile="${e(f.author_id)}">${e(name)}</button>` : `<span>${e(name)}</span>`}<time datetime="${e(f.created_at)}">${new Date(f.created_at).toLocaleDateString('ru-RU')}</time></div><span class="flower-age">${status}</span>${f.note ? `<p>${e(f.note)}</p>` : ''}</div></article>`;
  }).join('') + (hasMore ? '<button class="button outline full" id="more-notes">Ещё записки</button>' : '') : '<p class="muted">Здесь пока нет цветов. Ваш букет может стать первым.</p>';
  if ($('#more-notes')) $('#more-notes').addEventListener('click', () => loadFlowers(state.current.id, true));
  bindProfiles($('#notes'));
}
$('#report-form').addEventListener('submit', event => {
  event.preventDefault(); const form = event.currentTarget;
  submission(form, async () => { if (!state.current) throw new Error('Откройте историю заново.'); if(!await features.requireProfile())return;const data = Object.fromEntries(new FormData(form)); await api.report({ grave_id: state.current.id, category: data.category, details: data.details.trim() }); $('#report-dialog').close(); form.reset(); toast('Обращение отправлено владельцу сервиса. Спасибо.'); });
});
function bindProfiles(root) { root.querySelectorAll('[data-profile]').forEach(button => button.addEventListener('click', () => { $('#grave-dialog').close(); location.hash = `profile=${button.dataset.profile}`; })); }
async function profile(id, own = false) {
  if(own)return features.open();
  const request = ++state.request;
  openDialog('#profile-dialog'); $('#profile-content').innerHTML = '<p class="muted">Открываем сад памяти…</p>';
  try {
    if (own && !state.user) { $('#profile-content').innerHTML = '<div class="eyebrow">СВОЙ УГОЛОК САДА</div><h2 id="profile-title">Мои могилы</h2><p class="muted">Войдите через Google перед публикацией, чтобы собирать свои истории в одном месте и подписывать записки аккаунтом.</p><button id="profile-login" class="button primary full">Войти с Google</button><p class="small-text muted">Гостевые истории не привязаны к аккаунту. Сохраните ссылку на них.</p>'; $('#profile-login').addEventListener('click', login); return; }
    const userProfile = await api.profile(id);
    if (request !== state.request) return;
    const graves = state.graves.filter(g => g.owner_id === id);
    $('#profile-content').innerHTML = `<div class="eyebrow">СВОЙ УГОЛОК САДА</div><h2 id="profile-title">${own ? 'Мои могилы' : e(userProfile?.display_name || 'Посетитель')}</h2><p class="muted">${graves.length ? `${graves.length} историй в саду памяти.` : 'Здесь пока нет опубликованных историй.'}</p><div class="profile-list">${graves.map(card).join('')}</div>${own ? '<button id="logout" class="button outline full">Выйти из аккаунта</button>' : ''}`;
    bindCards($('#profile-content')); if ($('#logout')) $('#logout').addEventListener('click', async () => { try { await api.logout(); state.user = null; $('#profile-dialog').close(); updateAuth(); toast('Вы вышли из аккаунта.'); } catch (error) { toast(friendly(error)); } });
  } catch (error) { $('#profile-content').innerHTML = `<h2 id="profile-title">Аккаунт</h2><p class="muted">${e(friendly(error))}</p>`; }
}
async function route() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const target=hash.has('grave')?'grave-dialog':hash.has('profile')||location.hash==='#mine'?'profile-dialog':location.hash==='#admin'?'admin-dialog':null;
  for(const id of ['grave-dialog','profile-dialog','admin-dialog']){if(id!==target&&$(`#${id}`).open)$(`#${id}`).close();}
  if (hash.has('grave')) { if ($('#profile-dialog').open) $('#profile-dialog').close(); await showGrave(hash.get('grave')); }
  else if (hash.has('profile')) await profile(hash.get('profile'));
  else if (location.hash === '#mine') await profile(state.user?.id, true);
  else if(location.hash==='#admin')await features.admin();
  else { state.request++; if ($('#grave-dialog').open) $('#grave-dialog').close(); if ($('#profile-dialog').open) $('#profile-dialog').close();if($('#admin-dialog').open)$('#admin-dialog').close(); }
}
async function login() { try { await api.google(); } catch (error) { toast(friendly(error)); } }
$('#login').addEventListener('click', () => state.user ? (location.hash = 'mine') : login());
$('#mine').addEventListener('click', () => location.hash === '#mine' ? profile(state.user?.id, true) : (location.hash = 'mine'));
function updateAuth() { $('#login').textContent = state.user ? 'Мой аккаунт' : 'G  Войти с Google'; }
window.addEventListener('hashchange', route);
renderSectors(); renderMap();
try { const session = await api.session(); await features.syncAuth(session); db().auth.onAuthStateChange((_event, session) => { setTimeout(()=>features.syncAuth(session).catch(error=>toast(friendly(error))),0); }); } catch (error) { toast(friendly(error)); }
await refresh(); await route();
// Flower freshness is derived from timestamps, including while a page stays open.
setInterval(() => { if ($('#grave-dialog').open && $('#notes') && state.current) renderNotes(!!$('#more-notes')); }, 60000);

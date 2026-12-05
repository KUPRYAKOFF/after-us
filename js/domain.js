export const SECTORS = Object.freeze([
  { id: 'quiet-rain', name: 'Тихих дождей', line: 'Здесь дождь договаривает за нас.', symbol: '☂' },
  { id: 'unsent-letters', name: 'Ненаписанных писем', line: 'Для слов, которые остались внутри.', symbol: '✉' },
  { id: 'last-summer', name: 'Последнего лета', line: 'Всё ещё немного пахнет августом.', symbol: '☀' },
  { id: 'faded-stars', name: 'Погасших звёзд', line: 'Их свет ещё доходит до земли.', symbol: '✧' },
  { id: 'tender-silence', name: 'Нежной тишины', line: 'Можно больше ничего не объяснять.', symbol: '❋' },
  { id: 'lost-spring', name: 'Несбывшейся весны', line: 'Здесь могли бы цвести наши сады.', symbol: '❀' },
  { id: 'distant-shores', name: 'Далёких берегов', line: 'Два берега одной истории.', symbol: '≈' },
  { id: 'falling-leaves', name: 'Опавших листьев', line: 'Отпустить — тоже способ любить.', symbol: '❦' },
  { id: 'new-dawn', name: 'Нового рассвета', line: 'После каждой точки бывает утро.', symbol: '☼' },
]);
export const CATEGORIES = Object.freeze(['Личная информация', 'Несоответствие тематике сайта', 'Реклама', 'Политика', 'Иное']);
export const LETTERS = 'ABCDE';
export const FLOWERS = Object.freeze({ daisy: { label: 'Ромашки', symbol: '🌼' }, rose: { label: 'Розы', symbol: '🌹' }, tulip: { label: 'Тюльпаны', symbol: '🌷' } });
export const charCount = value => Array.from(value ?? '').length;
export function plotLabel(row, column) {
  if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || row > 4 || column < 1 || column > 5) throw new Error('Место должно быть от A1 до E5.');
  return `${LETTERS[row]}${column}`;
}
export function parsePlot(value) {
  const match = /^([A-E])([1-5])$/.exec(value.trim().toUpperCase());
  if (!match) throw new Error('Укажите место от A1 до E5, например C3.');
  return { plot_row: LETTERS.indexOf(match[1]), plot_column: Number(match[2]) };
}
export function flowerState(createdAt, now = Date.now()) {
  const days = Math.max(0, (now - new Date(createdAt).getTime()) / 86400000);
  return days >= 7 ? 'wilted' : days >= 3 ? 'fading' : 'fresh';
}
export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
export function validateGrave(data) {
  for (const [field, label] of [['author_name', 'Ваше имя'], ['partner_name', 'Имя партнёра']]) {
    if (!data[field]?.trim() || charCount(data[field].trim()) > 80) throw new Error(`${label}: от 1 до 80 символов.`);
  }
  if (!validDate(data.start_date) || !validDate(data.end_date)) throw new Error('Укажите обе даты отношений.');
  if (data.end_date < data.start_date) throw new Error('Дата конца не может быть раньше даты начала.');
  if (charCount(data.epitaph) > 160) throw new Error('Эпитафия: не больше 160 символов.');
  if (charCount(data.story) > 12000) throw new Error('История: не больше 12 000 символов.');
  if (!SECTORS.some(s => s.id === data.sector_id)) throw new Error('Выберите сектор.');
  plotLabel(data.plot_row, data.plot_column);
  return data;
}
export function validateNote(note) {
  if (charCount(note) > 400) throw new Error('В записке может быть до 400 символов.');
  return note;
}
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
export function dateLabel(value) { return new Date(`${value}T12:00:00Z`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); }
export function sectorName(id) { return SECTORS.find(s => s.id === id)?.name ?? id; }
export function donationUrl(value) {
  const input=value.trim();if(!input)return '';
  if(input.length>2048||/\s/.test(input))throw new Error('Укажите корректную HTTPS-ссылку без логина и пароля в адресе.');
  let url;try{url=new URL(input);}catch{throw new Error('Укажите корректную HTTPS-ссылку без логина и пароля в адресе.');}
  if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.'))throw new Error('Укажите корректную HTTPS-ссылку без логина и пароля в адресе.');
  return url.href;
}

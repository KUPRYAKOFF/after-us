import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SECTORS, CATEGORIES, LETTERS, plotLabel, parsePlot, validateGrave, validateNote, flowerState, charCount, escapeHtml, validDate } from '../js/domain.js';
test('nine sectors × 25 unique addresses = 225 places', () => {
  assert.equal(SECTORS.length, 9); assert.equal(new Set(SECTORS.map(s => s.id)).size, 9); assert.equal(LETTERS, 'ABCDE');
  const addresses = SECTORS.flatMap(s => Array.from({ length: 5 }, (_, r) => Array.from({ length: 5 }, (_, c) => `${s.id}/${plotLabel(r,c+1)}`)).flat());
  assert.equal(new Set(addresses).size, 225);
});
test('addresses roundtrip, lower case accepted, outside 5×5 rejected', () => {
  assert.deepEqual(parsePlot(' c3 '), { plot_row: 2, plot_column: 3 });
  for (let r=0;r<5;r++) for(let c=1;c<=5;c++) assert.deepEqual(parsePlot(plotLabel(r,c)),{plot_row:r,plot_column:c});
  for(const value of ['F1','A6','A0','A01','F12','A-1','А1']) assert.throws(() => parsePlot(value));
  assert.throws(() => plotLabel(5,1)); assert.throws(() => plotLabel(0,6));
});
const grave = { author_name:'Аня',partner_name:'Саша',start_date:'2022-02-01',end_date:'2024-03-20',sector_id:SECTORS[0].id,plot_row:0,plot_column:1,epitaph:'',story:'' };
test('required names, dates, range and optional content limits', () => {
  assert.equal(validateGrave(grave),grave);
  for(const patch of [{author_name:' '},{partner_name:''},{start_date:''},{end_date:'2020-01-01'},{sector_id:'invented'},{plot_column:6},{epitaph:'x'.repeat(161)},{story:'x'.repeat(12001)}]) assert.throws(() => validateGrave({...grave,...patch}));
  assert.equal(validateGrave({...grave,end_date:grave.start_date}).end_date,grave.start_date);
});
test('dates reject nonexistent days and accept leap days', () => { assert.equal(validDate('2024-02-29'),true); assert.equal(validDate('2023-02-29'),false); assert.equal(validDate('0000-01-01'),false); assert.equal(validDate('2024-13-01'),false); });
test('400-character notes include Unicode code points', () => { assert.equal(charCount('🌷'.repeat(400)),400); validateNote('🌷'.repeat(400)); assert.throws(() => validateNote('🌷'.repeat(401))); validateNote(''); });
test('flowers become fading after 3 days, wilted after 7, notes do not expire', () => {
  const now=Date.parse('2026-12-05T00:00:00Z');
  for (const [days,expected] of [[0,'fresh'],[2.99,'fresh'],[3,'fading'],[6.99,'fading'],[7,'wilted'],[365,'wilted']]) assert.equal(flowerState(new Date(now-days*86400000).toISOString(),now),expected);
});
test('all user text is escaped and complaint categories match the brief', () => { assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'); assert.equal(CATEGORIES.length,5); assert.ok(CATEGORIES.includes('Личная информация')); });

import ru from './locales/ru.js';
import en from './locales/en.js';
import {config} from '../config.js';
export const dictionaries = Object.freeze({ru,en});
let activeLocale=dictionaries[config.defaultLocale]?config.defaultLocale:'ru';
export function setLocale(locale) { if (!dictionaries[locale]) throw new Error('Unknown locale'); activeLocale=locale; }
export function getLocale() { return activeLocale; }
export function t(key,params={}) { return (dictionaries[activeLocale][key] ?? ru[key] ?? key).replace(/\{(\w+)\}/g,(_match,name)=>String(params[name]??`{${name}}`)); }
export function formatDate(value) { return new Intl.DateTimeFormat(activeLocale==='ru'?'ru-RU':'en-US',{year:'numeric',month:'long',day:'numeric'}).format(new Date(value)); }
export function translateDOM(root=document) { root.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=t(el.dataset.i18n);}); }

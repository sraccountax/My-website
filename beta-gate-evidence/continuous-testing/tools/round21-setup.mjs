// Round 21 crawl matrix companies (synthetic): India country (general pack, INR), India edition, United Kingdom.
// Prints shell assignments IN=..., INE=..., UK=...
import {S, sql, need} from './lib.mjs';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36).slice(-5).toUpperCase();
const done = id => { try { sql(`INSERT INTO company_onboarding (company_id,required,steps_json,completed_at,tour_done_at) VALUES ('${id}',0,'{}',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE completed_at=UTC_TIMESTAMP(),tour_done_at=UTC_TIMESTAMP()`); } catch {} return id; };
const base = {businessType: 'corporation', accountingBasis: 'accrual', moduleMode: 'both', booksStartDate: '2026-01-01', coaMode: 'default'};
const id = r => r.company?.id || r.id;
const IN = done(id(need('india country', await o.call('companies', {method: 'POST', company: false, json: {...base, name: 'R21 Matrix India Pvt ' + tag, country: 'India', currency: 'INR', fiscalYearEnd: '03-31'}}))));
const CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const gstin = b => { let s = 0; for (let i = 0; i < 14; i++) { const p = CH.indexOf(b[i]) * (i % 2 === 0 ? 1 : 2); s += Math.floor(p / 36) + p % 36; } return b + CH[(36 - s % 36) % 36]; };
const PAN = 'AAB' + 'C' + 'R' + String(Date.now()).slice(-4) + 'K';
const INE = done(id(need('india edition', await o.call('companies', {method: 'POST', company: false, json: {name: 'R21 Matrix India Edition ' + tag, legalName: 'R21 Matrix India Edition Private Limited', constitution: 'private_limited', state: 'MH', pin: '400001', city: 'Mumbai', fiscalYearEnd: '03-31', booksStartDate: '2026-04-01', pan: PAN, gstin: gstin('27' + PAN + '1Z'), edition: 'IN'}}), [200, 201])));
const UK = done(id(need('uk', await o.call('companies', {method: 'POST', company: false, json: {...base, name: 'R21 Matrix UK Ltd ' + tag, country: 'United Kingdom', currency: 'GBP', fiscalYearEnd: '12-31'}}))));
console.log(`IN=${IN}; INE=${INE}; UK=${UK}; EDITION_INE=${sql(`SELECT edition FROM companies WHERE id='${INE}'`).trim()}`);

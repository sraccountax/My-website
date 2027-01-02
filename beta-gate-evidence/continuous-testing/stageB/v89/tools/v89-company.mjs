// V-89 proof: create an empty synthetic company on gate2 (the invoices are copied in by v89-clone.sh).
import {S, need} from '../lib.mjs';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('company', await o.call('companies', {method: 'POST', company: false, json: {name: 'Volume V89 Ltd', province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
console.log(co.company?.id || co.id);

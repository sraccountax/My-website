import sys
p = sys.argv[1]
s = open(p).read()

def sub(a, b):
    global s
    assert s.count(a) == 1, (a[:70], s.count(a))
    s = s.replace(a, b)

sub("""<div class="sra-field full"><label>Useful life (months)</label><input name="usefulLifeMonths" type="number" min="1" max="1200" value="60" required></div>""",
"""<div class="sra-field full"><label>Useful life (months)</label><input name="usefulLifeMonths" type="number" min="1" max="1200" value="60" required></div><div class="sra-field half"><label>Method</label><select name="method" data-r214-method><option value="straight_line">Straight-line</option><option value="declining_balance">Declining balance</option></select></div><div class="sra-field half"><label>Declining rate (% of straight-line)</label><input name="decliningFactor" type="number" min="100" max="300" step="1" value="200" data-r214-factor></div>""")
# Book value column shows impairment under it.
sub("""<td class="num">${money(a.bookValueCents)}</td>""",
"""<td class="num">${money(a.bookValueCents)}${a.impairmentCents?`<br><span class="sra-muted">after ${money(a.impairmentCents)} impairment</span>`:''}${a.method==='declining_balance'?`<br><span class="sra-muted">Declining balance ${Math.round((a.decliningFactorBps||20000)/100)}%</span>`:''}</td>""")
# Impairment card after the depreciation-ready card.
sub("""<tbody>${dueRows||'<tr><td colspan="4" class="sra-empty">No depreciation is currently due.</td></tr>'}</tbody></table></div></article></div>`;""",
"""<tbody>${dueRows||'<tr><td colspan="4" class="sra-empty">No depreciation is currently due.</td></tr>'}</tbody></table></div></article>
      <article class="sra-card"><h2>Record an impairment</h2><p class="sra-note">When an asset is worth less than its book value (damage, obsolescence, a fall in use), write it down to its recoverable amount. The loss is expensed and the rest of its depreciation is re-planned. Post any depreciation due first.</p><form class="sra-form" id="sra-impair-form"><div class="sra-field full"><label>Asset</label><select name="assetId" required>${state.data.assets.filter(a=>['active','fully_depreciated'].includes(a.status)).map(a=>`<option value="${esc(a.id)}">${esc(a.name)} · book value ${money(a.bookValueCents)}</option>`).join('')}</select></div><div class="sra-field half"><label>Date</label><input name="date" type="date" required></div><div class="sra-field half"><label>Recoverable amount</label><input name="recoverable" type="number" min="0" step="0.01" required></div><div class="sra-field full"><label>Impairment loss account</label><select name="lossAccountId" required>${accountOptions(a=>a.type==='expense',state.data.accounts.find(a=>a.code==='6810')?.id||'')}</select></div><div class="sra-field full"><label>Reason and how the amount was measured</label><input name="reason" minlength="12" maxlength="500" required></div><div class="sra-actions full"><button class="sra-btn">Record impairment</button></div></form></article></div>`;""")
sub("""$('#sra-asset-form')?.addEventListener('submit',e=>{e.preventDefault();const f=formJson(e.currentTarget);mutate('Asset schedule created',()=>api('advanced/assets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...f,originalCostCents:cents(f.originalCost),salvageValueCents:cents(f.salvageValue),usefulLifeMonths:Number(f.usefulLifeMonths)})}));});""",
"""$('#sra-asset-form')?.addEventListener('submit',e=>{e.preventDefault();const f=formJson(e.currentTarget);mutate('Asset schedule created',()=>api('advanced/assets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...f,originalCostCents:cents(f.originalCost),salvageValueCents:cents(f.salvageValue),usefulLifeMonths:Number(f.usefulLifeMonths),method:f.method||'straight_line',...(f.method==='declining_balance'?{decliningFactorBps:Math.round(Number(f.decliningFactor||200)*100)}:{})})}));});
    $('#sra-impair-form')?.addEventListener('submit',e=>{e.preventDefault();const f=formJson(e.currentTarget);mutate('Impairment recorded',()=>api('advanced/assets/impair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assetId:f.assetId,date:f.date,recoverableAmountCents:cents(f.recoverable),lossAccountId:f.lossAccountId,reason:f.reason})}));});""")
open(p, 'w').write(s)
print('ok')

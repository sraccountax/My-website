import sys
p = sys.argv[1]
s = open(p).read()

def sub(a, b):
    global s
    assert s.count(a) == 1, (a[:70], s.count(a))
    s = s.replace(a, b)

sub("""            <label class="srp-void-confirm"><input type="checkbox" name="confirmed" required>""",
"""            ${['invoice','bill'].includes(entityType)?`<fieldset class="srp-void-mode" data-r214-void-mode><legend>How should it be voided?</legend>
              <label><input type="radio" name="mode" value="remove" checked> <span><b>Remove it from the reports</b> — for a document entered by mistake. Earlier reports change.</span></label>
              <label><input type="radio" name="mode" value="reverse_on_date"> <span><b>Reverse it on a date</b> — the original stays where it was and a reversing entry is posted on the date below. Use this when earlier periods were already reported.</span></label>
              <label class="srp-void-date">Reversal date<input type="date" name="voidDate" value="${esc(todayIso())}"></label></fieldset>`:''}
            <label class="srp-void-confirm"><input type="checkbox" name="confirmed" required>""")
sub("""          entityType,entityId,reason:form.reason.value.trim(),confirmed:form.confirmed.checked,
        }});""",
"""          entityType,entityId,reason:form.reason.value.trim(),confirmed:form.confirmed.checked,
          ...(form.elements.mode&&form.elements.mode.value==='reverse_on_date'?{mode:'reverse_on_date',voidDate:form.elements.voidDate.value}:{}),
        }});""")
open(p, 'w').write(s)
print('ok')

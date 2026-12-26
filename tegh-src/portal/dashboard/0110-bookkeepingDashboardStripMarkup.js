  function bookkeepingDashboardStripMarkup(steps){
    const core=steps.filter(step=>!step.optional&&!step.ongoing),started=core.filter(step=>step.done).length,next=steps.find(step=>!step.done&&!step.optional&&!step.ongoing),progress=Math.round((started/Math.max(1,core.length))*100);
    return `<section class="tegh-bk-strip" data-bookkeeping-strip>
      <div class="tegh-bk-strip-mark" aria-hidden="true"><span>✓</span></div>
      <div class="tegh-bk-strip-copy"><span>Bookkeeping workflow</span><strong>${next?`Next: ${esc(next.title)}`:'Your bookkeeping workflow is ready'}</strong><small>${started} of ${core.length} core steps started · ${progress}% progress</small></div>
      <div class="tegh-bk-strip-progress" aria-hidden="true"><i style="width:${progress}%"></i></div>
      <button type="button" data-open-bookkeeping-workspace>Open workflow <b aria-hidden="true">→</b></button>
    </section>`;
  }

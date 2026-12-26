  function installSideUtilityControls(){
    const sideFoot=$('.sidebar .side-foot');if(!sideFoot)return;
    sideFoot.querySelectorAll('[data-srp-side-utility],[data-srp-notifications-utility]').forEach(node=>node.remove());
    [...sideFoot.querySelectorAll(':scope > button')].forEach(button=>{const label=(button.textContent||'').replace(/\s+/g,' ').trim();if(/^(notifications?|profile( and account)?|sign out)$/i.test(label))button.remove()});
  }


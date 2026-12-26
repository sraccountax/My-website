  function collapseOther(parent){$$('.srp-nav-parent').forEach(p=>{if(p!==parent)setMenuState(p,false)})}
  // Crossing the phone breakpoint: close every submenu on phones; on wider
  // screens reopen the submenu of the module currently shown.
  try{window.matchMedia('(max-width:820px)').addEventListener('change',event=>{if(event.matches){collapseOther(null);return}const module=customPage?.dataset?.srpModule||'';const parent=$$('.srp-nav-parent').find(p=>p.dataset.srpLabel===module);if(parent)setMenuState(parent,true)})}catch{}

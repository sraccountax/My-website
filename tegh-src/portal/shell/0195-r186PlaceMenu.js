  // R192: the Actions menu is fixed to the screen beside its button. When the table or page scrolls (on a phone the
  // Match and Post table scrolls sideways inside its frame) the menu follows the button, and closes only once the
  // button is out of view. Returns false when the button cannot be seen.
  function r186PlaceMenu(btn,menu){if(!btn||!menu)return false;const r=btn.getBoundingClientRect();if(!r.width||r.right<0||r.left>innerWidth||r.bottom<0||r.top>innerHeight)return false;const w=menu.offsetWidth,h=menu.offsetHeight;menu.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';menu.style.top=(r.bottom+4+h>innerHeight-8?Math.max(8,r.top-4-h):r.bottom+4)+'px';return true}

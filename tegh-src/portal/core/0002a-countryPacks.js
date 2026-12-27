  // P2a: country packs. A pack is {id, matches(), items:Set, ...values}. Shared screens ask the active pack with
  // countryValue(key, fallback, ...args): a function value is called with args, any other value is returned as it is;
  // with no active pack, or a pack without the key, the shared fallback is used. Shared code makes no country check itself.
  const teghCountryPacks=(()=>{const packs=[];return{
    register(pack){packs.push(pack);return pack},
    active(){return packs.find(pack=>pack.matches())||null},
    list(){return packs.slice()},
    // a menu item that belongs to a pack is shown only while that pack is active
    itemOutsidePack(name){const owner=packs.find(pack=>pack.items?.has(name));return !!owner&&owner!==this.active()}
  }})();
  function countryHook(key){const pack=teghCountryPacks.active();return pack&&typeof pack[key]==='function'?pack[key]:null} // the pack's own function, for openers whose result is returned
  function countryValue(key,fallback,...args){const pack=teghCountryPacks.active();if(!pack||!(key in pack))return fallback;const value=pack[key];return typeof value==='function'?value(...args):value}

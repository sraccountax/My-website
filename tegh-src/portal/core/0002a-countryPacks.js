  // P2a: country packs. A pack is {id, matches(), items:Set, ...values}. Shared screens ask the active pack with
  // countryValue(key, fallback, ...args): a function value is called with args, any other value is returned as it is;
  // with no active pack, or a pack without the key, the shared fallback is used. Shared code makes no country check itself.
  /** @typedef {{id:string, matches:()=>boolean, countryCode?:string, items?:Set<string>, reports?:Set<string>, [key:string]:any}} CountryPack */
  const teghCountryPacks=(()=>{const packs=/** @type {CountryPack[]} */([]);return{
    register(/** @type {CountryPack} */pack){packs.push(pack);return pack},
    /** @returns {CountryPack|null} */active(){return packs.find(pack=>pack.matches())||null},
    list(){return packs.slice()},
    // a menu item that belongs to a pack is shown only while that pack is active
    itemOutsidePack(/** @type {string} */name){const owner=packs.find(pack=>pack.items?.has(name));return !!owner&&owner!==this.active()},
    // P2b: a report that belongs to a pack is listed only while that pack is active
    reportOutsidePack(/** @type {string} */name){const owner=packs.find(pack=>pack.reports?.has(name));return !!owner&&owner!==this.active()}
  }})();
  /** @param {string} key @returns {Function|null} */
  function countryHook(key){const pack=teghCountryPacks.active();return pack&&typeof pack[key]==='function'?pack[key]:null} // the pack's own function, for openers whose result is returned
  /** @param {string} title */
  function countryScreenBlocked(title){return !!countryValue('blocksScreen',false,title)} // P2b: the active pack may show its own note instead of a screen
  // P2b: rules for an address or form country (not the active company): the pack registered for that country code
  /** @param {unknown} country @param {string} key @param {any} fallback @param {...any} args @returns {any} */
  function countryRule(country,key,fallback,...args){const code=countryCodeOf(country);const pack=teghCountryPacks.list().find(p=>p.countryCode===code);if(!pack||!(key in pack))return fallback;const value=pack[key];return typeof value==='function'?value(...args):value}
  /** @param {string} code @param {string} key @param {any} fallback @returns {any} */
  function countryCodeRule(code,key,fallback){const pack=teghCountryPacks.list().find(p=>p.countryCode===code);return pack&&key in pack?pack[key]:fallback} // P2b: the same, for an exact country code ('' matches no pack)
  /** @param {string} key @param {any} fallback @param {...any} args @returns {any} */
  function countryValue(key,fallback,...args){const pack=teghCountryPacks.active();if(!pack||!(key in pack))return fallback;const value=pack[key];return typeof value==='function'?value(...args):value}

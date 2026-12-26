  function removeLegacyTopQuickActions(){
    document.querySelectorAll('[data-srp-quick],.srp-quick,.srp-quick-menu').forEach(node=>node.remove());
  }

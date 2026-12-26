  // R155: private beta notice. A badge inside the top bar (the area under the bar is covered by the page header), with the
  // full text from config app.beta_notice on hover, focus and tap. Nothing is shown when the setting is blank.
  // R174: Site & Release Settings (platform owner) decide whether the version label and the Beta feature labels show.
  function applySiteFlags(){
    const site=authCache?.site||{},root=document.documentElement;
    root.toggleAttribute('data-tegh-hide-version',site.showVersion===false);
    root.toggleAttribute('data-tegh-hide-beta-labels',site.showBetaLabels===false);
  }

  /* @area settings: routes (P1 registry) */
  teghRouteRegistry.add({
    'native-agent-settings':()=>openNativeAgentSettings(),
    'company-setup':()=>openCompanySetup(),
    'company-details':()=>openCompanyDetails(),
    'company-create':()=>openCreateCompany(),
    backup:()=>openBackup(),
    users:()=>openUsers(),
    currencies:()=>openCurrencies(),
    'period-locking':()=>openPeriodLocks(),
    'release-administration':()=>openReleaseAdministration(),
    'site-release-settings':()=>openSiteReleaseSettings(),
    'platform-administration':()=>openPlatformAdmin(),
    'modules-access':()=>openModulesAccess(),
    'platform-feature-control':()=>openPlatformFeatureControl()
  });

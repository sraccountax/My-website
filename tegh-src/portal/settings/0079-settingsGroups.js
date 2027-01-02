  const settingsGroups=[
    {id:'getting-started',name:'Getting started',description:'Company setup steps and a guided tour of Tegh.',items:['Onboarding','Take the Tegh Tour']},
    {name:'Company details',description:'Company information, financial year and additional company files.',items:['Company Details','Tax Set-up','India Masters','India Home','India Help','Add Company or Client File']},
    {name:'Accounting setup',description:'Accounts, opening balances, invoice defaults, currencies and period locks.',items:['Company Setup','Chart of Accounts & Opening Balances','Currency Exchange Rates','Period Locking','Invoice Templates','Sales & Purchase Defaults','Recurring Transactions']},
    {id:'people-permissions',name:'Team and access',description:'Manage company members and what each role may do.',items:['User Management','Client Viewing Links']},
    {name:'Included native features',description:'See your access, request a feature and follow its approval.',items:['Modules & Access']},
    {id:'connections',name:'Integrations',description:'Optional language help, checking rules and company preferences.',items:['Connections','Native Agent Settings','Tegh AI Learned Rules']},
    {id:'data-backups',name:'Backup and data',description:'Import data, manage backups and review the audit history.',items:['Data Import','Backup and Restore','Requested Downloads','Audit History']},
    {id:'profile',name:'Preferences',description:'Your account, appearance, notifications and keyboard shortcuts.',items:['My Account','Tegh Preferences','Bookkeeping Mode','Dashboard & Reconciliation','Notifications','Keyboard Shortcuts']},
    {name:'Advanced settings',description:'Review outstanding work or find a supported action.',items:['Agent Center','Tegh Command Centre']},
    {name:'Help',description:'Bookkeeping guidance, common questions and support.',items:['Bookkeeping Guide','FAQ','Support','Open Source / AI Licences']}
  ];
  const platformSettingsItems=['Site & Release Settings','Client Dashboard Demo','Registration & Invitations','Feature Control','Platform Administration','QA Centre','System Incident Audit','Payroll Rates','Tegh AI Improvement Lab'];
  const settingsDisplayNames={
    'Tegh Command Centre':'Browse actions',
    'Connections':'Tegh Native Intelligence',
    'Agent Center':'Agent Center',
    'Chart of Accounts & Opening Balances':'Opening Trial Balance',
    'Native Agent Settings':'Check settings',
    'Platform Administration':'Companies & users',
    'QA Centre':'System health',
    'Feature Control':'Requests',
    'Modules & Access':'Included native features',
    'Tegh Preferences':'Appearance',
    'System Incident Audit':'System Errors & Logs',
    'Tegh AI Improvement Lab':'Improve Tegh Assist',
    'Open Source / AI Licences':'Software licences',
    'CRA Remittance':'Remittance Records'
  };
  function settingsDisplayName(name){return settingsDisplayNames[name]||titleCasePhrase(name)}

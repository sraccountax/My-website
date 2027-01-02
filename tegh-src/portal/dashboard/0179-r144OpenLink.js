  // R144: Tegh Intelligence. Everything below is worked out by Tegh from the company's own books (api/insights_r144.php);
  // no external AI service is called. Suggestions explain themselves and nothing posts without a person clicking.
  function r144OpenLink(link={}){if(link.page==='insights')return openInsights();if(link.action)return navigateRegisteredAction(link.action);if(Array.isArray(link.menu))return invokeMenuAction(link.menu[0],link.menu[1])}

  function historyRouteFromLocation(){const match=location.hash.match(/(?:^#|&)tegh=([^&]+)/);return match?decodeURIComponent(match[1]):''}

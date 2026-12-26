  // R136: exact PST rate (thousandths of a percent from the server) as possibly
  // fractional basis points, e.g. QST 9.975% -> 997.5. Previews only; the server
  // recalculates every amount.
  function orgPstBps(org){if(!org)return 0;const m=Number(org.pstRateMpct);return Number.isFinite(m)&&org.pstRateMpct!==undefined&&org.pstRateMpct!==null?Math.max(0,m/10):Math.max(0,Number(org.pstRateBps||0))}

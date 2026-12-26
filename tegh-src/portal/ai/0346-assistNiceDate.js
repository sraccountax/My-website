  // R124: plain-language presentation for Tegh Assist. Everything below only
  // changes wording and layout; the actions, checks and confirmations are the same.
  function assistNiceDate(value){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));if(!m)return String(value||'');return new Date(Date.UTC(+m[1],+m[2]-1,+m[3])).toLocaleDateString('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})}

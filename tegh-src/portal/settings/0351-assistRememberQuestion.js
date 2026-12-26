  function assistRememberQuestion(question){try{const text=String(question||'').trim();if(!text||text.length>120)return;const list=[text,...assistRecentQuestions().filter(item=>item.toLowerCase()!==text.toLowerCase())].slice(0,5);localStorage.setItem('tegh-assist-recent',JSON.stringify(list))}catch{}}


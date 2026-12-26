  function rememberNavCollapsed(label,collapsed){try{const set=navCollapsed();collapsed?set.add(label):set.delete(label);sessionStorage.setItem(navCollapsedKey,JSON.stringify([...set]))}catch{}}

  function dashboardCashFlow(transactions,anchorDate){
    const anchor=new Date(`${String(anchorDate||todayIso()).slice(0,10)}T12:00:00`),buckets=[];
    for(let offset=5;offset>=0;offset--){const start=new Date(anchor.getFullYear(),anchor.getMonth()-offset,1),key=`${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,'0')}`;buckets.push({key,label:start.toLocaleDateString('en-CA',{month:'short'}),incoming:0,outgoing:0})}
    const byKey=new Map(buckets.map(bucket=>[bucket.key,bucket]));
    (transactions||[]).filter(item=>item.status!=='excluded').forEach(item=>{const key=String(item.transactionDate||item.date||'').slice(0,7),bucket=byKey.get(key),amount=Number(item.amountCents||0);if(!bucket)return;if(amount>=0)bucket.incoming+=amount;else bucket.outgoing+=Math.abs(amount)});
    const max=Math.max(1,...buckets.flatMap(bucket=>[bucket.incoming,bucket.outgoing]));
    return buckets.map(bucket=>({...bucket,inHeight:Math.max(8,Math.round(bucket.incoming*100/max)),outHeight:Math.max(8,Math.round(bucket.outgoing*100/max))}));
  }

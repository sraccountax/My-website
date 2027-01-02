  function openBackup(){showPage('backup','Backup & restore','Keep a verified copy of your company records and supporting files.',async body=>{
    const account=await auth(),canOwner=companyAccess(account)?.role==='owner',selectedCompany=companyId();
    body.innerHTML=`<div class="srp-grid"><section class="srp-card half"><h2>Create backup</h2><p>Download company records, audit history and supporting files as a signed .tegh archive. Store this sensitive file securely.</p><p>The archive does not include passwords or your private configuration. Keep your protected configuration and encryption key in your separate server recovery backup.</p>${canOwner?'<button class="srp-btn" data-export>Download .tegh backup</button><p data-backup-status role="status" aria-live="polite"></p>':'<div class="srp-note">Only the Company Owner can export a company backup.</div>'}</section><section class="srp-card half"><h2>Restore a copy</h2><p>Restore creates a new company with a new identity. Your existing companies stay unchanged. Review users and automation settings before using the restored copy.</p>${canOwner?'<form class="srp-form" data-restore><label class="full">Tegh backup<input type="file" name="backup" accept=".tegh" required></label><p>Only signed backups from this installation can be restored.</p><div class="full"><button class="srp-btn">Verify and restore a copy</button></div><p data-restore-status role="status" aria-live="polite"></p></form>':'<div class="srp-note">Only the Company Owner can restore a backup from this workspace.</div>'}</section></div>`;
    const responseError=async(response,fallback)=>{const data=await response.json().catch(()=>null),detail=typeof data?.error==='string'?data.error:data?.error?.message||data?.message,reference=data?.requestId||data?.reference;return new Error(`${detail||fallback}${reference?' Reference: '+reference:''}`)};
    $('[data-export]',body)?.addEventListener('click',async event=>{
      const button=event.currentTarget,status=$('[data-backup-status]',body);button.disabled=true;status.textContent='Preparing and verifying your backup…';let objectUrl=null;
      try{
        const a=await auth();if(companyId()!==selectedCompany)throw Error('The company changed. Reopen Backup for the company you want.');
        const response=await nativeFetch(apiUrl('backup/export'),{method:'POST',headers:{'X-Company-Id':selectedCompany,'X-CSRF-Token':a.csrfToken||''},credentials:'same-origin'});
        const contentType=(response.headers.get('Content-Type')||'').split(';')[0].toLowerCase();
        if(!response.ok)throw await responseError(response,'The backup could not be created. Try again.');
        if(!['application/vnd.tegh.backup','application/zip','application/octet-stream'].includes(contentType))throw await responseError(response,'The server did not return a backup archive. Sign in again and retry.');
        const blob=await response.blob(),signature=new Uint8Array(await blob.slice(0,4).arrayBuffer());
        if(blob.size<4||signature[0]!==80||signature[1]!==75||signature[2]!==3||signature[3]!==4)throw Error('The downloaded file is not a valid backup archive. Nothing was saved.');
        const name=(response.headers.get('Content-Disposition')||'').match(/filename="([^"]+)"/)?.[1]||'tegh-backup.tegh';
        objectUrl=URL.createObjectURL(blob);const link=document.createElement('a');link.href=objectUrl;link.download=name;document.body.append(link);link.click();link.remove();
        status.textContent='Backup downloaded. Keep it in a secure location.';toast('Backup ready',`${name} was downloaded.`,'success');
      }catch(error){status.textContent=error.message;toast('Backup failed',error.message,'error')}
      finally{button.disabled=false;if(objectUrl)setTimeout(()=>URL.revokeObjectURL(objectUrl),2000)}
    });
    const restore=$('[data-restore]',body);if(restore)restore.onsubmit=async event=>{
      event.preventDefault();const form=event.currentTarget,button=$('button',form),status=$('[data-restore-status]',form);if(!form.reportValidity()||button.disabled)return;button.disabled=true;status.textContent='Verifying the archive and restoring a separate company…';
      try{const a=await auth(),response=await nativeFetch(apiUrl('backup/restore'),{method:'POST',headers:{'X-CSRF-Token':a.csrfToken||'','X-Company-Id':selectedCompany},body:new FormData(form),credentials:'same-origin'});if(!response.ok)throw await responseError(response,'Restore failed. No restored company was confirmed.');const data=await response.json();if(data.restored!==true||!data.companyId)throw Error('The server did not confirm a successful restore. Check the backup history before retrying.');status.textContent=`${data.companyName} was created. Your original company was not changed.`;toast('Backup restored',`${data.companyName} was created as a separate company.`,'success');authCache=null;setTimeout(()=>location.reload(),900)}catch(error){status.textContent=error.message;toast('Restore failed',error.message,'error');button.disabled=false}
    }
  })}


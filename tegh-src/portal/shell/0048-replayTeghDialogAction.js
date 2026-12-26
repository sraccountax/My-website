  function replayTeghDialogAction(action,promptValue){if(!action?.replay||Date.now()-action.at>30000)return;teghDialogReplay=true;teghReplayPromptValue=promptValue;try{action.replay()}finally{teghDialogReplay=false;teghReplayPromptValue=undefined}}
  // Route legacy synchronous confirmations through an accessible in-app dialog.
  // The original action is replayed once after approval, so no native browser
  // modal can block the browser automation/control channel.
  window.confirm=message=>{if(teghDialogReplay)return true;const action=teghDialogAction;void teghConfirm(message).then(approved=>{if(approved)replayTeghDialogAction(action)});return false};
  window.prompt=(message,value='')=>{if(teghDialogReplay&&teghReplayPromptValue!==undefined){const supplied=teghReplayPromptValue;teghReplayPromptValue=undefined;return supplied}const action=teghDialogAction;void teghPrompt(message,value).then(supplied=>{if(supplied!==null)replayTeghDialogAction(action,supplied)});return null};
  window.alert=message=>{toast('Tegh notice',String(message||''),'error')};
  window.TeghConfirm=teghConfirm;window.TeghPrompt=teghPrompt;

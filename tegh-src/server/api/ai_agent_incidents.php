<?php
declare(strict_types=1);

// Stage B: Problem reports (incidents) raised from the assistant. Moved unchanged from ai_agent.php, which loads this file.

/**
 * Plain-language descriptions of an incident report.
 *
 * The person filing a report is usually not a developer. Previously they were
 * told only that report "incident_9f2c..." had been saved, which gave them no
 * way to check that what Tegh recorded matched what they meant. These
 * helpers turn the stored codes back into ordinary sentences so the interface
 * can show the reporter exactly what was filed and what happens next.
 */
function agent_incident_category_label(string $category): string
{
    return match ($category) {
        'bug' => 'Something is broken',
        'usability' => 'Something is confusing or hard to use',
        'data' => 'A figure or record looks wrong',
        'reporting' => 'A report shows the wrong information',
        'security' => 'A privacy or security worry',
        default => 'Something else',
    };
}

function agent_incident_severity_label(string $severity): string
{
    return match ($severity) {
        'critical' => 'I cannot use Tegh at all',
        'high' => 'I cannot finish an important task',
        'medium' => 'It is getting in my way',
        default => 'Minor - I can work around it',
    };
}

function agent_incident_status_label(string $status): string
{
    return match ($status) {
        'investigating' => 'Being looked into',
        'resolved' => 'Fixed',
        'dismissed' => 'Closed with no change needed',
        default => 'Received, not yet reviewed',
    };
}

/** @return array<string,mixed> A receipt the reporter can read back and keep. */
function agent_incident_receipt(string $incidentId, array $incident, bool $emailSent, ?array $screenshot): array
{
    $what = [];
    $what[] = ['label' => 'What you told us', 'value' => (string)$incident['title']];
    $what[] = ['label' => 'The kind of problem', 'value' => agent_incident_category_label((string)$incident['category'])];
    $what[] = ['label' => 'How much it is affecting you', 'value' => agent_incident_severity_label((string)$incident['severity'])];
    if (trim((string)$incident['description']) !== '') $what[] = ['label' => 'What you were doing', 'value' => (string)$incident['description']];
    if (trim((string)$incident['steps']) !== '') $what[] = ['label' => 'How to make it happen again', 'value' => (string)$incident['steps']];
    if (trim((string)$incident['expected']) !== '') $what[] = ['label' => 'What you expected', 'value' => (string)$incident['expected']];
    if (trim((string)$incident['actual']) !== '') $what[] = ['label' => 'What happened instead', 'value' => (string)$incident['actual']];
    $what[] = ['label' => 'Picture of your screen', 'value' => $screenshot ? 'Included, because you chose to attach one' : 'Not included'];
    $pageContext = is_array($incident['context']['page'] ?? null) ? $incident['context']['page'] : [];
    $pageTitle = trim((string)($pageContext['pageTitle'] ?? ''));
    $module = trim((string)($pageContext['module'] ?? ''));
    $screenSummary = trim(($module !== '' ? $module . ' · ' : '') . $pageTitle);
    if ($screenSummary === '') $screenSummary = trim((string)($pageContext['path'] ?? ''));
    if ($screenSummary !== '') $what[] = ['label' => 'The screen you were on', 'value' => $screenSummary];
    $notices = is_array($pageContext['notices'] ?? null) ? $pageContext['notices'] : [];
    if ($notices !== []) $what[] = ['label' => 'Message visible on the screen', 'value' => mb_substr(trim((string)$notices[0]), 0, 220)];

    return [
        'reference' => $incidentId,
        'headline' => 'Your report has been sent.',
        'reported' => $what,
        'whatHappensNext' => $emailSent
            ? 'The Tegh team has been emailed a copy. You can follow this report in Support at any time using the reference above.'
            : 'Your report is saved and visible in Support. Email could not be sent right now, so please pass the reference above to whoever supports your Tegh account.',
        'privacyNote' => $screenshot
            ? 'The picture you attached is stored privately with this report and is not shown anywhere else in Tegh.'
            : 'No picture of your screen was attached to this report.',
    ];
}

function agent_incident_screenshot(string $dataUrl): ?array
{
    $dataUrl=trim($dataUrl);if($dataUrl==='')return null;
    if(strlen($dataUrl)>2200000)fail('The screenshot is too large. Capture a smaller screen or remove it.',413,'incident_screenshot_too_large');
    if(!preg_match('#^data:(image/(?:png|jpeg));base64,([A-Za-z0-9+/=\r\n]+)$#',$dataUrl,$match)) {
        fail('The screenshot must be a PNG or JPEG image.',422,'incident_screenshot_invalid');
    }
    $bytes=base64_decode($match[2],true);
    if(!is_string($bytes)||$bytes==='')fail('The screenshot could not be read.',422,'incident_screenshot_invalid');
    if(strlen($bytes)>1572864)fail('The screenshot exceeds the 1.5 MB incident limit.',413,'incident_screenshot_too_large');
    $image=@getimagesizefromstring($bytes);
    $actual=is_array($image)?strtolower((string)($image['mime']??'')):'';
    if(!in_array($actual,['image/png','image/jpeg'],true)||$actual!==strtolower($match[1])) {
        fail('The screenshot contents do not match the selected image type.',422,'incident_screenshot_invalid');
    }
    return ['data'=>$bytes,'mime'=>$actual,'bytes'=>strlen($bytes),'sha256'=>hash('sha256',$bytes),'extension'=>$actual==='image/png'?'png':'jpg'];
}

function agent_incident_store_screenshot(string $companyId,string $incidentId,array $screenshot): string
{
    $directory=private_storage_root().'/'.$companyId.'/incidents/'.$incidentId;
    if(!is_dir($directory)&&!@mkdir($directory,0700,true)&&!is_dir($directory))throw new RuntimeException('Private incident storage could not be created.');
    $path=$directory.'/screenshot.'.$screenshot['extension'];
    if(file_put_contents($path,$screenshot['data'],LOCK_EX)!==strlen($screenshot['data']))throw new RuntimeException('The incident screenshot could not be stored safely.');
    @chmod($path,0600);
    return $path;
}

function agent_incident_email(array $user,array $company,string $incidentId,array $incident,?array $screenshot): array
{
    $ownerId=portal_owner_id();
    if($ownerId===null)return ['sent'=>false,'status'=>'unavailable','message'=>'No active platform-owner recipient is configured.'];
    $stmt=db()->prepare('SELECT email FROM users WHERE id=? AND active=1 LIMIT 1');$stmt->execute([$ownerId]);
    $recipient=(string)($stmt->fetchColumn()?:'');
    if($recipient==='')return ['sent'=>false,'status'=>'unavailable','message'=>'No active platform-owner recipient is configured.'];
    $page=(string)($incident['context']['page']['path']??'Not provided');
    $lines=[
        'A user reported a Tegh incident.','',
        'Incident: '.$incidentId,
        'Company: '.(string)$company['name'],
        'Reporter: '.(string)$user['displayName'].' <'.(string)$user['email'].'>',
        'Category: '.ucfirst((string)$incident['category']),
        'Severity: '.strtoupper((string)$incident['severity']),
        'Page: '.$page,
        'Screenshot: '.($screenshot?'Attached with the user’s permission':'Not attached'),'',
        'Title: '.(string)$incident['title'],'',
        'Description:',(string)$incident['description'],'',
        'Steps to reproduce:',(string)$incident['steps'],'',
        'Expected behavior:',(string)$incident['expected'],'',
        'Actual behavior:',(string)$incident['actual'],'',
        'Request ID: '.request_id(),
    ];
    $text=implode("\n",$lines);
    $e=static fn(string $value):string=>htmlspecialchars($value,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');
    $html='<h2>Tegh incident report</h2><p><strong>'.$e((string)$incident['title']).'</strong></p><table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse"><tr><th align="left">Incident</th><td>'.$e($incidentId).'</td></tr><tr><th align="left">Company</th><td>'.$e((string)$company['name']).'</td></tr><tr><th align="left">Reporter</th><td>'.$e((string)$user['displayName'].' <'.(string)$user['email'].'>').'</td></tr><tr><th align="left">Category</th><td>'.$e(ucfirst((string)$incident['category'])).'</td></tr><tr><th align="left">Severity</th><td>'.$e(strtoupper((string)$incident['severity'])).'</td></tr><tr><th align="left">Page</th><td>'.$e($page).'</td></tr><tr><th align="left">Screenshot</th><td>'.($screenshot?'Attached with the user’s permission':'Not attached').'</td></tr></table><h3>Description</h3><p>'.nl2br($e((string)$incident['description'])).'</p><h3>Steps to reproduce</h3><p>'.nl2br($e((string)$incident['steps'])).'</p><h3>Expected behavior</h3><p>'.nl2br($e((string)$incident['expected'])).'</p><h3>Actual behavior</h3><p>'.nl2br($e((string)$incident['actual'])).'</p><p><small>Request ID: '.$e(request_id()).'</small></p>';
    $attachments=$screenshot?[['filename'=>'tegh-incident-'.$incidentId.'.'.$screenshot['extension'],'mime'=>$screenshot['mime'],'data'=>$screenshot['data']]]:[];
    return sr_mail_send((string)$company['id'],(string)$user['id'],$recipient,'incident_report','[Tegh incident: '.strtoupper((string)$incident['severity']).'] '.(string)$incident['title'],$text,$html,$attachments);
}

function agent_incident_create(array $user, array $company): never
{
    require_method('POST'); require_csrf();
    $input = request_json();
    $title = clean_text($input['title'] ?? 'Tegh incident', 'Incident title', 200);
    $severity = (string)($input['severity'] ?? 'medium');
    if (!in_array($severity, ['low','medium','high','critical'], true)) fail('Choose a valid incident severity.');
    $category=(string)($input['category']??'bug');
    if(!in_array($category,['bug','usability','data','reporting','security','other'],true))fail('Choose a valid incident category.');
    $description = agent_optional_multiline($input['description'] ?? '', 5000);
    $steps = agent_optional_multiline($input['stepsToReproduce'] ?? '', 5000);
    $expected = agent_optional_multiline($input['expectedBehavior'] ?? '', 3000);
    $actual = agent_optional_multiline($input['actualBehavior'] ?? '', 3000);
    $screenshot=agent_incident_screenshot((string)($input['screenshotDataUrl']??''));
    $context = agent_sanitize(is_array($input['context'] ?? null) ? $input['context'] : []);
    if(!is_array($context))$context=[];
    unset($context['screenshot'],$context['screenshotDataUrl'],$context['image'],$context['attachment']);
    $context['category']=$category;
    $context['screenshot']=$screenshot?['attached'=>true,'mime'=>$screenshot['mime'],'bytes'=>$screenshot['bytes'],'sha256'=>$screenshot['sha256']]:['attached'=>false];
    $contextJson = json_encode($context, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
    if (strlen($contextJson) > 100000) fail('The incident details are too large. Remove excessive logs and try again.');
    $incidentId = new_id('incident');
    $errorCount = min(9999, max(0, (int)($input['errorCount'] ?? 0)));
    $storedPath=null;
    db()->beginTransaction();
    try{
        db()->prepare('INSERT INTO ai_agent_incidents (id,company_id,user_id,title,severity,status,description,steps_to_reproduce,expected_behavior,actual_behavior,context_json,error_count) VALUES (?,?,?,?,?,\'open\',?,?,?,?,?,?)')
            ->execute([$incidentId,$company['id'],$user['id'],$title,$severity,$description,$steps,$expected,$actual,$contextJson,$errorCount]);
        if($screenshot)$storedPath=agent_incident_store_screenshot((string)$company['id'],$incidentId,$screenshot);
        audit_event($user,(string)$company['id'],'ai_agent.incident_created','ai_agent_incident',$incidentId,['severity'=>$severity,'category'=>$category,'errorCount'=>$errorCount,'screenshotAttached'=>$screenshot!==null]);
        db()->commit();
    }catch(Throwable $error){
        if(db()->inTransaction())db()->rollBack();
        if($storedPath!==null&&is_file($storedPath))@unlink($storedPath);
        throw $error;
    }
    $delivery=['sent'=>false,'status'=>'failed','message'=>'The report was saved but email delivery was not attempted.'];
    try{$delivery=agent_incident_email($user,$company,$incidentId,['title'=>$title,'severity'=>$severity,'category'=>$category,'description'=>$description,'steps'=>$steps,'expected'=>$expected,'actual'=>$actual,'context'=>$context],$screenshot);}
    catch(Throwable $error){$delivery=['sent'=>false,'status'=>'failed','message'=>'The report was saved, but the email could not be sent.'];record_system_incident('An incident report was saved, but its notification email was not sent.',502,'incident_email_failed',$error,['source'=>'background_error','route'=>'agent/incidents','incidentId'=>$incidentId,'companyId'=>$company['id']]);error_log('Tegh incident email request='.request_id().' incident='.$incidentId.' '.$error::class.': '.$error->getMessage());}
    audit_event($user,(string)$company['id'],'ai_agent.incident_delivery','ai_agent_incident',$incidentId,['emailSent'=>!empty($delivery['sent']),'deliveryStatus'=>$delivery['status']??'failed']);
    $emailSent=!empty($delivery['sent']);
    $receipt=agent_incident_receipt($incidentId,['title'=>$title,'severity'=>$severity,'category'=>$category,'description'=>$description,'steps'=>$steps,'expected'=>$expected,'actual'=>$actual,'context'=>$context],$emailSent,$screenshot);
    json_response(['incident'=>['id'=>$incidentId,'title'=>$title,'severity'=>$severity,'severityLabel'=>agent_incident_severity_label($severity),'category'=>$category,'categoryLabel'=>agent_incident_category_label($category),'status'=>'open','statusLabel'=>agent_incident_status_label('open'),'createdAt'=>gmdate('c')],'receipt'=>$receipt,'delivery'=>['emailSent'=>$emailSent,'status'=>$delivery['status']??'failed','message'=>$delivery['message']??'']],201);
}

function agent_incidents(array $user, array $company): never
{
    require_method('GET');
    $canReview=in_array((string)$company['role'],['owner','admin','editor','support'],true);
    $id = trim((string)($_GET['incidentId'] ?? ''));
    if ($id !== '') {
        $sql='SELECT i.*,u.email AS reporter_email,u.display_name AS reporter_name,ru.display_name AS resolved_by_name FROM ai_agent_incidents i JOIN users u ON u.id=i.user_id LEFT JOIN users ru ON ru.id=i.resolved_by WHERE i.id=? AND i.company_id=?';
        $params=[$id,$company['id']];if(!$canReview){$sql.=' AND i.user_id=?';$params[]=$user['id'];}
        $stmt=db()->prepare($sql);$stmt->execute($params); $row=$stmt->fetch(); if(!$row)fail('Incident not found.',404,'incident_not_found');
        $context=[]; try{$context=json_decode((string)$row['context_json'],true,64,JSON_THROW_ON_ERROR);}catch(Throwable){}
        json_response(['incident'=>[
            'id'=>(string)$row['id'],'companyId'=>(string)$row['company_id'],'title'=>(string)$row['title'],'severity'=>(string)$row['severity'],'status'=>(string)$row['status'],
            'severityLabel'=>agent_incident_severity_label((string)$row['severity']),'statusLabel'=>agent_incident_status_label((string)$row['status']),
            'categoryLabel'=>agent_incident_category_label((string)(is_array($context)?($context['category']??'other'):'other')),
            'description'=>(string)$row['description'],'stepsToReproduce'=>(string)$row['steps_to_reproduce'],'expectedBehavior'=>(string)$row['expected_behavior'],
            'actualBehavior'=>(string)$row['actual_behavior'],'context'=>$context,'errorCount'=>(int)$row['error_count'],'reporterName'=>(string)$row['reporter_name'],
            'reporterEmail'=>(string)$row['reporter_email'],'resolutionNote'=>(string)($row['resolution_note']??''),
            'resolvedAt'=>$row['resolved_at']!==null?(string)$row['resolved_at']:null,'resolvedByName'=>$row['resolved_by_name']!==null?(string)$row['resolved_by_name']:null,
            'createdAt'=>(string)$row['created_at'],'updatedAt'=>(string)$row['updated_at'],
        ]]);
    }
    $sql='SELECT id,title,severity,status,error_count,created_at,updated_at FROM ai_agent_incidents WHERE company_id=?';$params=[$company['id']];
    if(!$canReview){$sql.=' AND user_id=?';$params[]=$user['id'];}$sql.=' ORDER BY created_at DESC LIMIT 100';
    $stmt=db()->prepare($sql);$stmt->execute($params);
    json_response(['incidents'=>array_map(static fn(array $r):array=>[
        'id'=>(string)$r['id'],'title'=>(string)$r['title'],'severity'=>(string)$r['severity'],'status'=>(string)$r['status'],'errorCount'=>(int)$r['error_count'],
        'severityLabel'=>agent_incident_severity_label((string)$r['severity']),'statusLabel'=>agent_incident_status_label((string)$r['status']),
        'createdAt'=>(string)$r['created_at'],'updatedAt'=>(string)$r['updated_at'],
    ],$stmt->fetchAll())]);
}

function agent_incident_update(array $user, array $company): never
{
    require_method('PUT'); require_csrf(); require_company_role($company,'owner','bookkeeper');
    $input=request_json();$id=clean_text($input['incidentId']??'','Incident',64);$status=(string)($input['status']??'');
    if(!in_array($status,['open','investigating','resolved','dismissed'],true))fail('Choose a valid incident status.');
    $resolutionNote=agent_optional_multiline($input['resolutionNote']??'',3000);
    $completed=in_array($status,['resolved','dismissed'],true);
    $stmt=db()->prepare('UPDATE ai_agent_incidents SET status=?,resolution_note=?,resolved_at=?,resolved_by=? WHERE id=? AND company_id=?');
    $stmt->execute([$status,$resolutionNote,$completed?gmdate('Y-m-d H:i:s'):null,$completed?(string)$user['id']:null,$id,$company['id']]);
    if($stmt->rowCount()!==1){$check=db()->prepare('SELECT COUNT(*) FROM ai_agent_incidents WHERE id=? AND company_id=?');$check->execute([$id,$company['id']]);if((int)$check->fetchColumn()!==1)fail('Incident not found.',404,'incident_not_found');}
    audit_event($user,(string)$company['id'],'ai_agent.incident_status_changed','ai_agent_incident',$id,['status'=>$status,'hasResolutionNote'=>$resolutionNote!=='']);
    json_response(['ok'=>true,'status'=>$status,'resolutionNote'=>$resolutionNote,'resolvedAt'=>$completed?gmdate('c'):null]);
}

<?php
declare(strict_types=1);

// Stage B: Assistant knowledge manifest, reporting framework and policy retrieval. Moved unchanged from ai_agent.php, which loads this file.

/**
 * Load the versioned, licence-safe Tegh accounting source manifest. Only
 * public metadata and Tegh-authored summaries are bundled with the product.
 * Licensed ASPE/IFRS full text can be connected server-side later without
 * changing the accounting application or exposing credentials to browsers.
 */
function agent_knowledge_manifest(): array
{
    static $manifest = null;
    if (is_array($manifest)) return $manifest;

    // A server-side override lets an authorized administrator refresh the
    // approved source manifest independently of an application deployment.
    // The browser never receives filesystem paths or licensed credentials.
    $configured = function_exists('config') ? trim((string)(config('knowledge.manifest_path') ?? '')) : '';
    $candidates = array_values(array_unique(array_filter([
        $configured,
        dirname(__DIR__) . '/storage/knowledge/approved-sources-v1.json',
        dirname(__DIR__) . '/knowledge/approved-sources-v1.json',
    ], static fn($value): bool => is_string($value) && trim($value) !== '')));

    $path = null;
    foreach ($candidates as $candidate) {
        if (is_file($candidate) && is_readable($candidate)) { $path = $candidate; break; }
    }
    if ($path === null) return $manifest = ['manifestVersion'=>'none','sources'=>[],'sourcePath'=>'none'];
    try {
        $decoded = json_decode((string)file_get_contents($path), true, 64, JSON_THROW_ON_ERROR);
        if (!is_array($decoded)) return $manifest = ['manifestVersion'=>'invalid','sources'=>[],'sourcePath'=>'invalid'];
        // Keep the path server-private; expose only whether bundled or override
        // content is active for audit/status purposes.
        $decoded['sourcePath'] = str_contains($path, '/storage/knowledge/') || ($configured !== '' && $path === $configured)
            ? 'server_override' : 'bundled';
        return $manifest = $decoded;
    } catch (Throwable) {
        return $manifest = ['manifestVersion'=>'invalid','sources'=>[],'sourcePath'=>'invalid'];
    }
}

function agent_reporting_framework(array $company): string
{
    $framework = mb_strtolower(trim((string)($company['reporting_framework'] ?? 'not_set')));
    return in_array($framework, ['not_set','aspe','ifrs','other'], true) ? $framework : 'not_set';
}

function agent_policy_question(string $question): bool
{
    return preg_match('/\b(ifrs|aspe|standard|accounting policy|recognition|measurement|capitali[sz]|expense or asset|revenue recogn|lease|impair|inventory|deferred tax|income tax|professional judg|materiality|useful life|depreciat|amorti[sz]|accru|prepaid|provision|contingen|foreign curr|exchange rate)\b/i', $question) === 1;
}

/** Retrieve only source records relevant to the current question/framework. */
function agent_retrieve_knowledge(string $question, string $framework = 'not_set', int $limit = 4): array
{
    $started = microtime(true);
    $manifest = agent_knowledge_manifest();
    $q = mb_strtolower($question);
    $topicWords = [];
    $rules = [
        'gst_hst'=>'/gst|hst|input tax|itc|sales tax/i', 'payroll'=>'/payroll|cpp|\bei\b|remittance/i',
        'records'=>'/\brecords\b|record.?keeping|books and records|receipt|source document|audit trail|supporting document/i', 'bookkeeping'=>'/bookkeep|accounting records/i',
        'aspe'=>'/aspe|private enterprise/i', 'ifrs'=>'/ifrs|international financial reporting/i',
        'revenue'=>'/revenue|customer contract|contract with (?:a )?customer|performance obligation/i',
        'inventory'=>'/inventor|cost of sales|net reali[sz]able value|nrv/i',
        'ppe'=>'/property plant|fixed asset|capital asset|equipment|capitali[sz]|depreciat/i',
        'leases'=>'/lease|right.?of.?use|rou asset/i',
        'impairment'=>'/impair|recoverable amount/i',
        'provisions'=>'/provision|contingen|uncertain obligation/i',
        'accruals'=>'/accru/i',
        'foreign_currency'=>'/foreign.?curr|exchange rate|\bfx\b|usd|eur|gbp/i',
        'income_tax'=>'/income tax|deferred tax|temporary difference/i',
        'agriculture'=>'/agricultur|biological asset|farm|crop|livestock/i',
        'licensing'=>'/licen[cs]|copyright|commercial integration|embed.*standard|standards.*product/i',
        'professional_judgment'=>'/judg|estimate|recognition|measurement|policy|capitali[sz]|lease|impair/i',
        'reporting_framework'=>'/framework|standard|ifrs|aspe/i',
    ];
    foreach ($rules as $topic=>$rx) if (preg_match($rx, $question)) $topicWords[]=$topic;
    $policyQuestion=agent_policy_question($question);
    // Framework material is retrieved only for standards/policy questions. A
    // navigation or workflow question must not pay the latency/context cost of
    // ASPE/IFRS retrieval merely because the company has a framework selected.
    if ($policyQuestion && $framework === 'aspe') $topicWords[]='aspe';
    if ($policyQuestion && $framework === 'ifrs') $topicWords[]='ifrs';
    $ranked=[];
    foreach (($manifest['sources'] ?? []) as $source) {
        if (!is_array($source)) continue;
        $score=0; $topics=array_map('strtolower', array_map('strval', (array)($source['topics'] ?? [])));
        foreach (array_unique($topicWords) as $topic) if (in_array($topic,$topics,true)) {
            $score += in_array($topic,['ifrs','aspe','reporting_framework'],true) ? 2 : 8;
        }
        $sf=mb_strtolower((string)($source['framework'] ?? ''));
        $authority=mb_strtolower((string)($source['authority'] ?? ''));
        if (str_contains($authority,'licensing') && preg_match('/licen[cs]|copyright|commercial integration|embed.*standard|standards.*product/i',$question)!==1) continue;
        $taxOrRecords = preg_match('/gst|hst|payroll|\brecords\b|record.?keeping|receipt|itc|remittance/i',$question) === 1;
        // Once the company's framework is known, do not mix the other
        // framework's standard-setter material into a policy conclusion.
        if ($policyQuestion && in_array($framework,['aspe','ifrs'],true) && in_array($sf,['aspe','ifrs'],true) && $sf!==$framework) continue;
        if ($score>0 && !$taxOrRecords && $policyQuestion && $framework !== 'not_set' && $sf === $framework) $score+=5;
        if (str_contains($q,'cra') && str_contains(mb_strtolower((string)($source['name']??'')),'canada revenue')) $score+=5;
        if ($score===0) continue;
        $ranked[]=['score'=>$score,'source'=>[
            'id'=>(string)($source['id']??''),'name'=>(string)($source['name']??''),'authority'=>(string)($source['authority']??''),
            'framework'=>(string)($source['framework']??''),'jurisdiction'=>(string)($source['jurisdiction']??''),
            'url'=>(string)($source['url']??''),'publishedOrUpdated'=>(string)($source['publishedOrUpdated']??''),
            'retrievedAt'=>(string)($source['retrievedAt']??''),'licenceClass'=>(string)($source['licenceClass']??''),
            'summary'=>(string)($source['summary']??''),'requiresLicensedFullText'=>!empty($source['requiresLicensedFullText']),
        ]];
    }
    usort($ranked, static fn(array $a,array $b):int=>$b['score']<=>$a['score']);
    return ['sources'=>array_map(static fn(array $x):array=>$x['source'],array_slice($ranked,0,max(0,$limit))),
        'manifestVersion'=>(string)($manifest['manifestVersion']??'none'),'retrievalMs'=>(int)round((microtime(true)-$started)*1000)];
}

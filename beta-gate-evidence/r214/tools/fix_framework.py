import sys
d = sys.argv[1]

def sub(f, a, b, n=1):
    p = d + '/' + f
    s = open(p).read()
    assert s.count(a) == n, (f, a[:70], s.count(a))
    open(p, 'w').write(s.replace(a, b))

sub('api/companies.php', "    if (!in_array($reportingFramework, ['not_set','aspe','ifrs','other'], true)) fail('Financial reporting framework is invalid.');\n",
    "    if (!in_array($reportingFramework, ['not_set','aspe','ifrs','us_gaap','other'], true)) fail('Financial reporting framework is invalid.');\n"
    "    if ($reportingFramework === 'us_gaap' && function_exists('tegh_r214_framework_enum')) tegh_r214_framework_enum(); // R214\n", 2)
sub('assets/tegh-portal-v5990.js', """<option value="ifrs" ${c.reportingFramework==='ifrs'?'selected':''}>IFRS</option>""",
    """<option value="ifrs" ${c.reportingFramework==='ifrs'?'selected':''}>IFRS</option><option value="us_gaap" ${c.reportingFramework==='us_gaap'?'selected':''}>US GAAP</option>""")
sub('assets/tegh-portal-v5990.js', """<option value="ifrs">IFRS</option><option value="other">Other</option></select><small>Used by Ask Tegh""",
    """<option value="ifrs">IFRS</option><option value="us_gaap">US GAAP</option><option value="other">Other</option></select><small>Used by Ask Tegh""")
print('ok')

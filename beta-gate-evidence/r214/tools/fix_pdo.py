import sys
d = sys.argv[1]
p = d + '/api/bootstrap.php'
s = open(p).read()
a = "function db(): PDO\n{\n    static $pdo;\n    if ($pdo instanceof PDO) {\n        return $pdo;\n    }\n    $pdo = new PDO("
assert s.count(a) == 1
s = s.replace(a, """/* R214: a connection that can run checks just before a transaction commits. Inventory uses it to cost
   the stock on an invoice or bill inside the same transaction that posts the document: if the stock is
   short, the whole document is refused and nothing is saved. A hook that throws leaves the transaction
   open for the caller's rollback. Hooks are dropped on begin and on rollback. */
final class TeghPDO extends PDO
{
    /** @var array<string,callable> */
    private array $beforeCommit = [];
    public function beforeCommit(string $key, callable $hook): void
    {
        if (!$this->inTransaction()) { $hook(); return; }
        if (!isset($this->beforeCommit[$key])) $this->beforeCommit[$key] = $hook;
    }
    public function beginTransaction(): bool
    {
        $this->beforeCommit = [];
        return parent::beginTransaction();
    }
    public function commit(): bool
    {
        while ($this->beforeCommit !== []) {
            $key = array_key_first($this->beforeCommit);
            $hook = $this->beforeCommit[$key];
            unset($this->beforeCommit[$key]);
            $hook();
        }
        return parent::commit();
    }
    public function rollBack(): bool
    {
        $this->beforeCommit = [];
        return parent::rollBack();
    }
}

function db(): PDO
{
    static $pdo;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $pdo = new TeghPDO(""")
open(p, 'w').write(s)
print('ok')

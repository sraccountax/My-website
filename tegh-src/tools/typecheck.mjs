// Q4 (P3.0): type-check selected portal chunks with the TypeScript compiler in checkJs mode. Nothing here changes the
// product: the chunks are copied, in build order, into one function body in a temporary folder with types/globals.d.ts
// (the shared helpers these chunks use from other chunks), then checked with `tsc --noEmit`.
// usage: node tegh-src/tools/typecheck.mjs        (TSC=/path/to/tsc to use a local compiler; default npx typescript@5.6.3)
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { files } = JSON.parse(fs.readFileSync(path.join(root, 'types/typed-files.json'), 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tegh-tsc-'));
let body = '// @ts-check\n(function () {\n';
for (const f of files) body += `// ---- ${f}\n` + fs.readFileSync(path.join(root, 'portal', f), 'utf8') + '\n';
fs.writeFileSync(path.join(dir, 'typed.js'), body + '})();\n');
fs.copyFileSync(path.join(root, 'types/globals.d.ts'), path.join(dir, 'globals.d.ts'));
fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { allowJs: true, checkJs: true, noEmit: true,
  target: 'es2022', lib: ['es2022', 'dom', 'dom.iterable'], strict: true, skipLibCheck: true },
  files: ['globals.d.ts', 'typed.js'] }));
const [cmd, args] = process.env.TSC ? [process.env.TSC, []] : ['npx', ['-y', '-p', 'typescript@5.6.3', 'tsc']];
try { execFileSync(cmd, [...args, '-p', dir], { stdio: 'pipe' }); console.log(`typecheck: ${files.length} files, 0 errors`); }
catch (e) { const out = String(e.stdout || '') + String(e.stderr || ''); console.log(out.replaceAll(dir + path.sep, '').replaceAll(dir, ''));
  const count = (out.match(/error TS/g) || []).length; console.log(count ? `typecheck: ${count} errors` : 'typecheck: the compiler could not run'); process.exitCode = 1; }
finally { fs.rmSync(dir, { recursive: true, force: true }); }

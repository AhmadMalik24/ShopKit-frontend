import { readFileSync } from 'node:fs';
import ts from 'typescript';

const cache = new Map();
/** Load local TypeScript modules with their real dependencies for Node tests. */
export function typescriptModuleUrl(file) {
  const url = file instanceof URL ? file : new URL(file, import.meta.url);
  if (cache.has(url.href)) return cache.get(url.href);
  let code = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  code = code.replace(/from (["'])([^"']+)\1/g, (match, _, specifier) => {
    const resolved = specifier.startsWith('.')
      ? typescriptModuleUrl(new URL(`${specifier}.ts`, url))
      : import.meta.resolve(specifier);
    return `from ${JSON.stringify(resolved)}`;
  });
  const result = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  cache.set(url.href, result);
  return result;
}

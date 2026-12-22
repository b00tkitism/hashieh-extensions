import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const fork = resolve(process.argv[2]);
const binary = resolve(process.argv[3]);
const require = createRequire(join(fork, 'package.json'));
const typescript = require('typescript');
const native = require(binary);
const declaration = join(fork, 'packages/backend/native/index.d.ts');
const source = typescript.createSourceFile(
  declaration,
  readFileSync(declaration, 'utf8'),
  typescript.ScriptTarget.Latest,
  true
);
const checked = {};
for (const name of ['BackendRuntime', 'StorageRuntime']) {
  const definition = source.statements.find(statement =>
    typescript.isClassDeclaration(statement) && statement.name?.text === name
  );
  assert(definition, `Missing runtime declaration: ${name}`);
  assert.equal(typeof native[name], 'function', `Missing native class: ${name}`);
  const methods = definition.members.filter(typescript.isMethodDeclaration);
  assert(methods.length > 10);
  for (const method of methods) {
    assert(typescript.isIdentifier(method.name));
    const target = method.modifiers?.some(modifier =>
      modifier.kind === typescript.SyntaxKind.StaticKeyword
    ) ? native[name] : native[name].prototype;
    assert.equal(
      typeof target[method.name.text],
      'function',
      `Missing native method: ${name}.${method.name.text}`
    );
  }
  checked[name] = methods.length;
}
console.log(JSON.stringify({
  binary,
  sha256: createHash('sha256').update(readFileSync(binary)).digest('hex'),
  checkedRuntimeMethods: checked,
  runtimeMethodsInvoked: false,
  backendQualified: false,
}));

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const require = createRequire(join(root, 'package.json'));
const { rspack } = require('@rspack/core');
const { Package } = await import(pathToFileURL(join(root, 'tools/utils/src/workspace.ts')));
const { createNodeTargetConfig } = await import(pathToFileURL(join(root, 'tools/cli/src/rspack/index.ts')));
process.env.NODE_ENV = 'production';
const project = new Package('@affine/server');
assert.equal(project.path.value, join(root, 'packages/backend/server'));
const config = createNodeTargetConfig(project, project.srcPath.join('index.ts').value, {
  forceExternal: ['@affine/server-native'],
});
config.output.path = project.path.join('dist-ai').value;
const compiler = rspack(config);
assert(compiler);
try {
  const stats = await new Promise((resolve, reject) => {
    compiler.run((error, stats) => error ? reject(error) : resolve(stats));
  });
  assert(stats);
  console.log(stats.toString('minimal'));
  assert(!stats.hasErrors(), stats.toString('errors-only'));
  console.log('Integration-only backend bundle:', config.output.path);
  console.log('Requires the separately verified candidate @affine/server-native package at runtime.');
  console.log('Does not qualify the standard multi-architecture release build.');
} finally {
  await new Promise((resolve, reject) => compiler.close(error => error ? reject(error) : resolve()));
}

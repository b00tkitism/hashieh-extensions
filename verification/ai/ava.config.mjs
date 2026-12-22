import configuration from '/dev/shm/ba-ai/affine/packages/backend/server/ava.config.js';

export default {
  ...configuration,
  files: ['/dev/shm/ba-ai/affine/packages/backend/server/src/__tests__/copilot/runtime-boundaries.spec.ts'],
  require: ['/dev/shm/ba-ai/affine/packages/backend/server/src/prelude.ts'],
  nodeArguments: ['--import=/dev/shm/ba-ai/affine/tools/cli/register.js'],
};

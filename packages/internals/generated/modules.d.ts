// AFFiNE 0.27.5
export interface SharedModules {
  '@blocksuite/affine/ext-loader': typeof import('@blocksuite/affine/ext-loader');
  '@blocksuite/affine/std': typeof import('@blocksuite/affine/std');
  '@blocksuite/affine/std/inline': typeof import('@blocksuite/affine/std/inline');
  '@blocksuite/affine/store': typeof import('@blocksuite/affine/store');
  '@preact/signals-core': typeof import('@preact/signals-core');
  '@toeverything/infra': typeof import('@toeverything/infra');
  'lit': typeof import('lit');
  'lit/static-html.js': typeof import('lit/static-html.js');
  'react': typeof import('react');
  'react/jsx-runtime': typeof import('react/jsx-runtime');
  'react-dom/client': typeof import('react-dom/client');
  'yjs': typeof import('yjs');
  'zod': typeof import('zod');
}

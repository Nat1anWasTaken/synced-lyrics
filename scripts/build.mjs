import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const watch = process.argv.includes('--watch');
if (!watch) rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

const common = { bundle: true, target: 'es2022', sourcemap: true, logLevel: 'info' };
const builds = [
  {
    entryPoints: {
      index: 'src/index.ts',
      element: 'src/element.ts',
      'icon-button': 'src/icon-button.ts',
      progress: 'src/progress.ts',
      cover: 'src/cover.ts',
      react: 'src/bindings/react.tsx',
      svelte: 'src/bindings/svelte.ts',
    },
    outdir: 'dist',
    format: 'esm',
    splitting: true,
    external: ['react'],
    chunkNames: 'chunks/[name]-[hash]',
    // Browser-only code (custom elements, DOM). Marks the modules as client components in React Server Components.
    banner: { js: '"use client";' },
  },
  // Single-file build for <script> tags and CDNs (unpkg, jsDelivr): window.SyncedLyrics.
  { entryPoints: { 'synced-lyrics.iife': 'src/index.ts' }, outdir: 'dist', format: 'iife', globalName: 'SyncedLyrics', minify: true },
];
for (const b of builds) {
  const opts = { ...common, ...b };
  if (watch) await (await esbuild.context(opts)).watch();
  else await esbuild.build(opts);
}

// The Svelte component ships as source (consumers compile it) next to the bundle it imports.
copyFileSync('src/bindings/AmLyrics.svelte', 'dist/AmLyrics.svelte');
writeFileSync(
  'dist/AmLyrics.svelte.d.ts',
  `import { SvelteComponent } from 'svelte';
import type { AmLyricsElement, LineClickDetail } from './types/element.js';
import type { LyricsInput } from './types/core/types.js';

export interface AmLyricsProps {
  lyrics?: LyricsInput | null;
  media?: HTMLMediaElement | null;
  currentTime?: number;
  playing?: boolean;
  autoplay?: boolean;
  fontFamily?: string;
  fontSize?: string | number;
  interludeMinGap?: number;
  timeOffset?: number;
  seekOnClick?: boolean;
  element?: AmLyricsElement;
  [key: string]: unknown;
}

export interface AmLyricsEvents {
  lineclick: CustomEvent<LineClickDetail>;
  activechange: CustomEvent<{ index: number; time: number }>;
}

export default class AmLyrics extends SvelteComponent<AmLyricsProps, AmLyricsEvents> {}
`,
);

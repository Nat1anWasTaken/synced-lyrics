import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const watch = process.argv.includes('--watch');
if (!watch) rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

// The background's worker (src/background/worker.ts) is bundled on its own and
// inlined as a string; the renderer starts it from a blob URL, so consumers
// need no bundler configuration for workers.
const workerSource = {
  name: 'amb-worker-source',
  setup(build) {
    build.onResolve({ filter: /^amb-worker-source$/ }, () => ({ path: 'amb-worker-source', namespace: 'amb-worker' }));
    build.onLoad({ filter: /.*/, namespace: 'amb-worker' }, async () => {
      const r = await esbuild.build({
        entryPoints: ['src/background/worker.ts'],
        bundle: true,
        write: false,
        format: 'iife',
        target: 'es2022',
        minify: true,
        metafile: true,
        logLevel: 'warning',
      });
      return {
        contents: `export default ${JSON.stringify(r.outputFiles[0].text)};`,
        loader: 'js',
        watchFiles: Object.keys(r.metafile.inputs).map((f) => new URL(f, `file://${process.cwd()}/`).pathname),
      };
    });
  },
};

const common = { bundle: true, target: 'es2022', sourcemap: true, logLevel: 'info', plugins: [workerSource] };
const builds = [
  {
    entryPoints: {
      index: 'src/index.ts',
      element: 'src/element.ts',
      'icon-button': 'src/icon-button.ts',
      progress: 'src/progress.ts',
      cover: 'src/cover.ts',
      'song-info': 'src/song-info.ts',
      background: 'src/background-element.ts',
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

// The Svelte components ship as source (consumers compile them) next to the bundle they import.
copyFileSync('src/bindings/AmLyrics.svelte', 'dist/AmLyrics.svelte');
copyFileSync('src/bindings/AmLyricsBackground.svelte', 'dist/AmLyricsBackground.svelte');
writeFileSync(
  'dist/AmLyricsBackground.svelte.d.ts',
  `import { SvelteComponent } from 'svelte';
import type { AmLyricsBackgroundElement } from './types/background-element.js';
import type { BackgroundImageSource } from './types/background/image.js';

export interface AmLyricsBackgroundProps {
  src?: string;
  image?: BackgroundImageSource | null;
  speed?: number;
  brightness?: number;
  saturation?: number;
  blur?: number;
  transition?: number;
  resolution?: number;
  playing?: boolean;
  element?: AmLyricsBackgroundElement;
  [key: string]: unknown;
}

export interface AmLyricsBackgroundEvents {
  load: CustomEvent<{ source: unknown }>;
  error: CustomEvent<{ error: unknown; source: unknown }>;
}

export interface AmLyricsBackgroundSlots {
  default: Record<string, never>;
}

export default class AmLyricsBackground extends SvelteComponent<AmLyricsBackgroundProps, AmLyricsBackgroundEvents, AmLyricsBackgroundSlots> {}
`,
);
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

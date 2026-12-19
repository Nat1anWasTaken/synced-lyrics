<!--
  Svelte wrapper around <am-lyrics-background>. Works in Svelte 4 and in Svelte 5 (non-runes mode).
  import AmLyricsBackground from 'synced-lyrics/svelte/AmLyricsBackground.svelte';
  <AmLyricsBackground src={coverUrl} style="position: absolute; inset: 0">
    <AmLyrics lyrics={ttml} media={audio} />
  </AmLyricsBackground>
-->
<script>
  // Ships as dist/AmLyricsBackground.svelte next to dist/background.js.
  import './background.js';

  /** @type {string | undefined} */
  export let src = undefined;
  /** @type {import('./index.js').BackgroundImageSource | null | undefined} */
  export let image = undefined;
  /** @type {number | undefined} */
  export let speed = undefined;
  /** @type {number | undefined} */
  export let brightness = undefined;
  /** @type {number | undefined} */
  export let saturation = undefined;
  /** @type {number | undefined} */
  export let blur = undefined;
  /** @type {number | undefined} */
  export let transition = undefined;
  /** @type {number | undefined} */
  export let resolution = undefined;
  export let playing = true;

  /** @type {import('./index.js').AmLyricsBackgroundElement} */
  export let element = undefined;

  $: if (element) element.image = image ?? src ?? null;
  $: if (element) element.playing = playing;
  $: attrs = { speed, brightness, saturation, blur, transition, resolution };
</script>

<am-lyrics-background bind:this={element} {...attrs} on:load on:error {...$$restProps}><slot /></am-lyrics-background>

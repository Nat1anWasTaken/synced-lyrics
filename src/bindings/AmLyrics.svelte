<!--
  Svelte wrapper around <am-lyrics>. Works in Svelte 4 and in Svelte 5 (non-runes mode).
  import AmLyrics from 'synced-lyrics/svelte/AmLyrics.svelte';
  <AmLyrics lyrics={ttmlText} media={audioEl} on:lineclick={(e) => console.log(e.detail)} />
-->
<script>
  // Ships as dist/AmLyrics.svelte next to dist/element.js.
  import './element.js';

  /** @type {import('./index.js').LyricsInput | null} */
  export let lyrics = null;
  /** @type {HTMLMediaElement | null} */
  export let media = null;
  /** @type {number | undefined} */
  export let currentTime = undefined;
  /** @type {boolean | undefined} */
  export let playing = undefined;
  export let autoplay = false;
  /** @type {string | undefined} */
  export let fontFamily = undefined;
  /** @type {string | number | undefined} */
  export let fontSize = undefined;
  /** @type {number | undefined} */
  export let interludeMinGap = undefined;
  /** @type {number | undefined} */
  export let timeOffset = undefined;
  export let seekOnClick = true;
  export let showTranslation = true;

  /** @type {import('./index.js').AmLyricsElement} */
  export let element = undefined;

  $: if (element) element.renderer.setOptions({ interludeMinGap, timeOffset, seekOnClick });
  // Through the attribute, which the element reads back whenever another attribute changes.
  $: if (element) element.toggleAttribute('no-translation', showTranslation === false);
  $: if (element) element.lyrics = lyrics;
  $: if (element) element.media = media;
  $: if (element && currentTime != null) element.currentTime = currentTime;
  $: if (element && playing != null) element.playing = playing;
  $: style = [
    fontFamily ? `--am-lyrics-font-family: ${fontFamily}` : '',
    fontSize != null ? `--am-lyrics-font-size: ${typeof fontSize === 'number' ? fontSize + 'px' : fontSize}` : '',
  ].filter(Boolean).join(';');
</script>

<am-lyrics bind:this={element} {style} autoplay={autoplay || undefined} on:lineclick on:activechange {...$$restProps}></am-lyrics>

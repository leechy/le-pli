<!-- The same small application as stand/react-app.ts, in Svelte: for tests/svelte. -->
<script>
  import { LePli, LePliPage } from 'le-pli/svelte';

  let { start = 0, title = undefined } = $props();
  // svelte-ignore state_referenced_locally
  let page = $state(start), words = $state('first words'), count = $state(6), cover = $state(title), display = $state(undefined);
  let book = $state(null);
  const log = [];
  $effect(() => {
    window.bookTest = {
      log, get book() { return book; },
      setPage: n => { page = n; }, setWords: s => { words = s; }, setCount: n => { count = n; }, setTitle: s => { cover = s; }, setDisplay: s => { display = s; },
    };
  });
</script>

<div id="app">
  <LePli bind:element={book} {page} class="book" coverTitle={cover} {display} aria-label="A book"
    onpagechange={e => { log.push(`page ${e.previous}>${e.page} ${e.reason}`); page = e.page; }}
    onturnstart={e => log.push(`start ${e.direction}`)} onturnend={e => log.push(`end ${e.turned}`)}>
    {#each Array(count) as _, i (i)}
      <LePliPage class="leaf"><p>{i === 2 ? words : `Page ${i}`}</p><button onclick={() => log.push(`click ${i}`)}>press</button></LePliPage>
    {/each}
  </LePli>
  <p id="now">open at {page}</p>
</div>

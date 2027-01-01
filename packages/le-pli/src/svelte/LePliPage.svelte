<!-- le-pli/svelte: <LePliPage>, one page of a <LePli>. Inside it is <le-pli-page>. -->
<script>
  let { children, element = $bindable(), paper, cover, pasted, ...rest } = $props();
</script>

<le-pli-page bind:this={element} {...rest} paper={paper ?? undefined} cover={cover ? '' : undefined} pasted={pasted ? '' : undefined}>{@render children?.()}</le-pli-page>

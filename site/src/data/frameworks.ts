// Everything the site says about using le-pli with a framework lives in this file.
//
// There is one package, `le-pli`, and so one install command. A framework is an entry of that package
// (`le-pli/react`, `le-pli/vue`, `le-pli/svelte`, `le-pli/solid`), or uses the web component as it is (Angular).
// `soon` marks an entry that is planned and not built yet: it is named, and cannot be chosen. There is none today.

/** The same for everybody. */
export const INSTALL = 'npm i le-pli';

export interface Framework {
  id: string;
  label: string;
  /** A short sample, shown verbatim. Absent for one that is still to come. */
  code?: string;
  soon?: true;
}

const pages = (tag: string, indent = '  '): string =>
  [`<${tag}>A page is any markup</${tag}>`, `<${tag}>…and so is the next</${tag}>`].map((line) => indent + line).join('\n');

export const frameworks: Framework[] = [
  {
    id: 'element',
    label: 'Web Components',
    code: `import 'le-pli/define';

<le-pli display="spread" cover-title="My book">
${pages('le-pli-page')}
</le-pli>`,
  },
  {
    id: 'react',
    label: 'React',
    code: `import { LePli, LePliPage } from 'le-pli/react';

<LePli display="spread" coverTitle="My book">
${pages('LePliPage')}
</LePli>`,
  },
  {
    id: 'vue',
    label: 'Vue',
    code: `<script setup>
import { LePli, LePliPage } from 'le-pli/vue';
</script>

<template>
  <LePli display="spread" cover-title="My book">
${pages('LePliPage', '    ')}
  </LePli>
</template>`,
  },
  {
    id: 'svelte',
    label: 'Svelte',
    code: `<script>
  import { LePli, LePliPage } from 'le-pli/svelte';
</script>

<LePli display="spread" coverTitle="My book">
${pages('LePliPage')}
</LePli>`,
  },
  {
    id: 'solid',
    label: 'Solid',
    code: `import { LePli, LePliPage } from 'le-pli/solid';

<LePli display="spread" coverTitle="My book">
${pages('LePliPage')}
</LePli>`,
  },
  {
    id: 'angular',
    label: 'Angular',
    // No wrapper: Angular takes the custom element as it is.
    code: `import 'le-pli/define';
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';

@Component({
  selector: 'app-book',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: \`
    <le-pli display="spread" cover-title="My book">
${pages('le-pli-page', '      ')}
    </le-pli>
  \`,
})
export class BookComponent {}`,
  },
];

/** Those that can be used today. */
export const ready = frameworks.filter((f) => !f.soon);
export const defaultFramework = frameworks[0];

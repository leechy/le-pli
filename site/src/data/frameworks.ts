// Everything the site says about using le-pli with a framework lives in this file: the list, each
// install command and each code sample. Changing how framework support is packaged touches nothing else.
//
// PLACEHOLDERS: only `le-pli-element` exists. The package names and component names for React, Vue,
// Angular and Svelte below are invented until that decision is made (see the site design,
// "Scope and launch"). Before launch, remove every entry whose package is not published.

export interface Framework {
  id: string;
  label: string;
  /** The whole install command, as typed. */
  install: string;
  /** A short sample, shown verbatim. */
  code: string;
}

const book = (open: string, page: string): string =>
  `<${open} display="spread" paper="book">
  <${page} paper="hard">Cover</${page}>
  <${page}>Anything you like</${page}>
  <${page}>…and another page</${page}>
</${open}>`;

export const frameworks: Framework[] = [
  {
    id: 'element',
    label: 'Web Component',
    install: 'npm i le-pli-element',
    code: `import 'le-pli-element/define';\n\n${book('le-pli', 'le-pli-page')}`,
  },
  {
    id: 'react',
    label: 'React',
    install: 'npm i le-pli-react',
    code: `import { LePli, LePliPage } from 'le-pli-react';\n\n${book('LePli', 'LePliPage')}`,
  },
  {
    id: 'vue',
    label: 'Vue',
    install: 'npm i le-pli-vue',
    code: `import { LePli, LePliPage } from 'le-pli-vue';\n\n${book('LePli', 'LePliPage')}`,
  },
  {
    id: 'angular',
    label: 'Angular',
    install: 'npm i le-pli-angular',
    code: `import { LePliModule } from 'le-pli-angular';\n\n${book('le-pli', 'le-pli-page')}`,
  },
  {
    id: 'svelte',
    label: 'Svelte',
    install: 'npm i le-pli-svelte',
    code: `import { LePli, LePliPage } from 'le-pli-svelte';\n\n${book('LePli', 'LePliPage')}`,
  },
];

export const defaultFramework = frameworks[0];

# The le-pli website — design

Status: approved by the author, 2026-12-29.

Mockup (home page, dark, light and phone): https://claude.ai/artifact/DNuQRU8S4T89LJSLHZcr5F
The mockup is private to its author. It is a sketch: the book is a drawing, the copy is placeholder. Everything a
builder needs from it is written out below; the mockup is an illustration, not a source.

## Intent

le-pli has no public face. The only hosted thing is the stand (https://le-pli-dev.web.app), which is a tool for
judging paper models, not a place to send a visitor.

The site has three jobs, in this order:

1. **Show what the library can do.** A visitor should turn a real page within seconds of arriving, and then see
   many different kinds of book.
2. **Say clearly how to add it to a project**, whatever the project is built with.
3. **Document every capability in full.**

It is several pages, not one. The home page is a showcase; examples and documentation live on inner pages.

## Goals

- The first screen holds a live `<le-pli>` book that turns by itself and can be grabbed.
- Every capability is shown by a working book, not a screenshot.
- Installation is visible on the home page and differs by framework.
- Dark and light themes, both first-class.
- More than one language, Cyrillic included.
- Works on a phone, including scrolling past the book.

## Non-goals

- No blog, changelog page, or community section in the first version.
- No interactive code editor. Examples show their source; they are not editable in the page.
- The stand stays where it is. The site does not replace it.

## Anti-goals

- **A site that is itself a book.** Navigating by turning pages was considered and rejected (see Approaches). The
  site scrolls like a site.
- **A gimmick hero.** If the book on the first screen is slow to load, janky, or blocks scrolling, the site argues
  against the library. A static fallback is better than a bad live book.
- **A generic dark developer-tool look.** The dark theme is warm ink, not black or blue.

## Approaches

Three directions were sketched for the look and structure.

- **A. The site as a book.** The home page is one full-screen open book and sections are turned, not scrolled.
  Memorable, but installation sits several turns away, and long documentation cannot live in it anyway.
- **B. A typographic edition** (chosen). An ordinary scrolling site with large serif headings and a lot of air. One
  live book on the first screen, then a small book for each capability. Readable, and every live book sits next to
  the words about it.
- **C. A paper laboratory.** A dark instrument panel: a book, sliders for paper and mode, the side view, live code.
  It shows the physics nobody else has, but speaks only to engineers.

B was picked by the author. C survives as one page of the site, the paper lab.

A dark and a light home page were then mocked up side by side to choose a theme. The author liked both, so the site
ships both.

## Decided by the author

- **Direction B.**
- **Headings in Viaoda Libre** (Google Fonts).
- **Both themes.** The default follows the visitor's system setting. A switch in the header overrides it.
- **Framework components are a visible part of the offer**: React, Angular and others. On the home page a framework
  switch sits below the book, together with the "Get started" button. Choosing a framework changes the install
  command.
- **The hero book turns by itself.** Auto-turning is being added to the library now. The side view is not part of
  the hero; few visitors need it.
- **On a phone the book must not trap scrolling.** There should be margins or something like them.
- **Several languages, with a language switch.** Cyrillic matters, so every typeface must have it.
- **Body type is Mulish**, replacing Instrument Sans, which has no Cyrillic. Viaoda Libre and JetBrains Mono both
  have it (checked against Google Fonts on 2026-12-29).
- **Colour says what a control does.** Things that act on the current page share one colour; links and buttons that
  go to another page share a different one. The rule is fixed for all future pages. The exact treatment is under
  "Colour roles" below; the author asked for it to be thought through, so it is a proposal until approved.
- **The theme switch is an icon, not words.** It was louder than the navigation and the GitHub link, and it is not
  the most important thing on the page.

### Scope and launch

- **Everything ships together**: home, examples, guide, full reference and the paper lab. There is no smaller first
  version.
- **The packages are published to npm before the site launches.** Publishing is separate work and a prerequisite;
  the site shows only install commands that work.
- **How framework support is packaged is not decided.** It may be separate packages, or one package with several
  entry points (an install such as `le-pli/react`). The site is built so that the list of frameworks, each one's
  install command and each one's code sample come from one data file, and changing them touches nothing else. The
  switch shows whatever exists at launch.
- **Vertical gestures passing through the book** is a separate library task with its own design, finished before
  launch. The site depends on it.

## My calls

These were made while designing and can be overruled.

### Look

- **Code type** is JetBrains Mono. Viaoda Libre has one weight and thin hairlines, so it is used only at about
  32 px and up; heading hierarchy comes from size, not weight.
- **Palette.** Two sets of the same fifteen colour tokens; layout is identical in both themes. Dark value first,
  light value second.
  - ground `#17130F` / `#F2ECE1`
  - raised surface (cards) `#1F1A15` / `#FBF7EF`
  - text `#F1E9DC` / `#1E1913`
  - muted text `#B3A795` / `#665B4D`
  - rule and borders `#352D25` / `#D6CBB9`
  - accent (going somewhere) `#EC8163` / `#A8401F`
  - text on an accent ground `#17130F` / `#FFF8EE`
  - selected state of a control `#3A3128` / `#E4D9C7`
  - paper `#F6EFE2` / `#FFFDF8`
  - paper in shade (towards the spine, the back of a lifted sheet) `#E4D9C6` / `#E7DDCB`
  - ink on drawn pages `#3A3129` in both
  - text lines on drawn pages `#CBBEA8` / `#D2C6B2`
  - code block ground `#120F0C` / `#FBF7EF`
  - light under the hero book `rgba(255,214,160,.16)` / `rgba(255,255,255,.7)`
  - shadow under and behind the book `rgba(0,0,0,.55)` / `rgba(70,48,24,.3)`
- Paper is light in both themes. The book is the brightest thing on the dark page.
- **The "desk" under the hero book** is a soft pool of light in the dark theme and a soft shadow in the light one.
- **Books inside examples do not change with the theme.** A coloured page or cover is content, not site chrome.
- **Theme switch** is one quiet icon button in the header, in the muted text colour, without a border. It steps
  through Auto, Light and Dark and its icon shows the current one; the name is in its label for screen readers and
  in a tooltip. The choice is remembered in the browser. Auto is the default.
- **Language switch** sits beside it and is as quiet: the current language's two-letter code, opening a short list.

### Colour roles

- **Going somewhere is accent.** A link in running text, an arrow link such as "All examples", and the one main
  button of a screen ("Get started", filled with the accent) all lead to another page or section and all use the
  accent colour.
- **Changing something here is neutral.** The framework switch, code tabs, paper presets, pause, theme and language
  do not leave the page. They use text colours only. The selected option is marked by a slightly raised ground
  (the "selected state" token) and full-strength text; the others are muted text on nothing. No control is ever a
  solid dark or solid accent block: that weight is kept for the main button.
- **The header and footer are a frame.** Their links are plain text colour, accent on hover and for the current
  page. The GitHub link is an outline. An accent-coloured header would compete with the main button.
- **Marks on a book are not controls.** The grab mark on the hero book, if it stays, is in ink.
- **Colour inside example books is content** and follows none of this.
- One filled accent button per screen at most.

### Languages

- English and Russian while the content is being settled. The author will add more afterwards: a couple of
  European languages, and possibly a right-to-left one. English is the default and lives at the root, other
  languages under a prefix (`/ru/`).
- Adding a language is adding one entry to the locale table (code, its own name, direction) and one strings file.
  Nothing else in the site names a language.
- The site is written so that a right-to-left language needs no layout rework: `<html dir>` comes from the locale
  table, and all spacing, alignment and positioning use CSS logical properties (`margin-inline`, `padding-inline`,
  `inset-inline`, `text-align: start`), never `left` and `right`. Whether a right-to-left book turns the other way
  is a question for the library, not the site, and is open.
- The first visit follows the browser's language; the switch overrides it and is remembered.
- A page that is not yet translated shows the English text under the other language's navigation, with a note,
  rather than a missing page.
- Code, API names and install commands are never translated.
- Interface strings live in one file per language.

### Structure

- **Home** — header; headline and one paragraph; the live book; auto-turn control; framework switch, "Get started"
  and the install command; a grid of capabilities, each with its own small book; an "in your project" block with a
  code sample that follows the same framework choice; a teaser for the paper lab; footer.
  - The capability grid has six cards: full spread, single page, covers and endpapers, any page background, albums
    and plain HTML, bring your own parser. Each links to its example page.
  - The hero book is short, about twelve pages between hard covers, and its pages are about le-pli itself: each
    spread shows one thing the library does. It is written for the site, not generated.
- **Examples** — a gallery, and one page per example with the live book and its source. First set:
  - a full spread;
  - a single page;
  - hard covers and endpapers;
  - page backgrounds (colour, texture, full-bleed photograph);
  - a photo album;
  - plain HTML of any kind (a menu, a catalogue);
  - a novel loaded from an EPUB by an outside parser.
- **Guide** — one page per way of adding the library: plain HTML with the custom element, each framework wrapper,
  bundler or CDN. Then task pages: sizing, papers, covers, interaction modes, auto-turning, going to a page.
- **Reference** — every attribute, property, method, event and custom state of `<le-pli>` and `<le-pli-page>`, and
  the core API.
- **Paper lab** — paper presets, parameters, and the side view of the sheet's cross-section. In spirit it is the
  stand's play mode for visitors, without recording or rating. It is built on the element's public API; the stand's
  side-view drawing is reused only if it imports cleanly, and nothing in `stand/` is changed to make that possible.

### Behaviour of the hero book

- It turns one leaf at a time, slowly, with a pause on each spread.
- Touching the book stops auto-turning. It resumes after about ten seconds without input.
- A visible pause button sits under the book. Motion that cannot be stopped is an accessibility failure.
- With the system's "reduce motion" setting on, the book does not move by itself and the button reads "Play".
- Until the library has loaded and the first page is captured, the page shows the same book as flat HTML. Nothing
  jumps when the canvas takes over; the capture module already guarantees this.

### Phones

- `display="single"` below about 700 px.
- **The book claims only sideways gestures.** A vertical drag that starts on the book scrolls the page. Today
  `<le-pli>` sets `touch-action: none` on its host (`packages/le-pli-element/src/le-pli.ts`), which takes every
  gesture and is why scrolling gets stuck on the book. This is a change to the library, not to the site: every
  author who puts a book in a scrolling page will meet it. It needs its own design, because it reverses a decision
  of the interaction spec (`2026-12-13-le-pli-interaction-design.md`): the host "keeps `touch-action: none` in
  every mode (the book never scrolls)", and in `read` a quick move in any direction over text takes the leaf.
- The book leaves 20–24 px of ground on each side and is no taller than about two thirds of the window, so there is
  always somewhere to put a thumb.
- Header links collapse; the theme switch and the GitHub link stay.

### How it is built

- **Where:** a `site/` folder in this repository, so the site always builds against the library at the same commit.
- **With what:** Astro. The site is mostly static pages with a few live islands and documentation is written in
  Markdown. `site/` is its own workspace package with its own dependencies, so it does not have to share the root's
  Vite version; that Astro builds against the library's sources there is not yet tried and is the first thing to
  prove. Live books use `le-pli-element` directly, as any visitor's project would.
- **Where things live.** The stand stays where it is, at https://le-pli-dev.web.app, the default site of the
  Firebase project `le-pli-dev`. The website becomes a second Hosting site in the same project, with its own
  `web.app` address until a domain is chosen. When the author picks a domain, the site takes it and the stand may
  move to a subdomain of it; until then no subdomain is needed. The README's "Hosting" section is the one place
  that states the current addresses and deploy commands, and is updated whenever either changes.
- **Hosting:** Firebase Hosting, as the stand uses, as a second site in the same project. `firebase.json` has one
  unnamed hosting entry today, so it becomes two named targets, which changes the stand's deploy command too. The
  stand keeps its address. The author creates the second site in the Firebase project.
- **Building and deploying:** during development the site is built on the author's machine and deployed with one
  command, as the stand is. A GitHub Action that builds and deploys on every merge to the main branch, with preview
  addresses for changes, is added at launch; it needs a Firebase key stored as a repository secret by the author.
- **Reference pages** are written by hand in the first version. Generating them from the TypeScript sources is a
  later improvement.

## Depends on work outside the site

- **Publishing to npm.** Both packages are at `0.0.0` and unpublished.
- **Framework support.** Only `le-pli` and `le-pli-element` exist. The mockup shows `le-pli-react`, `le-pli-vue`,
  `le-pli-angular` and `le-pli-svelte`; these names are invented (see Scope and launch). The custom element is
  always first in the switch.
- **Auto-turning** in the library. The author says it is being added now; the interaction spec still lists it
  under "Later". Until it exists the hero book can be driven by the site calling `next()` on a timer.
- **Vertical gestures passing through** (see Phones).
- **A licence decision.** The packages say ISC; the footer states whatever is true at launch.

## Open

- The site's address.
- Whether the examples reuse the stand's generated book pages or get content written for them.
- The text of the home page. The mockup's copy is a placeholder.
- Whether the pages of the hero book and the example books are translated too.

## Left to the builder

- Spacing, breakpoints other than the phone one, and the exact type scale.
- The drawing or photograph used in example books.
- How example source is shown next to a live book.
- Search in the documentation, if any.

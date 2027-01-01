// The guide is written as Markdown, one folder per language: src/content/guide/<language>/<page>.md.
// A page a language lacks is shown in English.
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const guide = defineCollection({
  loader: glob({ pattern: '*/*.md', base: './src/content/guide' }),
  schema: z.object({
    /** The page's heading. */
    title: z.string(),
    /** The short name in the guide's list of pages. */
    nav: z.string(),
    /** One or two sentences under the heading. */
    lead: z.string(),
    /** Where it stands in the list. */
    order: z.number(),
    /** A page about one framework: listed under "Frameworks". */
    framework: z.boolean().default(false),
  }),
});

/** The reference: one page, src/content/reference/<language>.md. */
const reference = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/reference' }),
  schema: z.object({ title: z.string(), lead: z.string() }),
});

export const collections = { guide, reference };

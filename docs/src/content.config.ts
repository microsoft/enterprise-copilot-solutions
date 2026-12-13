import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const samples = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/samples" }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    language: z.string(),
    order: z.number(),
    tags: z.array(z.string()),
    source: z.url(),
    architecture: z.url().optional(),
  }),
});

export const collections = { samples };

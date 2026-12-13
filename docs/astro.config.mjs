import { defineConfig } from "astro/config";
import { unified } from "@astrojs/markdown-remark";
import remarkMermaid from "./src/lib/remark-mermaid.mjs";

export default defineConfig({
  site: "https://microsoft.github.io",
  base: "/enterprise-copilot-solutions",
  output: "static",
  trailingSlash: "always",
  markdown: {
    processor: unified({ remarkPlugins: [remarkMermaid] }),
    shikiConfig: {
      themes: {
        light: "github-light",
        dark: "github-dark",
      },
      defaultColor: false,
    },
  },
});

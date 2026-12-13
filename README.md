# Microsoft Copilot agent samples

Working examples for building enterprise agents, with implementation guides and source code. Use these alongside [Microsoft Learn reference architectures](https://learn.microsoft.com/en-us/power-platform/architecture/reference-architectures/) for architectural guidance.

**[Browse the docs site](https://microsoft.github.io/enterprise-copilot-solutions/)**

## Samples

| Sample | Stack | Description |
|--------|-------|-------------|
| [M365 + LangGraph + MCS Tool](samples/m365-langgraph-mcs-tool/) | TypeScript, LangGraph, Azure OpenAI | Custom engine agent in M365 Copilot that uses LangGraph for orchestration and calls a Copilot Studio agent as a tool, with SSO and streaming |
| [ADK + MCS Delegated Auth](samples/adk-mcs-delegated-auth/) | Python, Google ADK, Gemini | ADK orchestrator that calls a Copilot Studio agent with delegated user auth via Entra ID OAuth2 |

## Repository Structure

```
├── docs/                   # Static Astro site for GitHub Pages
│   ├── src/content/samples/ # Markdown guides and sample metadata
│   ├── src/layouts/         # Shared site layout
│   ├── src/pages/           # Catalog, guides, tags, legacy redirects
│   └── src/styles/          # System-driven light and dark styling
├── samples/
│   ├── m365-langgraph-mcs-tool/    # Sample 1 source code
│   └── adk-mcs-delegated-auth/     # Sample 2 source code
└── README.md
```

## Local Development (Docs Site)

Use Node.js **22.23.4 or newer**. From the repository root, on macOS, Linux, or Windows:

```sh
cd docs
npm ci
npm run dev
```

Open [http://127.0.0.1:4000/enterprise-copilot-solutions/](http://127.0.0.1:4000/enterprise-copilot-solutions/). The site follows your operating system's light or dark appearance.

```sh
npm run check    # Check Astro templates, TypeScript, and content
npm test         # Check catalog search matching
npm run build    # Build static pages and check local links and redirects
npm run preview  # Serve the production build on port 4000
```

Add guides in `docs/src/content/samples/`. Frontmatter defines the title, summary, language, tags, display order, and source URL. Tags can describe capabilities and scenarios as well as technologies. Set an optional `architecture` URL only when a matching Learn article exists. Use fenced `mermaid` blocks for diagrams. The catalog and tag index are generated from the collection.

Catalog search filters sample titles, descriptions, languages, and tags locally in the browser. Search is case-insensitive, and every space-separated term must match. No search query is sent to a service. Without JavaScript, the complete catalog and tag index remain available.

### GitHub Pages deployment

The documentation workflow checks pull requests and builds and deploys `main` to GitHub Pages. **For the Astro cutover, a repository administrator must change Settings > Pages > Build and deployment > Source to GitHub Actions.** The previous `main:/docs` Jekyll publishing mode cannot build Astro. Until that setting is switched and the workflow deploys successfully, the public site remains the previous deployment.

The workflow does not change repository settings. After merging and switching the Pages source, run **Documentation site** from the Actions tab on `main` if a new deployment is needed.

Astro is configured for `https://microsoft.github.io/enterprise-copilot-solutions/`, including the project path during local development. The old employee/customer landing URLs redirect to the catalog; previously published guide URLs redirect to the new sample pages. Redirects preserve query strings and heading fragments in browsers with JavaScript, and provide a fallback link without it.

## Contributing

This project welcomes contributions and suggestions. Most contributions require you to agree to a
Contributor License Agreement (CLA) declaring that you have the right to, and actually do, grant us
the rights to use your contribution. For details, visit [Contributor License Agreements](https://cla.opensource.microsoft.com).

When you submit a pull request, a CLA bot will automatically determine whether you need to provide
a CLA and decorate the PR appropriately (e.g., status check, comment). Simply follow the instructions
provided by the bot. You will only need to do this once across all repos using our CLA.

This project has adopted the [Microsoft Open Source Code of Conduct](https://opensource.microsoft.com/codeofconduct/).
For more information see the [Code of Conduct FAQ](https://opensource.microsoft.com/codeofconduct/faq/) or
contact [opencode@microsoft.com](mailto:opencode@microsoft.com) with any additional questions or comments.

## Trademarks

This project may contain trademarks or logos for projects, products, or services. Authorized use of Microsoft
trademarks or logos is subject to and must follow
[Microsoft's Trademark & Brand Guidelines](https://www.microsoft.com/legal/intellectualproperty/trademarks/usage/general).
Use of Microsoft trademarks or logos in modified versions of this project must not cause confusion or imply Microsoft sponsorship.
Any use of third-party trademarks or logos are subject to those third-party's policies.

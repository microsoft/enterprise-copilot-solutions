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
├── docs/                   # Just the Docs (Jekyll) site for GitHub Pages
│   ├── _config.yml         # Theme, search, navigation, and Pages base path
│   ├── samples/            # Markdown guides and sample metadata
│   ├── index.md            # Sample catalog
│   └── tags.md             # Generated tag index
├── samples/
│   ├── m365-langgraph-mcs-tool/    # Sample 1 source code
│   └── adk-mcs-delegated-auth/     # Sample 2 source code
└── README.md
```

## Local Development (Docs Site)

Use Ruby **3.2 or newer** with Bundler (on Windows, use RubyInstaller with Devkit or WSL). No Node.js tooling is required for the docs. From the repository root:

```sh
cd docs
bundle install
bundle exec jekyll serve --host 127.0.0.1 --port 4000
```

Open [http://127.0.0.1:4000/enterprise-copilot-solutions/](http://127.0.0.1:4000/enterprise-copilot-solutions/). The site uses the standard Just the Docs light layout, sidebar navigation, and full-text search.

```sh
bundle exec jekyll build --trace       # Build static pages into docs/_site
bundle exec ruby scripts/check-site.rb # Check links, fragments, search, and redirects
```

Add guides in `docs/samples/`. Frontmatter defines `title`, `summary`, `language`, `tags`, `nav_order`, `permalink`, and `source`. Set `permalink` to `/samples/<slug>/` and include one H1 in the Markdown body. The default configuration makes guides children of **Samples** in the sidebar. The catalog and tag index are generated from these pages. Tags can describe capabilities and scenarios as well as technologies.

Use fenced `mermaid` blocks for diagrams; the theme loads the pinned Mermaid library from jsDelivr. Without JavaScript or CDN access, the diagram source remains readable. Just the Docs searches page content locally in the browser; it does not send queries to a service. The complete catalog, sidebar links, and tag index remain available without JavaScript.

### Site icon

The header uses Microsoft's **People Team** Fluent system icon to represent collaboration, not the Microsoft 365 product logo or app icon. The SVG is unmodified from [Fluent UI System Icons, revision `e4d15eae757a9b04c9b22186c0b1806f7a7134cc`](https://github.com/microsoft/fluentui-system-icons/blob/e4d15eae757a9b04c9b22186c0b1806f7a7134cc/assets/People%20Team/SVG/ic_fluent_people_team_32_color.svg), used under the [MIT license](docs/assets/images/fluentui-icons-LICENSE.txt). Keep that license with the asset.

[Microsoft's icon guidance](https://fluent2.microsoft.design/iconography) permits MIT-licensed system icons. This does not grant rights to Microsoft 365 brand marks: the [Microsoft 365 trademark guidelines](https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/mscle/documents/presentations/Microsoft_365_trademark_guidelines_2024_.pdf) require a trademark-use license for the product logo/app icons and distinguish app icons from logos. Do not substitute a product mark for the site icon without confirming authorization for that use.

### GitHub Pages deployment

The **Documentation site** workflow builds Jekyll and checks generated pages for pull requests, then builds and deploys `main` to GitHub Pages. In **Settings > Pages > Build and deployment**, select **GitHub Actions** as the source if it is not already selected. The workflow uses the locked gems and uploads `docs/_site`; branch-based Pages publishing is not the supported build path.

The workflow does not change repository settings. After merging and switching the Pages source, run **Documentation site** from the Actions tab on `main` if a new deployment is needed.

Jekyll is configured for `https://microsoft.github.io/enterprise-copilot-solutions/`, including the project path during local development. Existing `/samples/<slug>/` guide URLs and `/tags/` remain unchanged. The old employee/customer landing URLs redirect to the catalog; legacy `/for-your-employees/<slug>.html` guide URLs redirect to their sample pages. Redirects preserve query strings and heading fragments in browsers with JavaScript, and provide a fallback link without it. Keep redirect pages excluded from navigation and search.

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

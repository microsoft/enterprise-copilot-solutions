# Copilot Enterprise Agents — Pro-Code Patterns

Production-ready samples for building enterprise agents with **Microsoft Copilot Studio** and the **M365 Agents SDK** using pro-code patterns.

**[Browse the docs site](https://turbo-adventure-1qkg5n5.pages.github.io/copilot-enterprise-agents-procode/)**

## Samples

### For Your Employees

| Sample | Stack | Description |
|--------|-------|-------------|
| [M365 + LangGraph + MCS Tool](samples/m365-langgraph-mcs-tool/) | TypeScript, LangGraph, Azure OpenAI | Custom engine agent in M365 Copilot that uses LangGraph for orchestration and calls a Copilot Studio agent as a tool, with SSO and streaming |
| [ADK + MCS Delegated Auth](samples/adk-mcs-delegated-auth/) | Python, Google ADK, Gemini | ADK orchestrator that calls a Copilot Studio agent with delegated user auth via Entra ID OAuth2 |

### For Your Customers

Coming soon.

## Repository Structure

```
├── docs/                   # GitHub Pages site (Jekyll)
│   ├── _layouts/           # Custom dark + neon theme
│   ├── for-your-employees/ # Employee scenario docs
│   ├── for-your-customers/ # Customer scenario docs (coming soon)
│   └── tools/              # Install & run scripts
├── samples/
│   ├── m365-langgraph-mcs-tool/    # Sample 1 source code
│   └── adk-mcs-delegated-auth/     # Sample 2 source code
└── README.md
```

## Local Development (Docs Site)

### macOS / Linux

```bash
bash docs/tools/install.sh   # Install Ruby, Bundler, gems
bash docs/tools/run.sh        # Jekyll serve with live reload
```

### Windows (PowerShell)

```powershell
pwsh docs/tools/install.ps1   # Install Ruby, Bundler, gems
pwsh docs/tools/run.ps1        # Jekyll serve with live reload
```

Open [http://127.0.0.1:4000/copilot-enterprise-agents-procode/](http://127.0.0.1:4000/copilot-enterprise-agents-procode/).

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

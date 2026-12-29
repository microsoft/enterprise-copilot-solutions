---
title: Work IQ search strategies
summary: Compare generic Work IQ grounding, the scoped SharePoint skill, and full-document reads with one agent loop, then choose a strategy with an orchestrator skill.
language: TypeScript
nav_order: 5
permalink: /samples/workiq-search-strategies/
source: https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/workiq-search-strategies
tags:
  - TypeScript
  - Work IQ
  - MCP
  - SharePoint
  - Retrieval
  - Evaluation
---

# Work IQ search strategies

An agent grounded in SharePoint documents through Work IQ can search in several ways. This sample runs three of them side by side with the same model, the same Responses API loop and the same limits, and grades each answer on expected facts, page citations, superseded values and cost.

| Strategy | Tools | What the model sees |
|---|---|---|
| A - generic grounding | `retrieve` without a location filter | Indexed excerpts |
| B - scoped SharePoint skill | Scoped `retrieve` and four SharePoint document functions | Passage pointers, then the pages it chooses |
| C - full-document read | Scoped `retrieve` and a full read of chosen documents | Every page |

On a small synthetic corpus, B and C were equally accurate with precise page citations, while A was cheapest but cited wrong pages and once presented a superseded value as current. The sample packages these findings as an orchestrator skill with a decision table, escalation rules and provisional thresholds, plus synthetic PDFs and generators to extend the measurements.

Strategy B reuses the skill and scope profiles of [Scoped Work IQ retrieval](https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/workiq-scoped-retrieval#readme).

See the [sample README](https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/workiq-search-strategies#readme) for prerequisites, setup, uploading the test documents and limitations.

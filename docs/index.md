---
title: Samples
nav_order: 1
has_children: true
has_toc: false
description: End-to-end agent samples for the Microsoft 365 ecosystem, with source code and implementation guides.
---

# Samples

End-to-end agent samples for the Microsoft 365 ecosystem that go beyond standard configuration with custom logic and enterprise integrations. Each includes source code and step-by-step guidance to help you adapt the pattern to your own scenario.

Use the sidebar or search to find a guide, or [browse by tag]({{ '/tags/' | relative_url }}).
See [Microsoft Learn reference architectures](https://learn.microsoft.com/en-us/power-platform/architecture/reference-architectures/) for architectural guidance.

{% assign samples = site.pages | where: "parent", "Samples" | sort: "nav_order" %}
{% for sample in samples %}
## [{{ sample.title }}]({{ sample.url | relative_url }})

{{ sample.summary }}

**Language:** {{ sample.language }}  
**Tags:** {% for tag in sample.tags %}[{{ tag }}]({{ '/tags/' | relative_url }}#{{ tag | slugify }}){% unless forloop.last %}, {% endunless %}{% endfor %}

[Source code]({{ sample.source }})
{% endfor %}

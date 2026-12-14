---
title: Tags
nav_order: 2
permalink: /tags/
description: Browse agent samples by capability, framework, language, and integration.
---

# Browse by tag

Explore sample capabilities, languages, frameworks, and integrations.

{% assign samples = site.pages | where: "parent", "Samples" | sort: "nav_order" %}
{% assign tags = samples | map: "tags" | join: "|" | split: "|" | uniq | sort_natural %}
{% for tag in tags %}
## {{ tag }}
{: #{{ tag | slugify }} }

{% for sample in samples %}{% if sample.tags contains tag %}
- [{{ sample.title }}]({{ sample.url | relative_url }})
{% endif %}{% endfor %}
{% endfor %}

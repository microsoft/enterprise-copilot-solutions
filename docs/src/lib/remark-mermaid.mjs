function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export default function remarkMermaid() {
  return function transform(tree) {
    function walk(node) {
      if (!node.children) return;
      node.children = node.children.map((child) => {
        if (child.type === "code" && child.lang === "mermaid") {
          return {
            type: "html",
            value: `<figure class="diagram"><pre class="mermaid" tabindex="0" aria-label="Architecture diagram. Scroll horizontally to see the full diagram.">${escapeHtml(child.value)}</pre><figcaption class="diagram-error" role="status" hidden></figcaption></figure>`,
          };
        }
        walk(child);
        return child;
      });
    }
    walk(tree);
  };
}

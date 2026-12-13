import mermaid from "mermaid";

const diagrams = Array.from(document.querySelectorAll<HTMLElement>(".mermaid"))
  .map((element) => ({ element, source: element.textContent ?? "" }));
const preference = window.matchMedia("(prefers-color-scheme: dark)");
let revision = 0;
let queue = Promise.resolve();

async function renderDiagrams() {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: preference.matches ? "dark" : "default",
  });
  for (const { element, source } of diagrams) {
    const status = element.parentElement?.querySelector<HTMLElement>(".diagram-error");
    try {
      const { svg } = await mermaid.render(`architecture-${revision++}`, source);
      element.innerHTML = svg;
      element.dataset.rendered = "true";
      if (status) status.hidden = true;
    } catch (error) {
      console.error("Architecture diagram could not be rendered.", error);
      element.textContent = source;
      delete element.dataset.rendered;
      if (status) {
        status.textContent = "The diagram could not be rendered. Its source is shown above.";
        status.hidden = false;
      }
    }
  }
}

function scheduleRender() {
  queue = queue.then(renderDiagrams);
}

if (diagrams.length) {
  scheduleRender();
  preference.addEventListener("change", scheduleRender);
}

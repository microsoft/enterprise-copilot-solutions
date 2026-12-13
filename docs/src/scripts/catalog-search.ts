import { matchesSearch } from "../lib/search";

const form = document.querySelector<HTMLFormElement>("[data-sample-search]");

if (form) {
  const input = form.querySelector<HTMLInputElement>("input[type=search]");
  const count = document.querySelector<HTMLOutputElement>("[data-result-count]");
  const empty = document.querySelector<HTMLElement>("[data-search-empty]");

  if (!input || !count || !empty) {
    throw new Error("The sample search is missing a required control.");
  }

  const rows = Array.from(document.querySelectorAll<HTMLElement>(".sample-row"))
    .map((element) => {
      const text = element.dataset.search;
      if (text === undefined) {
        throw new Error("A sample is missing its searchable description.");
      }
      return { element, text };
    });

  const filterSamples = () => {
    let visible = 0;
    for (const { element, text } of rows) {
      element.hidden = !matchesSearch(text, input.value);
      if (!element.hidden) visible++;
    }
    const noun = rows.length === 1 ? "sample" : "samples";
    count.textContent = input.value.trim()
      ? `${visible} of ${rows.length} ${noun}`
      : `${visible} ${noun}`;
    empty.hidden = visible !== 0;
  };

  form.addEventListener("submit", (event) => event.preventDefault());
  input.addEventListener("input", filterSamples);
  input.addEventListener("search", filterSamples);
  filterSamples();
  form.hidden = false;
}

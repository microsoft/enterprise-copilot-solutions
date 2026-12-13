export function matchesSearch(text: string, query: string): boolean {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase();
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const searchable = normalize(text);
  return terms.every((term) => searchable.includes(term));
}

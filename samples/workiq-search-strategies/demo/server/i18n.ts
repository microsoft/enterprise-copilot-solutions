/** Server-produced UI text in both languages; the client picks one, so the FR/EN toggle also applies to past runs. */
export type L = { fr: string; en: string };
export type Lang = "fr" | "en";

export const l = (fr: string, en: string): L => ({ fr, en });
export const same = (text: string): L => ({ fr: text, en: text });

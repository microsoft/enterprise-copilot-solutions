import { getCollection } from "astro:content";

export const siteTitle = "Microsoft Copilot agent samples";
export const repository =
  "https://github.com/microsoft/enterprise-copilot-solutions";
export const architectures =
  "https://learn.microsoft.com/en-us/power-platform/architecture/reference-architectures/";

export function sitePath(path = "") {
  return `${import.meta.env.BASE_URL.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

export function tagId(tag: string) {
  return tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export async function getSamples() {
  return (await getCollection("samples")).sort(
    (a, b) => a.data.order - b.data.order,
  );
}

export const legacyRedirects: Record<string, string> = {
  "for-your-employees/index": "",
  "for-your-customers/index": "",
  "for-your-employees/adk-mcs-delegated-auth":
    "samples/adk-mcs-delegated-auth/",
  "for-your-employees/m365-langgraph-mcs-tool":
    "samples/m365-langgraph-mcs-tool/",
};

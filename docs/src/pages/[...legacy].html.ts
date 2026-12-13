import type { APIRoute, GetStaticPaths } from "astro";
import { legacyRedirects, sitePath, siteTitle } from "../lib/site";

export const getStaticPaths = (() =>
  Object.entries(legacyRedirects).map(([legacy, destination]) => ({
    params: { legacy },
    props: { destination },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const destination = sitePath(props.destination);
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <link rel="icon" href="${sitePath("favicon.svg")}" type="image/svg+xml">
  <title>Page moved | ${siteTitle}</title>
  <link rel="canonical" href="https://microsoft.github.io${destination}">
  <script>location.replace(${JSON.stringify(destination)} + location.search + location.hash);</script>
  <noscript><meta http-equiv="refresh" content="0;url=${destination}"></noscript>
</head>
<body><main><h1>This page has moved</h1><p><a href="${destination}">Continue to the sample catalog or guide</a>.</p></main></body>
</html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
};

import { readFileSync, writeFileSync } from 'node:fs';
writeFileSync('public/app.css', readFileSync('ui-src/tokens.css', 'utf8') + '\n' + readFileSync('ui-src/app-base.css', 'utf8'));
const mit = readFileSync('node_modules/@fluentui/web-components/README.md', 'utf8') && `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const v = (p) => JSON.parse(readFileSync(`node_modules/${p}/package.json`, 'utf8')).version;
const tslib = readFileSync('node_modules/tslib/LICENSE.txt', 'utf8').trim();
writeFileSync('public/LICENSES.txt', `Composants tiers servis localement par public/fluent.js (bundle esbuild, aucun CDN).

@fluentui/web-components ${v('@fluentui/web-components')} — MIT License
@microsoft/fast-element ${v('@microsoft/fast-element')} — MIT License
Copyright (c) Microsoft Corporation. All rights reserved.

${mit}

tslib ${v('tslib')} — 0BSD License
${tslib}

Code adapté de microsoft/enterprise-copilot-solutions, samples/workiq-scoped-retrieval (MIT License, Copyright (c) Microsoft Corporation) : server/scope.ts, server/workiq.ts.
`);
console.log('ok');

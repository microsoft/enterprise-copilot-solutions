// Browser check against test/ui-server.ts (test doubles). Usage: node test/ui-e2e.mjs <appUrl> <inspectUrl> <screenshotDir>
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const [appUrl, inspectUrl, shotDir] = process.argv.slice(2);
const edgePath = process.env.EDGE_TEST_EXE;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "wq-live-edge-"));
const edge = spawn(edgePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
  "--disable-background-networking", "about:blank"], { stdio: "ignore" });
const prompt1 = "Quel est le plafond de remboursement des repas ?";
const prompt2 = "Comment demander une exception au plafond des repas ?";
let ws;
try {
  const pf = path.join(profile, "DevToolsActivePort");
  for (let t = 0; !fs.existsSync(pf) && t < 100; t++) await wait(100);
  const port = fs.readFileSync(pf, "utf8").split(/\r?\n/u)[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let n = 0; const pending = new Map(); const events = [];
  ws.addEventListener("message", ({ data }) => { const e = JSON.parse(data); if (e.id) { pending.get(e.id)(e); pending.delete(e.id); } else events.push(e); });
  const send = (method, params = {}) => new Promise((r) => { pending.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (expression) => { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
  const until = async (expression, label, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { if (await js(expression)) return; await wait(100); }
    const where = await js(`JSON.stringify({ focus: document.activeElement?.id, status: document.getElementById('status-line')?.textContent })`);
    const errors = events.filter((e) => e.method === "Runtime.exceptionThrown").map((e) => e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
    throw new Error(`Timeout: ${label} ${where} ${errors.join(" | ")}`); };
  const key = async (k, mods = 0) => { const codes = { Enter: 13, " ": 32, Escape: 27, ArrowDown: 40, a: 65 };
    const text = k === "Enter" ? "\r" : k === " " ? " " : undefined;
    await send("Input.dispatchKeyEvent", { type: text && !mods ? "keyDown" : "rawKeyDown", key: k, code: k === " " ? "Space" : k === "a" ? "KeyA" : k, windowsVirtualKeyCode: codes[k], modifiers: mods, ...(text && !mods ? { text, unmodifiedText: text } : {}) });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k === " " ? "Space" : k === "a" ? "KeyA" : k, windowsVirtualKeyCode: codes[k], modifiers: mods }); await wait(150); };
  const click = async (selector) => { const r = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 20) }; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 }); await wait(150); };
  const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true }); fs.writeFileSync(path.join(shotDir, name), Buffer.from(r.result.data, "base64")); };
  const recorded = async () => (await fetch(inspectUrl)).json();
  const consent = async () => {
    await until(`document.getElementById('consent').dialog.open`, "dialogue de consentement");
    assert.equal(await js(`document.getElementById('consent-go').disabled`), true);
    await js(`document.getElementById('consent-search').focus()`); await key(" ");
    await js(`document.getElementById('consent-model-ok').focus()`); await key(" ");
    await until(`!document.getElementById('consent-go').disabled`, "bouton Autoriser actif");
    await js(`document.getElementById('consent-go').focus()`); await key("Enter");
  };

  for (const d of ["Runtime", "Log", "Network", "Page"]) await send(`${d}.enable`);
  await send("Emulation.setDeviceMetricsOverride", { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: appUrl }); await wait(1500);

  await until(`document.getElementById('mode-badge').textContent.includes('Doubles de test')`, "badge mode");
  assert.match(await js(`document.getElementById('auth-box').innerText`), /Connecté à Microsoft 365/u);
  assert.equal(await js(`document.getElementById('run').disabled`), true);
  console.log("Badge « Doubles de test » affiché (jamais « Live »), bouton inactif sans prompt");

  await click("#prompt"); await send("Input.insertText", { text: prompt1 });
  await until(`!document.getElementById('run').disabled`, "bouton actif après saisie");
  await until(`(document.getElementById('run').focus(), document.activeElement?.id === 'run')`, "focus bouton Lancer"); await key("Enter");
  await consent();
  await until(`['a','b','c'].every((k) => document.querySelector('#path-' + k + ' .path-state')?.textContent === 'Terminé')`, "fin de comparaison");
  // A: agent with retrieve only, no location filter; C: retrieve forced to the profile, then read_full_document.
  const a11 = await js(`document.getElementById('step-A1.1').innerText`);
  assert.match(a11, /Aucun filtre de lieu/u); assert.ok(a11.includes(`sans filtre) pour « ${prompt1} »`));
  assert.equal(await js(`document.querySelector('[id="step-A1.1"] .filter-off') !== null && document.querySelector('[id="step-C1.1"] .filter-on') !== null`), true);
  assert.match(await js(`document.getElementById('step-C2.1').innerText`), /read_full_document/u);
  for (const k of ["a", "b", "c"]) assert.match(await js(`document.querySelector('#path-${k} .path-body').innerText`), /Tour 1 du modèle[\s\S]*Tour 2 du modèle/u);
  // B: turns and tool calls emitted by the model, with arguments and the tool result.
  const bText = await js(`document.querySelector('#path-b .path-body').innerText`);
  assert.match(bText, /Tour 1 du modèle[\s\S]*Tour 5 du modèle/u);
  assert.match(await js(`document.getElementById('step-B1').innerText`), /responses[\s\S]*Effort de raisonnement \(défaut du déploiement\)\s+medium/u);
  const b2 = await js(`document.getElementById('step-B2').innerText`);
  assert.match(b2, /Transmis : [\d\s\u202f]+ caractères = base [\d\s\u202f]+ \(consignes et schémas d’outils\) \+ historique renvoyé 0 \+ nouveau contenu [\d\s\u202f]+ · previous_response_id/u);
  assert.match(b2, /Jetons : [\d\s\u202f]+ en entrée \(dont [\d\s\u202f]+ en cache\)/u);
  assert.match(bText, /5 tour\(s\) du modèle · 4 appel\(s\) d’outil/u);
  assert.equal(await js(`document.querySelector('[id="step-B1.1"] .filter-on') !== null`), true);
  assert.match(await js(`document.getElementById('step-B3.1').innerText`), /semantic_search[\s\S]*réduit de \d+ : 5\/5 passage\(s\) \(budget 8\)/u);
  assert.match(await js(`document.getElementById('step-B4.1').innerText`), /\/sharepoint\/get_document_pages/u);
  await click('[id="step-B4.1"] fluent-accordion-item');
  await until(`document.querySelector('[id="step-B4.1"] fluent-accordion-item').expanded`, "accordéon arguments B4.1");
  const args = JSON.parse(await js(`document.querySelector('[id="step-B4.1"] fluent-accordion-item pre').textContent`));
  assert.deepEqual(args.jsonBody.pageNumbers, [2, 3, 4]);
  const items = await js(`[...document.querySelectorAll('[id="step-B4.1"] fluent-accordion-item')].map((i) => i.querySelector('[slot=heading]').textContent)`);
  assert.equal(items[0], "Arguments émis par le modèle · call_function");
  assert.ok(items.some((h) => h.startsWith("Réponse d’outil renvoyée au modèle (déballée)")));
  assert.match(bText, /Texte réel de la page 2 du fichier item-policy/u);
  assert.match(await js(`document.querySelector('#path-c .path-body').innerText`), /Texte réel de la page 12 du fichier item-policy/u);
  assert.match(await js(`document.querySelector('#path-c .metrics').innerText`), /12 lue\(s\) \/ 12 transmise\(s\)/u);
  assert.match(await js(`document.querySelector('#path-b .metrics').innerText`), /3 lue\(s\) \/ 3 transmise\(s\)/u);
  assert.match(await js(`document.querySelector('#path-a .metrics').innerText`), /aucune page lue[\s\S]*2 extrait\(s\) indexé\(s\) reçu\(s\)/u);
  assert.match(await js(`document.querySelector('#path-a .outcome').innerText`), /fondée sur les extraits \[1\]/u);
  assert.match(await js(`document.querySelector('#path-b .outcome').innerText`), /\[1\] Politique de frais, p\. 2 -/u);
  const summary = await js(`document.getElementById('summary').innerText`);
  assert.match(summary, /B : 5 tour\(s\) du modèle, 4 appel\(s\) d'outil, 2 recherche\(s\) sur 2 autorisée\(s\), \d+ extrait\(s\) indexé\(s\) reçu\(s\), 3 page\(s\) lue\(s\)/u);
  assert.match(summary, /C : 3 tour\(s\) du modèle, 2 appel\(s\) d'outil, 1 recherche\(s\) sur 2 autorisée\(s\), \d+ extrait\(s\) indexé\(s\) reçu\(s\), 12 page\(s\) lue\(s\)/u);
  assert.match(await js(`document.getElementById('evaluation').innerText`), /Prompt hors grille/u);
  assert.equal(await js(`document.querySelectorAll('#path-b .timing tbody tr').length >= 9 && document.querySelector('#path-b .timing .bar') !== null`), true);
  // What differs, and what the timer covers.
  assert.equal(await js(`document.getElementById('max-searches').value`), "2");
  assert.match(await js(`document.getElementById('max-searches-help').textContent`), /Même plafond pour A, B et C/u);
  const captured = await js(`document.querySelector('.captured').innerText`);
  assert.match(captured, /Ce qui diffère entre les parcours[\s\S]*A : retrieve seul, sans filtre de lieu[\s\S]*connexion Work IQ partagée incluse[\s\S]*choisir la stratégie de recherche avant de la démarrer n’est pas compté/u);
  let calls = await recorded();
  assert.ok(calls.model.every((b) => Array.isArray(b.input) && !("reasoning" in b) && !("messages" in b) && b.tools));
  assert.deepEqual(calls.workiq.filter((c) => c.name === "retrieve").map((c) => c.args.query), [prompt1, prompt1, prompt1]);
  // Answer and measures first, detail below; LLM characters = input items + tool schemas received by the model double, summed over turns.
  const chars = (m) => (typeof m.content === "string" ? m.content.length : 0) + (m.type === "function_call" ? m.name.length + m.arguments.length : 0) + (m.type === "function_call_output" ? m.output.length : 0);
  const toolSet = { "path-a": "retrieve", "path-b": "retrieve,call_function", "path-c": "retrieve,read_full_document" };
  for (const id of ["path-a", "path-b", "path-c"]) {
    assert.equal(await js(`(() => { const b = document.querySelector('#${id} .path-body'); const o = b.querySelector('.outcome'); return b.firstElementChild === o && !!(o.compareDocumentPosition(b.querySelector('.steps')) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), true);
    const bodies = calls.model.filter((b) => b.tools.map((t) => t.name).join(",") === toolSet[id]);
    const sent = bodies.reduce((n, b) => n + b.input.reduce((k, m) => k + chars(m), 0) + JSON.stringify(b.tools).length, 0);
    const shown = await js(`document.querySelector('#${id} .metrics').innerText`);
    assert.ok(shown.replace(/[\s\u202f\u00a0]/gu, "").includes(`${sent}caractères`), `${id}: ${sent} attendu dans ${shown}`);
    assert.match(shown, /Temps total\s+\d+,\d s[\s\S]*connexion Work IQ partagée[\s\S]*n’inclut pas le temps qu’un orchestrateur réel passerait à choisir la stratégie/u);
    assert.match(shown, new RegExp(`Appels au LLM\\s+${bodies.length}\\b`, "u"));
    assert.match(shown, /Jetons \(usage renvoyé par l’API\)\s+[\d\s\u202f]+ en entrée \(dont [\d\s\u202f]+ en cache\) · [\d\s\u202f]+ en sortie/u);
    assert.match(shown, /État par previous_response_id/u);
    assert.match(shown, /Recherches : \d sur 2 autorisée\(s\)/u);
  }
  console.log("Réponse + temps total + caractères LLM + jetons en tête (= corps reçus par le double), détail par tour en dessous");
  console.log("Run 1 : 3 agents (A retrieve sans filtre, B skill SharePoint, C read_full_document), encart des différences et note de temps");
  await shot("ui-desktop.png");

  await click("#prompt"); await key("a", 2); await send("Input.insertText", { text: prompt2 });
  await until(`!document.getElementById('stale').hidden`, "bannière obsolète");
  assert.match(await js(`document.getElementById('summary').innerText`), /Comparaison invalidée/u);
  console.log("Prompt modifié : résultats marqués obsolètes, comparaison invalidée");
  await until(`(document.getElementById('run').focus(), document.activeElement?.id === 'run')`, "focus bouton Lancer"); await key("Enter");
  await consent();
  await until(`document.getElementById('captured').innerText.includes(${JSON.stringify(prompt2)}) && ['a','b','c'].every((k) => document.querySelector('#path-' + k + ' .path-state')?.textContent === 'Terminé')`, "deuxième comparaison");
  assert.equal(await js(`document.getElementById('stale').hidden`), true);
  calls = await recorded();
  const queries = calls.workiq.filter((c) => c.name === "retrieve").map((c) => c.args.query);
  assert.deepEqual(queries.slice(3), [prompt2, prompt2, prompt2]);
  const later = calls.model.slice(calls.model.findIndex((b) => JSON.stringify(b.input).includes(prompt2)));
  const firsts = later.filter((b) => !b.previous_response_id);
  assert.ok(firsts.length === 3 && firsts.every((b) => b.input[1].content === prompt2) && later.every((b) => !JSON.stringify(b.input).includes(prompt1)));
  console.log("Run 2 : nouveaux payloads émis avec le nouveau prompt (retrieve A/B/C et corps modèle)");

  await click("#profile"); await key("ArrowDown"); await key("Enter");
  await until(`document.getElementById('profile').value === 'finance-site'`, "changement de profil");
  await until(`!document.getElementById('stale').hidden && document.getElementById('profile-urls').innerText.includes('/sites/Finance')`, "profil → obsolète");
  console.log("Profil changé au clavier : URLs affichées, résultats obsolètes");

  await js(`document.getElementById('reset').focus()`); await key("Enter");
  await until(`document.getElementById('results').hidden`, "remise à zéro");
  assert.deepEqual(await (await fetch(`${appUrl}/api/runs/current`)).json(), { none: true });
  console.log("Effacer les résultats : UI vidée, traces supprimées côté serveur");

  // Deep synthetic case, picked from the native use-case selector (headless CDP cannot drive native <select> keys: choice simulated with a change event).
  const pick = (suffix) => js(`(() => { const s = document.getElementById("usecase"); s.focus(); s.value = [...s.options].find((o) => o.value.endsWith(${JSON.stringify("__S__")}))?.value ?? ""; s.dispatchEvent(new Event("change", { bubbles: true })); return s.value; })()`.replace("__S__", suffix));
  await pick("/q1");
  await until(`document.getElementById('usecase').value.endsWith('/q1') && document.getElementById('prompt').value.includes('N3')`, "question q1 choisie");
  await until(`(document.getElementById('run').focus(), document.activeElement?.id === 'run')`, "focus bouton Lancer"); await key("Enter"); await consent();
  await until(`['a','b','c'].every((k) => document.querySelector('#path-' + k + ' .path-state')?.textContent === 'Terminé') && !document.getElementById('evaluation').hidden && document.querySelector('#evaluation table')`, "évaluation FR");
  const evalFr = await js(`document.getElementById('evaluation').innerText`);
  assert.match(evalFr, /Cas synthétique/u); assert.match(evalFr, /Page\(s\) de référence\s+14/u);
  assert.match(evalFr, /C · Document complet/u);
  assert.match(evalFr, /Citation\s+≈ document sans page[\s\S]*≈ plage trop large[\s\S]*≈ plage trop large/u);
  assert.match(evalFr, /Précision des citations\s+0 pages citées\s+plage large : 25 pages \(plus de 5\)\s+plage large : 35 pages \(plus de 5\)/u);
  assert.match(evalFr, /Appels au LLM\s+2\s+\d+\s+3/u);
  assert.match(await js(`document.querySelector('#path-b .outcome ol.sources').innerText`), /\[1\] Northwind[^\n]*p\. [\d, ]*\b14\b/u);
  await shot("ui-deep-fr.png");
  console.log("Cas profond FR : question choisie dans le sélecteur, grille à 3 colonnes, B et C citent la page 14");

  // Multi-document question (Q6): trap and expected documents read / cited, per path.
  await pick("/q6");
  await until(`document.getElementById('usecase').value.endsWith('/q6') && document.getElementById('prompt').value.includes('Lyon')`, "question q6 choisie");
  await until(`(document.getElementById('run').focus(), document.activeElement?.id === 'run')`, "focus bouton Lancer"); await key("Enter"); await consent();
  await until(`document.getElementById('captured').innerText.includes('Lyon') && ['a','b','c'].every((k) => document.querySelector('#path-' + k + ' .path-state')?.textContent === 'Terminé') && document.querySelector('#evaluation table')`, "évaluation Q6");
  const evalQ6 = await js(`document.getElementById('evaluation').innerText`);
  assert.doesNotMatch(evalQ6, /Page\(s\) de référence/u);
  assert.match(evalQ6, /Documents attendus\s+Northwind - Avenant 2027-1[^\n]*\(p\. 2\)\s+Northwind - Grille[^\n]*\(p\. 1, 2\)\s+Northwind - Manuel[^\n]*\(p\. 16\)/u);
  assert.match(evalQ6, /Piège évité\s+✓ évité\s+✓ évité\s+✗ Ancien plafond 150 € présenté comme valable/u);
  assert.match(evalQ6, /Documents attendus : lus \/ cités\s+1\/3 document\(s\) attendu\(s\) cité\(s\)[\s\S]*3\/3 document\(s\) attendu\(s\) cité\(s\)[\s\S]*1\/3 document\(s\) attendu\(s\) cité\(s\)/u);
  assert.match(evalQ6, /Grille des zones et des approbateurs[^\n]*pages lues · cité, bonne page/u);
  assert.match(evalQ6, /Grille des zones et des approbateurs[^\n]*extrait seul · non cité/u);
  await shot("ui-multidoc-fr.png");
  console.log("Q6 multi-documents : piège évité par B, pris par C ; documents attendus lus/cités par parcours");

  // Export: content-free measures of every run of the server session, downloaded as JSON.
  await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: shotDir });
  for (const old of fs.readdirSync(shotDir).filter((n) => n.startsWith("workiq-mesures-"))) fs.rmSync(path.join(shotDir, old));
  await js(`document.getElementById('export').focus()`); await key("Enter");
  await until(`/Export téléchargé : \\d+ comparaison/u.test(document.getElementById('export-status').textContent)`, "export JSON");
  let file; for (let i = 0; i < 50 && !file; i++) { file = fs.readdirSync(shotDir).find((n) => /^workiq-mesures-.*\.json$/u.test(n)); if (!file) await wait(100); }
  assert.ok(file, "fichier exporté");
  const exported = JSON.parse(fs.readFileSync(path.join(shotDir, file), "utf8"));
  assert.equal(exported.kind, "workiq-demo-metrics");
  assert.ok(exported.runs.length >= 4 && exported.runs.at(-1).questionId === "q6");
  assert.equal(exported.runs.at(-1).paths.b.grade.documentsCited, 3);
  assert.ok(!JSON.stringify(exported).includes("Texte réel de la page"));
  console.log(`Export JSON téléchargé : ${exported.runs.length} comparaison(s), aucun contenu de document`);

  // FR/EN toggle: fixed texts switch, including past results; data stays as received.
  await js(`document.getElementById('lang-toggle').focus()`); await key("Enter");
  await until(`document.documentElement.lang === 'en' && ['a','b','c'].every((k) => document.querySelector('#path-' + k + ' .path-state')?.textContent === 'Done')`, "bascule EN");
  assert.equal(await js(`document.querySelector('h1').textContent`), "Generic grounding, agent or full document?");
  assert.match(await js(`document.querySelector('#path-b .path-body').innerText`), /Model turn 1[\s\S]*Tool call emitted by the model/u);
  assert.match(await js(`document.querySelector('#path-c').innerText`), /Full document[\s\S]*Pages read \/ sent · excerpts/u);
  assert.match(await js(`document.querySelector('.captured').innerText`), /What differs between the paths[\s\S]*not counted/u);
  assert.equal(await js(`document.getElementById('export').textContent.trim()`), "Export measures (JSON)");
  assert.match(await js(`document.getElementById('evaluation').innerText`), /Expected facts found[\s\S]*Trap avoided[\s\S]*Expected documents: read \/ cited/iu);
  assert.match(await js(`document.querySelector('#path-b .outcome').innerText`), /Total time[\s\S]*Characters sent to the LLM/iu);
  assert.match(await js(`document.querySelector('#path-b .timing').innerText`), /Time breakdown/iu);
  assert.equal(await js(`document.getElementById('lang-toggle').textContent`), "Français");
  const enOption = await js(`document.querySelector('#usecase optgroup').label`);
  assert.match(enOption, /^EN · Northwind Hospitality/u);
  await pick("-en/q3");
  await until(`document.getElementById('usecase').value.endsWith('-en/q3')`, "question EN q3");
  const enPrompt = await js(`document.getElementById('prompt').value`);
  await until(`(document.getElementById('run').focus(), document.activeElement?.id === 'run')`, "focus Run"); await key("Enter");
  await until(`document.getElementById('consent').dialog.open`, "dialogue EN");
  assert.match(await js(`document.getElementById('consent').innerText`), /Authorize this real comparison[\s\S]*without a location filter[\s\S]*I authorize sending/u);
  await consent();
  await until(`document.getElementById('captured').innerText.includes(${JSON.stringify(enPrompt)}) && ['a','b','c'].every((k) => document.querySelector('#path-' + k + ' .path-state')?.textContent === 'Done') && document.querySelector('#evaluation table') !== null`, "run EN");
  assert.match(await js(`document.getElementById('evaluation').innerText`), /Reference page\(s\)\s+31[\s\S]*C · Full document[\s\S]*LLM calls\s+2\s+\d+\s+3/u);
  calls = await recorded();
  const enBodies = calls.model.slice(calls.model.findIndex((b) => JSON.stringify(b.input).includes(enPrompt)));
  const enFirsts = enBodies.filter((b) => !b.previous_response_id);
  assert.ok(enFirsts.length === 3 && enFirsts.every((b) => b.input[1].content === enPrompt));
  await shot("ui-deep-en.png");
  console.log("Bascule EN : libellés, résultats passés, dialogue et grille en anglais ; run EN q3 : consignes modèle EN, grille à 3 colonnes");
  await js(`document.getElementById('lang-toggle').focus()`); await key("Enter");
  await until(`document.documentElement.lang === 'fr'`, "retour FR");
  await js(`document.getElementById('reset').focus()`); await key("Enter");
  await until(`document.getElementById('results').hidden`, "remise à zéro 2");

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send("Page.navigate", { url: `${appUrl}/?theme=dark` }); await wait(1200);
  await click("#prompt"); await js(`document.getElementById('prompt').focus()`); await send("Input.insertText", { text: prompt1 });
  await until(`(document.getElementById('run').focus(), document.activeElement?.id === 'run')`, "focus bouton Lancer"); await key("Enter"); await consent();
  await until(`['a','b','c'].every((k) => document.querySelector('#path-' + k + ' .path-state')?.textContent === 'Terminé')`, "run mobile");
  await js(`document.querySelectorAll('fluent-accordion-item').forEach((i) => i.expanded = true)`); await wait(200);
  const overflow = await js(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, theme: document.documentElement.dataset.theme })`);
  assert.ok(overflow.sw <= overflow.cw, JSON.stringify(overflow)); assert.equal(overflow.theme, "dark");
  await js(`document.querySelectorAll('fluent-accordion-item').forEach((i) => i.expanded = false)`); await wait(100);
  await shot("ui-mobile-dark.png");
  console.log("Mobile 390 px sombre : aucun débordement horizontal");

  const errors = events.filter((e) => e.method === "Runtime.exceptionThrown" || (e.method === "Log.entryAdded" && ["error", "warning"].includes(e.params.entry.level)) ||
    (e.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(e.params.type)));
  const external = events.filter((e) => e.method === "Network.requestWillBeSent" && !e.params.request.url.startsWith(appUrl) && !/^(data|about):/u.test(e.params.request.url));
  assert.equal(errors.length, 0, JSON.stringify(errors.map((e) => e.params)).slice(0, 1500));
  assert.equal(external.length, 0, JSON.stringify(external.map((e) => e.params.request.url)));
  console.log("0 erreur/avertissement (dont CSP), 0 requête navigateur hors serveur loopback");
} catch (error) {
  console.error(error); process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  edge.kill();
  setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }, 500);
}

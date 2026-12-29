"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const state = { status: null, run: null, polling: false, statusTimer: 0, profilesKey: "", useCases: [], lang: "fr" };

  // ---------- Fixed UI texts (FR/EN). The user's prompt and data from Work IQ, documents or the model are never translated. ----------
  const dict = {
    fr: {
      title: "Work IQ — démonstrateur grounding A/B",
      kicker: "Work IQ · Démonstrateur technique",
      switchLang: "English", switchLangLabel: "Switch the interface to English",
      loading: "Chargement…",
      h1: "Grounding générique, agent ou document complet&nbsp;?",
      intro: "Le même prompt passe en parallèle par trois agents réels : même modèle, même API Responses, même effort de raisonnement et mêmes limites (12 tours, 10 minutes, 5 documents). Seules leurs capacités changent. <strong>A</strong> n’a que <code>retrieve</code>, sans filtre de lieu, et répond avec les extraits indexés. <strong>B</strong> est l’agent du sample <code>workiq-scoped-retrieval</code> : skill SharePoint, <code>retrieve</code> dans le profil et <code>call_function</code> ; il choisit les pages à lire. <strong>C</strong> a <code>retrieve</code> dans le profil et <code>read_full_document</code>, qui renvoie toutes les pages des documents qu’il choisit.",
      configTitle: "Configuration et connexion",
      questionTitle: "Prompt et périmètre",
      usecaseLabel: "Question du cas d’usage profond (facultatif)",
      usecasePlaceholder: "Choisir une question de test…",
      usecaseHelp: "Cas synthétique : documents fictifs « Northwind » (manuel, avenant n° 1, grille des zones et des approbateurs) à déposer dans SharePoint. Q6 et Q7 exigent les trois documents et contiennent un piège (valeur remplacée par l’avenant). Une question de la grille active l’évaluation. Vous pouvez aussi saisir votre propre prompt.",
      promptLabel: "Prompt envoyé aux trois parcours",
      promptPlaceholder: "Ex. : Quelles sont les règles de remboursement des frais de repas et comment demander une exception ?",
      profileLabel: "Profil SharePoint pour les parcours B et C",
      truncatedDoc: "Document tronqué : le budget de contexte n’a pas permis de tout transmettre.",
      profilePlaceholder: "Choisir un profil autorisé",
      profileUrls: "Emplacements du profil sélectionné",
      run: "Lancer la comparaison", reset: "Effacer les résultats",
      stale: "Le prompt ou le profil a changé depuis cette comparaison : les résultats ci-dessous sont obsolètes et la comparaison est invalidée. Relancez pour comparer le nouveau prompt.",
      resultsTitle: "Comparaison",
      titleA: "Grounding générique",
      descA: "Agent avec un seul outil : Work IQ <code>retrieve</code>, <code>strategy: grounding</code>, <strong>sans filtre de lieu</strong> (un <code>items_by_url</code> demandé est retiré, visible dans la trace). Il peut reformuler et rappeler <code>retrieve</code> ; il répond à partir des extraits indexés et cite le document. Pas de skill.",
      titleB: "Agent du sample",
      descB: "Boucle modèle-outils du sample (MIT) : skill <code>workiq-sharepoint-retrieval</code>, outils <code>retrieve</code> et <code>call_function</code> limités à <code>get_site_key</code>, <code>semantic_search</code>, <code>get_table_of_contents</code> et <code>get_document_pages</code>. Garde-fous du sample : 12 tours, échéance de 10 minutes, 5 documents, avertissement si <code>retrieve</code> sort du profil. Les passages de <code>semantic_search</code> lui sont transmis comme pointeurs : 8 au plus, extrait de 600 caractères. Aucune sélection de pages côté serveur.",
      titleC: "Document complet",
      descC: "Agent avec <code>retrieve</code> limité au profil (<code>items_by_url</code> imposé) et l’outil local <code>read_full_document</code> : <code>get_document_pages</code> par lots de 25, toutes les pages du document choisi, renvoyées entières dans un budget de 600 000 caractères (« tronqué » s’il est atteint). L’agent décide quels documents lire en entier (5 au plus) ; aucune sélection de pages.",
      footer1: "<strong>Ce que montre cette page.</strong> Les requêtes Work IQ et les corps envoyés au modèle sont affichés tels qu’émis par le serveur local ; les extraits, passages et pages viennent des réponses reçues. Les contenus des documents sont des données non fiables, affichées comme texte. Ce démonstrateur ne reproduit pas le fonctionnement interne de Microsoft 365 Copilot.",
      footer2: "<strong>Périmètre ≠ permission.</strong> Le profil est un filtre de lieu demandé ; Work IQ applique les permissions Microsoft 365 du compte connecté. Les traces restent en mémoire du serveur local et sont effacées avec « Effacer les résultats » ou à l’arrêt.",
      footer3: "Interface : Web Components Fluent UI (<code>@fluentui/web-components</code> 3.3.0, MIT), servis localement · <a href=\"/LICENSES.txt\">licences</a>.",
      consentAria: "Autoriser la comparaison réelle",
      consentTitle: "Autoriser cette comparaison réelle",
      consent1: "Le parcours <strong>A</strong> lancera une recherche Work IQ <strong>sans filtre de lieu</strong> dans tout le contenu SharePoint et OneDrive que le compte <strong data-fill=\"user\"></strong> peut lire.",
      consent2: "Les agents <strong>B</strong> (skill SharePoint) et <strong>C</strong> (document complet) chercheront dans le profil <strong data-fill=\"profile\"></strong> ; B choisit ses pages, C lit en entier les documents qu’il choisit.",
      consent3: "Les réponses d’outils des trois agents (extraits de A, passages et pages de B, documents lus en entier par C) seront envoyées au modèle <strong data-fill=\"model\"></strong>. Les traces restent en mémoire sur ce poste.",
      consentPrompt: "Prompt autorisé&nbsp;: <span data-fill=\"prompt\"></span>",
      consentSearch: "J’autorise la recherche sans filtre de lieu du parcours A pour ce prompt.",
      consentModel: "J’autorise l’envoi des réponses d’outils (extraits, passages, pages) à l’endpoint de modèle indiqué.",
      cancel: "Annuler", consentGo: "Autoriser et lancer",
      // dynamic
      badgeUnreachable: "Serveur local injoignable", badgeDoubles: "Doubles de test · aucun appel réel",
      badgeLive: "Live · Work IQ et modèle réels", badgeSignin: "Live · connexion Microsoft 365 requise", badgeIncomplete: "Live · configuration incomplète",
      server: "Serveur", serverDown: "Injoignable : démarrez le serveur local",
      entra: "Entra / Work IQ", entraOk: "Application publique configurée (valeurs non affichées)", missing: (m) => `Manquant : ${m}`,
      model: "Modèle", on: (name, host) => `${name} sur ${host}`,
      profiles: "Profils SharePoint", profilesOk: (n, file) => `${n} profil(s) · ${file}`, noProfile: "Aucun profil",
      mode: "Mode", modeLive: "Live : appels réels uniquement, aucun repli simulé", modeDoubles: "Doubles de test (tests automatisés)",
      signout: "Se déconnecter", signedIn: "Connecté à Microsoft 365 : ",
      pending1: "Connexion déléguée en cours. Ouvrez ", pending2: " et saisissez le code :",
      codeExpires: (time) => `Le code expire à ${time}. Le jeton reste en mémoire du serveur local.`,
      signin: "Se connecter à Microsoft 365 (code d’appareil)", requestingCode: "Demande d’un code de connexion…",
      signedOut: "Non connecté. ", needSignin: "Aucun appel Work IQ n’est possible sans connexion.",
      stUnreachable: "Serveur local injoignable.", stIncomplete: "Configuration incomplète : aucun appel réel possible (voir ci-dessus).",
      stSignin: "Connectez-vous pour lancer une comparaison réelle.", stPrompt: "Saisissez un prompt (3 à 1000 caractères).",
      stReady: "Prêt : la comparaison demandera votre autorisation explicite.",
      stRunning: "Comparaison en cours : appels Work IQ et modèle réels…", stRunningDoubles: "Comparaison en cours (doubles de test)…",
      stDoneError: (e) => `Comparaison terminée avec erreur : ${e}`, stDone: "Comparaison terminée. Les traces restent en mémoire du serveur local.",
      stLaunched: "Comparaison lancée.", stRefused: (e) => `Lancement refusé : ${e}`, stPollStopped: (e) => `Suivi interrompu : ${e}`,
      kinds: { excerpt: "Extrait indexé", passage: "Passage (pointeur)", page: "Texte de page lu", "site-key": "Clé de site", toc: "Sommaire", "tool-text": "Texte d’outil" },
      stepStates: { running: "en cours…", done: "terminé", error: "erreur", skipped: "non exécuté" },
      pathStates: { running: "En cours…", done: "Terminé", error: "Erreur", "no-context": "Arrêté : aucun contexte (voir l’étape)" },
      origins: { designated: "page désignée", located: "page localisée par passage", adjacent: "page adjacente", fallback: "repli", full: "document complet" },
      originsBlock: { designated: "bloc désigné", located: "bloc localisé par passage", adjacent: "bloc adjacent", fallback: "repli", full: "document complet" },
      score: "score", source: "source", truncated: " (tronqué pour le modèle)", page: "p.",
      wqRequest: "Requête Work IQ envoyée (transport MCP)", wqError: "Erreur de transport Work IQ", wqResponse: "Réponse Work IQ reçue (transport MCP)",
      modelBody: (endpoint) => `Corps envoyé au modèle (${endpoint})`, modelResponse: (status) => `Réponse du modèle${status ? ` (HTTP ${status})` : ""}`,
      truncatedDisplay: (n) => `… [affichage tronqué à ${n} caractères]`,
      effort: "Effort de raisonnement (défaut du déploiement)", searchQuery: "Requête de recherche", context: "Contexte", locationFilter: "Filtre de lieu", duration: "Durée",
      groundingReceived: "Grounding reçu",
      answerRunning: "Réponse en cours…", noAnswerError: (e) => `Pas de réponse : ${e}`, pathFailed: "le parcours a échoué",
      noAnswerContext: "Pas de réponse : aucun contexte n’a été transmis au modèle (voir l’étape d’arrêt dans le détail).",
      notMeasured: "non mesuré (run antérieur à la mesure)", chars: (n) => `${n} caractères`, zeroChars: "0 caractère (modèle non appelé)",
      agentAnswer: "Réponse de l’agent", totalTime: "Temps total", running: "en cours…",
      totalTimeHelp: "Mesuré par le serveur, du lancement de la comparaison à la réponse finale de ce parcours. Le chronomètre démarre avant l’ouverture de la connexion Work IQ partagée, qui est donc incluse. Il n’inclut pas le temps qu’un orchestrateur réel passerait à choisir la stratégie de recherche avant de la démarrer. A, B et C tournent en parallèle.",
      llmHelpAgent: (n) => `Cumul de tous les appels : consignes et schémas d’outils, historique renvoyé s’il y en a, et nouveau contenu (question, appels et réponses d’outils, dont ${n} de réponses d’outils).`,
      llmCalls: "Appels au LLM", maxSearchesLabel: "Recherches max par parcours",
      maxSearchesHelp: "Même plafond pour A, B et C. Comptent comme recherches : retrieve (A, B, C) et semantic_search (B). Ne comptent pas : clé du site, table des matières, lecture de pages ou de document complet. Au-delà, l’outil n’appelle plus Work IQ et répond au modèle « limite de recherches atteinte, réponds avec ce que tu as ».",
      searchesLine: (n, max, refused) => `Recherches : ${n} sur ${max} autorisée(s)${refused ? ` · ${refused} refusée(s) par le plafond` : " · aucune refusée"}`, pagesMetric: "Pages lues / transmises · extraits",
      pagesValue: (read, sent) => `${read} lue(s) / ${sent} transmise(s)`, pagesNone: "aucune page lue",
      pagesHelpB: "Pages demandées par l’agent via get_document_pages ; leur texte lui revient tel quel dans la réponse d’outil.",
      pagesHelpC: "Pages des documents que l’agent a choisi de lire en entier, transmises entières dans le budget.", pagesHelpA: "A ne lit pas de pages : il reçoit des extraits indexés.",
      agentLine: (turns, calls, warn) => `${turns} tour(s) du modèle · ${calls} appel(s) d’outil${warn ? ` · ${warn} retrieve hors profil (signalé)` : ""}`,
      stopped: { turns: "Arrêt à la limite de 12 tours du sample", deadline: "Arrêt à l’échéance du sample" },
      turnHead: (n) => `Tour ${n} du modèle`, toolArgs: "Arguments émis par le modèle", toolResult: "Réponse d’outil renvoyée au modèle (déballée)",
      truncatedDoc: "Tronqué : le budget de contexte du document complet a été atteint, des pages lues n’ont pas été transmises.",
      filesOf: (k) => `Documents trouvés par ${k}`, onlyScoped: "Trouvés par B ou C (profil) et pas par A", outOfScopeBC: (b, c) => `Résultats hors profil : B ${b} (signalés), C ${c} (non lus)`,
      readingTitle: "Pages lues et transmises par document", docPages: (kind, read, rc, sent, sc) => `${kind} lu(e)s ${read} (${rc} caractères) · transmis(es) ${sent} (${sc} caractères)`,
      pagesWord: "pages", blocksWord: "blocs Work IQ",
      llmChars: "Caractères envoyés au LLM",
      llmHelp: (n) => `Contenu des messages système + utilisateur réellement émis (consignes, question et sources, dont ${n} de sources).`,
      llmHelpNone: "Total des messages émis vers le modèle pour ce parcours.",
      fedSummary: (n, c) => `${n} source(s) citée(s), ${c} caractères de grounding transmis au modèle`, noFed: "Aucune source transmise au modèle",
      detail: "Détail du parcours", fedTitle: "Grounding transmis au modèle", excerptShort: "Extrait", pageShort: (p) => `Page ${p}`, blockShort: (n, of) => `Bloc Work IQ ${n}${of ? `/${of}` : ""}`, section: "section", blocksOf: (blocks, scanned) => ` — blocs Work IQ transmis ${blocks} (sur ${scanned} lu(s) ; fichier hors PDF : blocs ≠ pages imprimées)`,
      timing: "Répartition du temps", timingHelp: "Début et durée de chaque appel depuis le lancement, mesurés par le serveur. Les étapes parallèles se chevauchent : leurs durées ne s’additionnent pas.",
      timingStep: "Étape", timingStart: "Début", timingDuration: "Durée",
      gainsTitle: "Ce qu’on récupère en plus", inProgress: " Comparaison en cours…",
      invalidated: "Comparaison invalidée : le prompt ou le profil affiché ne correspond plus à ces résultats.",
      noSummary: "Pas de synthèse : un parcours a échoué avant la fin.",
      noExtra: "Aucun apport supplémentaire mesuré", differences: "Différences mesurées",
      gainsHelp: "Hors cas d’usage noté, l’application mesure les documents, les pages, le temps et le volume transmis ; elle ne juge pas l’exactitude des réponses.",
      change1: "Filtre de lieu (A sans filtre ↔ B et C dans le profil)", seenBoth: "Vus par A et B", onlyA: "Seulement dans A (sans filtre)", onlyB: "Seulement dans B (profil)",
      others: (n) => `… ${n} autre(s)`, none: "Aucun", outOfScope: (n) => `Résultats de B hors profil (signalés, non lus) : ${n}`,
      change2: "Lecture des pages (B : choix de l’agent ; C : document complet)",
      captured: "Prompt capturé", profileB: "Profil (B et C)", modelAB: "Modèle (A, B et C)", modeLiveRun: "Live : Work IQ et modèle réels",
      modeDoublesRun: "Doubles de test : aucun appel réel", timestamp: "Horodatage", ongoing: " (en cours)", runLang: "Langue des consignes au modèle",
      evalTitle: "Évaluation sur la grille du cas d’usage", synthetic: "Cas synthétique",
      evalHelp: "Critères principaux : faits attendus présents dans la réponse et citation de la bonne page (PDF) ou de la bonne section (fichier hors PDF, découpé en blocs Work IQ). Le temps et les caractères envoyés au LLM sont des coûts, pas des scores : plus de texte n’est pas un gain en soi. Une citation de plus de 5 pages dans un même document est jugée « plage trop large », même si elle contient la bonne page.",
      evalNone: "Prompt hors grille : pas d’évaluation automatique. Choisissez une question du cas d’usage pour noter A, B et C.",
      expected: "Réponse attendue", expectedPages: "Page(s) de référence", expectedSections: "Section(s) de référence", criterion: "Critère",
      factsFound: "Faits attendus trouvés", citation: "Citation", found: "trouvé", missingFact: "absent",
      verdicts: { "right-page": "✓ bonne page", "wide-range": "≈ plage trop large", "right-section": "✓ bonne section", "wrong-page": "✗ mauvaise page", "wrong-section": "✗ autre section", "location-na": "— emplacement non applicable", "doc-no-page": "≈ document sans page", "other-doc": "✗ autre document", none: "✗ aucune citation" },
      evalLimits: "Notation automatique : recherche des valeurs attendues dans la réponse (variantes de notation tolérées) et des pages citées via [n]. Elle ne vérifie pas le raisonnement.",
      citedPages: (p) => `pages citées : ${p}`, citedSections: (s) => `sections citées : ${s}`,
      evidence: "La source citée contient la réponse", yes: "✓ oui", no: "✗ non",
      precisionRow: "Précision des citations", precisionValue: (n) => n === 1 ? "1 page citée" : `${n} pages citées`, precisionWide: (n, max) => `plage large : ${n} pages (plus de ${max})`,
      precisionHelp: (max) => `Nombre de pages citées dans le document de référence. Au-delà de ${max} pages, une plage qui contient la bonne page n’est pas comptée comme « bonne page ».`,
      citedWide: (p) => `cité sur une plage trop large (p. ${p})`,
      windowOf: (r, n, block) => `extrait ${block ? "du bloc" : "de la page"} : caractères ${r} sur ${n}`,
      diffTitle: "Ce qui diffère entre les parcours",
      diffList: "<li><strong>Commun</strong> : même modèle, même API Responses, même effort de raisonnement, mêmes limites (12 tours, 10 minutes, 5 documents, plafond de recherches choisi), appels d’outils d’un même tour exécutés en parallèle, même format de réponse ; état de conversation chaîné par <code>previous_response_id</code>.</li><li><strong>A</strong> : <code>retrieve</code> seul, <strong>sans filtre de lieu</strong> ; pas de skill.</li><li><strong>B</strong> : <code>retrieve</code> dans le profil, <code>call_function</code> (4 fonctions SharePoint) et la skill du sample.</li><li><strong>C</strong> : <code>retrieve</code> imposé au profil et <code>read_full_document</code> (document entier).</li><li><strong>Temps</strong> : chronomètre lancé au démarrage de la comparaison, connexion Work IQ partagée incluse. Le temps qu’un orchestrateur passerait à choisir la stratégie de recherche avant de la démarrer n’est pas compté.</li>",
      exportMetrics: "Exporter les mesures (JSON)",
      exportHelp: "Toutes les comparaisons de cette session serveur : question, parcours, faits trouvés, piège, documents lus et cités, temps, caractères, jetons, crédits Work IQ, appels au LLM et d’outils, pages lues. Aucun contenu de document.",
      exportDone: (n) => `Export téléchargé : ${n} comparaison(s).`, exportFailed: (e) => `Export impossible : ${e}`,
      workiqCredits: "Crédits Work IQ",
      creditsValue: (c, n) => `${c} crédit(s) · ${n} action(s) Work IQ`,
      creditsHelp: "0,1 crédit par appel envoyé à Work IQ (retrieve, chaque call_function, chaque lot de pages de read_full_document) ; recherche refusée par le plafond : 0. Appels au modèle facturés à part, non comptés. ask n’est pas utilisé (tarif différent). Taux supposé : vérifiez la tarification Work IQ actuelle.",
      stepCredits: "Coût Work IQ", stepCreditsValue: (c) => `${c} crédit`, stepCreditsNone: "0 (aucun appel Work IQ)",
      tokens: "Jetons (usage renvoyé par l’API)", tokensValue: (i, c, o) => `${i} en entrée (dont ${c} en cache) · ${o} en sortie`, tokensNone: "non renvoyé par l’API",
      stateChained: "État par previous_response_id : seul le nouveau contenu est transmis à chaque tour. Le modèle traite toujours le contexte complet (éventuellement en cache) : les jetons facturés ne baissent pas forcément.",
      stateReplay: "Historique complet renvoyé à chaque tour.",
      excerptsValue: (n) => `${n} extrait(s) indexé(s) reçu(s)`,
      sentBreakdown: (tot, b, h, n) => `Transmis : ${tot} caractères = base ${b} (consignes et schémas d’outils) + historique renvoyé ${h} + nouveau contenu ${n}`,
      chainedTag: " · previous_response_id", turnTokens: (i, c, o) => `Jetons : ${i} en entrée (dont ${c} en cache), ${o} en sortie`,
      trapRow: "Piège évité", trapOk: "✓ évité", trapKo: (label) => `✗ ${label}`,
      docsRow: "Documents attendus : lus / cités", docsCount: (n, m) => `${n}/${m} document(s) attendu(s) cité(s)`,
      readHow: { pages: "pages lues", excerpt: "extrait seul", none: "non lu" }, citedRight: "cité, bonne page", citedWrong: (p) => `cité${p ? ` (p. ${p})` : ""}, pas la page attendue`, notCited: "non cité",
      expectedDocs: "Documents attendus", docExpected: (name, pages) => `${name} (p. ${pages})`,
    },
    en: {
      title: "Work IQ — A/B grounding demonstrator",
      kicker: "Work IQ · Technical demonstrator",
      switchLang: "Français", switchLangLabel: "Passer l’interface en français",
      loading: "Loading…",
      h1: "Generic grounding, agent or full document?",
      intro: "The same prompt goes through three real agents in parallel: same model, same Responses API, same reasoning effort and same limits (12 turns, 10 minutes, 5 documents). Only their capabilities differ. <strong>A</strong> only has <code>retrieve</code>, without a location filter, and answers from the indexed excerpts. <strong>B</strong> is the agent of the <code>workiq-scoped-retrieval</code> sample: SharePoint skill, <code>retrieve</code> within the profile and <code>call_function</code>; it chooses which pages to read. <strong>C</strong> has <code>retrieve</code> within the profile and <code>read_full_document</code>, which returns every page of the documents it chooses.",
      configTitle: "Configuration and sign-in",
      questionTitle: "Prompt and scope",
      usecaseLabel: "Deep use-case question (optional)",
      usecasePlaceholder: "Pick a test question…",
      usecaseHelp: "Synthetic case: fictitious “Northwind” documents (manual, Amendment No. 1, zones and approvers grid) to upload to SharePoint. Q6 and Q7 need all three documents and contain a trap (a value replaced by the amendment). A question from the grid enables grading. You can also type your own prompt.",
      promptLabel: "Prompt sent to the three paths",
      promptPlaceholder: "E.g.: What are the meal expense rules and how do I request an exception?",
      profileLabel: "SharePoint profile for paths B and C",
      truncatedDoc: "Document truncated: the context budget did not allow sending all of it.",
      profilePlaceholder: "Pick an allowed profile",
      profileUrls: "Locations of the selected profile",
      run: "Run the comparison", reset: "Clear results",
      stale: "The prompt or profile changed since this comparison: the results below are outdated and the comparison is invalidated. Run again to compare the new prompt.",
      resultsTitle: "Comparison",
      titleA: "Generic grounding",
      descA: "Agent with a single tool: Work IQ <code>retrieve</code>, <code>strategy: grounding</code>, <strong>without a location filter</strong> (a requested <code>items_by_url</code> is removed, visible in the trace). It can rephrase and call <code>retrieve</code> again; it answers from the indexed excerpts and cites the document. No skill.",
      titleB: "Sample agent",
      descB: "The sample’s model-tool loop (MIT): <code>workiq-sharepoint-retrieval</code> skill, <code>retrieve</code> and <code>call_function</code> tools limited to <code>get_site_key</code>, <code>semantic_search</code>, <code>get_table_of_contents</code> and <code>get_document_pages</code>. Sample guards: 12 turns, 10-minute deadline, 5 documents, warning when <code>retrieve</code> leaves the profile. <code>semantic_search</code> passages reach it as pointers: 8 at most, 600-character excerpt. No server-side page selection.",
      titleC: "Full document",
      descC: "Agent with <code>retrieve</code> limited to the profile (<code>items_by_url</code> enforced) and the local <code>read_full_document</code> tool: <code>get_document_pages</code> in batches of 25, every page of the chosen document, returned whole within a 600,000-character budget (“truncated” if reached). The agent decides which documents to read in full (5 at most); no page selection.",
      footer1: "<strong>What this page shows.</strong> Work IQ requests and model request bodies are shown as emitted by the local server; excerpts, passages and pages come from the responses received. Document content is untrusted data, rendered as text. This demonstrator does not reproduce the internals of Microsoft 365 Copilot.",
      footer2: "<strong>Scope ≠ permission.</strong> The profile is a requested location filter; Work IQ enforces the signed-in account’s Microsoft 365 permissions. Traces stay in the local server’s memory and are erased with “Clear results” or on shutdown.",
      footer3: "UI: Fluent UI Web Components (<code>@fluentui/web-components</code> 3.3.0, MIT), served locally · <a href=\"/LICENSES.txt\">licenses</a>.",
      consentAria: "Authorize the real comparison",
      consentTitle: "Authorize this real comparison",
      consent1: "Path <strong>A</strong> will run a Work IQ search <strong>without a location filter</strong> across all SharePoint and OneDrive content that <strong data-fill=\"user\"></strong> can read.",
      consent2: "Agents <strong>B</strong> (SharePoint skill) and <strong>C</strong> (full document) will search the profile <strong data-fill=\"profile\"></strong>; B chooses its pages, C reads in full the documents it chooses.",
      consent3: "The three agents’ tool results (A’s excerpts, B’s passages and pages, documents C reads in full) will be sent to the model <strong data-fill=\"model\"></strong>. Traces stay in memory on this machine.",
      consentPrompt: "Authorized prompt: <span data-fill=\"prompt\"></span>",
      consentSearch: "I authorize path A’s search without a location filter for this prompt.",
      consentModel: "I authorize sending the tool results (excerpts, passages, pages) to the model endpoint shown.",
      cancel: "Cancel", consentGo: "Authorize and run",
      badgeUnreachable: "Local server unreachable", badgeDoubles: "Test doubles · no real call",
      badgeLive: "Live · real Work IQ and model", badgeSignin: "Live · Microsoft 365 sign-in required", badgeIncomplete: "Live · incomplete configuration",
      server: "Server", serverDown: "Unreachable: start the local server",
      entra: "Entra / Work IQ", entraOk: "Public client app configured (values hidden)", missing: (m) => `Missing: ${m}`,
      model: "Model", on: (name, host) => `${name} on ${host}`,
      profiles: "SharePoint profiles", profilesOk: (n, file) => `${n} profile(s) · ${file}`, noProfile: "No profile",
      mode: "Mode", modeLive: "Live: real calls only, no simulated fallback", modeDoubles: "Test doubles (automated tests)",
      signout: "Sign out", signedIn: "Signed in to Microsoft 365: ",
      pending1: "Delegated sign-in in progress. Open ", pending2: " and enter the code:",
      codeExpires: (time) => `The code expires at ${time}. The token stays in the local server’s memory.`,
      signin: "Sign in to Microsoft 365 (device code)", requestingCode: "Requesting a sign-in code…",
      signedOut: "Signed out. ", needSignin: "No Work IQ call is possible without signing in.",
      stUnreachable: "Local server unreachable.", stIncomplete: "Incomplete configuration: no real call possible (see above).",
      stSignin: "Sign in to run a real comparison.", stPrompt: "Enter a prompt (3 to 1000 characters).",
      stReady: "Ready: the comparison will ask for your explicit authorization.",
      stRunning: "Comparison running: real Work IQ and model calls…", stRunningDoubles: "Comparison running (test doubles)…",
      stDoneError: (e) => `Comparison finished with an error: ${e}`, stDone: "Comparison finished. Traces stay in the local server’s memory.",
      stLaunched: "Comparison started.", stRefused: (e) => `Launch refused: ${e}`, stPollStopped: (e) => `Tracking interrupted: ${e}`,
      kinds: { excerpt: "Indexed excerpt", passage: "Passage (pointer)", page: "Page text read", "site-key": "Site key", toc: "Table of contents", "tool-text": "Tool text" },
      stepStates: { running: "running…", done: "done", error: "error", skipped: "not run" },
      pathStates: { running: "Running…", done: "Done", error: "Error", "no-context": "Stopped: no context (see the step)" },
      origins: { designated: "designated page", located: "page located by passage", adjacent: "adjacent page", fallback: "fallback", full: "full document" },
      originsBlock: { designated: "designated block", located: "block located by passage", adjacent: "adjacent block", fallback: "fallback", full: "full document" },
      score: "score", source: "source", truncated: " (truncated for the model)", page: "p.",
      wqRequest: "Work IQ request sent (MCP transport)", wqError: "Work IQ transport error", wqResponse: "Work IQ response received (MCP transport)",
      modelBody: (endpoint) => `Body sent to the model (${endpoint})`, modelResponse: (status) => `Model response${status ? ` (HTTP ${status})` : ""}`,
      truncatedDisplay: (n) => `… [display truncated at ${n} characters]`,
      effort: "Reasoning effort (deployment default)", searchQuery: "Search query", context: "Context", locationFilter: "Location filter", duration: "Duration",
      groundingReceived: "Grounding received",
      answerRunning: "Answer in progress…", noAnswerError: (e) => `No answer: ${e}`, pathFailed: "the path failed",
      noAnswerContext: "No answer: no context was sent to the model (see the stopping step in the detail).",
      notMeasured: "not measured (run predates the measure)", chars: (n) => `${n} characters`, zeroChars: "0 characters (model not called)",
      agentAnswer: "Agent answer", totalTime: "Total time", running: "running…",
      totalTimeHelp: "Measured by the server, from the comparison launch to this path’s final answer. The clock starts before the shared Work IQ connection is opened, so that connection is included. It excludes the time a real orchestrator would spend choosing the search strategy before starting it. A, B and C run in parallel.",
      llmHelpAgent: (n) => `Total over every call: instructions and tool schemas, history resent if any, and new content (question, tool calls and tool results, including ${n} of tool results).`,
      llmCalls: "LLM calls", maxSearchesLabel: "Max searches per path",
      maxSearchesHelp: "Same cap for A, B and C. Counted as searches: retrieve (A, B, C) and semantic_search (B). Not counted: site key, table of contents, reading pages or a full document. Beyond it, the tool no longer calls Work IQ and tells the model “search limit reached, answer with what you have”.",
      searchesLine: (n, max, refused) => `Searches: ${n} of ${max} allowed${refused ? ` · ${refused} refused by the cap` : " · none refused"}`, pagesMetric: "Pages read / sent · excerpts",
      pagesValue: (read, sent) => `${read} read / ${sent} sent`, pagesNone: "no page read",
      pagesHelpB: "Pages the agent requested with get_document_pages; their text comes back to it as-is in the tool result.",
      pagesHelpC: "Pages of the documents the agent chose to read in full, sent whole within the budget.", pagesHelpA: "A reads no pages: it receives indexed excerpts.",
      agentLine: (turns, calls, warn) => `${turns} model turn(s) · ${calls} tool call(s)${warn ? ` · ${warn} retrieve outside the profile (flagged)` : ""}`,
      stopped: { turns: "Stopped at the sample’s 12-turn limit", deadline: "Stopped at the sample’s deadline" },
      turnHead: (n) => `Model turn ${n}`, toolArgs: "Arguments emitted by the model", toolResult: "Tool result returned to the model (unwrapped)",
      truncatedDoc: "Truncated: the full-document context budget was reached, some pages read were not sent.",
      filesOf: (k) => `Documents found by ${k}`, onlyScoped: "Found by B or C (profile) and not by A", outOfScopeBC: (b, c) => `Results outside the profile: B ${b} (flagged), C ${c} (not read)`,
      readingTitle: "Pages read and sent per document", docPages: (kind, read, rc, sent, sc) => `${kind} read ${read} (${rc} characters) · sent ${sent} (${sc} characters)`,
      pagesWord: "pages", blocksWord: "Work IQ blocks",
      llmChars: "Characters sent to the LLM",
      llmHelp: (n) => `Content of the system + user messages actually emitted (instructions, question and sources, including ${n} of sources).`,
      llmHelpNone: "Total of the messages emitted to the model for this path.",
      fedSummary: (n, c) => `${n} cited source(s), ${c} characters of grounding sent to the model`, noFed: "No source sent to the model",
      detail: "Path detail", fedTitle: "Grounding sent to the model", excerptShort: "Excerpt", pageShort: (p) => `Page ${p}`, blockShort: (n, of) => `Work IQ block ${n}${of ? `/${of}` : ""}`, section: "section", blocksOf: (blocks, scanned) => ` — Work IQ blocks sent ${blocks} (out of ${scanned} read; non-PDF file: blocks ≠ printed pages)`,
      timing: "Time breakdown", timingHelp: "Start and duration of each call since launch, measured by the server. Parallel steps overlap: their durations do not add up.",
      timingStep: "Step", timingStart: "Start", timingDuration: "Duration",
      gainsTitle: "What we get in addition", inProgress: " Comparison running…",
      invalidated: "Comparison invalidated: the displayed prompt or profile no longer matches these results.",
      noSummary: "No summary: a path failed before the end.",
      noExtra: "No measured extra", differences: "Measured differences",
      gainsHelp: "Outside a graded use case, the application measures documents, pages, time and volume sent; it does not judge answer accuracy.",
      change1: "Location filter (A without filter ↔ B and C within the profile)", seenBoth: "Seen by A and B", onlyA: "Only in A (no filter)", onlyB: "Only in B (profile)",
      others: (n) => `… ${n} more`, none: "None", outOfScope: (n) => `B results out of profile (flagged, not read): ${n}`,
      change2: "Page reading (B: the agent’s choice; C: full document)",
      captured: "Captured prompt", profileB: "Profile (B and C)", modelAB: "Model (A, B and C)", modeLiveRun: "Live: real Work IQ and model",
      modeDoublesRun: "Test doubles: no real call", timestamp: "Timestamp", ongoing: " (running)", runLang: "Language of model instructions",
      evalTitle: "Grading against the use-case grid", synthetic: "Synthetic case",
      evalHelp: "Main criteria: expected facts present in the answer and citation of the right page (PDF) or the right section (non-PDF file, split into Work IQ blocks). Time and characters sent to the LLM are costs, not scores: more text is not a gain in itself. A citation of more than 5 pages in one document is judged “range too wide”, even when it contains the right page.",
      evalNone: "Prompt not in the grid: no automatic grading. Pick a use-case question to grade A, B and C.",
      expected: "Expected answer", expectedPages: "Reference page(s)", expectedSections: "Reference section(s)", criterion: "Criterion",
      factsFound: "Expected facts found", citation: "Citation", found: "found", missingFact: "missing",
      verdicts: { "right-page": "✓ right page", "wide-range": "≈ range too wide", "right-section": "✓ right section", "wrong-page": "✗ wrong page", "wrong-section": "✗ other section", "location-na": "— location not applicable", "doc-no-page": "≈ document without page", "other-doc": "✗ other document", none: "✗ no citation" },
      evalLimits: "Automatic grading: looks for the expected values in the answer (notation variants tolerated) and for the pages cited via [n]. It does not check the reasoning.",
      citedPages: (p) => `cited pages: ${p}`, citedSections: (s) => `cited sections: ${s}`,
      evidence: "The cited source contains the answer", yes: "✓ yes", no: "✗ no",
      precisionRow: "Citation precision", precisionValue: (n) => n === 1 ? "1 page cited" : `${n} pages cited`, precisionWide: (n, max) => `wide range: ${n} pages (more than ${max})`,
      precisionHelp: (max) => `Number of pages cited in the reference document. Beyond ${max} pages, a range that contains the right page does not count as “right page”.`,
      citedWide: (p) => `cited over a range too wide (p. ${p})`,
      windowOf: (r, n, block) => `${block ? "block" : "page"} excerpt: characters ${r} of ${n}`,
      diffTitle: "What differs between the paths",
      diffList: "<li><strong>Common</strong>: same model, same Responses API, same reasoning effort, same limits (12 turns, 10 minutes, 5 documents, chosen search cap), tool calls of one turn run in parallel, same answer format; conversation state chained with <code>previous_response_id</code>.</li><li><strong>A</strong>: <code>retrieve</code> only, <strong>without a location filter</strong>; no skill.</li><li><strong>B</strong>: <code>retrieve</code> within the profile, <code>call_function</code> (4 SharePoint functions) and the sample’s skill.</li><li><strong>C</strong>: <code>retrieve</code> forced to the profile and <code>read_full_document</code> (whole document).</li><li><strong>Time</strong>: the clock starts at the comparison launch, shared Work IQ connection included. The time an orchestrator would spend choosing the search strategy before starting it is not counted.</li>",
      exportMetrics: "Export measures (JSON)",
      exportHelp: "Every comparison of this server session: question, path, facts found, trap, documents read and cited, time, characters, tokens, Work IQ credits, LLM and tool calls, pages read. No document content.",
      exportDone: (n) => `Export downloaded: ${n} comparison(s).`, exportFailed: (e) => `Export failed: ${e}`,
      workiqCredits: "Work IQ credits",
      creditsValue: (c, n) => `${c} credit(s) · ${n} Work IQ action(s)`,
      creditsHelp: "0.1 credit per call sent to Work IQ (retrieve, each call_function, each read_full_document page batch); a search refused by the cap costs 0. Model calls are billed separately and not counted. ask is not used (priced differently). Assumed rate: check current Work IQ pricing.",
      stepCredits: "Work IQ cost", stepCreditsValue: (c) => `${c} credit`, stepCreditsNone: "0 (no Work IQ call)",
      tokens: "Tokens (usage reported by the API)", tokensValue: (i, c, o) => `${i} input (${c} cached) · ${o} output`, tokensNone: "not reported by the API",
      stateChained: "State via previous_response_id: only new content is sent each turn. The model still processes the full context (possibly cached), so billed tokens do not necessarily drop.",
      stateReplay: "Whole history resent every turn.",
      excerptsValue: (n) => `${n} indexed excerpt(s) received`,
      sentBreakdown: (tot, b, h, n) => `Sent: ${tot} characters = base ${b} (instructions and tool schemas) + history resent ${h} + new content ${n}`,
      chainedTag: " · previous_response_id", turnTokens: (i, c, o) => `Tokens: ${i} input (${c} cached), ${o} output`,
      trapRow: "Trap avoided", trapOk: "✓ avoided", trapKo: (label) => `✗ ${label}`,
      docsRow: "Expected documents: read / cited", docsCount: (n, m) => `${n}/${m} expected document(s) cited`,
      readHow: { pages: "pages read", excerpt: "excerpt only", none: "not read" }, citedRight: "cited, right page", citedWrong: (p) => `cited${p ? ` (p. ${p})` : ""}, not the expected page`, notCited: "not cited",
      expectedDocs: "Expected documents", docExpected: (name, pages) => `${name} (p. ${pages})`,
    },
  };
  const t = (key, ...args) => { const v = dict[state.lang][key] ?? dict.fr[key]; return typeof v === "function" ? v(...args) : v; };
  /** Server texts come as { fr, en }; runs from before the bilingual server are plain strings. */
  const tl = (value) => value && typeof value === "object" ? value[state.lang] ?? value.fr : value ?? "";
  const locale = () => state.lang === "en" ? "en-US" : "fr-FR";

  /** Builds DOM with textContent only: every value from Work IQ, documents or the model is untrusted text. */
  function el(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs ?? {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const kid of kids.flat()) if (kid !== undefined && kid !== null && kid !== false) node.append(kid);
    return node;
  }

  const clean = (...kids) => kids.flat(Infinity).filter((kid) => kid !== undefined && kid !== null && kid !== false);
  const fill = (node, ...kids) => node.replaceChildren(...clean(kids));

  function link(url, text) {
    if (typeof url === "string" && /^https:\/\/[^\s]+$/u.test(url)) {
      return el("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: text ?? url });
    }
    return el("span", { text: text ?? url ?? "" });
  }

  function json(label, value) {
    let text = JSON.stringify(value, null, 2) ?? String(value);
    const limit = 200_000;
    if (text.length > limit) text = `${text.slice(0, limit)}\n${t("truncatedDisplay", limit)}`;
    return el("fluent-accordion-item", {}, el("span", { slot: "heading", text: label }),
      el("pre", { tabindex: "0" }, el("code", { text })));
  }

  async function api(path, options = {}) {
    const headers = { "x-demo-csrf": state.status?.csrf ?? "" };
    if (options.body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(path, { method: options.method ?? "GET", headers, cache: "no-store",
      body: options.body === undefined ? undefined : JSON.stringify(options.body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `HTTP ${response.status}`);
    return data;
  }

  const normalize = (text) => text.replace(/\r\n?/gu, "\n").trim();
  const promptValue = () => normalize($("prompt").value ?? "");
  const profileValue = () => $("profile").value || "";
  const profiles = () => state.status?.config.scopes.profiles ?? [];
  const signedIn = () => state.status?.auth.state === "signed-in";
  const running = () => state.run?.status === "running";
  const nf = () => new Intl.NumberFormat(locale());
  const seconds = (ms) => `${new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / 1000)} s`;

  function setStatus(text) {
    $("status").textContent = text;
  }

  // ---------- Language ----------
  function applyStaticTexts() {
    document.documentElement.lang = state.lang;
    document.title = t("title");
    // Trusted constant markup from `dict` only; never data.
    for (const node of document.querySelectorAll("[data-i18n-html]")) node.innerHTML = t(node.dataset.i18nHtml);
    for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
    for (const node of document.querySelectorAll("[data-i18n-placeholder]")) node.setAttribute("placeholder", t(node.dataset.i18nPlaceholder));
    for (const node of document.querySelectorAll("[data-i18n-aria]")) node.setAttribute("aria-label", t(node.dataset.i18nAria));
    const toggle = $("lang-toggle");
    toggle.textContent = t("switchLang");
    toggle.setAttribute("aria-label", t("switchLangLabel"));
    toggle.setAttribute("lang", state.lang === "fr" ? "en" : "fr");
    fillConsent();
  }

  function setLang(lang) {
    state.lang = lang === "en" ? "en" : "fr";
    try { localStorage.setItem("workiq-demo-lang", state.lang); } catch { /* storage unavailable: session-only choice */ }
    applyStaticTexts();
    renderBadge();
    renderConfig();
    renderAuth();
    renderUseCases();
    renderRun();
    updateControls();
  }

  // ---------- Status, config, auth ----------
  function renderBadge() {
    const badge = $("mode-badge");
    const s = state.status;
    // Palette colors are avoided: the state is carried by the text, brand fill only when truly live.
    let text = t("badgeIncomplete"), live = false;
    if (!s) text = t("badgeUnreachable");
    else if (s.mode === "test-doubles") text = t("badgeDoubles");
    else if (s.ready && signedIn()) { text = t("badgeLive"); live = true; }
    else if (s.ready) text = t("badgeSignin");
    badge.textContent = text;
    badge.setAttribute("appearance", live ? "filled" : "outline");
    badge.setAttribute("color", live ? "brand" : "informative");
  }

  function row(label, value) {
    return [el("dt", { text: label }), el("dd", {}, value)];
  }

  function okText(ok, good, bad) {
    return el("span", { class: ok ? "ok" : "ko", text: ok ? good : bad });
  }

  function renderConfig() {
    const s = state.status;
    const list = $("config-list");
    if (!s) {
      fill(list, ...row(t("server"), okText(false, "", t("serverDown"))));
      return;
    }
    const { workiq, model, scopes } = s.config;
    fill(list,
      ...row(t("entra"), okText(workiq.ok, t("entraOk"), t("missing", workiq.missing.join(", ")))),
      ...row(t("model"), okText(model.ok, t("on", model.name, model.host), t("missing", model.missing.join(", ")))),
      ...row(t("profiles"), okText(scopes.ok, t("profilesOk", scopes.profiles.length, scopes.file), scopes.error ?? t("noProfile"))),
      ...row(t("mode"), el("span", { text: s.mode === "live" ? t("modeLive") : t("modeDoubles") })),
    );
  }

  function renderAuth() {
    const box = $("auth-box");
    const s = state.status;
    if (!s) return fill(box);
    const auth = s.auth;
    if (auth.state === "signed-in") {
      const out = el("fluent-button", { id: "signout", text: t("signout") });
      out.addEventListener("click", () => api("/api/auth/signout", { method: "POST", body: {} }).then(refreshStatus)
        .catch((error) => setStatus(error.message)));
      fill(box, el("p", {}, el("span", { class: "ok", text: t("signedIn") }),
        el("strong", { text: auth.username })), el("div", { class: "actions" }, out));
      return;
    }
    if (auth.state === "pending") {
      const uri = /^https:\/\/(microsoft\.com|login\.microsoft\.com|www\.microsoft\.com)\//u.test(auth.verificationUri) ?
        auth.verificationUri : "https://microsoft.com/devicelogin";
      fill(box,
        el("p", {}, t("pending1"), link(uri), t("pending2")),
        el("p", { class: "device-code", text: auth.userCode }),
        el("p", { class: "fine", text: t("codeExpires", new Date(auth.expiresAt).toLocaleTimeString(locale())) }));
      return;
    }
    const start = el("fluent-button", { id: "signin", appearance: "primary", disabled: !s.config.workiq.ok, text: t("signin") });
    start.addEventListener("click", async () => {
      start.disabled = true;
      setStatus(t("requestingCode"));
      try { await api("/api/auth/start", { method: "POST", body: {} }); } catch (error) { setStatus(error.message); }
      await refreshStatus();
    });
    fill(box,
      el("p", {}, el("span", { class: "warn", text: t("signedOut") }),
        auth.error ? el("span", { class: "error", text: auth.error }) : t("needSignin")),
      el("div", { class: "actions" }, start));
  }

  function renderProfiles() {
    const list = profiles();
    const key = JSON.stringify(list);
    if (key !== state.profilesKey) {
      state.profilesKey = key;
      const dropdown = $("profile");
      const previous = profileValue();
      const chosen = list.find((p) => p.name === previous) ?? list[0];
      fill(dropdown, el("fluent-listbox", {}, list.map((p) =>
        el("fluent-option", { value: p.name, selected: p.name === chosen?.name, text: p.name }))));
      requestAnimationFrame(() => { renderProfileUrls(); updateControls(); });
    }
    renderProfileUrls();
  }

  function renderProfileUrls() {
    const profile = profiles().find((p) => p.name === profileValue());
    fill($("profile-urls"), ...(profile?.urls ?? []).map((url) => el("li", {}, link(url))));
  }

  // ---------- Use-case questions ----------
  function renderUseCases() {
    const select = $("usecase");
    const current = select.value;
    // Native select: keyboard and screen-reader friendly, and grouped by document.
    const ordered = [...state.useCases].sort((x, y) => (x.lang === state.lang ? 0 : 1) - (y.lang === state.lang ? 0 : 1));
    fill(select, el("option", { value: "", text: t("usecasePlaceholder") }),
      ordered.map((u) => el("optgroup", { label: `${u.lang.toUpperCase()} · ${u.title} · ${t("synthetic")}` },
        u.questions.map((q) => el("option", { value: `${u.id}/${q.id}`, lang: u.lang, text: `${q.id.toUpperCase()} — ${q.question}` })))));
    select.value = current;
    $("usecase-row").hidden = state.useCases.length === 0;
  }

  function pickUseCase() {
    const [caseId, questionId] = $("usecase").value.split("/");
    const question = state.useCases.find((u) => u.id === caseId)?.questions.find((q) => q.id === questionId);
    if (!question) return;
    $("prompt").value = question.question;
    updateControls();
  }

  function syncUseCaseSelect() {
    const prompt = promptValue();
    for (const u of state.useCases) {
      const q = u.questions.find((x) => x.question.trim() === prompt);
      if (q) { $("usecase").value = `${u.id}/${q.id}`; return; }
    }
    $("usecase").value = "";
  }

  function updateControls() {
    const prompt = promptValue();
    const ok = !!state.status?.ready && signedIn() && prompt.length >= 3 && prompt.length <= 1000 && !!profileValue() && !running();
    $("run").disabled = !ok;
    $("reset").disabled = !state.run || running();
    if (!state.run && !running()) {
      if (!state.status) setStatus(t("stUnreachable"));
      else if (!state.status.ready) setStatus(t("stIncomplete"));
      else if (!signedIn()) setStatus(t("stSignin"));
      else if (prompt.length < 3) setStatus(t("stPrompt"));
      else setStatus(t("stReady"));
    }
    updateStale();
  }

  function isStale() {
    return !!state.run && (promptValue() !== state.run.prompt || profileValue() !== state.run.profile.name);
  }

  function updateStale() {
    const stale = isStale();
    $("stale").hidden = !stale;
    for (const id of ["path-a", "path-b", "path-c", "summary", "evaluation"]) $(id).classList.toggle("stale-mark", stale);
    if (state.run && state.run.status === "done") { renderSummary(); renderEvaluation(); }
  }

  async function refreshStatus() {
    try {
      state.status = await api("/api/status");
    } catch {
      state.status = null;
    }
    renderBadge();
    renderConfig();
    renderAuth();
    if (state.status) renderProfiles();
    updateControls();
    clearTimeout(state.statusTimer);
    state.statusTimer = setTimeout(refreshStatus, state.status?.auth.state === "pending" ? 2000 : 15000);
  }

  // ---------- Paths ----------
  function renderGrounding(item) {
    const kind = t("kinds")[item.kind] ?? item.kind;
    const label = `${kind}${item.pages?.length ? ` · ${whereLabel(item)}` : ""}${
      typeof item.score === "number" ? ` · ${t("score")} ${item.score}` : ""}${item.origin ? ` · ${originText(item)}` : ""}${
      item.ref ? ` · ${t("source")} [${item.ref}]` : ""}`;
    return el("li", { class: `kind-${item.kind}${item.outOfScope ? " out-of-scope" : ""}${item.origin ? ` origin-${item.origin}` : ""}` },
      el("span", { class: "kind", text: label }),
      item.title ? el("strong", { text: item.title }) : null,
      item.url ? el("span", { class: "src" }, link(item.url)) : null,
      item.text ? el("div", { class: "text", text: item.text }) : null,
      el("span", { class: `use${item.fed ? " fed" : ""}`, text: `${tl(item.use)}${item.truncated ? t("truncated") : ""}` }));
  }

  function renderStep(step) {
    const traces = [];
    if (step.transport) {
      traces.push(json(t("wqRequest"), step.transport.request));
      traces.push(json(step.transport.error && step.transport.response === undefined ? t("wqError") : t("wqResponse"),
        step.transport.response ?? { error: step.transport.error }));
    }
    if (step.toolCall) {
      let args = step.toolCall.arguments;
      try { args = JSON.parse(args); } catch { /* shown as emitted */ }
      traces.unshift(json(`${t("toolArgs")} · ${step.toolCall.name}`, args));
      if (step.toolResult !== undefined) traces.push(el("fluent-accordion-item", {}, el("span", { slot: "heading", text: `${t("toolResult")} · ${nf().format(step.toolResult.length)} ${t("chars", "").trim()}` }),
        el("pre", { tabindex: "0" }, el("code", { text: step.toolResult.length > 200_000 ? `${step.toolResult.slice(0, 200_000)}\n${t("truncatedDisplay", 200_000)}` : step.toolResult }))));
    }
    if (step.model) {
      traces.push(json(t("modelBody", step.model.endpoint), step.model.request));
      traces.push(json(t("modelResponse", step.model.status), step.model.response ?? { error: step.model.error }));
    }
    const duration = step.durationMs ?? step.transport?.durationMs ?? step.model?.durationMs;
    return el("li", { id: `step-${step.id}` },
      el("div", { class: "step-head" }, el("span", { class: "step-id", text: step.id }),
        el("code", { class: "op", text: step.operation }), el("span", { text: tl(step.label) }),
        el("span", { class: step.status === "error" ? "error" : "fine", text: `· ${t("stepStates")[step.status] ?? step.status}` })),
      el("dl", { class: "meta" },
        el("dt", { text: t("searchQuery") }), el("dd", {}, step.query ? el("code", { text: step.query }) : "—"),
        el("dt", { text: step.operation === "responses" ? t("context") : t("locationFilter") }),
        el("dd", {}, el("span", { class: step.filtered ? "filter-on" : "filter-off", text: tl(step.scope) })),
        duration !== undefined ? [el("dt", { text: t("duration") }), el("dd", { text: `${nf().format(duration)} ms` })] : null,
        step.operation !== "responses" ? [el("dt", { text: t("stepCredits") }), el("dd", { text: step.workiqCredits ? t("stepCreditsValue", nf().format(step.workiqCredits)) : t("stepCreditsNone") })] : null,
        step.model?.effort ? [el("dt", { text: t("effort") }), el("dd", {}, el("code", { text: step.model.effort }))] : null),
      step.model?.sent ? el("p", { class: "fine sent", text: `${t("sentBreakdown", nf().format(step.model.sent.total), nf().format(step.model.sent.base),
        nf().format(step.model.sent.history), nf().format(step.model.sent.fresh))}${step.model.sent.chained ? t("chainedTag") : ""}` }) : null,
      step.model?.usage ? el("p", { class: "fine", text: t("turnTokens", nf().format(step.model.usage.input), nf().format(step.model.usage.cached), nf().format(step.model.usage.output)) }) : null,
      step.note ? el("p", { class: "fine", text: tl(step.note) }) : null,
      step.error ? el("p", { class: "error", text: step.error }) : null,
      step.grounding.length ? [el("p", { class: "label", text: t("groundingReceived") }),
        el("ul", { class: "ground" }, step.grounding.map(renderGrounding))] : null,
      traces.length ? el("fluent-accordion", { "expand-mode": "multi" }, traces) : null);
  }

  const originText = (item) => t(item.block ? "originsBlock" : "origins")[item.origin];

  /** Real page for PDFs; "Work IQ block N/M · section …" for non-PDF files, never "page N". */
  function whereLabel(item) {
    if (!item.pages?.length) return "";
    if (!item.block) return `${t("page")} ${item.pages.join(", ")}`;
    const sections = item.block.sections?.length ? ` · ${t("section")} ${item.block.sections.join(" ; ")}` : "";
    return `${t("blockShort", item.pages.join(", "), item.block.of)}${sections}`;
  }

  function sourceLabel(source) {
    const where = source.pages ? `, ${whereLabel(source)}` : "";
    const origin = source.origin ? ` (${originText(source)})` : "";
    const cut = source.window ? ` · ${t("windowOf", source.window.ranges.map(([s, e]) => `${nf().format(s)}–${nf().format(e)}`).join(", "), nf().format(source.window.length), !!source.block)}` : "";
    return `${source.title}${where}${origin}${cut}`;
  }

  function pagesTotals(path) {
    const docs = path.pages ?? [];
    return { read: docs.reduce((n, d) => n + d.read.length, 0), sent: docs.reduce((n, d) => n + d.sent.length, 0) };
  }

  const excerptCount = (path) => path.steps.reduce((n, s) => n + (s.grounding ?? []).filter((g) => g.kind === "excerpt").length, 0);

  function renderOutcome(path, key) {
    const run = state.run;
    const isRunning = path.status === "running";
    const answer = path.answer
      ? el("div", { class: "answer-text", text: path.answer })
      : el("p", { class: path.status === "error" ? "error" : "warn", text: isRunning ? t("answerRunning")
        : path.status === "error" ? t("noAnswerError", path.error ?? t("pathFailed")) : t("noAnswerContext") });
    const legacy = path.llmCalls == null;
    const llm = legacy ? t("notMeasured") : path.llmCalls ? t("chars", nf().format(path.llmChars)) : isRunning ? "—" : t("zeroChars");
    return el("div", { class: "outcome" },
      el("p", { class: `path-state ${path.status === "error" ? "error" : ""}`, text: t("pathStates")[path.status] ?? path.status }),
      el("p", { class: "label", text: t("agentAnswer") }),
      answer,
      path.answer && path.sources.length ? el("ol", { class: "sources" }, path.sources.map((source) => el("li", {}, `[${source.ref}] `,
        link(source.url, sourceLabel(source))))) : null,
      el("dl", { class: "metrics" },
        el("div", {}, el("dt", { text: t("totalTime") }),
          el("dd", { class: "metric", text: path.durationMs != null ? seconds(path.durationMs) : isRunning ? t("running") : t("notMeasured") }),
          el("dd", { class: "fine", text: t("totalTimeHelp") })),
        el("div", {}, el("dt", { text: t("llmChars") }),
          el("dd", { class: "metric", text: llm }),
          el("dd", { class: "fine", text: t("llmHelpAgent", nf().format(path.contextChars)) }),
          path.state ? el("dd", { class: "fine", text: path.state === "chained" ? t("stateChained") : `${t("stateReplay")}${path.stateNote ? ` ${tl(path.stateNote)}` : ""}` }) : null),
        el("div", {}, el("dt", { text: t("tokens") }),
          el("dd", { class: "metric", text: path.usage ? t("tokensValue", nf().format(path.usage.input), nf().format(path.usage.cached), nf().format(path.usage.output)) : isRunning ? "—" : t("tokensNone") })),
        el("div", {}, el("dt", { text: t("workiqCredits") }),
          el("dd", { class: "metric", text: path.workiqActions != null ? t("creditsValue", nf().format(path.workiqCredits ?? 0), nf().format(path.workiqActions)) : isRunning ? "—" : t("notMeasured") }),
          el("dd", { class: "fine", text: t("creditsHelp") })),
        el("div", {}, el("dt", { text: t("llmCalls") }),
          el("dd", { class: "metric", text: path.llmCalls == null ? "—" : nf().format(path.llmCalls) }),
          path.turns ? el("dd", { class: "fine", text: t("agentLine", path.turns, path.toolCalls ?? 0, path.scopeWarnings ?? 0) }) : null,
          path.searches != null && run.maxSearches ? el("dd", { class: path.searchesRefused ? "fine warn" : "fine", text: t("searchesLine", path.searches, run.maxSearches, path.searchesRefused ?? 0) }) : null),
        el("div", {}, el("dt", { text: t("pagesMetric") }),
          el("dd", { class: "metric", text: pagesTotals(path).read ? t("pagesValue", nf().format(pagesTotals(path).read), nf().format(pagesTotals(path).sent)) : isRunning ? "—" : t("pagesNone") }),
          excerptCount(path) ? el("dd", { class: "fine", text: t("excerptsValue", nf().format(excerptCount(path))) }) : null,
          el("dd", { class: "fine", text: t(key === "a" ? "pagesHelpA" : key === "b" ? "pagesHelpB" : "pagesHelpC") }))),
      path.stopped ? el("p", { class: "warn", text: t("stopped")[path.stopped] }) : null,
      path.truncated ? el("p", { class: "warn", text: t("truncatedDoc") }) : null);
  }

  function renderTiming(path) {
    const timed = path.steps.filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.durationMs));
    if (!timed.length) return null;
    const total = Math.max(path.durationMs ?? 0, ...timed.map((s) => s.startMs + s.durationMs), 1);
    const rows = timed.map((step) => {
      const bar = el("span", { class: "bar", "aria-hidden": "true" });
      // CSSOM writes are allowed by the CSP (no inline style attribute).
      bar.style.setProperty("--start", `${(step.startMs / total) * 100}%`);
      bar.style.setProperty("--width", `${Math.max((step.durationMs / total) * 100, 0.5)}%`);
      return el("tr", {},
        el("th", { scope: "row" }, el("span", { class: "step-id", text: step.id }), " ", el("span", { class: "fine", text: tl(step.label) })),
        el("td", { class: "num", text: `${nf().format(step.startMs)} ms` }),
        el("td", { class: "num", text: `${nf().format(step.durationMs)} ms` }),
        el("td", { class: "track" }, bar));
    });
    return el("div", { class: "timing" },
      el("p", { class: "label", text: t("timing") }),
      el("p", { class: "fine", text: t("timingHelp") }),
      el("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": t("timing") },
        el("table", {}, el("thead", {}, el("tr", {}, el("th", { scope: "col", text: t("timingStep") }),
          el("th", { scope: "col", text: t("timingStart") }), el("th", { scope: "col", text: t("timingDuration") }),
          el("td", { "aria-hidden": "true" }))),
        el("tbody", {}, rows))));
  }

  function renderPath(id, path, key) {
    const body = $(id).querySelector(".path-body");
    const fedLabel = path.sources.length ? t("fedSummary", path.sources.length, nf().format(path.contextChars)) : t("noFed");
    const steps = path.steps.flatMap((step) => step.operation === "responses" && step.turn
      ? [el("li", { class: "turn-head" }, el("h4", { text: t("turnHead", step.turn) })), renderStep(step)] : [renderStep(step)]);
    fill(body,
      renderOutcome(path, key),
      el("h3", { class: "detail-title", text: t("detail") }),
      path.error ? el("p", { class: "error", text: path.error }) : null,
      renderTiming(path),
      el("ol", { class: "steps" }, steps),
      path.pages?.length ? renderDocPages(path) : null,
      el("div", {}, el("p", { class: "label", text: t("fedTitle") }), el("p", { class: "fine", text: fedLabel }),
        el("ol", { class: "sources" }, path.sources.map((source) => el("li", {},
          `[${source.ref}] ${source.kind === "page" ? `${whereLabel(source)} · ` : `${t("excerptShort")} · `}`,
          link(source.url, source.title))))));
  }

  function renderDocPages(path) {
    return el("div", {}, el("p", { class: "label", text: t("readingTitle") }),
      el("ul", { class: "fine" }, path.pages.map((doc) => el("li", {}, link(doc.url, doc.title), " — ",
        t("docPages", t(doc.paginated ? "pagesWord" : "blocksWord"), doc.read.join(", ") || "—", nf().format(doc.readChars),
          doc.sent.join(", ") || "—", nf().format(doc.sentChars))))));
  }

  // ---------- Summary and evaluation ----------
  function fileList(title, refs) {
    return el("div", {}, el("h3", { text: `${title} (${refs.length})` }),
      refs.length ? el("ul", {}, refs.slice(0, 10).map((ref) => el("li", {}, link(ref.url, ref.title))),
        refs.length > 10 ? el("li", { text: t("others", refs.length - 10) }) : null) : el("p", { class: "fine", text: t("none") }));
  }

  function renderSummary() {
    const box = $("summary");
    const run = state.run;
    if (!run) return fill(box);
    const heading = el("h2", { id: "summary-title", text: t("gainsTitle") });
    if (run.status === "running") return fill(box, heading, el("p", {}, el("fluent-spinner", { size: "tiny", "aria-hidden": "true" }), t("inProgress")));
    if (isStale()) return fill(box, heading, el("p", { class: "warn", text: t("invalidated") }));
    const s = run.summary;
    if (!s) return fill(box, heading, el("p", { class: "error", text: run.error ?? t("noSummary") }));
    const reading = (key) => {
      const path = run[key];
      return path.pages?.length ? el("div", {}, el("h4", { text: `${key.toUpperCase()} · ${t(key === "b" ? "titleB" : "titleC")}` }), renderDocPages(path),
        path.truncated ? el("p", { class: "warn", text: t("truncatedDoc") }) : null) : null;
    };
    fill(box, heading,
      el("div", { class: "gains" },
        el("p", { class: "label", text: s.statements.length ? t("differences") : t("noExtra") }),
        el("ul", {}, s.statements.map((text) => el("li", { text: tl(text) }))),
        el("p", { class: "fine", text: t("gainsHelp") })),
      el("div", { class: "summary-grid" },
        el("section", {}, el("h3", { text: t("change1") }),
          fileList(t("filesOf", "A"), s.files.a), fileList(t("filesOf", "B"), s.files.b), fileList(t("filesOf", "C"), s.files.c),
          fileList(t("onlyScoped"), s.onlyScoped),
          el("p", { class: "fine", text: t("outOfScopeBC", s.outOfScope.b, s.outOfScope.c) })),
        el("section", {}, el("h3", { text: t("change2") }), reading("b"), reading("c"))));
  }

  function renderEvaluation() {
    const box = $("evaluation");
    const run = state.run;
    if (!run || run.status === "running") { box.hidden = true; return; }
    box.hidden = false;
    const heading = el("div", { class: "card-head" }, el("h2", { id: "evaluation-title", text: t("evalTitle") }),
      el("fluent-badge", { appearance: "outline", color: "informative", shape: "rounded", text: t("synthetic") }));
    if (isStale()) return fill(box, heading, el("p", { class: "warn", text: t("invalidated") }));
    const e = run.evaluation;
    if (!e) return fill(box, heading, el("p", { class: "fine", text: t("evalNone") }));
    const facts = (g) => el("td", {}, el("strong", { text: `${g.found}/${g.total}` }),
      el("ul", { class: "facts" }, g.facts.map((f) => el("li", { class: f.found ? "ok" : "ko", text: `${f.found ? "✓" : "✗"} ${f.label} — ${f.found ? t("found") : t("missingFact")}` }))));
    const citation = (g) => el("td", {}, el("strong", { text: t("verdicts")[g.citation] ?? g.citation }),
      g.citedPages.length ? el("div", { class: "fine", text: t("citedPages", g.citedPages.join(", ")) }) : null,
      g.citedSections?.length ? el("div", { class: "fine", text: t("citedSections", g.citedSections.join(" ; ")) }) : null,
      el("div", { class: "fine", text: tl(g.verdict) }));
    const trap = (g) => el("td", {}, el("strong", { class: g.trapAvoided ? "ok" : "ko", text: g.trapAvoided ? t("trapOk") : t("trapKo", trapLabel(g)) }));
    const trapLabel = (g) => (tl(g.verdict).split(/, (?:piège|trap) : /u)[1] ?? "").trim();
    const docs = (g) => el("td", {}, el("strong", { text: t("docsCount", g.distinctCited, g.documents.length) }),
      el("ul", { class: "facts" }, g.documents.map((d) => el("li", { class: d.cited && d.rightPage ? "ok" : d.cited ? "" : "ko",
        text: `${d.fileName.replace(/\.docx$/u, "")} — ${t("readHow")[d.read ?? "none"]} · ${d.cited ? d.rightPage ? t("citedRight") : d.wide ? t("citedWide", d.citedPages.join(", ")) : t("citedWrong", d.citedPages.join(", ")) : t("notCited")}` }))));
    const widePages = 5;
    const time = (p) => el("td", { text: p.durationMs != null ? seconds(p.durationMs) : "—" });
    const llm = (p) => el("td", { text: p.llmCalls ? t("chars", nf().format(p.llmChars)) : t("zeroChars") });
    fill(box, heading,
      el("dl", { class: "config" },
        ...row(t("expected"), el("span", { lang: e.lang, text: e.expectedAnswer })),
        ...(e.b.documents?.length ? [] : row(t("expectedPages"), el("span", { text: e.expectedPages.join(", ") }))),
        ...(e.expectedSections?.length ? row(t("expectedSections"), el("span", { lang: e.lang, text: e.expectedSections.join(" ; ") })) : []),
        ...(e.b.documents?.length ? row(t("expectedDocs"), el("ul", { class: "fine" }, e.b.documents.map((d) =>
          el("li", { text: t("docExpected", d.fileName.replace(/\.docx$/u, ""), d.expectedPages.join(", ")) })))) : [])),
      el("p", { class: "fine", text: t("evalHelp") }),
      e.note ? el("p", { class: "warn", text: tl(e.note) }) : null,
      el("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-labelledby": "evaluation-title" },
        el("table", { class: "eval" },
          el("thead", {}, el("tr", {}, el("th", { scope: "col", text: t("criterion") }),
            el("th", { scope: "col", text: `A · ${t("titleA")}` }), el("th", { scope: "col", text: `B · ${t("titleB")}` }), el("th", { scope: "col", text: `C · ${t("titleC")}` }))),
          el("tbody", {},
            el("tr", { class: "primary" }, el("th", { scope: "row", text: t("factsFound") }), facts(e.a), facts(e.b), facts(e.c)),
            el("tr", { class: "primary" }, el("th", { scope: "row", text: t("citation") }), citation(e.a), citation(e.b), citation(e.c)),
            e.a.evidence !== undefined ? el("tr", { class: "primary" }, el("th", { scope: "row", text: t("evidence") }),
              [e.a, e.b, e.c].map((g) => el("td", { text: g.evidence ? t("yes") : t("no") }))) : null,
            e.a.precision ? el("tr", { class: "primary" }, el("th", { scope: "row", text: t("precisionRow"), title: t("precisionHelp", widePages) }),
              [e.a, e.b, e.c].map((g) => el("td", { class: g.precision.wide ? "ko" : "", text: g.precision.wide ? t("precisionWide", g.precision.pages, widePages) : t("precisionValue", g.precision.pages) }))) : null,
            e.a.trapAvoided !== undefined ? el("tr", { class: "primary" }, el("th", { scope: "row", text: t("trapRow") }), trap(e.a), trap(e.b), trap(e.c)) : null,
            e.a.documents?.length ? el("tr", { class: "primary" }, el("th", { scope: "row", text: t("docsRow") }), docs(e.a), docs(e.b), docs(e.c)) : null,
            el("tr", {}, el("th", { scope: "row", text: t("totalTime") }), time(run.a), time(run.b), time(run.c)),
            el("tr", {}, el("th", { scope: "row", text: t("llmChars") }), llm(run.a), llm(run.b), llm(run.c)),
            el("tr", {}, el("th", { scope: "row", text: t("tokens") }), ...[run.a, run.b, run.c].map((p) => el("td", { text: p.usage ? t("tokensValue", nf().format(p.usage.input), nf().format(p.usage.cached), nf().format(p.usage.output)) : "—" }))),
            el("tr", {}, el("th", { scope: "row", text: t("workiqCredits") }), ...[run.a, run.b, run.c].map((p) => el("td", { text: p.workiqActions != null ? t("creditsValue", nf().format(p.workiqCredits ?? 0), nf().format(p.workiqActions)) : "—" }))),
            el("tr", {}, el("th", { scope: "row", text: t("llmCalls") }), ...[run.a, run.b, run.c].map((p) => el("td", { text: nf().format(p.llmCalls ?? 0) })))))),
      el("p", { class: "fine", text: t("evalLimits") }));
  }

  function renderCaptured() {
    const run = state.run;
    fill($("captured"),
      ...row(t("captured"), el("span", { class: "answer-text", text: run.prompt })),
      ...row(t("profileB"), el("span", { text: `${run.profile.name} — ${run.profile.urls.join(" · ")}` })),
      ...row(t("modelAB"), el("span", { text: t("on", run.model.name, run.model.host) })),
      ...row(t("runLang"), el("span", { text: (run.lang ?? "fr").toUpperCase() })),
      ...row(t("mode"), el("span", { text: run.mode === "live" ? t("modeLiveRun") : t("modeDoublesRun") })),
      ...row(t("timestamp"), el("span", { text: `${new Date(run.startedAt).toLocaleString(locale())}${run.finishedAt ?
        ` → ${new Date(run.finishedAt).toLocaleTimeString(locale())}` : t("ongoing")}` })));
  }

  function renderRun() {
    const run = state.run;
    $("results").hidden = !run;
    if (!run) { $("stale").hidden = true; return; }
    renderCaptured();
    renderPath("path-a", run.a, "a");
    renderPath("path-b", run.b, "b");
    renderPath("path-c", run.c, "c");
    renderEvaluation();
    renderSummary();
    updateStale();
    if (run.status === "running") setStatus(run.mode === "live" ? t("stRunning") : t("stRunningDoubles"));
    else setStatus(run.error ? t("stDoneError", run.error) : t("stDone"));
  }

  const currentRun = async () => {
    const data = await api("/api/runs/current");
    return data.none ? null : data;
  };

  async function poll() {
    if (state.polling) return;
    state.polling = true;
    try {
      while (true) {
        state.run = await currentRun();
        renderRun();
        updateControls();
        if (!state.run || state.run.status !== "running") break;
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
    } catch (error) {
      setStatus(t("stPollStopped", error.message));
    } finally {
      state.polling = false;
      updateControls();
    }
  }

  // ---------- Consent and launch ----------
  function fillConsent() {
    const s = state.status;
    const profile = profiles().find((p) => p.name === profileValue());
    const values = { user: s?.auth.username ?? "", profile: profile ? `${profile.name} (${profile.urls.join(", ")})` : "",
      model: s ? t("on", s.config.model.name, s.config.model.host) : "", prompt: promptValue() };
    for (const node of document.querySelectorAll("#consent [data-fill]")) node.textContent = values[node.dataset.fill] ?? "";
  }

  function openConsent() {
    fillConsent();
    $("consent-search").checked = false;
    $("consent-model-ok").checked = false;
    $("consent-go").disabled = true;
    $("consent").show();
  }

  function consentReady() {
    $("consent-go").disabled = !($("consent-search").checked && $("consent-model-ok").checked);
  }

  async function launch() {
    const prompt = promptValue();
    const profile = profileValue();
    $("consent-go").disabled = true;
    try {
      const { consentId } = await api("/api/consent", { method: "POST",
        body: { prompt, profile, unscopedSearch: $("consent-search").checked, modelProcessing: $("consent-model-ok").checked } });
      $("consent").hide();
      await api("/api/compare", { method: "POST", body: { prompt, profile, consentId, lang: state.lang, maxSearches: Number($("max-searches").value) } });
      setStatus(t("stLaunched"));
      await poll();
    } catch (error) {
      $("consent").hide();
      setStatus(t("stRefused", error.message));
      updateControls();
    }
  }

  async function exportMetrics() {
    try {
      const data = await api("/api/metrics");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = el("a", { href: URL.createObjectURL(blob), download: `workiq-mesures-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      $("export-status").textContent = t("exportDone", data.runs?.length ?? 0);
    } catch (error) {
      $("export-status").textContent = t("exportFailed", error.message);
    }
  }

  async function reset() {
    try {
      await api("/api/runs/current", { method: "DELETE" });
    } catch (error) {
      setStatus(error.message);
    }
    state.run = null;
    renderRun();
    updateControls();
    $("prompt").focus();
  }

  document.addEventListener("DOMContentLoaded", async () => {
    let saved = null;
    try { saved = localStorage.getItem("workiq-demo-lang"); } catch { /* ignore */ }
    state.lang = saved === "en" || saved === "fr" ? saved : "fr";
    applyStaticTexts();
    $("lang-toggle").addEventListener("click", () => setLang(state.lang === "fr" ? "en" : "fr"));
    $("prompt").addEventListener("input", () => { syncUseCaseSelect(); updateControls(); });
    $("usecase").addEventListener("change", pickUseCase);
    $("usecase").addEventListener("input", pickUseCase);
    $("profile").addEventListener("change", () => { renderProfileUrls(); updateControls(); });
    $("run").addEventListener("click", openConsent);
    $("reset").addEventListener("click", reset);
    $("export").addEventListener("click", exportMetrics);
    $("consent-search").addEventListener("change", consentReady);
    $("consent-model-ok").addEventListener("change", consentReady);
    $("consent-cancel").addEventListener("click", () => $("consent").hide());
    $("consent-go").addEventListener("click", launch);
    try { state.useCases = await api("/api/usecases"); } catch { state.useCases = []; }
    renderUseCases();
    await refreshStatus();
    try {
      state.run = await currentRun();
      if (state.run) {
        $("prompt").value = state.run.prompt;
        syncUseCaseSelect();
        renderRun();
        if (state.run.status === "running") poll();
      }
    } catch {
      state.run = null;
    }
    updateControls();
  });
})();

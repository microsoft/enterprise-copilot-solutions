// Synthetic corpus for the B/C tier series (FR): three decoy policies (30-40 pages each, Northwind vocabulary, no answer
// to the graded questions) and a 200-page consolidated compendium (manual with amendment 2027-1 applied, zones grid,
// decoys and two extra chapters) graded as its own use case (series "long").
// Usage: node usecase/make-tiers.mjs   → usecase/tiers/*.json (decoys) + usecase/northwind-recueil-2027.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => JSON.parse(fs.readFileSync(path.join(here, name), "utf8"));
const note = "DOCUMENT SYNTHÉTIQUE DE TEST. Document entièrement fictif, créé pour tester la recherche et la lecture de documents. Northwind Hôtellerie et toutes les règles et valeurs de ce document sont inventées. Ne pas appliquer.";

// Deterministic pseudo-random choices, so that regenerating gives the same documents and page numbers.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const pick = (r, list) => list[Math.floor(r() * list.length)];

// Values the graded questions rely on are never used by decoys.
const forbidden = new Set([150, 165, 215, 1200]);
const amount = (r, from, to, step) => {
  for (;;) {
    const v = from + step * Math.floor(r() * ((to - from) / step + 1));
    if (!forbidden.has(v)) return v;
  }
};
const fmt = (n) => n.toLocaleString("fr-FR").replace(/\u202f/gu, " ");

const intros = [
  (t) => `La présente section encadre ${t} au sein de Northwind Hôtellerie. Elle s’applique à toutes les agences et à tous les collaborateurs concernés, y compris les intérimaires et les stagiaires lorsqu’ils engagent l’entreprise.`,
  (t) => `Cette section précise les règles relatives à ${t}. Elle complète les principes généraux de la politique et prévaut sur les usages locaux des agences en cas de divergence.`,
  (t) => `Les dispositions qui suivent concernent ${t}. Elles visent à garantir un traitement homogène entre les directions régionales et à faciliter le contrôle a posteriori.`,
  (t) => `Objet : fixer le cadre applicable à ${t}. Les responsables d’agence veillent à ce que leurs équipes en aient connaissance avant toute opération concernée.`,
];
const controls = [
  "Les pièces justificatives sont conservées dans l’outil de gestion pendant dix ans. Le contrôle de gestion peut demander tout complément dans un délai de trente jours.",
  "Le contrôle interne vérifie chaque trimestre un échantillon d’opérations tiré au hasard. Les écarts constatés sont signalés au responsable de l’agence, qui dispose de quinze jours pour y répondre.",
  "Toute dérogation est tracée dans l’outil, avec son motif et le nom de la personne qui l’a accordée. Une dérogation ne vaut que pour l’opération concernée et ne crée pas de précédent.",
  "Les montants s’entendent toutes taxes comprises, sauf mention contraire. Les opérations en devises sont converties au cours du jour de l’engagement publié par la trésorerie.",
  "En cas de doute sur l’application de cette section, le collaborateur consulte son correspondant administratif et financier avant d’engager la dépense, et non après.",
  "Les manquements répétés peuvent entraîner la suspension des délégations accordées, sans préjudice des suites disciplinaires prévues par le règlement intérieur.",
  "Les agences ouvertes en cours d’année appliquent la présente section dès leur ouverture. Les règles transitoires éventuelles sont publiées par note de la direction concernée.",
  "Les données personnelles collectées à cette occasion sont limitées au strict nécessaire et traitées conformément à la politique de protection des données du groupe.",
];
const roles = ["le manager direct (N+1)", "le responsable de l’agence", "le directeur régional", "le responsable administratif et financier (RAF) régional",
  "la direction des achats", "le contrôle de gestion", "la direction juridique", "la direction des ressources humaines"];

/** One policy: cover, contents, then one page per section; tables every third section. */
function policy({ id, seed, title, subtitle, owner, keyword, chapters, unit, tableHead }) {
  const r = rng(seed);
  const sections = chapters.flatMap((c, ci) => c.sections.map((s, si) => ({ chapter: `${ci + 1}. ${c.title}`, first: si === 0, title: `${ci + 1}.${si + 1} ${s}`, topic: s.charAt(0).toLowerCase() + s.slice(1) })));
  const pages = [
    { blocks: [{ title: "Northwind Hôtellerie" }, { subtitle }, { p: `Version 2027 — applicable au 1er janvier 2027. Propriétaire : ${owner}.` }, { note }] },
    { blocks: [] },
  ];
  const starts = [];
  sections.forEach((s, i) => {
    const blocks = [];
    if (s.first) { blocks.push({ h1: s.chapter }); starts.push([s.chapter, pages.length + 1]); }
    blocks.push({ h2: s.title });
    blocks.push({ p: pick(r, intros)(s.topic) });
    const a = amount(r, 200, 9800, 100), b = amount(r, 3, 20, 1), c = pick(r, roles), d = pick(r, roles.filter((x) => x !== c));
    blocks.push({ p: `Pour ${s.topic}, le seuil de référence est fixé à ${fmt(a)} € ${unit}. En dessous de ce seuil, ${c} valide seul ; au-delà, l’accord de ${d} est requis dans un délai de ${b} jours ouvrés, faute de quoi la demande est réputée refusée.` });
    if (i % 3 === 2) {
      const rows = [0, 1, 2].map((k) => [`Cas ${k + 1}`, `${fmt(amount(r, 100, 4900, 50))} € maximum`, pick(r, roles).replace(/^le |^la /u, "")]);
      blocks.push({ table: [tableHead, ...rows] });
    } else {
      blocks.push({ p: pick(r, controls) });
    }
    blocks.push({ p: pick(r, controls) });
    pages.push({ blocks });
  });
  pages[1].blocks = [{ h1: "Sommaire" }, { table: [["Chapitre", "Page"], ...starts.map(([t, p]) => [t, String(p)])] }];
  return { id, lang: "fr", role: "decoy", title: `Northwind Hôtellerie — ${subtitle}`, fileName: `Northwind - ${title.normalize("NFD").replace(/\p{M}/gu, "")} (synthetique).docx`,
    titleKeyword: "northwind", docKeyword: keyword, synthetic: note, pages, questions: [] };
}

const ch = (title, ...sections) => ({ title, sections });
const decoys = [
  policy({ id: "northwind-achats-2027", seed: 11, title: "Politique Achats et Fournisseurs 2027", subtitle: "Politique Achats et Fournisseurs 2027",
    owner: "Direction des achats", keyword: "achats et fournisseurs", unit: "hors taxes par commande", tableHead: ["Situation", "Montant", "Validation"],
    chapters: [
      ch("Principes généraux", "Champ d’application des achats", "Éthique et conflits d’intérêts", "Séparation des tâches", "Achats responsables"),
      ch("Expression du besoin", "Demande d’achat", "Budget et engagement", "Achats récurrents", "Achats immobilisés"),
      ch("Mise en concurrence", "Nombre de devis", "Appel d’offres", "Critères de sélection", "Négociation"),
      ch("Approbation des commandes", "Niveaux d’approbation", "Commandes urgentes", "Fractionnement interdit", "Délégations de signature"),
      ch("Référencement des fournisseurs", "Évaluation initiale", "Fournisseurs locaux des agences", "Revue annuelle", "Déréférencement"),
      ch("Contrats", "Bons de commande et contrats cadres", "Clauses obligatoires", "Renouvellement", "Résiliation"),
      ch("Réception et paiement", "Réception des prestations", "Rapprochement des factures", "Délais de paiement", "Litiges fournisseurs", "Avoirs et remises"),
      ch("Dérogations et contrôle", "Procédure de dérogation achats", "Audit des achats", "Indicateurs"),
    ] }),
  policy({ id: "northwind-seminaires-2027", seed: 23, title: "Guide Séminaires et Événements 2027", subtitle: "Guide Séminaires et Événements 2027",
    owner: "Direction de la communication", keyword: "seminaires et evenements", unit: "par événement", tableHead: ["Type d’événement", "Budget", "Validation"],
    chapters: [
      ch("Cadre général", "Types d’événements internes", "Événements clients", "Calendrier annuel", "Événements d’agence"),
      ch("Organisation", "Choix du lieu", "Hébergement des participants en groupe", "Transport collectif", "Restauration de groupe"),
      ch("Budget", "Enveloppe par direction", "Coût par participant", "Prestataires événementiels", "Avances et acomptes"),
      ch("Validation", "Circuit de validation des séminaires", "Événements de plus de cent participants", "Annulation et report", "Assurances événementielles"),
      ch("Participants", "Invitations externes", "Accessibilité et handicap", "Sécurité des participants", "Gestion des inscriptions"),
      ch("Salons professionnels", "Stands et exposition", "Équipes présentes sur les salons", "Retour sur investissement"),
      ch("Communication", "Supports et goodies", "Photographies et droit à l’image", "Réseaux sociaux"),
      ch("Clôture", "Bilan de l’événement", "Facturation et refacturation", "Archivage", "Enquête de satisfaction"),
    ] }),
  policy({ id: "northwind-flotte-2027", seed: 37, title: "Charte Flotte et Véhicules de Société 2027", subtitle: "Charte Flotte et Véhicules de Société 2027",
    owner: "Services généraux", keyword: "flotte et vehicules", unit: "par véhicule et par an", tableHead: ["Catégorie", "Budget annuel", "Gestionnaire"],
    chapters: [
      ch("Attribution", "Bénéficiaires d’un véhicule de fonction", "Véhicules de service des agences", "Catégories de véhicules", "Durée d’attribution"),
      ch("Choix du véhicule", "Catalogue de la flotte", "Motorisations électriques et hybrides", "Options et équipements"),
      ch("Utilisation", "Usage professionnel", "Usage privé du véhicule de fonction", "Conducteurs autorisés", "Prêt entre agences", "Télépéage"),
      ch("Carburant et recharge", "Carte carburant", "Bornes de recharge des agences", "Recharge au domicile du conducteur"),
      ch("Entretien", "Entretien périodique", "Pneumatiques", "Contrôle technique", "Garages agréés"),
      ch("Sinistres", "Déclaration d’accident", "Franchise à la charge du conducteur", "Vol et vandalisme", "Véhicule de remplacement"),
      ch("Infractions", "Désignation du conducteur", "Retrait de points", "Stationnement", "Formation à l’écoconduite"),
      ch("Restitution", "Fin d’attribution", "État des lieux de restitution", "Frais de remise en état", "Rachat du véhicule par le conducteur"),
      ch("Pilotage de la flotte", "Indicateurs de la flotte", "Renouvellement de la flotte", "Bilan carbone de la flotte"),
    ] }),
];
const extras = [
  policy({ id: "northwind-cadeaux-2027", seed: 41, title: "Cadeaux, invitations et hospitalité 2027", subtitle: "Cadeaux, invitations et hospitalité 2027",
    owner: "Direction juridique et conformité", keyword: "cadeaux", unit: "par bénéficiaire et par an", tableHead: ["Situation", "Valeur", "Validation"],
    chapters: [
      ch("Principes", "Objet de la politique cadeaux", "Agents publics", "Registre des cadeaux", "Seuils de déclaration"),
      ch("Cadeaux reçus", "Cadeaux de fournisseurs", "Cadeaux de clients", "Refus et restitution", "Cadeaux en période d’appel d’offres"),
      ch("Cadeaux offerts", "Cadeaux aux clients", "Cadeaux aux partenaires", "Objets promotionnels"),
      ch("Invitations", "Invitations reçues", "Invitations offertes", "Événements sportifs et culturels", "Invitations de conjoints"),
      ch("Hospitalité", "Repas d’affaires", "Hébergement offert par un tiers", "Voyages offerts", "Séminaires offerts par des fournisseurs"),
      ch("Contrôle", "Déclaration annuelle", "Alerte éthique", "Sanctions", "Formation à la conformité"),
    ] }),
  policy({ id: "northwind-teletravail-2027", seed: 53, title: "Télétravail et équipement 2027", subtitle: "Télétravail et équipement 2027",
    owner: "Direction des ressources humaines", keyword: "teletravail", unit: "par collaborateur et par an", tableHead: ["Équipement", "Budget", "Validation"],
    chapters: [
      ch("Cadre du télétravail", "Éligibilité au télétravail", "Nombre de jours", "Avenant au contrat", "Refus de la demande"),
      ch("Organisation", "Plages de disponibilité", "Droit à la déconnexion", "Réunions hybrides"),
      ch("Équipement", "Ordinateur et écran", "Mobilier ergonomique", "Téléphonie", "Restitution du matériel"),
      ch("Frais", "Allocation forfaitaire de télétravail", "Connexion internet", "Fournitures", "Électricité et chauffage"),
      ch("Sécurité", "Sécurité informatique à domicile", "Confidentialité des documents", "Incidents"),
      ch("Santé", "Prévention des risques", "Accident à domicile", "Visite médicale"),
      ch("Lieux", "Télétravail hors du domicile", "Espaces de coworking", "Télétravail à l’étranger"),
      ch("Suivi", "Entretien annuel", "Réversibilité", "Indicateurs du télétravail", "Bilan annuel du télétravail"),
      ch("Dispositions finales", "Situations exceptionnelles", "Entrée en vigueur"),
    ] }),
];

// ---------- 200-page consolidated compendium ----------
const manual = read("northwind-voyages.json");
const amendment = read("northwind-avenant-2027-1.json");
const grid = read("northwind-grille-2027.json");
const zoneB = Object.fromEntries(amendment.pages[1].blocks.find((b) => b.table).table.slice(1).map(([level, before, after]) => [level, { before, after }]));
const clone = (x) => JSON.parse(JSON.stringify(x));
const offset = { manual: 3 };
offset.grid = offset.manual + manual.pages.length;
const parts = [
  { title: "Partie I — Manuel Voyages et Notes de frais 2027 (version consolidée)", start: offset.manual + 1 },
  { title: "Partie II — Grille des zones et des approbateurs 2027", start: offset.grid + 1 },
];
let next = offset.grid + grid.pages.length + 1;
const others = [...decoys, ...extras].map((doc, i) => {
  const roman = ["III", "IV", "V", "VI", "VII"][i];
  const part = { title: `Partie ${roman} — ${doc.title.split(" — ")[1]}`, start: next };
  parts.push(part);
  next += doc.pages.length;
  return { doc, part };
});

const manualPages = manual.pages.map(clone);
manualPages[0] = { blocks: [{ h1: parts[0].title }, { p: "Texte du Manuel Voyages et Notes de frais 2027 (version 3.2) intégrant l’avenant n° 1 : plafonds hôteliers de la zone B pour les nuitées à compter du 1er mars 2027 (article 9.3) et indemnisation des véhicules personnels électriques pour les trajets à compter du 1er avril 2027 (annexe B). Les numéros d’articles du manuel sont conservés." }] };
const toc = manualPages[1].blocks.find((b) => b.table).table;
toc.slice(1).forEach((row) => { row[1] = String(Number(row[1]) + offset.manual); });
const t93 = manualPages[13].blocks.find((b) => b.table).table;
const col = t93[0].indexOf("Zone B");
t93.slice(1).forEach((row) => { row[col] = `${zoneB[row[0]].after} (${zoneB[row[0]].before} jusqu’au 28/02/2027)`; });
manualPages[13].blocks[manualPages[13].blocks.length - 1] = { p: "Zone B : montants de l’avenant n° 1 applicables aux nuitées à compter du 1er mars 2027 ; le montant entre parenthèses s’applique aux nuitées antérieures. Tout dépassement non autorisé est déduit du remboursement." };
const annexB = manualPages[30].blocks.find((b) => b.table).table;
annexB.push(["Véhicule 100 % électrique, quelle que soit la puissance (trajets à compter du 1er avril 2027, avenant n° 1)", "0,40 €"]);

const gridPages = grid.pages.map(clone);
gridPages[0].blocks = [{ h1: parts[1].title }, ...gridPages[0].blocks.filter((b) => !b.title && !b.subtitle && !b.note)];

const otherPages = others.flatMap(({ doc, part }) => {
  const pages = doc.pages.map(clone);
  pages[0] = { blocks: [{ h1: part.title }, { p: `Reprise intégrale de la politique publiée par ${doc.pages[0].blocks[2].p.split("Propriétaire : ")[1].replace(/\.$/u, "")}. Les numéros de page du sommaire ci-après renvoient au présent recueil.` }] };
  pages[1].blocks.find((b) => b.table).table.slice(1).forEach((row) => { row[1] = String(Number(row[1]) + part.start - 1); });
  return pages;
});

const pages = [
  { blocks: [{ title: "Northwind Hôtellerie" }, { subtitle: "Recueil consolidé des politiques 2027" }, { p: "Édition consolidée au 1er avril 2027. Propriétaire : Direction administrative et financière (DAF)." }, { note }] },
  { blocks: [{ h1: "Sommaire du recueil" }, { table: [["Partie", "Page"], ...parts.map((p) => [p.title, String(p.start)])] }] },
  { blocks: [{ h1: "Historique des modifications" }, { table: [["Date", "Modification"],
    ["1er janvier 2027", "Manuel Voyages et Notes de frais 2027, version 3.2 ; Grille des zones et des approbateurs 2027."],
    ["15 janvier 2027", "Avenant n° 1 : plafonds hôteliers de la zone B (article 9.3, nuitées à compter du 1er mars 2027) et véhicules personnels électriques (annexe B, trajets à compter du 1er avril 2027)."],
    ["1er avril 2027", "Consolidation du recueil : intégration de l’avenant n° 1 et des politiques achats, événements, flotte, cadeaux et télétravail."]] },
    { p: "Le recueil reprend chaque document à l’identique, à l’exception des pages de couverture et des numéros de page des sommaires. En cas de divergence avec un document publié séparément, la version la plus récente prévaut." }] },
  ...manualPages, ...gridPages, ...otherPages,
];
if (pages.length !== 200) throw new Error(`Recueil : ${pages.length} pages au lieu de 200`);

const id = "northwind-recueil-2027";
const at = { table93: offset.manual + 14, exception: offset.manual + 16, annexB: offset.manual + 31, gridZones: offset.grid + 1, gridApprovers: offset.grid + 2, gridVehicle: offset.grid + 3 };
const byId = Object.fromEntries(manual.questions.map((q) => [q.id, q]));
const fact = (q, label, page) => ({ ...clone(byId[q].facts.find((f) => f.label === label)), doc: id, page });
const long = {
  id, lang: "fr", series: ["long"], title: "Northwind Hôtellerie — Recueil consolidé des politiques 2027",
  fileName: "Northwind - Recueil consolide des politiques 2027 (synthetique).docx", titleKeyword: "northwind", docKeyword: "recueil consolide", synthetic: note, pages,
  questions: [
    { ...clone(byId.q3), pages: [at.annexB], documents: [id], facts: byId.q3.facts.map((f) => ({ ...clone(f), doc: id, page: at.annexB })) },
    { ...clone(byId.q6), pages: [at.table93, at.exception, at.gridZones, at.gridApprovers], documents: [id], multiDoc: false,
      facts: [fact("q6", "165 € par nuit", at.table93), fact("q6", "Lyon en zone B", at.gridZones), fact("q6", "Directeur régional Centre-Est", at.gridApprovers),
        fact("q6", "Formulaire EXC-07", at.exception), fact("q6", "5 jours ouvrés avant", at.exception)] },
    { ...clone(byId.q7), pages: [at.annexB, at.gridVehicle], documents: [id], multiDoc: false,
      facts: [fact("q7", "0,40 €/km", at.annexB), fact("q7", "1 200 km par mois", at.annexB), fact("q7", "RAF de la direction régionale", at.gridVehicle)] },
  ],
};

fs.mkdirSync(path.join(here, "tiers"), { recursive: true });
for (const doc of [...decoys, ...extras]) fs.writeFileSync(path.join(here, "tiers", `${doc.id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
fs.writeFileSync(path.join(here, `${id}.json`), `${JSON.stringify(long, null, 2)}\n`);
const chars = (doc) => doc.pages.reduce((n, p) => n + JSON.stringify(p.blocks).length, 0);
for (const doc of [...decoys, ...extras, long]) console.log(`${doc.id}: ${doc.pages.length} pages, ~${chars(doc)} caractères`);
console.log("Pages attendues du recueil :", JSON.stringify(at));

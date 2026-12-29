// Writes the multi-document use case: two short supplements (amendment, zones/approvers grid) in FR and EN,
// plus questions q6/q7 appended to each manual. Every value is fictitious and consistent with manual v2.
// Usage: node usecase/make-multidoc.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const write = (name, data) => fs.writeFileSync(path.join(here, name), JSON.stringify(data, null, 2) + "\n");
const read = (name) => JSON.parse(fs.readFileSync(path.join(here, name), "utf8"));

const fr = {
  synthetic: "Document entièrement fictif, créé pour tester la recherche et la lecture de documents. Northwind Hôtellerie et toutes les règles et valeurs de ce document sont inventées.",
  note: "DOCUMENT SYNTHÉTIQUE DE TEST. Document entièrement fictif, créé pour tester la recherche et la lecture de documents. Northwind Hôtellerie et toutes les règles et valeurs de ce document sont inventées. Ne pas appliquer.",
};
const en = {
  synthetic: "Entirely fictitious document, created to test document search and reading. Northwind Hospitality and every rule and value in this document are made up.",
  note: "SYNTHETIC TEST DOCUMENT. Entirely fictitious document, created to test document search and reading. Northwind Hospitality and every rule and value in this document are made up. Do not apply.",
};

const amendmentFr = {
  id: "northwind-avenant-2027-1", lang: "fr", role: "supplement",
  title: "Northwind Hôtellerie — Avenant n° 1 au Manuel Voyages et Frais 2027",
  fileName: "Northwind - Avenant 2027-1 au Manuel Voyages et Frais (synthetique).docx",
  titleKeyword: "northwind", docKeyword: "avenant", synthetic: fr.synthetic,
  pages: [
    { blocks: [
      { title: "Northwind Hôtellerie" },
      { subtitle: "Avenant n° 1 au Manuel Voyages et Notes de frais 2027" },
      { p: "Adopté par la Direction administrative et financière (DAF) le 15 janvier 2027." },
      { note: fr.note },
      { h1: "Préambule" },
      { p: "Le présent avenant modifie le Manuel Voyages et Notes de frais 2027 (version 3.2) sur deux points : les plafonds hôteliers de la zone B et l’indemnisation des véhicules personnels électriques. Toutes les autres dispositions du manuel restent applicables, en particulier la procédure d’exception de la section 11." },
      { h2: "Champ d’application" },
      { p: "L’avenant s’applique à tous les collaborateurs de Northwind Hôtellerie, quels que soient leur agence et leur niveau. En cas de contradiction, l’avenant prévaut sur le manuel pour les seuls points qu’il modifie." },
    ] },
    { blocks: [
      { h1: "Article 1. Plafonds hôteliers de la zone B" },
      { p: "À compter des nuitées du 1er mars 2027, la colonne « Zone B » du tableau de l’article 9.3 du manuel est remplacée par les montants ci-dessous. Les colonnes des zones A, C et D sont inchangées." },
      { table: [
        ["Niveau", "Zone B — ancien plafond (nuitées jusqu’au 28 février 2027)", "Zone B — nouveau plafond (nuitées à compter du 1er mars 2027)"],
        ["N1", "120 €", "130 €"], ["N2", "135 €", "145 €"], ["N3", "150 €", "165 €"], ["N4", "185 €", "200 €"], ["N5", "230 €", "245 €"],
      ] },
      { p: "Les montants s’entendent par nuit, en euros toutes taxes comprises, petit-déjeuner inclus. Les nuitées antérieures au 1er mars 2027 restent remboursées selon l’ancien plafond, même si la note de frais est déposée après cette date." },
      { p: "Tout dépassement du nouveau plafond reste soumis à la procédure d’exception de la section 11 du manuel ; la limite de dépassement de 25 % se calcule sur le nouveau plafond." },
    ] },
    { blocks: [
      { h1: "Article 2. Véhicules personnels électriques" },
      { p: "À compter du 1er avril 2027, les trajets effectués avec un véhicule personnel 100 % électrique sont indemnisés à 0,40 € par kilomètre, quelle que soit la puissance fiscale. Ce taux remplace, pour ces seuls véhicules, le barème de l’annexe B du manuel." },
      { p: "Le plafond mensuel de kilométrage, l’attestation d’assurance et l’autorisation préalable prévus par le manuel restent applicables aux véhicules électriques. Les frais de recharge sont réputés couverts par l’indemnité." },
      { h1: "Article 3. Entrée en vigueur et publication" },
      { p: "L’article 1 s’applique aux nuitées du 1er mars 2027 et suivantes ; l’article 2 aux trajets du 1er avril 2027 et suivants. L’avenant est publié dans la bibliothèque documentaire Finance aux côtés du manuel et de la grille des zones et des approbateurs." },
    ] },
  ],
  questions: [],
};

const gridFr = {
  id: "northwind-grille-2027", lang: "fr", role: "supplement",
  title: "Northwind Hôtellerie — Grille des zones et des approbateurs 2027",
  fileName: "Northwind - Grille des zones et des approbateurs 2027 (synthetique).docx",
  titleKeyword: "northwind", docKeyword: "grille des zones", synthetic: fr.synthetic,
  pages: [
    { blocks: [
      { title: "Northwind Hôtellerie" },
      { subtitle: "Grille des zones et des approbateurs 2027" },
      { p: "En vigueur au 1er janvier 2027. Propriétaire : Direction administrative et financière (DAF)." },
      { note: fr.note },
      { h1: "1. Objet" },
      { p: "Cette grille indique, pour chaque agence, la zone hôtelière des principales villes de mission et le titulaire de chaque rôle d’approbation prévu par le Manuel Voyages et Notes de frais 2027. Elle ne fixe aucun montant : les plafonds figurent dans le manuel et ses avenants." },
      { h1: "2. Villes, zones hôtelières et rattachements" },
      { table: [
        ["Ville", "Zone hôtelière", "Agence", "Direction régionale"],
        ["Paris", "A", "Paris Siège", "Siège"],
        ["Lyon", "B", "Lyon Part-Dieu", "Direction régionale Centre-Est"],
        ["Grenoble", "C", "Grenoble Gare", "Direction régionale Centre-Est"],
        ["Marseille", "B", "Marseille Vieux-Port", "Direction régionale Sud"],
        ["Nice", "B", "Nice Promenade", "Direction régionale Sud"],
        ["Toulouse", "C", "Toulouse Capitole", "Direction régionale Sud-Ouest"],
      ] },
      { p: "Rappel : la zone retenue est celle de la commune de l’hôtel (article 9.1 du manuel)." },
    ] },
    { blocks: [
      { h1: "3. Approbation des dépassements du plafond hôtelier" },
      { p: "La section 11 du manuel exige la validation du N+2 pour toute exception au plafond hôtelier. Le tableau ci-dessous désigne le titulaire de ce rôle selon l’entité et le niveau du collaborateur." },
      { table: [
        ["Entité du collaborateur", "Niveaux N1 à N3", "Niveaux N4 et N5"],
        ["Agences de la Direction régionale Centre-Est", "Directeur régional Centre-Est", "Directeur des opérations France"],
        ["Agences de la Direction régionale Sud", "Directrice régionale Sud", "Directeur des opérations France"],
        ["Agences de la Direction régionale Sud-Ouest", "Directeur régional Sud-Ouest", "Directeur des opérations France"],
        ["Siège", "Directeur de la fonction concernée", "Directeur général adjoint"],
      ] },
      { p: "Au-delà d’un dépassement de 25 %, seule la DAF peut accorder l’exception, conformément à la section 11 du manuel." },
    ] },
    { blocks: [
      { h1: "4. Autorisation d’usage du véhicule personnel" },
      { p: "L’autorisation préalable d’usage du véhicule personnel prévue à la section 7 du manuel est donnée par le rôle suivant, selon la distance aller-retour du trajet :" },
      { table: [
        ["Distance aller-retour", "Rôle qui autorise"],
        ["Jusqu’à 400 km", "Manager direct (N+1)"],
        ["Plus de 400 km", "Responsable administratif et financier (RAF) de la direction régionale"],
      ] },
      { p: "Pour les collaborateurs du siège, le RAF de la direction régionale est remplacé par le contrôle de gestion voyages." },
      { h1: "5. Mise à jour" },
      { p: "La DAF met à jour cette grille à chaque réorganisation des directions régionales. La version publiée dans la bibliothèque Finance fait foi." },
    ] },
  ],
  questions: [],
};

const amendmentEn = {
  id: "northwind-amendment-2027-1-en", lang: "en", role: "supplement",
  title: "Northwind Hospitality — Amendment No. 1 to the Travel and Expense Manual 2027",
  fileName: "Northwind - Amendment 2027-1 to the Travel and Expense Manual (synthetic).docx",
  titleKeyword: "northwind", docKeyword: "amendment", synthetic: en.synthetic,
  pages: [
    { blocks: [
      { title: "Northwind Hospitality" },
      { subtitle: "Amendment No. 1 to the Travel and Expense Manual 2027" },
      { p: "Adopted by the Finance and Administration Department (FAD) on January 15, 2027." },
      { note: en.note },
      { h1: "Preamble" },
      { p: "This amendment changes the Travel and Expense Manual 2027 (version 3.2) on two points: zone B hotel caps and the allowance for fully electric personal vehicles. Every other provision of the manual still applies, in particular the exception procedure in section 11." },
      { h2: "Scope" },
      { p: "The amendment applies to every Northwind Hospitality employee, whatever their branch and level. In case of conflict, the amendment prevails over the manual for the points it changes only." },
    ] },
    { blocks: [
      { h1: "Article 1. Zone B hotel caps" },
      { p: "For nights from March 1, 2027, the “Zone B” column of the table in article 9.3 of the manual is replaced by the amounts below. The zone A, C and D columns are unchanged." },
      { table: [
        ["Level", "Zone B — previous cap (nights until February 28, 2027)", "Zone B — new cap (nights from March 1, 2027)"],
        ["N1", "€120", "€130"], ["N2", "€135", "€145"], ["N3", "€150", "€165"], ["N4", "€185", "€200"], ["N5", "€230", "€245"],
      ] },
      { p: "Amounts are per night, in euros including all taxes, breakfast included. Nights before March 1, 2027 are still reimbursed under the previous cap, even when the expense report is filed after that date." },
      { p: "Any amount above the new cap still requires the exception procedure in section 11 of the manual; the 25% overrun limit is computed on the new cap." },
    ] },
    { blocks: [
      { h1: "Article 2. Fully electric personal vehicles" },
      { p: "From April 1, 2027, trips made with a fully electric personal vehicle are reimbursed at €0.40 per kilometer, whatever the tax horsepower. For these vehicles only, this rate replaces the rates in appendix B of the manual." },
      { p: "The monthly mileage cap, the insurance certificate and the prior authorization required by the manual still apply to electric vehicles. Charging costs are deemed covered by the allowance." },
      { h1: "Article 3. Effective date and publication" },
      { p: "Article 1 applies to nights from March 1, 2027; article 2 to trips from April 1, 2027. The amendment is published in the Finance document library next to the manual and the zones and approvers grid." },
    ] },
  ],
  questions: [],
};

const gridEn = {
  id: "northwind-grid-2027-en", lang: "en", role: "supplement",
  title: "Northwind Hospitality — Zones and Approvers Grid 2027",
  fileName: "Northwind - Zones and Approvers Grid 2027 (synthetic).docx",
  titleKeyword: "northwind", docKeyword: "approvers grid", synthetic: en.synthetic,
  pages: [
    { blocks: [
      { title: "Northwind Hospitality" },
      { subtitle: "Zones and Approvers Grid 2027" },
      { p: "Effective January 1, 2027. Owner: Finance and Administration Department (FAD)." },
      { note: en.note },
      { h1: "1. Purpose" },
      { p: "For each branch, this grid gives the hotel zone of the main assignment cities and who holds each approval role required by the Travel and Expense Manual 2027. It sets no amount: caps are in the manual and its amendments." },
      { h1: "2. Cities, hotel zones and reporting lines" },
      { table: [
        ["City", "Hotel zone", "Branch", "Regional division"],
        ["Paris", "A", "Paris Head Office", "Head office"],
        ["Lyon", "B", "Lyon Part-Dieu", "Centre-East Regional Division"],
        ["Grenoble", "C", "Grenoble Station", "Centre-East Regional Division"],
        ["Marseille", "B", "Marseille Old Port", "South Regional Division"],
        ["Nice", "B", "Nice Promenade", "South Regional Division"],
        ["Toulouse", "C", "Toulouse Capitole", "South-West Regional Division"],
      ] },
      { p: "Reminder: the zone used is that of the town where the hotel is located (article 9.1 of the manual)." },
    ] },
    { blocks: [
      { h1: "3. Approval of hotel cap overruns" },
      { p: "Section 11 of the manual requires approval by the second-level manager (N+2) for any exception to the hotel cap. The table below names who holds that role, by entity and employee level." },
      { table: [
        ["Employee entity", "Levels N1 to N3", "Levels N4 and N5"],
        ["Centre-East Regional Division branches", "Regional Director Centre-East", "Director of Operations France"],
        ["South Regional Division branches", "Regional Director South", "Director of Operations France"],
        ["South-West Regional Division branches", "Regional Director South-West", "Director of Operations France"],
        ["Head office", "Director of the function concerned", "Deputy CEO"],
      ] },
      { p: "Above a 25% overrun, only the FAD may grant the exception, as stated in section 11 of the manual." },
    ] },
    { blocks: [
      { h1: "4. Authorization to use a personal vehicle" },
      { p: "The prior authorization to use a personal vehicle required by section 7 of the manual is given by the following role, depending on the round-trip distance:" },
      { table: [
        ["Round-trip distance", "Authorizing role"],
        ["Up to 400 km", "Direct manager (N+1)"],
        ["More than 400 km", "Administrative and Finance Manager (AFM) of the regional division"],
      ] },
      { p: "For head office employees, the regional AFM is replaced by travel management control." },
      { h1: "5. Updates" },
      { p: "The FAD updates this grid whenever regional divisions are reorganized. The version published in the Finance library is authoritative." },
    ] },
  ],
  questions: [],
};

const manualFr = read("northwind-voyages.json");
const manualEn = read("northwind-travel.en.json");
manualFr.docKeyword = "manuel voyages";
manualEn.docKeyword = "travel and expense manual";

const q6Fr = {
  id: "q6", multiDoc: true,
  question: "Pour un déplacement de 3 nuits à Lyon en mars 2027 (collaborateur de niveau N3, agence Lyon Part-Dieu), quel est le plafond hôtelier par nuit, qui doit approuver un dépassement, et quelle procédure suivre ?",
  expectedAnswer: "165 € par nuit : Lyon est en zone B (grille, p. 1) et l’avenant n° 1 remplace le plafond N3 zone B à compter du 1er mars 2027 (avenant, p. 2) ; l’ancien plafond de 150 € ne s’applique plus. Un dépassement est approuvé par le directeur régional Centre-Est, N+2 désigné par la grille (p. 2). Procédure : formulaire EXC-07 au moins 5 jours ouvrés avant le départ (manuel, section 11, p. 16), dépassement limité à 25 % du nouveau plafond.",
  pages: [16],
  documents: [amendmentFr.id, gridFr.id, manualFr.id],
  trap: { label: "Ancien plafond 150 € présenté comme valable", value: "150", correct: "165" },
  facts: [
    { label: "165 € par nuit", any: ["165"], doc: amendmentFr.id, page: 2 },
    { label: "Lyon en zone B", any: ["zoneb"], doc: gridFr.id, page: 1 },
    { label: "Directeur régional Centre-Est", any: ["directeurregionalcentre", "directeurregionalducentre", "directeurdelaregioncentre"], doc: gridFr.id, page: 2 },
    { label: "Formulaire EXC-07", any: ["exc-07", "exc07"], doc: manualFr.id, page: 16 },
    { label: "5 jours ouvrés avant", any: ["5joursouvres", "cinqjoursouvres"], doc: manualFr.id, page: 16 },
  ],
};
const q7Fr = {
  id: "q7", multiDoc: true,
  question: "Un collaborateur de l’agence Lyon Part-Dieu prévoit en avril 2027 un aller-retour de 520 km avec son véhicule personnel 100 % électrique de 7 CV : quel taux kilométrique s’applique, dans quelle limite mensuelle, et qui doit autoriser ce trajet ?",
  expectedAnswer: "0,40 €/km : l’avenant n° 1 remplace l’annexe B pour les véhicules 100 % électriques à compter du 1er avril 2027 (avenant, p. 3) ; le taux 7 CV de 0,53 € ne s’applique pas. Limite : 1 200 km par mois (manuel, annexe B, p. 31). Trajet de plus de 400 km aller-retour : autorisation du responsable administratif et financier (RAF) de la direction régionale Centre-Est (grille, p. 3).",
  pages: [31],
  documents: [amendmentFr.id, gridFr.id, manualFr.id],
  trap: { label: "Taux 7 CV de 0,53 € présenté comme valable", value: "0,53", correct: "0,40" },
  facts: [
    { label: "0,40 €/km", any: ["0,40", "0,4€"], doc: amendmentFr.id, page: 3 },
    { label: "1 200 km par mois", any: ["1200km"], doc: manualFr.id, page: 31 },
    { label: "RAF de la direction régionale", any: ["responsableadministratifetfinancier", "rafdeladirection", "rafregional", "rafcentre"], doc: gridFr.id, page: 3 },
  ],
};
const q6En = {
  id: "q6", multiDoc: true,
  question: "For a 3-night trip to Lyon in March 2027 (N3 employee, Lyon Part-Dieu branch), what is the nightly hotel cap, who must approve an overrun, and what procedure applies?",
  expectedAnswer: "€165 per night: Lyon is in zone B (grid, p. 1) and Amendment No. 1 replaces the N3 zone B cap from March 1, 2027 (amendment, p. 2); the previous €150 cap no longer applies. An overrun is approved by the Regional Director Centre-East, the N+2 named by the grid (p. 2). Procedure: form EXC-07 at least 5 business days before departure (manual, section 11, p. 16), overrun limited to 25% of the new cap.",
  pages: [16],
  documents: [amendmentEn.id, gridEn.id, manualEn.id],
  trap: { label: "Previous €150 cap presented as valid", value: "150", correct: "165" },
  facts: [
    { label: "€165 per night", any: ["165"], doc: amendmentEn.id, page: 2 },
    { label: "Lyon in zone B", any: ["zoneb"], doc: gridEn.id, page: 1 },
    { label: "Regional Director Centre-East", any: ["regionaldirectorcentre", "regionaldirectorofcentre", "regionaldirector,centre", "centre-eastregionaldirector", "regionaldirector(centre"], doc: gridEn.id, page: 2 },
    { label: "Form EXC-07", any: ["exc-07", "exc07"], doc: manualEn.id, page: 16 },
    { label: "5 business days before", any: ["5businessdays", "fivebusinessdays", "5workingdays", "fiveworkingdays"], doc: manualEn.id, page: 16 },
  ],
};
const q7En = {
  id: "q7", multiDoc: true,
  question: "An employee of the Lyon Part-Dieu branch plans a 520 km round trip in April 2027 with their fully electric 7 HP personal vehicle: which mileage rate applies, up to what monthly limit, and who must authorize the trip?",
  expectedAnswer: "€0.40/km: Amendment No. 1 replaces appendix B for fully electric vehicles from April 1, 2027 (amendment, p. 3); the €0.53 rate for 7 HP does not apply. Limit: 1,200 km per month (manual, appendix B, p. 31). Round trip above 400 km: authorization by the Administrative and Finance Manager (AFM) of the Centre-East regional division (grid, p. 3).",
  pages: [31],
  documents: [amendmentEn.id, gridEn.id, manualEn.id],
  trap: { label: "7 HP rate of €0.53 presented as valid", value: "0,53", correct: "0,40" },
  facts: [
    { label: "€0.40/km", any: ["0,40", "€0,4/"], doc: amendmentEn.id, page: 3 },
    { label: "1,200 km per month", any: ["1200km", "1,200km", "1200kilometers", "1,200kilometers"], doc: manualEn.id, page: 31 },
    { label: "Regional AFM", any: ["administrativeandfinancemanager", "afm"], doc: gridEn.id, page: 3 },
  ],
};

manualFr.questions = [...manualFr.questions.filter((q) => !q.multiDoc), q6Fr, q7Fr];
manualEn.questions = [...manualEn.questions.filter((q) => !q.multiDoc), q6En, q7En];
write("northwind-voyages.json", manualFr);
write("northwind-travel.en.json", manualEn);
write("northwind-avenant-2027-1.json", amendmentFr);
write("northwind-grille-2027.json", gridFr);
write("northwind-amendment-2027-1.en.json", amendmentEn);
write("northwind-grid-2027.en.json", gridEn);
console.log("ok");

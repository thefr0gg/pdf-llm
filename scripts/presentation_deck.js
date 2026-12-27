// Builds the project presentation (in French) in the app's "registry desk" design.
//
//   node scripts/presentation_deck.js [benchmark-dir] [output.pptx] [--benchmark-only]
//
// A later run in <benchmark-dir>-after adds a before-and-after slide.
//
// Needs pptxgenjs, simple-icons and sharp. llama.cpp is not in simple-icons:
// its logo is read from <benchmark-dir>/logos/llamacpp.png (the ggml-org
// avatar on GitHub) and left out if the file is missing. The benchmark section reads summary.json (from
// `benchmark_rag.py score`); without it every chart is a marked placeholder.
// findings.json, if present, supplies the headlines written after reading the
// results.

const fs = require("fs");
const path = require("path");
const PptxGenJS = require("pptxgenjs");
const icons = Object.values(require("simple-icons"));
const sharp = require("sharp");

// Each technology's own logo, as PNG data.
const LOGOS = {};
async function loadLogos() {
  const png = async (input) => "image/png;base64," + (await sharp(input, { density: 1200 }).resize(256, 256).png().toBuffer()).toString("base64");
  for (const slug of ["react", "reactrouter", "tailwindcss", "typescript", "vite", "nodedotjs", "python", "fastapi", "sqlalchemy", "postgresql", "docker", "huggingface", "paddlepaddle", "qwen", "nvidia", "amd"]) {
    const icon = icons.find((i) => i.slug === slug);
    LOGOS[slug] = await png(Buffer.from(icon.svg.replace("<svg ", `<svg fill="#${icon.hex}" width="24" height="24" `)));
  }
  const llama = path.join(process.argv[2] || path.join(__dirname, "..", "data", "eval", "benchmark"), "logos", "llamacpp.png");
  if (fs.existsSync(llama)) LOGOS.llamacpp = await png(llama);
}

const root = path.resolve(__dirname, "..");
const benchmarkOnly = process.argv.includes("--benchmark-only");
const dir = process.argv[2] || path.join(root, "data", "eval", "benchmark");
const out = process.argv[3] || path.join(dir, "pdf-llm-presentation.pptx");

const read = (name, fallback) => {
  const file = path.join(dir, name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
};
const summary = read("summary.json", null);
const findings = read("findings.json", {});

// The light and dark tokens of frontend/app/app.css.
const C = {
  canvas: "F3F6F9", surface: "FFFFFF", ink: "141B3C", muted: "515A7A", line: "CBD3E1",
  strong: "7C86A8", brand: "2436A8", highlight: "FFE45C", success: "17704A",
  danger: "C22F2F", track: "E3E8F1", night: "0E1330", nightInk: "E8ECFA", nightMuted: "A9B3D6",
};
// The app uses Bricolage Grotesque and IBM Plex Sans, which Windows lacks.
// Change these two lines after installing them.
const HEAD = "Bahnschrift";
const BODY = "Arial";

async function build() {
await loadLogos();
const pres = new PptxGenJS();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.theme = { headFontFace: HEAD, bodyFontFace: BODY };
pres.title = benchmarkOnly ? "PDF LLM : benchmark" : "PDF LLM : présentation du projet";

// Page title over the double rule the app draws under every page heading.
const rule = (y, color) => [0, 0.05].map((offset) => ({
  line: { x: 0.6, y: y + offset, w: 12.13, h: 0, line: { color, width: 0.75 } },
}));
pres.defineSlideMaster({
  title: "PAGE",
  background: { color: C.canvas },
  objects: [
    ...rule(1.22, C.brand),
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.42, w: 12.13, h: 0.72, margin: 0, fontFace: HEAD, fontSize: 28, bold: true, color: C.ink, align: "left", valign: "bottom" }, text: "" } },
    { text: { text: "PDF LLM", options: { x: 0.6, y: 7.04, w: 4, h: 0.26, margin: 0, fontSize: 10, color: C.muted } } },
  ],
  slideNumber: { x: 12.23, y: 7.04, w: 0.5, h: 0.26, fontSize: 10, color: C.muted, align: "right" },
});
pres.defineSlideMaster({ title: "COVER", background: { color: C.night }, objects: [] });

const text = (slide, value, options) =>
  slide.addText(value, { isTextBox: true, margin: 0, fontSize: 14, color: C.ink, valign: "top", ...options });
const sheet = (slide, x, y, w, h, fill = C.surface, border = C.line) =>
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: border, width: 0.75 } });
// A rubber stamp: the app's one use of capitals.
function stamp(slide, label, x, y, w, color) {
  const frame = (inset) => slide.addShape(pres.shapes.RECTANGLE, {
    x: x + inset, y: y + inset, w: w - 2 * inset, h: 0.42 - 2 * inset,
    fill: { color: C.surface, transparency: 100 }, line: { color, width: 1 }, rotate: -4,
  });
  frame(0);
  frame(0.04);
  text(slide, label.toUpperCase(), { x, y, w, h: 0.42, fontFace: HEAD, fontSize: 12, bold: true, color, align: "center", valign: "middle", charSpacing: 1, rotate: -4 });
}
function arrow(slide, x, y, w, h = 0, color = C.strong) {
  slide.addShape(pres.shapes.LINE, { x, y, w, h, line: { color, width: 1.5, endArrowType: "triangle" } });
}
function box(slide, x, y, w, h, head, detail, fill = C.surface, border = C.line) {
  sheet(slide, x, y, w, h, fill, border);
  text(slide, head, { x: x + 0.14, y: y + 0.16, w: w - 0.28, h: 0.34, fontFace: HEAD, fontSize: 15, bold: true });
  text(slide, detail, { x: x + 0.14, y: y + 0.55, w: w - 0.28, h: h - 0.66, fontSize: w >= 3 && h >= 1.6 ? 14 : 11.5, color: C.muted });
}
let section;
function begin(title) {
  section = title;
  pres.addSection({ title });
}
function page(title, notes) {
  const slide = pres.addSlide({ masterName: "PAGE", sectionTitle: section });
  slide.addText(title, { placeholder: "title" });
  if (notes) slide.addNotes(notes);
  return slide;
}
// The headline under a title: what the chart shows, or what it will show.
function claim(slide, key, fallback) {
  text(slide, findings[key] || fallback, { x: 0.6, y: 1.45, w: 12.13, h: 0.55, fontSize: 15 });
}
function placeholder(slide, x, y, w, h, label) {
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: C.surface }, line: { color: C.strong, width: 1, dashType: "dash" } });
  text(slide, label, { x: x + 0.3, y, w: w - 0.6, h, color: C.muted, align: "center", valign: "middle" });
}

const tests = summary ? summary.filter((s) => s.kind === "test").sort((a, b) => a.stage - b.stage) : [];
const repeat = summary ? summary.find((s) => s.kind === "repeat") : null;
const first = tests[0];
const last = tests[tests.length - 1];
const labels = tests.map((s) => String(s.stage));
// The corpus sizes measured, or the planned ones before a run.
const sizes = tests.length ? tests.map((s) => s.stage) : [0, 50, 100, 200, 400];
const largest = sizes[sizes.length - 1];
const pct = (value) => Math.round(value * 1000) / 10;
const fr = (value, digits = 1) => value.toLocaleString("fr-FR", { maximumFractionDigits: digits });

function chart(slide, type, series, box, extra = {}) {
  slide.addChart(type, series.map(([name, values]) => ({ name, labels, values })), {
    ...box,
    // One colour for a single series, or every column takes its own.
    chartColors: series.length > 1 ? [C.brand, C.strong, C.success, C.danger] : [C.brand],
    chartArea: { fill: { color: C.surface }, border: { color: C.line, pt: 0.75 } },
    catAxisLabelColor: C.muted, valAxisLabelColor: C.muted,
    catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, dataLabelFontSize: 11,
    catAxisLabelFontFace: BODY, valAxisLabelFontFace: BODY, dataLabelFontFace: BODY,
    valGridLine: { color: C.track, size: 0.75 }, catGridLine: { style: "none" },
    showValue: true, dataLabelPosition: type === pres.charts.LINE ? "t" : "outEnd",
    showLegend: series.length > 1, legendPos: "b", legendFontSize: 11, legendColor: C.muted,
    showCatAxisTitle: true, catAxisTitle: "Documents dans le corpus RAG",
    catAxisTitleFontSize: 11, catAxisTitleColor: C.muted,
    ...extra,
  });
}
const AREA = { x: 0.6, y: 2.15, w: 8.6, h: 4.65 };
function aside(slide, items) {
  items.forEach(([value, label], index) => {
    const y = 2.15 + index * 1.58;
    sheet(slide, 9.5, y, 3.23, 1.45);
    text(slide, value, { x: 9.7, y: y + 0.14, w: 2.85, h: 0.6, fontFace: HEAD, fontSize: 30, bold: true, color: C.brand });
    text(slide, label, { x: 9.7, y: y + 0.82, w: 2.85, h: 0.55, fontSize: 11.5, color: C.muted });
  });
}

const bullets = (slide, items, options) =>
  text(slide, items.map((item, i) => ({ text: item, options: { bullet: true, breakLine: i < items.length - 1 } })),
    { paraSpaceAfter: 12, ...options });
function table(slide, rows, options) {
  slide.addTable(rows.map((row, r) => row.map((value, c) => ({
    text: value,
    options: {
      bold: r === 0 || c === 0, color: r === 0 ? C.nightInk : C.ink,
      fill: { color: r === 0 ? C.night : C.surface }, align: c && options.center ? "center" : "left",
    },
  }))), { x: 0.6, w: 12.13, fontSize: 13, valign: "middle", border: { color: C.line, pt: 0.75 }, margin: 0.08, ...options });
}
const logo = (slide, key, x, y, size = 0.34) => {
  if (LOGOS[key]) slide.addImage({ data: LOGOS[key], x, y, w: size, h: size, altText: key });
};
const line = (slide, x, y, w, h, color = C.strong, extra = {}) =>
  slide.addShape(pres.shapes.LINE, { x, y, w, h, line: { color, width: 1.5, ...extra } });
const label = (slide, value, x, y, w, options = {}) =>
  text(slide, value, { x, y, w, h: 0.26, fontSize: 11, color: C.muted, ...options });

let slide;
if (!benchmarkOnly) {
// Couverture
begin("Introduction");
const cover = pres.addSlide({ masterName: "COVER", sectionTitle: section });
stamp(cover, "Présentation", 0.9, 1.25, 2.1, C.highlight);
text(cover, "PDF LLM", { x: 0.9, y: 2.15, w: 8, h: 0.95, fontFace: HEAD, fontSize: 60, bold: true, color: C.nightInk });
text(cover, "Extraction structurée de documents PDF sur une infrastructure locale", { x: 0.9, y: 3.25, w: 7.6, h: 1.2, fontSize: 26, color: C.nightInk });
text(cover, "Plateforme, architecture, chaîne d'extraction et benchmark", { x: 0.9, y: 5.3, w: 7.8, h: 0.4, fontSize: 15, color: C.nightMuted });
// A page being read, one value highlighted.
cover.addShape(pres.shapes.RECTANGLE, { x: 9.5, y: 1.25, w: 2.9, h: 4.6, fill: { color: C.surface }, line: { color: C.surface, width: 1 } });
[1.8, 1.2, 2.2, 1.9, 2.2, 1.6, 2.2, 1.4, 2.0].forEach((w, i) => {
  const y = 1.7 + i * 0.42;
  if (i === 6) cover.addShape(pres.shapes.RECTANGLE, { x: 9.77, y: y - 0.09, w: 2.36, h: 0.3, fill: { color: C.highlight }, line: { color: C.highlight, width: 0.5 } });
  cover.addShape(pres.shapes.RECTANGLE, { x: 9.85, y, w, h: 0.11, fill: { color: i ? C.line : C.brand }, line: { color: i ? C.line : C.brand, width: 0.5 } });
});

// Sommaire
slide = page("Sommaire");
[
  ["Présentation du projet", "Contexte, objectif, fonctionnalités et rôles"],
  ["Architecture de la plateforme", "Composants, données et technologies"],
  ["Chaîne d'extraction PDF", "De la page numérisée au résultat vérifié"],
  ["Exploitation", "Corpus RAG, sécurité et limites"],
  ["Benchmark", "Précision, confiance et vitesse lorsque le corpus grandit"],
].forEach(([head, detail], i) => {
  const y = 1.65 + i * 1.04;
  sheet(slide, 0.6, y, 12.13, 0.9);
  text(slide, String(i + 1), { x: 0.9, y, w: 0.6, h: 0.9, fontFace: HEAD, fontSize: 26, bold: true, color: C.brand, valign: "middle" });
  text(slide, head, { x: 1.7, y, w: 4.6, h: 0.9, fontFace: HEAD, fontSize: 19, bold: true, valign: "middle" });
  text(slide, detail, { x: 6.4, y, w: 6.1, h: 0.9, fontSize: 14, color: C.muted, valign: "middle" });
});

// Contexte
begin("Présentation du projet");
slide = page("Contexte et objectif");
text(slide, "Les reçus, factures et formulaires s'accumulent au format PDF, et leurs données restent enfermées dans des images de pages.", { x: 0.6, y: 1.55, w: 12.13, h: 0.55, fontSize: 16 });
box(slide, 0.6, 2.4, 3.6, 2.3, "Documents PDF", "Numérisés ou numériques : reçus, factures, formulaires d'une même organisation");
arrow(slide, 4.3, 3.55, 0.6);
box(slide, 5.0, 2.4, 3.3, 2.3, "PDF LLM", "Lecture par OCR, puis structuration par un modèle de langage exécuté localement", C.surface, C.brand);
arrow(slide, 8.4, 3.55, 0.6);
box(slide, 9.1, 2.4, 3.63, 2.3, "Données structurées", "Type, titre, résumé, parties, dates, montants, identifiants et autres informations");
[
  ["Local", "Les documents et l'inférence restent sur l'infrastructure de l'organisation."],
  ["Prévisible", "La réponse suit toujours le même schéma JSON."],
  ["Vérifiable", "Un réviseur contrôle le résultat face à la page."],
].forEach(([head, detail], i) => box(slide, 0.6 + i * 4.11, 5.15, 3.9, 1.6, head, detail));

// Fonctionnalités
slide = page("Fonctionnalités principales");
[
  ["Dépôt de documents", "Envoi unitaire ou par lot, avec détection des doublons et historique de chaque extraction."],
  ["Lecture OCR", "Toutes les pages sont lues ; les lignes sont reconstituées et le texte incertain est signalé."],
  ["Extraction structurée", "Un schéma fixe : parties, dates, montants, identifiants et autres détails."],
  ["Réutilisation (RAG)", "Les données de documents similaires aident à lire les caractères peu lisibles."],
  ["Vérification", "Écran de révision avec le texte incertain encadré directement sur la page."],
  ["Administration", "Comptes, rôles, sessions, réglages du modèle et journal d'audit."],
].forEach(([head, detail], i) => box(slide, 0.6 + (i % 3) * 4.11, 1.65 + Math.floor(i / 3) * 2.65, 3.9, 2.4, head, detail));

// Rôles
slide = page("Rôles et contrôle d'accès", "Seul l'administrateur crée les comptes. L'extraction ne peut être lancée que par le propriétaire du document.");
text(slide, "L'interface et la page d'accueil s'adaptent au rôle de la personne connectée.", { x: 0.6, y: 1.5, w: 12.13, h: 0.4, fontSize: 15 });
table(slide, [
  ["Capacité", "Utilisateur", "Réviseur", "Administrateur"],
  ["Déposer, extraire et supprimer ses documents", "Oui", "Non", "Oui"],
  ["Consulter les documents des autres", "Non", "Oui", "Oui"],
  ["Vérifier et corriger les extractions", "Non", "Oui", "Oui"],
  ["Supprimer les documents des autres", "Non", "Non", "Oui"],
  ["Gérer les comptes et le modèle", "Non", "Non", "Oui"],
  ["Exporter et importer les données RAG", "Non", "Non", "Oui"],
], { y: 2.15, colW: [6.03, 2.0, 2.0, 2.1], rowH: 0.62, center: true });

// Architecture
begin("Architecture de la plateforme");
slide = page("Architecture de la plateforme", "Une seule instance du backend : la progression, le cache et la limitation de débit sont conservés en mémoire. Les points d'accès /v1 utilisent un modèle chargé dans le processus backend, distinct de la chaîne d'extraction.");
box(slide, 0.6, 1.95, 2.35, 1.3, "Navigateur", "Application React, interface en français");
box(slide, 0.6, 4.55, 2.35, 1.3, "Frontend :3000", "Serveur Node, rendu côté serveur");
line(slide, 1.77, 3.3, 0, 1.2, C.strong, { beginArrowType: "triangle" });
label(slide, "sert l'application", 1.9, 3.78, 1.3);
logo(slide, "react", 2.47, 2.05, 0.36);
logo(slide, "nodedotjs", 2.47, 4.65, 0.36);
sheet(slide, 3.85, 1.55, 5.35, 5.25, C.surface, C.brand);
text(slide, "Backend FastAPI :8000", { x: 4.05, y: 1.72, w: 5, h: 0.34, fontFace: HEAD, fontSize: 16, bold: true, color: C.brand });
[["API", "REST et WebSocket de progression"], ["Authentification", "Cookies et rôles"]]
  .forEach(([head, detail], i) => box(slide, 4.05 + i * 2.53, 2.2, 2.4, 1.05, head, detail, C.canvas));
text(slide, "Chaîne d'extraction", { x: 4.05, y: 3.5, w: 5, h: 0.3, fontFace: HEAD, fontSize: 13, bold: true });
[["OCR", "PaddleOCR sur CPU"], ["Recherche", "Embeddings e5"], ["Invite et fusion", "Découpe les longs documents"], ["Client LLM", "JSON conforme au schéma"]]
  .forEach(([head, detail], i) => box(slide, 4.05 + (i % 2) * 2.53, 3.9 + Math.floor(i / 2) * 1.38, 2.4, 1.25, head, detail, C.canvas));
logo(slide, "python", 8.25, 1.7, 0.36);
logo(slide, "fastapi", 8.7, 1.7, 0.36);
logo(slide, "paddlepaddle", 5.99, 3.99);
logo(slide, "huggingface", 8.52, 3.99);
arrow(slide, 3.02, 2.6, 0.76);
label(slide, "HTTPS / WS", 2.98, 2.25, 0.85, { align: "center", fontSize: 10 });
box(slide, 10.2, 1.55, 2.53, 1.3, "Fichiers PDF", "Originaux déposés");
box(slide, 10.2, 3.25, 2.53, 1.55, "PostgreSQL", "pgvector : comptes, résultats, corpus et vecteurs");
box(slide, 10.2, 5.25, 2.53, 1.55, "llama.cpp :8080", "Qwen 3.5 4B (GGUF) sur GPU NVIDIA", C.surface, C.brand);
logo(slide, "postgresql", 12.25, 3.37, 0.36);
logo(slide, "llamacpp", 12.25, 5.33, 0.38);
logo(slide, "nvidia", 12.25, 6.3, 0.36);
logo(slide, "qwen", 11.8, 6.3, 0.36);
[[2.2, "fichiers"], [4.02, "SQL"], [6.02, "HTTP"]].forEach(([y, name]) => {
  arrow(slide, 9.25, y, 0.9);
  label(slide, name, 9.25, y - 0.3, 0.9, { align: "center" });
});

// Technologies
slide = page("Socle technique");
[
  ["Interface web", [["react", "React 19"], ["reactrouter", "React Router 7"], ["tailwindcss", "Tailwind CSS 4"], ["typescript", "TypeScript"], ["vite", "Vite 7"]]],
  ["API", [["python", "Python"], ["fastapi", "FastAPI"], ["sqlalchemy", "SQLAlchemy 2"]]],
  ["Données", [["postgresql", "PostgreSQL 16 avec l'extension pgvector", 5]]],
  ["OCR", [["paddlepaddle", "PaddleOCR 3.8 sur PaddlePaddle 3.2 (CPU)", 5]]],
  ["Modèle de langage", [["llamacpp", "llama.cpp", 1], ["qwen", "Qwen 3.5 4B (Q4_K_M)", 3]]],
  ["Recherche sémantique", [["huggingface", "multilingual-e5-small, 384 dimensions", 5]]],
  ["Déploiement", [["docker", "Docker Compose : base, modèle, backend, frontend", 5]]],
].forEach(([layer, items], row) => {
  const y = 1.55 + row * 0.76;
  sheet(slide, 0.6, y, 12.13, 0.66);
  text(slide, layer, { x: 0.85, y, w: 2.4, h: 0.66, fontFace: HEAD, fontSize: 15, bold: true, valign: "middle" });
  let x = 3.4;
  items.forEach(([key, name, span = 1]) => {
    logo(slide, key, x, y + 0.14, 0.38);
    text(slide, name, { x: x + 0.5, y, w: span * 1.84 - 0.5, h: 0.66, fontSize: 13, valign: "middle" });
    x += span * 1.84;
  });
});

// Chaîne d'extraction
begin("Chaîne d'extraction PDF");
slide = page("Chaîne d'extraction d'un document", "Une requête exécute toute la chaîne. Les étapes en pointillés sont optionnelles : leur échec est journalisé et l'extraction continue.");
text(slide, "Sept étapes, suivies en direct par l'utilisateur.", { x: 0.6, y: 1.5, w: 12.13, h: 0.4, fontSize: 15 });
[
  ["Lecture", "Contrôle des droits et nombre de pages"],
  ["OCR", "Chaque page rendue à 200 dpi puis lue"],
  ["Préparation", "Lignes reconstituées, confiance annotée"],
  ["Recherche", "Fiches de documents similaires"],
  ["Modèle", "JSON produit puis validé"],
  ["Indexation", "Données organisées ajoutées au corpus"],
  ["Enregistrement", "Résultat et mesures conservés"],
].forEach(([head, detail], i) => {
  const x = 0.6 + i * 1.755;
  const optional = i === 3 || i === 5;
  slide.addShape(pres.shapes.RECTANGLE, { x, y: 2.35, w: 1.6, h: 2.75, fill: { color: C.surface }, line: { color: optional ? C.strong : C.brand, width: 1, dashType: optional ? "dash" : "solid" } });
  text(slide, String(i + 1), { x: x + 0.12, y: 2.5, w: 1, h: 0.45, fontFace: HEAD, fontSize: 24, bold: true, color: C.brand });
  text(slide, head, { x: x + 0.12, y: 3.1, w: 1.45, h: 0.3, fontFace: HEAD, fontSize: 13.5, bold: true });
  text(slide, detail, { x: x + 0.12, y: 3.5, w: 1.38, h: 1.05, fontSize: 11, color: C.muted });
  if (i < 6) arrow(slide, x + 1.61, 3.5, 0.14);
  [["python"], ["paddlepaddle"], ["python"], ["huggingface", "postgresql"], ["llamacpp", "qwen"], ["huggingface", "postgresql"], ["postgresql"]][i]
    .forEach((key, k) => logo(slide, key, x + 0.12 + k * 0.44, 4.6, 0.34));
});
box(slide, 0.6, 5.35, 5.95, 1.45, "Étapes obligatoires", "En cas d'échec, la requête est refusée et aucun résultat n'est enregistré.", C.surface, C.brand);
box(slide, 6.78, 5.35, 5.95, 1.45, "Étapes optionnelles (en pointillés)", "La recherche et l'indexation ne doivent jamais faire perdre une extraction.");

// Détail OCR et modèle
slide = page("Du texte lu au résultat structuré");
const half = (x, head, items) => {
  text(slide, head, { x, y: 1.55, w: 5.9, h: 0.4, fontFace: HEAD, fontSize: 18, bold: true });
  bullets(slide, items, { x, y: 2.1, w: 5.75, h: 2.5, fontSize: 14 });
};
half(0.6, "Préparation du texte", [
  "Les zones de texte d'une même ligne sont réunies, pour garder chaque libellé avec son montant",
  "Une valeur lue avec une confiance inférieure à 85 % est marquée pour le modèle",
  "Le texte non annoté est conservé pour l'historique et la recherche",
]);
half(6.83, "Appel du modèle", [
  "La réponse est contrainte par un schéma JSON, à une température de 0,1",
  "Un long document est découpé puis fusionné : aucun texte n'est supprimé",
  "La validation contrôle la forme de la réponse, non sa véracité",
]);
logo(slide, "paddlepaddle", 6.0, 1.56, 0.38);
logo(slide, "llamacpp", 11.78, 1.54, 0.42);
logo(slide, "qwen", 12.3, 1.56, 0.38);
sheet(slide, 0.6, 4.85, 5.9, 1.9, C.night, C.night);
text(slide, "TOTAL   58,9 ⟨?0.62⟩", { x: 0.9, y: 5.25, w: 5.4, h: 0.45, fontFace: "Consolas", fontSize: 18, color: C.highlight });
text(slide, "Ligne transmise au modèle : la valeur est douteuse.", { x: 0.9, y: 6.0, w: 5.4, h: 0.4, fontSize: 12, color: C.nightMuted });
sheet(slide, 6.83, 4.85, 5.9, 1.9, C.night, C.night);
text(slide, '"amounts": [ { "label": "TOTAL",\n    "value": "58,90", "currency": null } ]', { x: 7.1, y: 5.15, w: 5.45, h: 0.75, fontFace: "Consolas", fontSize: 14, color: C.nightInk });
text(slide, "Extrait illustratif de la réponse structurée.", { x: 7.1, y: 6.15, w: 5.4, h: 0.35, fontSize: 12, color: C.nightMuted });

// Vérification et corpus
begin("Exploitation");
slide = page("Vérification humaine et corpus RAG", "Le corpus contient les données organisées par le modèle, jamais le texte OCR.");
text(slide, "La base de connaissances s'enrichit à chaque document, et la vérification la corrige.", { x: 0.6, y: 1.5, w: 12.13, h: 0.4, fontSize: 15 });
box(slide, 0.6, 2.3, 3.6, 1.65, "Extraction", "Le modèle propose les valeurs du document");
box(slide, 4.86, 2.3, 3.6, 1.65, "Vérification", "Un réviseur compare avec la page, corrige les valeurs et le texte OCR");
box(slide, 9.13, 2.3, 3.6, 1.65, "Corpus vérifié", "Valeurs corrigées et résumé, marqués comme vérifiés", C.surface, C.brand);
arrow(slide, 4.27, 3.12, 0.52);
arrow(slide, 8.53, 3.12, 0.52);
box(slide, 4.86, 5.0, 3.6, 1.65, "Avant vérification", "Les valeurs douteuses et le résumé sont tenus hors du corpus");
line(slide, 2.4, 4.0, 0, 1.82, C.strong);
arrow(slide, 2.4, 5.82, 2.39);
line(slide, 10.93, 4.0, 0, 1.82, C.brand, { beginArrowType: "triangle" });
line(slide, 8.5, 5.82, 2.43, 0, C.strong);
label(slide, "données fiables seulement", 2.5, 5.45, 2.3);
label(slide, "puis fiche complétée", 8.6, 5.45, 2.2);

// Transfert
slide = page("Deux déploiements : mise au point et production", "Le fichier d'export n'est ni chiffré ni signé : il doit être protégé comme les documents eux-mêmes.");
text(slide, "Les connaissances vérifiées passent en production sans toucher à ses utilisateurs, documents ou révisions.", { x: 0.6, y: 1.5, w: 12.13, h: 0.4, fontSize: 15 });
box(slide, 0.6, 2.35, 3.5, 1.8, "Mise au point", "Les documents sont traités et vérifiés pour enrichir le corpus");
box(slide, 4.92, 2.35, 3.5, 1.8, "Fichier d'export", "Empreinte, nom de fichier et fiche vérifiée ; ni PDF, ni texte OCR, ni utilisateurs");
box(slide, 9.23, 2.35, 3.5, 1.8, "Production", "Les fiches importées sont rangées à part et participent à la recherche", C.surface, C.brand);
arrow(slide, 4.17, 3.25, 0.68);
arrow(slide, 8.49, 3.25, 0.68);
bullets(slide, [
  "Seuls les documents vérifiés sont exportés",
  "L'import est complet ou nul ; un nouvel import met à jour les mêmes documents",
  "Un bouton retire toutes les fiches importées et restaure l'état antérieur",
], { x: 0.6, y: 4.7, w: 12.13, h: 1.9, fontSize: 15 });

// Sécurité
slide = page("Sécurité et confidentialité");
[
  ["Traitement local", "Aucun document n'est envoyé à un service externe ; le réseau ne sert qu'à télécharger les logiciels et les modèles."],
  ["Authentification", "Mots de passe hachés (bcrypt), cookies HttpOnly et renouvellement des jetons de session."],
  ["Traçabilité", "Connexions et gestion des comptes journalisées ; les comptes supprimés sont conservés."],
  ["Recherche partagée", "Par conception, les données d'un document peuvent aider l'extraction d'un autre utilisateur de l'organisation."],
].forEach(([head, detail], i) => box(slide, 0.6 + (i % 2) * 6.18, 1.65 + Math.floor(i / 2) * 1.85, 5.95, 1.65, head, detail));
text(slide, "La plateforme est prévue pour un réseau interne de confiance. Avant toute exposition plus large : protéger les points d'accès /v1, restreindre les ports du modèle et de la base de données, et définir une clé secrète propre.", { x: 0.6, y: 5.6, w: 12.13, h: 0.9, fontSize: 14 });

// Limites du projet
slide = page("Limites actuelles");
table(slide, [
  ["Domaine", "Limite"],
  ["Fiabilité", "Les résultats assistent les personnes ; les montants et les identifiants doivent être vérifiés"],
  ["Lecture", "Écriture manuscrite, impression pâle, pages pivotées et tableaux complexes sont mal lus"],
  ["Langues", "Le grec, l'arabe, le coréen et le cyrillique demandent d'autres modèles OCR que celui utilisé ici"],
  ["Longs documents", "Les parties sont traitées séparément ; des doublons sont possibles"],
  ["Capacité", "Une seule instance du backend, OCR sur CPU, pas de file d'attente"],
  ["Interface", "Disponible en français uniquement"],
], { y: 1.6, colW: [2.6, 9.53], rowH: 0.68 });

}

// Benchmark
begin("Benchmark");
const divider = pres.addSlide({ masterName: "COVER", sectionTitle: section });
stamp(divider, summary ? "Mesuré" : "En cours", 0.9, 1.6, 1.9, C.highlight);
text(divider, "Benchmark", { x: 0.9, y: 2.55, w: 8, h: 0.9, fontFace: HEAD, fontSize: 48, bold: true, color: C.nightInk });
text(divider, "Précision, confiance et vitesse à mesure que le corpus RAG grandit", { x: 0.9, y: 3.65, w: 8.3, h: 0.9, fontSize: 22, color: C.nightInk });
text(divider, "Une seule machine : AMD Ryzen 5 5500, NVIDIA RTX 5060 (8 Go), 16 Go de RAM", { x: 0.9, y: 5.2, w: 9, h: 0.4, fontSize: 14, color: C.nightMuted });
sizes.forEach((size, i) => divider.addShape(pres.shapes.RECTANGLE, {
  x: 10.2, y: 2.4 + i * 0.55, w: 0.3 + size * 0.0055, h: 0.36,
  fill: { color: size ? C.strong : C.highlight }, line: { color: size ? C.strong : C.highlight, width: 0.75 },
}));

// The tools and the machine measured, on white so every logo reads.
[["amd", "AMD"], ["nvidia", "NVIDIA"], ["paddlepaddle", "PaddleOCR"], ["llamacpp", "llama.cpp"], ["qwen", "Qwen"], ["postgresql", "pgvector"], ["docker", "Docker"]]
  .forEach(([key, name], i) => {
    const x = 0.9 + i * 1.2;
    divider.addShape(pres.shapes.RECTANGLE, { x, y: 5.85, w: 0.72, h: 0.72, fill: { color: C.surface }, line: { color: C.surface, width: 1 } });
    logo(divider, key, x + 0.12, 5.97, 0.48);
    text(divider, name, { x: x - 0.24, y: 6.67, w: 1.2, h: 0.26, fontSize: 11, color: C.nightMuted, align: "center" });
  });

// Méthode
slide = page("Méthode", "Même modèle, mêmes consignes et mêmes réglages que l'application. Le passage à corpus vide est exécuté deux fois pour mesurer la variation naturelle.");
claim(slide, "method", "Les mêmes 40 documents sont extraits à chaque fois ; seule la taille du corpus change.");
box(slide, 0.6, 2.25, 3.0, 1.9, "1 252 reçus", "Numérisations du domaine public de nombreux pays. Les reçus grecs sont écartés.");
arrow(slide, 3.66, 2.75, 0.75);
arrow(slide, 3.66, 3.85, 0.75, 1.3);
box(slide, 4.5, 2.25, 3.0, 1.55, "Jeu de test : 40", "Jamais ajouté au corpus. Valeurs attendues consignées pour chaque document.", C.surface, C.brand);
box(slide, 4.5, 4.75, 3.0, 1.55, `Corpus : ${largest}`, "Ajoutés dans l'ordre : chaque taille contient les précédentes.");
text(slide, "Taille du corpus à chaque passage", { x: 8.2, y: 2.25, w: 4.5, h: 0.3, fontFace: HEAD, fontSize: 14, bold: true });
sizes.forEach((size, i) => {
  const y = 2.75 + i * 0.68;
  sheet(slide, 8.2, y, 0.35 + size * 0.0085, 0.46, size ? C.brand : C.highlight, size ? C.brand : C.strong);
  text(slide, String(size), { x: 8.72 + size * 0.0085, y, w: 0.6, h: 0.46, valign: "middle" });
});
text(slide, "Après chaque étape, les 40 documents de test sont de nouveau extraits et notés.", { x: 8.2, y: 6.25, w: 4.5, h: 0.5, fontSize: 12, color: C.muted });

label(slide, "Outils mesurés", 0.6, 6.6, 1.2);
["paddlepaddle", "huggingface", "postgresql", "llamacpp", "qwen"].forEach((key, i) => logo(slide, key, 1.85 + i * 0.5, 6.54, 0.36));

// Synthèse
slide = page("Synthèse des résultats");
if (summary) {
  const cards = [
    [`${fr(pct(first.accuracy))} → ${fr(pct(last.accuracy))} %`, `Précision sur le jeu de test, du corpus vide à ${last.stage} documents`],
    [`${fr(pct(first.model_confidence))} → ${fr(pct(last.model_confidence))} %`, "Confiance du modèle dans les valeurs extraites"],
    [`${fr(last.ocr_seconds + last.llm_seconds, 0)} s`, "Durée typique par document (OCR et modèle)"],
  ];
  cards.forEach(([value, caption], i) => {
    const x = 0.6 + i * 4.11;
    sheet(slide, x, 1.6, 3.9, 1.75);
    text(slide, value, { x: x + 0.2, y: 1.8, w: 3.55, h: 0.7, fontFace: HEAD, fontSize: 30, bold: true, color: C.brand });
    text(slide, caption, { x: x + 0.2, y: 2.6, w: 3.5, h: 0.6, fontSize: 12, color: C.muted });
  });
} else {
  placeholder(slide, 0.6, 1.6, 12.13, 1.75, "Trois chiffres clés : précision, confiance du modèle, durée par document");
}
bullets(slide, findings.summary || ["Constat principal (rédigé après l'exécution)", "Ce qui n'a pas changé", "Recommandation"],
  { x: 0.6, y: 3.75, w: 12.1, h: 3, fontSize: 16, paraSpaceAfter: 14 });

// Précision
slide = page("Précision", "Rappel des valeurs attendues : chaque valeur imprimée sur la page figure-t-elle dans la réponse. Les valeurs attendues n'ont pas été vérifiées par une personne.");
claim(slide, "accuracy", "Part des montants, dates, identifiants et noms attendus qui ont été extraits.");
if (summary) {
  chart(slide, pres.charts.BAR, [["Précision (%)", tests.map((s) => pct(s.accuracy))]], AREA, { valAxisMinVal: 0, valAxisMaxVal: 100 });
  aside(slide, [
    [`${first.found_values}/${first.expected_values}`, "Valeurs trouvées avec un corpus vide"],
    [`${last.found_values}/${last.expected_values}`, `Valeurs trouvées avec ${last.stage} documents`],
    [repeat ? `±${Math.abs(repeat.found_values - first.found_values)}` : "n.d.", "Écart entre deux passages identiques à corpus vide"],
  ]);
} else placeholder(slide, 0.6, 2.15, 12.13, 4.65, "Histogramme : précision pour un corpus de 0, 50, 100, 200 et 400 documents");

// Par catégorie
slide = page("Précision par type de valeur");
claim(slide, "categories", "Quels types de valeurs progressent ou reculent lorsque le corpus grandit.");
if (summary) {
  chart(slide, pres.charts.BAR, [["amounts", "Montants"], ["dates", "Dates"], ["identifiers", "Identifiants"], ["parties", "Noms"]].map(([key, name]) => [
    name, tests.map((s) => pct(s.categories[key][0] / s.categories[key][1])),
  ]), { x: 0.6, y: 2.15, w: 12.13, h: 4.65 }, { valAxisMinVal: 0, valAxisMaxVal: 100, dataLabelFontSize: 9 });
} else placeholder(slide, 0.6, 2.15, 12.13, 4.65, "Histogramme groupé : montants, dates, identifiants, noms");

// Confiance
slide = page("Confiance du modèle", "Probabilité accordée par le modèle aux fragments qui composent chaque valeur. Ce n'est pas une probabilité d'exactitude.");
claim(slide, "confidence", "Degré d'assurance du modèle dans les valeurs qu'il a écrites.");
if (summary) {
  chart(slide, pres.charts.LINE, [["Confiance moyenne (%)", tests.map((s) => pct(s.model_confidence))]], AREA,
    { valAxisMinVal: 80, valAxisMaxVal: 100, dataLabelFormatCode: "0.0", lineSize: 3, lineDataSymbolSize: 8 });
  aside(slide, [
    [`${fr(pct(first.shaky_values))} %`, "Valeurs contenant un fragment douteux, corpus vide"],
    [`${fr(pct(last.shaky_values))} %`, `La même mesure avec ${last.stage} documents`],
    [`${fr(pct(last.ocr_confidence))} %`, "Confiance de l'OCR, sur laquelle le corpus n'agit pas"],
  ]);
} else placeholder(slide, 0.6, 2.15, 12.13, 4.65, "Courbe : confiance du modèle pour chaque taille de corpus");

// Usage du corpus
slide = page("Utilisation du corpus");
claim(slide, "retrieval", "Part des documents de test pour lesquels une fiche similaire a été trouvée.");
if (summary) {
  chart(slide, pres.charts.BAR, [["Documents avec références (%)", tests.map((s) => pct(s.with_references))]], AREA, { valAxisMinVal: 0, valAxisMaxVal: 100 });
  aside(slide, [
    [last.similarity ? fr(last.similarity, 2) : "n.d.", "Similarité moyenne des fiches utilisées"],
    [`${Math.round(first.prompt_tokens)} → ${Math.round(last.prompt_tokens)}`, "Jetons d'invite par document"],
    [`${fr(last.retrieval_seconds * 1000, 0)} ms`, `Temps de recherche avec ${last.stage} documents`],
  ]);
} else placeholder(slide, 0.6, 2.15, 12.13, 4.65, "Histogramme : part des documents ayant reçu des références");

// Valeurs absentes
slide = page("Valeurs absentes de la page", "Une valeur absente du texte OCR peut être une reformulation correcte, un oubli de l'OCR ou une invention. Sa présence dans une référence signale une copie possible.");
claim(slide, "risk", "Surveiller les valeurs recopiées d'un autre document.");
if (summary) {
  chart(slide, pres.charts.BAR, [
    ["Absentes du texte de la page", tests.map((s) => s.grounding.not_on_page)],
    ["Dont présentes dans une référence", tests.map((s) => s.grounding.from_reference)],
  ], AREA);
  aside(slide, [
    [String(last.grounding.values), `Valeurs extraites à ${last.stage} documents`],
    [String(last.grounding.from_reference), "Possiblement copiées d'une référence"],
    [`${fr(pct(last.grounding.trusted / last.grounding.values))} %`, "Valeurs admises au corpus avant vérification"],
  ]);
} else placeholder(slide, 0.6, 2.15, 12.13, 4.65, "Histogramme : valeurs absentes de la page, et celles présentes dans une référence");

// Vitesse
slide = page("Vitesse sur cette machine", "Durée médiane par document de test. L'OCR est exécuté une fois par document et ne dépend pas du corpus.");
claim(slide, "speed", "Secondes par document : lecture de la page, puis modèle.");
["paddlepaddle", "llamacpp", "qwen", "nvidia"].forEach((key, i) => logo(slide, key, 10.9 + i * 0.48, 1.42, 0.38));
if (summary) {
  chart(slide, pres.charts.BAR, [
    ["OCR (CPU)", tests.map((s) => +s.ocr_seconds.toFixed(1))],
    ["Modèle (GPU)", tests.map((s) => +s.llm_seconds.toFixed(1))],
  ], AREA, { barGrouping: "stacked", dataLabelFormatCode: "0.0", dataLabelPosition: "ctr", dataLabelColor: C.surface });
  const gpuFile = path.join(dir, "gpu.csv");
  const gpu = fs.existsSync(gpuFile)
    ? fs.readFileSync(gpuFile, "utf8").trim().split("\n").slice(1).map((row) => row.split(",").map((v) => parseFloat(v)))
    : [];
  const peak = (column) => (gpu.length ? Math.max(...gpu.map((row) => row[column]).filter(Number.isFinite)) : NaN);
  aside(slide, [
    [fr(last.tokens_per_second, 0), "Jetons produits par seconde"],
    [gpu.length ? `${fr(peak(2) / 1024)} Go` : "n.d.", "Mémoire GPU maximale utilisée, sur 8 Go"],
    [gpu.length ? `${fr(peak(3), 0)} W` : "n.d.", "Puissance maximale du GPU"],
  ]);
} else placeholder(slide, 0.6, 2.15, 12.13, 4.65, "Histogramme empilé : secondes OCR et modèle, avec les mesures du GPU");

// Avant et après les correctifs
const afterDir = dir.replace(/[\\/]+$/, "") + "-after";
const results = (folder) => {
  const file = path.join(folder, "results.jsonl");
  if (!fs.existsSync(file)) return null;
  const rows = fs.readFileSync(file, "utf8").trim().split("\n").map((row) => JSON.parse(row));
  return new Map(rows.map((row) => [`${row.kind}|${row.stage}|${row.file}`, row]));
};
const before = results(dir);
const after = results(afterDir);
const afterSummary = fs.existsSync(path.join(afterDir, "summary.json"))
  ? JSON.parse(fs.readFileSync(path.join(afterDir, "summary.json"), "utf8")) : null;
if (summary && before && after && afterSummary) {
  const later = afterSummary.filter((s) => s.kind === "test").sort((a, b) => b.stage - a.stage)[0];
  const earlier = tests.find((s) => s.stage === later.stage);
  // Only documents that succeeded both times can be compared value by value.
  const keys = [...after.keys()].filter((key) => key.startsWith(`test|${later.stage}|`) && !after.get(key).error && before.get(key) && !before.get(key).error);
  const sum = (rows, pick) => keys.reduce((total, key) => total + pick(rows.get(key), key.split("|")[2]), 0);
  const correct = (run) => keys.reduce((total, key) => total + run.per_file[key.split("|")[2]][0], 0);
  const expected = keys.reduce((total, key) => total + later.per_file[key.split("|")[2]][1], 0);
  const measures = (rows, run) => [
    `${correct(run)} / ${expected}`,
    `${sum(rows, (r) => r.grounding.not_on_page)} sur ${sum(rows, (r) => r.grounding.values)}`,
    String(sum(rows, (r) => r.grounding.from_reference)),
    fr(sum(rows, (r) => r.prompt_tokens) / keys.length, 0),
    `${keys.filter((key) => rows.get(key).similarities.length).length} sur ${keys.length}`,
    String(run.failed),
  ];
  const old = measures(before, earlier);
  const now = measures(after, later);
  slide = page("Avant et après les correctifs", "Correctifs : filtrage des caractères parasites de l'OCR, retrait des valeurs copiées d'une référence, montants rendus tels qu'imprimés, nouvel essai sans références si la réponse est tronquée, et un seuil de similarité de 0,90 pendant la mesure.");
  text(slide, `Corpus de ${later.stage} documents : bien moins de valeurs absentes de la page, sans perte de valeurs correctes.`, { x: 0.6, y: 1.5, w: 12.13, h: 0.4, fontSize: 15 });
  table(slide, [
    ["Mesure", "Avant", "Après"],
    ...["Valeurs correctes", "Valeurs absentes de la page", "Dont présentes dans une référence", "Jetons d'invite par document", "Documents ayant reçu des références", "Documents en échec, sur 40"]
      .map((name, i) => [name, old[i], now[i]]),
  ], { y: 2.1, colW: [6.13, 3.0, 3.0], rowH: 0.56, center: true });
  bullets(slide, [
    `Comparaison sur les ${keys.length} documents réussis les deux fois (sauf la dernière ligne)`,
    "Mesuré avec un seuil de similarité de 0,90, ramené depuis à 0,85 : invite et références diffèrent en service",
    "À corpus vide, un reçu échoue désormais (réponse tronquée)",
  ], { x: 0.6, y: 6.1, w: 12.13, h: 0.85, fontSize: 12, paraSpaceAfter: 2, color: C.muted });
}

// Limites et perspectives
slide = page("Portée du benchmark et prochaines étapes");
const column = (x, head, items) => {
  sheet(slide, x, 1.6, 5.95, 5.2);
  text(slide, head, { x: x + 0.3, y: 1.85, w: 5.3, h: 0.4, fontFace: HEAD, fontSize: 18, bold: true });
  bullets(slide, items, { x: x + 0.3, y: 2.45, w: 5.35, h: 4.1, fontSize: 14 });
};
column(0.6, "Ce que la mesure ne montre pas", findings.limits || [
  "40 documents de test : un écart d'une ou deux valeurs n'est pas significatif",
  "Les valeurs attendues n'ont pas été vérifiées par une personne",
  "Le corpus contient des fiches non vérifiées ; des fiches vérifiées pourraient donner un autre résultat",
  "Des reçus seulement, sur une machine et un modèle",
]);
column(6.78, "Prochaines étapes", findings.next || ["Rédigées après l'exécution"]);

pres.writeFile({ fileName: out }).then(() => console.log(out));
}
build();

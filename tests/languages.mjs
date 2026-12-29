// Checks that every sentence on the site has a version in every language, with the same {blanks}, and that
// the sample products are translated too.
// Usage: node tests/languages.mjs   (add --list to print what's missing as JSON)
import { readFileSync, globSync } from "node:fs";
import ts from "typescript";

const LANGUAGES = { es: "Spanish", he: "Hebrew" };
const read = (name) => JSON.parse(readFileSync(`lib/i18n/${name}.json`, "utf8"));
const wanted = new Set();
const isText = (s) => /[A-Za-z]{2}/.test(s);
const add = (n) => { if (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && isText(n.text)) wanted.add(n.text); };

// Lists of words that pages pass through t() by variable.
const LISTS = ["STEPS", "QA", "CATEGORIES", "COUNTRIES", "ORDER_STATUS", "QUOTE_STATUS", "MESSAGES", "stats", "options", "links"];
const strings = (n) => { if (ts.isPropertyAssignment(n)) return strings(n.initializer); if (ts.isCallExpression(n)) return; add(n); ts.forEachChild(n, strings); };

for (const file of globSync("{app,components,lib}/**/*.{ts,tsx}")) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (n) => {
    if (ts.isCallExpression(n)) {
      const name = n.expression.getText(source);
      if (["t", "titled", "(await getT())"].includes(name)) {
        add(n.arguments[0]);
        if (ts.isElementAccessExpression(n.arguments[0]) || ts.isNonNullExpression(n.arguments[0])) strings(n.arguments[0]);
      }
    }
    if (ts.isPropertyAssignment(n) && ["error", "ok"].includes(n.name.getText(source))) strings(n.initializer);
    if (ts.isVariableDeclaration(n) && LISTS.includes(n.name.getText(source)) && n.initializer) strings(n.initializer);
    if (file === "lib/errors.ts" && ts.isReturnStatement(n)) add(n.expression);
    ts.forEachChild(n, visit);
  };
  visit(source);
}
for (const text of [...wanted]) if (/^\/|^[a-z_]+$/.test(text) && !["missing", "star", "stars", "tracking"].includes(text)) wanted.delete(text);

const blanks = (s) => [...s.matchAll(/\{\w+\}/g)].map(String).sort().join();
const samples = new Set(Object.keys(LANGUAGES).flatMap((lang) => Object.keys(read(`samples-${lang}`))));
let bad = false;
for (const [lang, name] of Object.entries(LANGUAGES)) {
  for (const [file, needed] of [[lang, wanted], [`samples-${lang}`, samples]]) {
    const words = read(file);
    const missing = [...needed].filter((s) => !Object.hasOwn(words, s));
    if (process.argv.includes("--list")) { console.log(file, JSON.stringify(missing, null, 1)); continue; }
    const uneven = Object.entries(words).filter(([en, text]) => blanks(en) !== blanks(text)).map(([en]) => en);
    const unused = Object.keys(words).filter((s) => !needed.has(s));
    for (const [what, list] of [[`No ${name} for`, missing], [`Different {blanks} in ${name}`, uneven], [`No longer used in ${name}`, unused]]) for (const s of list) { console.log(`${what}: ${s}`); bad = true; }
  }
}
if (bad) process.exit(1);
if (!process.argv.includes("--list")) console.log(`All ${wanted.size} sentences and ${samples.size} sample texts are in ${Object.values(LANGUAGES).join(" and ")}.`);

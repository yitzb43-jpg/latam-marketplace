// Checks that every sentence on the site has a Spanish version, with the same {blanks}.
// Usage: node tests/spanish.mjs   (add --list to print what's missing as JSON)
import { readFileSync, globSync } from "node:fs";
import ts from "typescript";

const es = JSON.parse(readFileSync("lib/i18n/es.json", "utf8"));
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
const missing = [...wanted].filter((s) => !Object.hasOwn(es, s));
const uneven = Object.entries(es).filter(([en, text]) => blanks(en) !== blanks(text)).map(([en]) => en);
const unused = Object.keys(es).filter((s) => !wanted.has(s));
if (process.argv.includes("--list")) console.log(JSON.stringify(missing, null, 0).replaceAll('","', '",\n"'));
else {
  for (const [what, list] of [["No Spanish for", missing], ["Different {blanks} in", uneven], ["No longer used", unused]]) for (const s of list) console.log(`${what}: ${s}`);
  if (missing.length || uneven.length || unused.length) process.exit(1);
  console.log(`All ${wanted.size} sentences have Spanish.`);
}

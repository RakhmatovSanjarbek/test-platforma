// Rus lug'ati to'liqligini tekshiradi: koddagi har bir t("...") uchun tarjima bormi.
import fs from "fs";
import path from "path";

const root = new URL("../src", import.meta.url).pathname;
const ruSrc = fs.readFileSync(path.join(root, "i18n/ru.ts"), "utf8");
const keys = new Set();
for (const m of ruSrc.matchAll(/^\s*"((?:[^"\\]|\\.)*)":/gm)) keys.add(m[1]);

const missing = new Set();
function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) {
      if (f !== "i18n") walk(p);
    } else if (/\.(ts|tsx)$/.test(f)) {
      const s = fs.readFileSync(p, "utf8");
      for (const m of s.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) if (!keys.has(m[1])) missing.add(`${m[1]}   (${path.relative(root, p)})`);
    }
  }
}
walk(root);
if (missing.size) {
  console.log(`Rus tarjimasi yo'q (${missing.size}):`);
  for (const m of missing) console.log("  - " + m);
  process.exit(1);
}
console.log(`OK: ${keys.size} ta tarjima, barcha matnlar qamrab olingan.`);

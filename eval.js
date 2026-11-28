const fs = require("fs"); const S = require("./search.js");
const vm = require("vm"); const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync("catalog.js", "utf8"), ctx);
const idx = S.index(ctx.window.CATALOG);
// 1) пример выборки из задачи (первый товар должен совпасть с целевым URL)
const sample = [
 ["astra linux","https://store.softline.ru/astralinux/astra-linux-special-edition/"],
 ["Microsoft Office для дома и бизнеса","https://store.softline.ru/microsoft/microsoft-office-dlya-doma-i-biznesa-2024/"],
 ["kaspersky small office security","https://store.softline.ru/kaspersky/kaspersky-small-office-security/"],
 ["крипто про csp 5.0","https://store.softline.ru/kripto-pro/cryptopro-csp/"],
 ["anydesk","https://store.softline.ru/anydesk/anydesk/"],
 ["кибер бэкап","https://store.softline.ru/cyberprotect/?filter%5Bcategory%5D%5B%5D=1033"],
 ["сканер-вс","https://store.softline.ru/npo-echelon/eshelon-skaner-vs/"],
 ["мтс","https://store.softline.ru/webinar/"],
 ["max patrol","https://store.softline.ru/positive-technologies/maxpatrol-endpoint-protection-platform/"],
 ["365","https://store.softline.ru/microsoft/microsoft-365-for-family/"],
];
let ok = 0;
for (const [q, url] of sample) {
  const r = S.search(idx, q); const hit = r.results[0].p.url === url; ok += hit;
  console.log(hit ? "OK  " : "FAIL", q.padEnd(38), "->", r.results[0].p.name, `(n=${r.results.length})`);
}
console.log(`\nHit@1 на выборке: ${ok}/${sample.length}\n`);
// 2) жаргон, опечатки, интент
for (const q of ["сервер","антивирь","винда","астра линукс","мдаемон","касперкий","кибербекап","cthdth","windows server лицензия","zzzqqq","вмвар","офис"]) {
  const r = S.search(idx, q);
  console.log(q.padEnd(24), "=>", r.results.slice(0,4).map(x=>x.p.name).join(" | "), r.results.length<4?"  !!<4":"", r.notes[0]?"\n   note: "+r.notes[0]:"");
}
// 3) подсказки при вводе
console.log("\nsuggest('кас'):", S.suggest(idx,"кас").map(p=>p.name));
console.log("suggest('астр'):", S.suggest(idx,"астр").map(p=>p.name));
const r = S.search(idx,"astra linux"); console.log("upsell astra:", r.upsell.map(p=>p.name));
// инвариант: всегда >=4 товара
let bad=0; for (const q of ["a","я","!!!","qwerty","1","сервер","", "xyz 123"]) { const n=S.search(idx,q).results.length; if(q && n<4){bad++;console.log("<4:",q,n);} }
console.log("нарушений правила >=4 товара:", bad);

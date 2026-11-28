/* Умный поиск: нормализация + словарь синонимов/жаргона + фонетический ключ (рус/лат)
   + нечёткое совпадение (опечатки) + интент (оборудование vs ПО) + допродажи.
   Без LLM и внешних API: работает целиком в браузере или в Node. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SmartSearch = factory();
})(typeof self !== "undefined" ? self : this, function () {

  // ---------- словари (стартовый набор, пополняется из логов запросов и сайтов вендоров) ----------
  const PHRASES = [ // многословные синонимы
    ["астра линукс", "astra linux"], ["кибер бэкап", "cyber backup"], ["кибер бекап", "cyber backup"],
    ["крипто про", "cryptopro"], ["макс патрол", "maxpatrol"], ["мой офис", "myoffice"],
    ["ред ос", "redos"], ["доктор веб", "drweb"], ["секрет нет", "secret net"],
    ["удаленный рабочий стол", "удаленный доступ"], ["почтовый сервер", "mail server почта"],
  ];
  const TOKENS = { // жаргон, опечатки, русские написания брендов
    "антивирь": "антивирус", "антивир": "антивирус", "антивирусник": "антивирус", "касп": "kaspersky",
    "касперский": "kaspersky", "винда": "windows", "виндовс": "windows", "окна": "windows",
    "офис": "office", "офиса": "office", "ворд": "word", "эксель": "excel", "бэкап": "backup",
    "бекап": "backup", "бэкапы": "backup", "бекапы": "backup", "астра": "astra", "линукс": "linux",
    "мдаемон": "mdaemon", "энидеск": "anydesk", "анидеск": "anydesk", "эникей": "anydesk",
    "виртуалка": "виртуализация", "виртуалки": "виртуализация", "постгрес": "postgres",
    "бухгалтерия": "бухгалтерия", "бухия": "бухгалтерия", "эцп": "электронная подпись",
    "сервера": "сервер", "серверы": "сервер", "серваки": "сервер", "сервак": "сервер",
  };
  const STOP = new Set(["для", "на", "и", "в", "с", "по", "от", "из", "the", "for", "купить", "цена"]);
  const HW_WORDS = new Set(["сервер", "server", "схд", "хранилище"]);
  const SW_CUES = new Set(["по", "лицензия", "лицензии", "ключ", "программа", "софт", "windows", "linux", "sql", "cal", "ос", "подписка"]);
  const CROSS = { // допродажа по категории: что покупают вместе
    "Операционные системы": ["Антивирусы и ИБ", "Резервное копирование"],
    "Офисное ПО": ["Антивирусы и ИБ", "Резервное копирование"],
    "Серверы (оборудование)": ["Операционные системы", "Резервное копирование"],
    "Антивирусы и ИБ": ["Резервное копирование", "СКЗИ и ЭП"],
  };

  const RU = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"i",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"c",ч:"ch",ш:"sh",щ:"sh",ъ:"",ы:"y",ь:"",э:"e",ю:"u",я:"ya" };
  const EN_KEYS = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`", RU_KEYS = "йцукенгшщзхъфывапролджэячсмитьбюё";

  const fixLayoutRu = s => s.toLowerCase().split("").map(c => { const i = RU_KEYS.indexOf(c); return i >= 0 ? EN_KEYS[i] : c; }).join("");
  const norm = s => String(s).toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").trim();
  const fixLayout = s => s.toLowerCase().split("").map(c => { const i = EN_KEYS.indexOf(c); return i >= 0 ? RU_KEYS[i] : c; }).join("");
  // фонетический ключ: кириллица -> латиница, c/k, ks/x, y/i, w/v, удвоенные буквы
  const key = s => norm(s).replace(/[а-я]/g, c => RU[c])
    .replace(/ph/g, "f").replace(/ck/g, "k").replace(/ks/g, "x").replace(/c(?!h)/g, "k")
    .replace(/q/g, "k").replace(/w/g, "v").replace(/[yj]/g, "i").replace(/(.)\1+/g, "$1");

  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++)
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  const grams = s => { const t = new Set(); for (let i = 0; i + 3 <= s.length; i++) t.add(s.slice(i, i + 3)); return t; };

  function variants(q) {
    const v1 = norm(q);
    let v2 = v1; for (const [a, b] of PHRASES) v2 = v2.split(a).join(b);
    const v3 = v2.split(" ").map(t => TOKENS[t] || t).join(" ");
    return [...new Set([v1, v2, v3])];
  }

  function index(catalog) {
    const docs = catalog.map(p => {
      const kws = (p.keywords || "").split(";").map(s => s.trim()).filter(Boolean);
      const nameTok = key(p.name).split(" ");
      const kwTok = key(kws.join(" ") + " " + p.vendor + " " + p.category).split(" ");
      const all = key(p.name + " " + kws.join(" ") + " " + p.vendor).replace(/ /g, "");
      return { p, nameTok, kwTok, nameFlat: key(p.name).replace(/ /g, ""), grams: grams(all) };
    });
    return { docs, byId: Object.fromEntries(catalog.map(p => [p.id, p])) };
  }

  function tokScore(qt, d) {
    let best = 0;
    const test = (list, w) => { for (const t of list) {
      let s = 0;
      if (t === qt) s = 1;
      else if (qt.length >= 3 && t.startsWith(qt)) s = 0.9;
      else if (qt.length >= 4 && t.includes(qt)) s = 0.7;
      else if (qt.length >= 4 && lev(qt, t, 2) <= 1) s = 0.8;
      else if (qt.length >= 7 && lev(qt, t, 2) <= 2) s = 0.6;
      best = Math.max(best, s * w);
    } };
    test(d.nameTok, 1); test(d.kwTok, 0.85);
    return best;
  }

  function scoreDoc(variant, d) {
    const toks = variant.split(" ").filter(t => t && !STOP.has(t));
    if (!toks.length) return 0;
    let num = 0, den = 0;
    for (const t of toks) { const w = Math.max(1, t.length); num += w * tokScore(key(t), d); den += w; }
    const flat = key(variant).replace(/ /g, "");
    const qg = grams(flat); let hit = 0; qg.forEach(g => { if (d.grams.has(g)) hit++; });
    const contain = qg.size ? hit / qg.size : 0;
    let s = 0.55 * (num / den) + 0.45 * contain;
    if (flat.length >= 3 && d.nameFlat.startsWith(flat)) s += 0.1;
    return s;
  }

  function search(idx, q, opts = {}) {
    const limit = opts.limit || 8;
    q = String(q || "").trim();
    if (!q) return { results: [], upsell: [], notes: [] };
    const cands = [q]; const fl = fixLayout(q); if (fl !== q.toLowerCase() && /[a-z]/i.test(q)) cands.push(fl);
    const fr = fixLayoutRu(q); if (fr !== q.toLowerCase() && /[а-яё]/i.test(q)) cands.push(fr);
    let best = null;
    for (const c of cands) {
      const vs = variants(c);
      const scored = idx.docs.map(d => ({ p: d.p, s: Math.max(...vs.map(v => scoreDoc(v, d))) }));
      const top = Math.max(...scored.map(x => x.s));
      if (!best || top > best.top) best = { top, scored, vs, used: c };
    }
    // интент: оборудование vs ПО
    const notes = []; const qt = best.vs[best.vs.length - 1].split(" ");
    const hasHW = qt.some(t => HW_WORDS.has(t)), hasSW = qt.some(t => SW_CUES.has(t));
    let intent = null;
    if (hasHW && !hasSW && qt.length <= 2) { intent = "hardware"; notes.push("Запрос неоднозначный: «сервер» понят как серверное оборудование. ПО для серверов — ниже в выдаче."); }
    if (hasHW && hasSW) { intent = "software"; notes.push("По контексту («ПО/лицензия/ОС») понято как программное обеспечение для сервера."); }
    for (const x of best.scored) {
      if (intent === "hardware") x.s += x.p.type === "hardware" ? 0.3 : -0.05;
      if (intent === "software") x.s += x.p.type === "software" ? 0.2 : -0.2;
      x.s += 0.03 * (Number(x.p.popularity) || 0);
    }
    best.scored.sort((a, b) => b.s - a.s);
    const found = best.scored[0].s >= 0.4;
    let res = best.scored.filter(x => x.s >= 0.3).slice(0, limit).map(x => ({ ...x, reason: "найдено" }));
    if (!found) { notes.push("Точного товара в каталоге нет — показаны ближайшие альтернативы."); res = res.map(x => ({ ...x, reason: "альтернатива" })); }
    // минимум 4 товара: добираем популярным из тех же категорий
    if (res.length < 4) {
      const cats = new Set(res.map(x => x.p.category));
      const have = new Set(res.map(x => x.p.id));
      const pad = best.scored.filter(x => !have.has(x.p.id))
        .sort((a, b) => (cats.has(b.p.category) - cats.has(a.p.category)) || (b.p.popularity - a.p.popularity) || (b.s - a.s));
      for (const x of pad) { if (res.length >= 4) break; res.push({ ...x, reason: "похожее" }); }
    }
    // допродажа
    const shown = new Set(res.map(x => x.p.id)); const upsell = [];
    const top = res[0].p;
    for (const id of (top.bundle || "").split(";").filter(Boolean)) { const p = idx.byId[id]; if (p && !shown.has(id)) { upsell.push(p); shown.add(id); } }
    for (const cat of CROSS[top.category] || [])
      for (const x of idx.docs.map(d => d.p).filter(p => p.category === cat).sort((a, b) => b.popularity - a.popularity).slice(0, 2))
        if (!shown.has(x.id)) { upsell.push(x); shown.add(x.id); }
    return { results: res, upsell: upsell.slice(0, 4), notes, interpreted: best.vs[best.vs.length - 1], found };
  }

  const suggest = (idx, q) => q.trim().length < 2 ? [] :
    search(idx, q, { limit: 6 }).results.filter(x => x.reason === "найдено").map(x => x.p);

  return { index, search, suggest, key, norm };
});

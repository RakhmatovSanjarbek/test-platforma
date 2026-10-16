// O'zbek lotin yozuvidan kirill yozuviga avtomatik o'girish.
// Interfeys matnlari bir marta (lotinda) yoziladi, kirill varianti shu yerda hosil bo'ladi.

const LETTERS: Record<string, string> = {
  a: "а", b: "б", c: "с", d: "д", e: "е", f: "ф", g: "г", h: "ҳ", i: "и", j: "ж", k: "к", l: "л",
  m: "м", n: "н", o: "о", p: "п", q: "қ", r: "р", s: "с", t: "т", u: "у", v: "в", w: "в", x: "х",
  y: "й", z: "з",
};

const APOS = new Set(["'", "ʻ", "ʼ", "‘", "’", "`"]);
const VOWELS = new Set(["a", "e", "i", "o", "u"]);

// O'zgarmaydigan so'zlar: nomlar va qisqartmalar
const KEEP = new Set([
  "PDF", "Excel", "Word", "Telegram", "DTM", "QR", "ID", "OK", "GB", "MB", "URL", "IP", "Android", "iOS",
  "Chrome", "Google", "Docker", "LaTeX", "A", "B", "C", "D", "xlsx", "docx",
]);

// Rus tilidan o'zlashgan so'zlar: kirillda o'z imlosi bilan yoziladi
const LOANWORDS: [string, string][] = [
  ["litsenziya", "лицензия"],
  ["yanvar", "январь"], ["fevral", "февраль"], ["aprel", "апрель"], ["iyun", "июнь"], ["iyul", "июль"],
  ["sentabr", "сентябрь"], ["oktabr", "октябрь"], ["noyabr", "ноябрь"], ["dekabr", "декабрь"],
  ["kompyuter", "компьютер"], ["profil", "профиль"], ["fakultet", "факультет"],
];

function matchCase(src: string, out: string): string {
  if (src.length > 1 && src === src.toUpperCase()) return out.toUpperCase();
  if (src[0] !== src[0].toLowerCase()) return out[0].toUpperCase() + out.slice(1);
  return out;
}

function convertWord(word: string): string {
  if (KEEP.has(word)) return word;
  const lower = word.toLowerCase();
  for (const [lat, cyr] of LOANWORDS) {
    if (lower.startsWith(lat)) return matchCase(word, cyr + convertWord(word.slice(lat.length)).toLowerCase());
  }
  let out = "";
  let i = 0;
  while (i < word.length) {
    const ch = word[i];
    const lc = lower[i];
    const next = lower[i + 1] ?? "";
    const upper = ch !== lc;
    const allCaps = upper && word.length > 1 && word === word.toUpperCase();
    const put = (s: string) => {
      out += upper ? (allCaps ? s.toUpperCase() : s[0].toUpperCase() + s.slice(1)) : s;
    };

    if ((lc === "o" || lc === "g") && APOS.has(next)) {
      put(lc === "o" ? "ў" : "ғ");
      i += 2;
      continue;
    }
    if (APOS.has(ch)) {
      out += "ъ"; // tutuq belgisi: ma'lumot -> маълумот
      i += 1;
      continue;
    }
    if (lc === "s" && next === "h") {
      put("ш");
      i += 2;
      continue;
    }
    if (lc === "c" && next === "h") {
      put("ч");
      i += 2;
      continue;
    }
    if (lc === "y") {
      const after = lower[i + 2] ?? "";
      if (next === "o" && !APOS.has(after)) {
        put("ё");
        i += 2;
        continue;
      }
      if (next === "u") {
        put("ю");
        i += 2;
        continue;
      }
      if (next === "a") {
        put("я");
        i += 2;
        continue;
      }
      if (next === "e") {
        put("е");
        i += 2;
        continue;
      }
    }
    if (lc === "e") {
      const prev = lower[i - 1];
      put(i === 0 || (prev !== undefined && (VOWELS.has(prev) || APOS.has(prev))) ? "э" : "е");
      i += 1;
      continue;
    }
    const mapped = LETTERS[lc];
    if (mapped) put(mapped);
    else out += ch;
    i += 1;
  }
  return out;
}

/** "O'quvchilar ro'yxati" -> "Ўқувчилар рўйхати". {o'zgaruvchilar} o'zgarmaydi. */
export function toCyrillic(text: string): string {
  return text.replace(/\{[^}]*\}|[A-Za-z]+(?:['ʻʼ‘’`][A-Za-z]+)*['ʻʼ‘’`]?/g, (tok) => {
    if (tok.startsWith("{")) return tok;
    // so'z oxiridagi yolg'iz apostrof — tirnoq bo'lishi mumkin
    return convertWord(tok);
  });
}

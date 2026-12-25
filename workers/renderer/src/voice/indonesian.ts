// The voice stumbles over long numbers, amounts and units in Indonesian, so they are written out.

const DIGITS = "nol satu dua tiga empat lima enam tujuh delapan sembilan".split(" ");
const SCALES = ["", " ribu", " juta", " miliar", " triliun"];
/** Longer rows of digits are read one by one, as in a phone number. */
const MAX_DIGITS = 15;

const UNITS: Record<string, string> = {
  "%": "persen",
  "°c": "derajat celsius",
  "°f": "derajat fahrenheit",
  "°": "derajat",
  km: "kilometer",
  "km/jam": "kilometer per jam",
  m: "meter",
  cm: "sentimeter",
  mm: "milimeter",
  kg: "kilogram",
  g: "gram",
  gr: "gram",
  mg: "miligram",
  l: "liter",
  ml: "mililiter",
  x: "kali",
  jt: "juta",
  rb: "ribu",
};
const MULTIPLES = /^(ribu|juta|miliar|triliun|jt|rb)\b/i;
const CURRENCIES: Record<string, string> = { rp: "rupiah", $: "dolar", us$: "dolar" };

function belowThousand(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const words: string[] = [];
  if (hundreds === 1) words.push("seratus");
  else if (hundreds > 1) words.push(DIGITS[hundreds], "ratus");
  if (rest === 10) words.push("sepuluh");
  else if (rest === 11) words.push("sebelas");
  else if (rest > 11 && rest < 20) words.push(DIGITS[rest - 10], "belas");
  else {
    if (rest >= 20) words.push(DIGITS[Math.floor(rest / 10)], "puluh");
    if (rest % 10 > 0) words.push(DIGITS[rest % 10]);
  }
  return words.join(" ");
}

function whole(digits: string): string {
  if (digits.length > MAX_DIGITS || (digits.length > 1 && digits.startsWith("0"))) {
    return [...digits].map((d) => DIGITS[Number(d)]).join(" ");
  }
  let left = Number(digits);
  if (left === 0) return DIGITS[0];
  const words: string[] = [];
  for (let scale = 0; left > 0; scale += 1, left = Math.floor(left / 1000)) {
    const group = left % 1000;
    if (group === 0) continue;
    words.unshift(scale === 1 && group === 1 ? "seribu" : belowThousand(group) + SCALES[scale]);
  }
  return words.join(" ");
}

/** "1.250.000", "12,5" or "3.5" as it is said. */
function amount(written: string): string {
  const grouped = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(written);
  const [before, after] = (grouped ? written.replaceAll(".", "") : written).split(/[.,]/);
  const decimals = after ? ` koma ${[...after].map((d) => DIGITS[Number(d)]).join(" ")}` : "";
  return whole(before) + decimals;
}

const NUMBER = String.raw`\d+(?:[.,]\d+)*`;
const TOKEN = new RegExp(
  String.raw`^(["'(“‘]*)(rp\.?|us\$|\$)?([-−]?)(${NUMBER})(?:([-–/])(${NUMBER}))?(km/jam|%|°c|°f|°|[a-z]{1,2})?([^\p{L}\p{N}]*)$`,
  "iu"
);
const CURRENCY = /^(["'(“‘]*)(rp\.?|us\$|\$)$/i;
const UNIT = /^(km\/jam|%|°c|°f|°|km|cm|mm|m|kg|gr|g|mg|ml|l|jt|rb)([^\p{L}\p{N}]*)$/iu;

const plainName = (text: string) => text.toLowerCase().replace(".", "");

/** Writes out the numbers. Every word keeps its place in the list. */
export function spellNumbers(words: string[]): string[] {
  const said = [...words];
  /** A currency is said after its amount: "Rp 5 juta" is "lima juta rupiah". */
  let owed = "";
  let afterNumber = false;
  words.forEach((word, i) => {
    const next = words[i + 1] ?? "";
    const pay = (text: string, tail: string) => {
      if (!owed || MULTIPLES.test(next)) return text + tail;
      const paid = `${text} ${owed}${tail}`;
      owed = "";
      return paid;
    };
    const currency = CURRENCY.exec(word);
    if (currency && /^\d/.test(next)) {
      owed = CURRENCIES[plainName(currency[2])];
      said[i] = currency[1];
      return;
    }
    const found = TOKEN.exec(word);
    const unitName = found?.[7] ? UNITS[found[7].toLowerCase()] : "";
    if (found && unitName !== undefined) {
      const [, open, sign, minus, first, link, second, , tail] = found;
      if (sign) owed = CURRENCIES[plainName(sign)];
      const joined = second ? ` ${link === "/" ? "per" : "sampai"} ${amount(second)}` : "";
      const text = `${minus ? "minus " : ""}${amount(first)}${joined}${unitName ? ` ${unitName}` : ""}`;
      said[i] = open + pay(text, tail);
      afterNumber = true;
      return;
    }
    const unit = afterNumber ? UNIT.exec(word) : null;
    if (unit) said[i] = pay(UNITS[unit[1].toLowerCase()], unit[2]);
    else if (owed) {
      const [, name, tail] = /^(.*?)([^\p{L}\p{N}]*)$/u.exec(word) ?? ["", word, ""];
      said[i] = pay(name, tail);
    }
    afterNumber = false;
  });
  return said;
}

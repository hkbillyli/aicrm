/* Detect duplicate keys within the same JSON object. */
const fs = require("fs");

function findDuplicateKeys(text, file) {
  const dups = [];
  const stack = []; // each frame: Set of keys seen in the current object
  let i = 0;
  let line = 1;
  let expectKey = false; // inside an object, expecting a key next
  let currentKey = null;
  const keyStack = []; // track which array/object context

  function parseString() {
    // text[i] is a quote
    i++; // skip opening quote
    let out = "";
    while (i < text.length) {
      const ch = text[i];
      if (ch === "\\") {
        out += text[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') {
        i++; // skip closing quote
        break;
      }
      if (ch === "\n") line++;
      out += ch;
      i++;
    }
    return out;
  }

  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") {
      line++;
      i++;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      continue;
    }
    if (ch === '"') {
      const key = parseString();
      // skip whitespace
      let j = i;
      while (j < text.length && /\s/.test(text[j])) {
        if (text[j] === "\n") line++;
        j++;
      }
      if (text[j] === ":") {
        // it's a key
        const frame = stack[stack.length - 1];
        if (frame) {
          if (frame.has(key)) {
            dups.push(`${file}:${line} duplicate key "${key}"`);
          } else {
            frame.add(key);
          }
        }
        i = j + 1;
      }
      continue;
    }
    if (ch === "{") {
      stack.push(new Set());
      i++;
      continue;
    }
    if (ch === "}") {
      stack.pop();
      i++;
      continue;
    }
    if (ch === "[") {
      stack.push(null); // array frame: no keys
      i++;
      continue;
    }
    if (ch === "]") {
      stack.pop();
      i++;
      continue;
    }
    i++;
  }
  return dups;
}

const base = "C:/Users/billylili/Documents/Default Project/client/src/i18n/";
let bad = 0;
for (const f of ["en.json", "zh.json"]) {
  const text = fs.readFileSync(base + f, "utf8");
  try {
    JSON.parse(text);
  } catch (e) {
    console.log(`${f}: INVALID JSON — ${e.message}`);
    bad++;
    continue;
  }
  const dups = findDuplicateKeys(text, f);
  if (dups.length) {
    console.log(dups.join("\n"));
    bad += dups.length;
  } else {
    console.log(`${f}: OK (valid, no duplicate keys)`);
  }
}

// Cross-check: en and zh should have identical key structures
function flatKeys(o, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(o)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") out.push(...flatKeys(v, p));
    else out.push(p);
  }
  return out.sort();
}
const en = JSON.parse(fs.readFileSync(base + "en.json", "utf8"));
const zh = JSON.parse(fs.readFileSync(base + "zh.json", "utf8"));
const enKeys = flatKeys(en);
const zhKeys = flatKeys(zh);
const missingInZh = enKeys.filter((k) => !zhKeys.includes(k));
const missingInEn = zhKeys.filter((k) => !enKeys.includes(k));
if (missingInZh.length) console.log("Missing in zh:", missingInZh.join(", "));
if (missingInEn.length) console.log("Missing in en:", missingInEn.join(", "));
if (!missingInZh.length && !missingInEn.length) console.log("en/zh key structures match (" + enKeys.length + " keys)");
process.exit(bad || missingInZh.length || missingInEn.length ? 1 : 0);
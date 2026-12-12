export const MAX_DEPTH = 64;

export type LuaValue = string | number | boolean | LuaValue[] | { [key: string]: LuaValue };

export class SavedVariablesError extends Error {}

const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const ESCAPES: Record<number, number> = { 0x6e: 0x0a, 0x72: 0x0d, [BACKSLASH]: BACKSLASH, [QUOTE]: QUOTE };
const MAX_BYTE = 255;
const utf8 = new TextDecoder();
const latin1 = new TextDecoder("latin1");

function isSpace(b: number) {
  return b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d;
}
function isDigit(b: number) {
  return b >= 0x30 && b <= 0x39;
}
function isNameStart(b: number) {
  return (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a) || b === 0x5f;
}
function isNameChar(b: number) {
  return isNameStart(b) || isDigit(b);
}

function toJs(entries: Map<string | number, LuaValue>): LuaValue {
  const n = entries.size;
  let isList = true;
  for (let i = 1; i <= n && isList; i++) isList = entries.has(i);
  if (isList) return Array.from({ length: n }, (_, i) => entries.get(i + 1)!);
  return Object.fromEntries([...entries].map(([k, v]) => [String(k), v]));
}

export function parseSavedVariables(src: Uint8Array): Record<string, LuaValue> {
  let pos = 0;

  function fail(message: string): never {
    let line = 1;
    let lineStart = 0;
    for (let i = 0; i < pos && i < src.length; i++) {
      if (src[i] === 0x0a) {
        line++;
        lineStart = i + 1;
      }
    }
    throw new SavedVariablesError(`${message} at line ${line}, column ${pos - lineStart + 1}`);
  }

  function skip() {
    for (;;) {
      while (pos < src.length && isSpace(src[pos])) pos++;
      if (src[pos] !== 0x2d || src[pos + 1] !== 0x2d) return;
      if (src[pos + 2] === 0x5b && src[pos + 3] === 0x5b) {
        const end = Buffer.from(src.buffer, src.byteOffset, src.length).indexOf("]]", pos + 4);
        if (end < 0) fail("unterminated comment");
        pos = end + 2;
      } else {
        while (pos < src.length && src[pos] !== 0x0a) pos++;
      }
    }
  }

  function expect(byte: number) {
    skip();
    if (src[pos] !== byte) fail(`expected '${String.fromCharCode(byte)}'`);
    pos++;
  }

  function name(): string {
    const start = pos;
    while (pos < src.length && isNameChar(src[pos])) pos++;
    return utf8.decode(src.subarray(start, pos));
  }

  function string(): string {
    pos++;
    const bytes: number[] = [];
    for (;;) {
      if (pos >= src.length || src[pos] === 0x0a) fail("unterminated string");
      const b = src[pos++];
      if (b === QUOTE) return utf8.decode(Uint8Array.from(bytes));
      if (b !== BACKSLASH) {
        bytes.push(b);
        continue;
      }
      const e = src[pos];
      if (isDigit(e)) {
        let code = 0;
        for (let i = 0; i < 3 && isDigit(src[pos]); i++) code = code * 10 + src[pos++] - 0x30;
        if (code > MAX_BYTE) fail("escape out of range");
        bytes.push(code);
      } else if (e in ESCAPES) {
        bytes.push(ESCAPES[e]);
        pos++;
      } else fail("invalid escape");
    }
  }

  function number(): number {
    const text = latin1.decode(src.subarray(pos, pos + 64));
    const match = /^-?\d+(\.\d+)?([eE][-+]?\d+)?/.exec(text);
    if (!match) fail("invalid number");
    pos += match[0].length;
    return Number(match[0]);
  }

  function table(depth: number): LuaValue {
    if (depth > MAX_DEPTH) fail(`nesting deeper than ${MAX_DEPTH}`);
    pos++;
    const entries = new Map<string | number, LuaValue>();
    let next = 1;
    for (;;) {
      skip();
      if (src[pos] === 0x7d) break;
      let key: string | number;
      if (src[pos] === 0x5b) {
        pos++;
        skip();
        const k = src[pos] === QUOTE ? string() : number();
        expect(0x5d);
        expect(0x3d);
        key = k;
      } else key = next++;
      const v = value(depth);
      if (v === null) entries.delete(key);
      else entries.set(key, v);
      skip();
      if (src[pos] === 0x2c || src[pos] === 0x3b) pos++;
      else if (src[pos] !== 0x7d) fail("expected ',' or '}'");
    }
    pos++;
    return toJs(entries);
  }

  function value(depth: number): LuaValue | null {
    skip();
    const b = src[pos];
    if (b === 0x7b) return table(depth + 1);
    if (b === QUOTE) return string();
    if (b === 0x2d || isDigit(b)) return number();
    if (isNameStart(b)) {
      const word = name();
      if (word === "true") return true;
      if (word === "false") return false;
      if (word === "nil") return null;
    }
    fail("unexpected value");
  }

  const globals = new Map<string, LuaValue>();
  for (;;) {
    skip();
    if (pos >= src.length) break;
    if (!isNameStart(src[pos])) fail("expected a global name");
    const key = name();
    expect(0x3d);
    const v = value(0);
    if (v === null) globals.delete(key);
    else globals.set(key, v);
  }
  return Object.fromEntries(globals);
}

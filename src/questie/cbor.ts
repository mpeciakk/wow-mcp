export type CborValue = number | string | boolean | null | CborValue[] | { [key: string]: CborValue };

export class CborError extends Error {}

const utf8 = new TextDecoder();

export function decodeCbor(bytes: Uint8Array): CborValue {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;

  function fail(message: string): never {
    throw new CborError(`${message} at byte ${pos}`);
  }

  function need(n: number) {
    if (pos + n > bytes.length) fail("unexpected end of data");
  }

  function argument(info: number): number {
    if (info < 24) return info;
    if (info === 24) return need(1), view.getUint8(pos++);
    if (info === 25) return need(2), (pos += 2), view.getUint16(pos - 2);
    if (info === 26) return need(4), (pos += 4), view.getUint32(pos - 4);
    if (info === 27) return need(8), (pos += 8), Number(view.getBigUint64(pos - 8));
    return fail(`unsupported additional info ${info}`);
  }

  function text(length: number): string {
    need(length);
    pos += length;
    return utf8.decode(bytes.subarray(pos - length, pos));
  }

  function item(): CborValue {
    need(1);
    const start = pos;
    const initial = view.getUint8(pos++);
    const major = initial >> 5;
    const info = initial & 0x1f;
    if (major === 7) {
      if (info === 20) return false;
      if (info === 21) return true;
      if (info === 22 || info === 23) return null;
      if (info === 25) return need(2), (pos += 2), view.getFloat16(pos - 2);
      if (info === 26) return need(4), (pos += 4), view.getFloat32(pos - 4);
      if (info === 27) return need(8), (pos += 8), view.getFloat64(pos - 8);
      pos = start;
      return fail(`unsupported simple value ${info}`);
    }
    if (major === 6) {
      pos = start;
      return fail("unsupported major type 6");
    }
    const n = argument(info);
    switch (major) {
      case 0:
        return n;
      case 1:
        return -1 - n;
      case 2:
      case 3:
        return text(n);
      case 4:
        return Array.from({ length: n }, item);
      default: {
        const entries: [string, CborValue][] = [];
        for (let i = 0; i < n; i++) entries.push([String(item()), item()]);
        return Object.fromEntries(entries);
      }
    }
  }

  return item();
}

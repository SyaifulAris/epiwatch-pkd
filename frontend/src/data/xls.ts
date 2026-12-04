/* Minimal reader for legacy Excel 97-2003 (.xls, BIFF8 inside an OLE2 compound file), the format eNotifikasi
 * "Muat Turun Fail" produces. Reads the first worksheet into rows of strings / numbers / Dates. Runs entirely in the
 * browser: the file never leaves the device. Dates are returned as Date objects carrying the cell's wall-clock time in
 * UTC (the same convention as read-excel-file), which the importer converts to Malaysia time.
 */
const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;

function cfbStream(buf: ArrayBuffer, names: string[]): Uint8Array {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  if (!sig.every((b, i) => u8[i] === b)) throw new Error('Bukan fail Excel 97-2003 (.xls) yang sah.');
  const secSize = 1 << dv.getUint16(0x1e, true);
  const miniSize = 1 << dv.getUint16(0x20, true);
  const nFat = dv.getUint32(0x2c, true);
  const dirStart = dv.getUint32(0x30, true);
  const miniCutoff = dv.getUint32(0x38, true);
  const miniFatStart = dv.getUint32(0x3c, true);
  let difatSec = dv.getUint32(0x44, true);
  const secOff = (n: number) => (n + 1) * secSize;
  const perSec = secSize / 4;

  const fatSecs: number[] = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) {
    const s = dv.getUint32(0x4c + i * 4, true);
    if (s !== FREESECT) fatSecs.push(s);
  }
  for (let guard = 0; difatSec !== ENDOFCHAIN && difatSec !== FREESECT && fatSecs.length < nFat && guard < 1e5; guard++) {
    const o = secOff(difatSec);
    for (let i = 0; i < perSec - 1 && fatSecs.length < nFat; i++) {
      const s = dv.getUint32(o + i * 4, true);
      if (s !== FREESECT) fatSecs.push(s);
    }
    difatSec = dv.getUint32(o + (perSec - 1) * 4, true);
  }
  const fat = new Uint32Array(fatSecs.length * perSec);
  fatSecs.forEach((s, k) => {
    const o = secOff(s);
    for (let i = 0; i < perSec; i++) fat[k * perSec + i] = o + i * 4 + 4 <= buf.byteLength ? dv.getUint32(o + i * 4, true) : FREESECT;
  });
  const chain = (start: number, table: Uint32Array) => {
    const out: number[] = [];
    for (let s = start; s !== ENDOFCHAIN && s !== FREESECT && s < table.length && out.length <= table.length; s = table[s]) out.push(s);
    return out;
  };
  const readChain = (start: number) => {
    const secs = chain(start, fat);
    const out = new Uint8Array(secs.length * secSize);
    secs.forEach((s, i) => out.set(u8.subarray(secOff(s), Math.min(secOff(s) + secSize, u8.length)), i * secSize));
    return out;
  };

  const dir = readChain(dirStart);
  const ddv = new DataView(dir.buffer);
  type Entry = { name: string; type: number; start: number; size: number };
  const entries: Entry[] = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const len = ddv.getUint16(o + 0x40, true);
    let name = '';
    for (let i = 0; i < Math.max(0, len - 2); i += 2) name += String.fromCharCode(ddv.getUint16(o + i, true));
    entries.push({ name, type: dir[o + 0x42], start: ddv.getUint32(o + 0x74, true), size: ddv.getUint32(o + 0x78, true) });
  }
  const root = entries.find((e) => e.type === 5);
  const ent = entries.find((e) => e.type === 2 && names.includes(e.name));
  if (!ent) throw new Error('Lembaran kerja tidak dijumpai dalam fail .xls.');
  if (ent.size >= miniCutoff || !root) return readChain(ent.start).subarray(0, ent.size);
  // small stream: lives in the mini stream
  const miniStream = readChain(root.start);
  const mf = readChain(miniFatStart);
  const mfdv = new DataView(mf.buffer);
  const miniFat = new Uint32Array(mf.length / 4);
  for (let i = 0; i < miniFat.length; i++) miniFat[i] = mfdv.getUint32(i * 4, true);
  const secs = chain(ent.start, miniFat);
  const out = new Uint8Array(secs.length * miniSize);
  secs.forEach((s, i) => out.set(miniStream.subarray(s * miniSize, s * miniSize + miniSize), i * miniSize));
  return out.subarray(0, ent.size);
}

const DATE_BUILTIN = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
function isDateFormat(code: string | undefined): boolean {
  if (!code) return false;
  const s = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '').replace(/_./g, '').replace(/\*./g, '');
  return /[dmyhs]/i.test(s) && !/^general$/i.test(s.trim());
}

/** Read the first worksheet of a BIFF8 .xls file. */
export function readXls(buf: ArrayBuffer): unknown[][] {
  const wb = cfbStream(buf, ['Workbook', 'Book']);
  const dv = new DataView(wb.buffer, wb.byteOffset, wb.byteLength);
  const recs: { type: number; off: number; len: number }[] = [];
  for (let p = 0; p + 4 <= wb.length; ) {
    const type = dv.getUint16(p, true);
    const len = dv.getUint16(p + 2, true);
    recs.push({ type, off: p + 4, len });
    p += 4 + len;
  }
  const latin1 = (o: number, n: number) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(wb[o + i]); return s; };
  const utf16 = (o: number, n: number) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint16(o + i * 2, true)); return s; };
  const xlString = (o: number, cchBytes: 1 | 2) => {
    const cch = cchBytes === 2 ? dv.getUint16(o, true) : wb[o];
    const flags = wb[o + cchBytes];
    const p = o + cchBytes + 1;
    return flags & 1 ? utf16(p, cch) : latin1(p, cch);
  };

  // ---- workbook globals ----
  const formats = new Map<number, string>();
  const xfFmt: number[] = [];
  const sheets: { off: number; dt: number }[] = [];
  let date1904 = false;
  let sst: string[] = [];
  let i = 0;
  for (; i < recs.length; i++) {
    const r = recs[i];
    if (r.type === 0x000a) break; // EOF of globals
    if (r.type === 0x041e) formats.set(dv.getUint16(r.off, true), xlString(r.off + 2, 2));
    else if (r.type === 0x00e0) xfFmt.push(dv.getUint16(r.off + 2, true));
    else if (r.type === 0x0085) sheets.push({ off: dv.getUint32(r.off, true), dt: wb[r.off + 5] });
    else if (r.type === 0x0022) date1904 = dv.getUint16(r.off, true) === 1;
    else if (r.type === 0x00fc) {
      const segs = [r];
      while (recs[i + 1] && recs[i + 1].type === 0x003c) segs.push(recs[++i]);
      sst = readSst(segs);
    }
  }
  const dateXf = xfFmt.map((f) => DATE_BUILTIN.has(f) || isDateFormat(formats.get(f)));
  const toDate = (serial: number) => new Date(Math.round((serial + (date1904 ? 1462 : 0) - 25569) * 86400000));

  function readSst(segs: { off: number; len: number }[]): string[] {
    let si = 0;
    let pos = segs[0].off + 8; // skip cstTotal, cstUnique
    let end = segs[0].off + segs[0].len;
    const out: string[] = [];
    const next = () => { si++; if (si >= segs.length) return false; pos = segs[si].off; end = pos + segs[si].len; return true; };
    const byte = () => { if (pos >= end && !next()) throw new Error('SST'); return wb[pos++]; };
    const u16 = () => byte() | (byte() << 8);
    const u32 = () => (u16() | (u16() << 16)) >>> 0;
    const skip = (n: number) => { while (n > 0) { if (pos >= end && !next()) return; const k = Math.min(n, end - pos); pos += k; n -= k; } };
    const total = dv.getUint32(segs[0].off + 4, true);
    try {
      for (let k = 0; k < total; k++) {
        if (pos >= end && !next()) break;
        const cch = u16();
        let flags = byte();
        const runs = flags & 8 ? u16() : 0;
        const ext = flags & 4 ? u32() : 0;
        let s = '';
        let left = cch;
        while (left > 0) {
          if (pos >= end) { if (!next()) break; flags = wb[pos++]; }
          const wide = flags & 1;
          const avail = wide ? Math.floor((end - pos) / 2) : end - pos;
          const n = Math.min(left, avail);
          s += wide ? utf16(pos, n) : latin1(pos, n);
          pos += wide ? n * 2 : n;
          left -= n;
        }
        skip(runs * 4 + ext);
        out.push(s);
      }
    } catch {
      /* truncated SST: keep what was read */
    }
    return out;
  }

  // ---- first worksheet ----
  const sheet = sheets.find((s) => s.dt === 0) ?? sheets[0];
  const start = sheet ? recs.findIndex((r) => r.off - 4 === sheet.off) : i + 1;
  const rows: unknown[][] = [];
  const put = (rw: number, col: number, v: unknown) => { (rows[rw] ??= [])[col] = v; };
  const num = (v: number, ixfe: number) => (dateXf[ixfe] ? toDate(v) : v);
  const rk = (x: number) => {
    let v: number;
    if (x & 2) v = x >> 2;
    else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, x & 0xfffffffc, true); v = b.getFloat64(0, true); }
    return x & 1 ? v / 100 : v;
  };
  let pendingFormula: [number, number] | null = null;
  for (let k = Math.max(start, 0) + 1; k < recs.length; k++) {
    const { type, off } = recs[k];
    if (type === 0x000a) break;
    if (type === 0x0809) break; // next substream
    if (recs[k].len < 6 && type !== 0x0207) continue;
    const rw = dv.getUint16(off, true), col = dv.getUint16(off + 2, true), ixfe = dv.getUint16(off + 4, true);
    if (type === 0x00fd) put(rw, col, sst[dv.getUint32(off + 6, true)] ?? '');
    else if (type === 0x0203) put(rw, col, num(dv.getFloat64(off + 6, true), ixfe));
    else if (type === 0x027e) put(rw, col, num(rk(dv.getUint32(off + 6, true)), ixfe));
    else if (type === 0x00bd) {
      const last = dv.getUint16(off + recs[k].len - 2, true);
      for (let c = col, p = off + 4; c <= last; c++, p += 6) put(rw, c, num(rk(dv.getUint32(p + 2, true)), dv.getUint16(p, true)));
    } else if (type === 0x0204) put(rw, col, xlString(off + 6, 2));
    else if (type === 0x0205) put(rw, col, wb[off + 7] ? null : !!wb[off + 6]);
    else if (type === 0x0006) {
      if (dv.getUint16(off + 12, true) === 0xffff) {
        const t = wb[off + 6];
        if (t === 0) pendingFormula = [rw, col];
        else if (t === 1) put(rw, col, !!wb[off + 8]);
      } else put(rw, col, num(dv.getFloat64(off + 6, true), ixfe));
    } else if (type === 0x0207 && pendingFormula) {
      put(pendingFormula[0], pendingFormula[1], xlString(off, 2));
      pendingFormula = null;
    }
  }
  const width = rows.reduce((m, r) => Math.max(m, r ? r.length : 0), 0);
  return Array.from(rows, (r) => Array.from({ length: width }, (_, c) => (r && r[c] !== undefined ? r[c] : '')));
}

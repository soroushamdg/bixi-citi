/**
 * OpenStreetMap for the ride build. Unlike scripts/city/pbf.ts this reader
 * keeps tagged nodes (signals, benches, addresses) and the node ids of ways,
 * because the street graph needs real topology.
 */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { PbfReader } from "pbf";
import { KX, KY, LAT0, LON0 } from "../../lib/geo";
import { RIDE_BOUNDS } from "../../lib/ride/geo";
import { PBF_PATH } from "../city/pbf";
import type { Pt, Ring } from "../city/geom";

export type Tags = Record<string, string>;
export interface OsmNode { id: number; t: Tags; x: number; y: number }
export interface OsmWay { id: number; t: Tags; refs: number[]; p: Ring }
/** closed areas from ways and multipolygons: outer and inner rings together, for even-odd filling */
export interface OsmArea { id: string; t: Tags; outer: Ring[]; inner: Ring[] }
export interface Osm { nodes: OsmNode[]; ways: OsmWay[]; areas: OsmArea[] }

function* blocks(file: Uint8Array): Generator<PbfReader> {
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  for (let pos = 0; pos < file.length; ) {
    const len = dv.getInt32(pos, false);
    pos += 4;
    const head = new PbfReader(file.subarray(pos, pos + len)).readFields((tag, h: { type: string; size: number }, p) => {
      if (tag === 1) h.type = p.readString(); else if (tag === 3) h.size = p.readVarint();
    }, { type: "", size: 0 });
    pos += len;
    const blob = new PbfReader(file.subarray(pos, pos + head.size)).readFields((tag, b: { raw?: Uint8Array; zlib?: Uint8Array }, p) => {
      if (tag === 1) b.raw = p.readBytes(); else if (tag === 3) b.zlib = p.readBytes();
    }, {});
    pos += head.size;
    if (head.type === "OSMData") yield new PbfReader(blob.raw ?? inflateSync(blob.zlib!));
  }
}

const MARGIN = 400;
const inside = (x: number, y: number) =>
  x > RIDE_BOUNDS.x0 - MARGIN && x < RIDE_BOUNDS.x1 + MARGIN && y > RIDE_BOUNDS.y0 - MARGIN && y < RIDE_BOUNDS.y1 + MARGIN;

/** Join ways end to end into closed rings. `far` says that a node lies well outside the region. */
function chain(parts: number[][], far: (id: number) => boolean): number[][] {
  const left = parts.filter((p) => p.length > 1).map((p) => p.slice()), out: number[][] = [];
  while (left.length) {
    const r = left.pop()!;
    while (r[0] !== r[r.length - 1]) {
      const end = r[r.length - 1], k = left.findIndex((p) => p[0] === end || p[p.length - 1] === end);
      if (k < 0) break;
      const [q] = left.splice(k, 1);
      if (q[0] !== end) q.reverse();
      r.push(...q.slice(1));
    }
    if (r.length > 3 && r[0] === r[r.length - 1]) out.push(r);
    // the St. Lawrence is cut where the extract ends, 30 km downstream: a straight line closes it there
    else if (r.length > 200 && far(r[0]) && far(r[r.length - 1])) out.push([...r, r[0]]);
  }
  return out;
}

export function loadOsm(): Osm {
  const file = new Uint8Array(readFileSync(PBF_PATH));
  let cap = 1 << 23, n = 0;
  let ids = new Float64Array(cap), xs = new Float32Array(cap), ys = new Float32Array(cap);
  const put = (id: number, x: number, y: number) => {
    if (n === cap) {
      cap *= 2;
      const a = new Float64Array(cap), b = new Float32Array(cap), c = new Float32Array(cap);
      a.set(ids); b.set(xs); c.set(ys); ids = a; xs = b; ys = c;
    }
    ids[n] = id; xs[n] = x; ys[n++] = y;
  };
  const nodes: OsmNode[] = [];
  const raw = new Map<number, { t: Tags; refs: number[] }>();
  const rels: Array<{ id: number; t: Tags; ways: Array<[number, string]> }> = [];
  for (const p of blocks(file)) {
    const S: string[] = [], groups: Array<[number, number]> = [], g = { gran: 100, la: 0, lo: 0 };
    p.readFields((tag, _r, q) => {
      if (tag === 1) q.readMessage((t, _a, x) => { if (t === 1) S.push(x.readString()); }, null);
      else if (tag === 2) { const l = q.readVarint(); groups.push([q.pos, q.pos + l]); q.pos += l; }
      else if (tag === 17) g.gran = q.readVarint();
      else if (tag === 19) g.la = q.readVarint(true);
      else if (tag === 20) g.lo = q.readVarint(true);
    }, null);
    const X = (v: number) => ((g.lo + g.gran * v) / 1e9 - LON0) * KX, Y = (v: number) => ((g.la + g.gran * v) / 1e9 - LAT0) * KY;
    const tags = (k: number[], v: number[]) => { const t: Tags = {}; k.forEach((a, i) => (t[S[a]] = S[v[i]])); return t; };
    for (const [s, e] of groups) {
      p.pos = s;
      p.readFields((tag, _r, q) => {
        if (tag === 2) {
          const d = q.readMessage((t, r: { id: number[]; la: number[]; lo: number[]; kv: number[] }, x) => {
            if (t === 1) x.readPackedSVarint(r.id); else if (t === 8) x.readPackedSVarint(r.la);
            else if (t === 9) x.readPackedSVarint(r.lo); else if (t === 10) x.readPackedVarint(r.kv);
          }, { id: [], la: [], lo: [], kv: [] });
          let id = 0, la = 0, lo = 0, c = 0;
          for (let i = 0; i < d.id.length; i++) {
            id += d.id[i]; la += d.la[i]; lo += d.lo[i];
            const x = X(lo), y = Y(la);
            put(id, x, y);
            let t: Tags | null = null;
            if (d.kv.length) { while (d.kv[c]) { (t ??= {})[S[d.kv[c]]] = S[d.kv[c + 1]]; c += 2; } c++; }
            if (t && inside(x, y)) nodes.push({ id, t, x, y });
          }
        } else if (tag === 1) throw new Error("plain nodes are not expected in this extract");
        else if (tag === 3) {
          const w = q.readMessage((t, r: { id: number; k: number[]; v: number[]; r: number[] }, x) => {
            if (t === 1) r.id = x.readVarint(); else if (t === 2) x.readPackedVarint(r.k);
            else if (t === 3) x.readPackedVarint(r.v); else if (t === 8) x.readPackedSVarint(r.r);
          }, { id: 0, k: [], v: [], r: [] });
          let ref = 0;
          raw.set(w.id, { t: tags(w.k, w.v), refs: w.r.map((d) => (ref += d)) });
        } else if (tag === 4) {
          const r = q.readMessage((t, o: { id: number; k: number[]; v: number[]; ro: number[]; m: number[]; ty: number[] }, x) => {
            if (t === 1) o.id = x.readVarint(); else if (t === 2) x.readPackedVarint(o.k); else if (t === 3) x.readPackedVarint(o.v);
            else if (t === 8) x.readPackedVarint(o.ro, true); else if (t === 9) x.readPackedSVarint(o.m); else if (t === 10) x.readPackedVarint(o.ty);
          }, { id: 0, k: [], v: [], ro: [], m: [], ty: [] });
          const t = tags(r.k, r.v);
          if (t.type !== "multipolygon" && t.type !== "building") return;
          let ref = 0;
          const ways: Array<[number, string]> = [];
          r.m.forEach((d, i) => { ref += d; if (r.ty[i] === 1) ways.push([ref, S[r.ro[i]]]); });
          rels.push({ id: r.id, t, ways });
        }
      }, null, e);
    }
  }
  const at = (id: number): Pt | null => {
    let lo = 0, hi = n - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1, v = ids[m]; if (v === id) return [xs[m], ys[m]]; if (v < id) lo = m + 1; else hi = m - 1; }
    return null;
  };
  const line = (refs: number[]) => { const r: number[] = [], p: Ring = []; for (const id of refs) { const q = at(id); if (q) { r.push(id); p.push(q); } } return { r, p }; };
  const ways: OsmWay[] = [], areas: OsmArea[] = [];
  for (const [id, w] of raw) {
    let any = false;
    for (const k in w.t) { any = k !== ""; break; }
    if (!any) continue;
    const { r, p } = line(w.refs);
    if (!p.some(([x, y]) => inside(x, y))) continue;
    ways.push({ id, t: w.t, refs: r, p });
    if (r.length > 3 && r[0] === r[r.length - 1]) areas.push({ id: "w" + id, t: w.t, outer: [p.slice(0, -1)], inner: [] });
  }
  const far = (id: number) => { const p = at(id); return !!p && !inside(p[0], p[1]); };
  for (const r of rels) {
    if (r.t.type !== "multipolygon") continue;
    const ring = (inner: boolean) => chain(r.ways.filter(([w, role]) => raw.has(w) && (role === "inner") === inner).map(([w]) => raw.get(w)!.refs), far).map((q) => line(q).p.slice(0, -1)).filter((q) => q.length > 2);
    const outer = ring(false);
    if (outer.some((o) => o.some(([x, y]) => inside(x, y)))) areas.push({ id: "r" + r.id, t: r.t, outer, inner: ring(true) });
  }
  return { nodes, ways, areas };
}

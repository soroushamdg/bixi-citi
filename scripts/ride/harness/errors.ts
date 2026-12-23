/**
 * The harness with the driver's own checks switched on: names every draw WebGL refuses.
 *
 *   node scripts/ride/shot.mjs --entry scripts/ride/harness/errors.ts --size 320x200 --set '{"minute":1290}' step:3 eval:'refused()'
 */
import "./entry";

const seen = new Map<string, number>();
const g = globalThis as unknown as { ctx?: { renderer: { getContext(): WebGL2RenderingContext; renderBufferDirect(...a: unknown[]): void } }; refused(): unknown; watchDraws(): void };
/** call once after boot */
g.watchDraws = () => {
  const { renderer } = g.ctx!, gl = renderer.getContext(), draw = renderer.renderBufferDirect, bind = gl.bindBuffer.bind(gl);
  let drawing = false;
  // an index buffer bound between draws lands in the vertex array of whatever was drawn last, for good
  gl.bindBuffer = (to, b) => {
    if (to === gl.ELEMENT_ARRAY_BUFFER && !drawing && gl.getParameter(gl.VERTEX_ARRAY_BINDING)) seen.set("index buffer bound between draws", (seen.get("index buffer bound between draws") ?? 0) + 1);
    bind(to, b);
  };
  renderer.renderBufferDirect = function (...a) {
    while (gl.getError()) { /* somebody else's */ }
    drawing = true; draw.apply(this, a); drawing = false;
    const e = gl.getError(); if (!e) return;
    const geo = a[2] as { instanceCount?: number; attributes: Record<string, { count: number }> }, o = a[4] as { name: string; count?: number; type: string };
    const k = `${e} ${o.name || o.type} ${(a[3] as { name: string }).name} scene=${!!a[1]} instances=${o.count ?? geo.instanceCount} ${Object.entries(geo.attributes).map(([n, x]) => `${n}:${x.count}`).join(" ")}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  };
};
g.refused = () => Object.fromEntries(seen);

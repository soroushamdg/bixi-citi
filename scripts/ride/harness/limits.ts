/**
 * The harness on a poorer card: hides WebGL extensions that Safari, Firefox or old phones lack, then counts what each
 * compiled program asks for.
 *
 *   node scripts/ride/shot.mjs --entry scripts/ride/harness/limits.ts --size 320x200 step:3 eval:'limits()'
 */
import "./entry";

const HIDE = /clip_control|color_buffer_(half_)?float|multi_draw|timer_query/, P = WebGL2RenderingContext.prototype;
const get = P.getExtension as (this: WebGL2RenderingContext, n: string) => unknown, list = P.getSupportedExtensions, hidden = new Set<string>();
P.getExtension = function (this: WebGL2RenderingContext, n: string) { if (HIDE.test(n)) { hidden.add(n); return null; } return get.call(this, n); } as typeof P.getExtension;
P.getSupportedExtensions = function () { return list.call(this)?.filter((n) => !HIDE.test(n)) ?? null; };

/** three throws the shaders away after linking, so count here. One row for each varying in use, though small ones may share */
const rows = new WeakMap<WebGLProgram, number>(), link = P.linkProgram;
P.linkProgram = function (p) {
  const frag = this.getAttachedShaders(p)?.find((s) => this.getShaderParameter(s, this.SHADER_TYPE) === this.FRAGMENT_SHADER), src = (frag && (get.call(this, "WEBGL_debug_shaders") as WEBGL_debug_shaders | null)?.getTranslatedShaderSource(frag)) ?? "";
  // ANGLE for Vulkan, which the harness runs on, heads its output with the names in use
  const n = (/^Inputs:(.*)$/m.exec(src)?.[1].match(/\S+/g) ?? []).filter((v) => !v.startsWith("gl_")).length;
  rows.set(p, n);
  link.call(this, p);
};

interface Program { name: string; program: WebGLProgram }
const g = globalThis as unknown as { ctx: { renderer: { getContext(): WebGL2RenderingContext; info: { programs: Program[] }; capabilities: { reversedDepthBuffer: boolean } } }; limits(): unknown };
/** programs that do not link or ask for more than WebGL2 promises (16 textures, 15 varyings), and the largest */
g.limits = () => {
  const { renderer } = g.ctx, gl = renderer.getContext(), kinds = new Set<number>([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW, gl.UNSIGNED_INT_SAMPLER_2D, gl.INT_SAMPLER_2D]);
  const all = renderer.info.programs.map(({ name, program }) => {
    let textures = 0;
    for (let i = 0, n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number; i < n; i++) { const u = gl.getActiveUniform(program, i)!; if (kinds.has(u.type)) textures += u.size; }
    return { name, textures, varyings: rows.get(program) ?? 0, ok: !!gl.getProgramParameter(program, gl.LINK_STATUS), log: gl.getProgramInfoLog(program) || undefined };
  }).sort((a, b) => b.textures - a.textures);
  return { reversed: renderer.capabilities.reversedDepthBuffer, hidden: [...hidden], error: gl.getError(), programs: all.length, bad: all.filter((p) => !p.ok || p.textures > 16 || p.varyings > 15), most: all.slice(0, 12), widest: [...all].sort((a, b) => b.varyings - a.varyings).slice(0, 5) };
};

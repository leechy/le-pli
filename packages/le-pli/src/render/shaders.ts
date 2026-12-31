// One program draws everything: the flat page underneath, the sheet's shadow on it, and the sheet itself.

export const VERTEX = `#version 300 es
layout(location = 0) in vec3 aPosition;   // sheet units; z toward the viewer
layout(location = 1) in vec2 aUv;         // 0..1 across the sheet
layout(location = 2) in vec3 aNormal;

uniform vec2 uViewport;      // device px
uniform vec4 uSheet;         // x, y, width, height of the flat sheet, device px
uniform float uScale;        // device px per sheet unit
uniform float uPerspective;  // 0 = orthographic
uniform int uShadow;         // 1: project onto the page, offset away from the light
uniform int uMirror;         // 1: the sheet is hinged on its right edge: x is mirrored about the spine
uniform vec3 uLamp;          // shadow: the lamp, device px from the sheet's corner (z: its height); shadows grow as they rise toward it
uniform float uLift;         // shadow: the sheet casts it as if this much higher (sheet units): a pressed sheet still has an edge
uniform vec2 uSize;          // the sheet's size in its own units: where each point lies when the sheet is at rest

out vec2 vUv;
out float vLight;
out float vHeight;
out vec3 vWhere;             // where this point is, device px from the sheet's corner (z toward the viewer)
out vec3 vNormal;
out float vMoved;            // how far this point is from where it lies at rest, on either side of the spine (sheet units)

void main() {
  float w = 1.0;
  vec3 p = aPosition * uScale;                       // device px, relative to the sheet's corner
  if (uMirror == 1) p.x = -p.x;
  vWhere = p; vNormal = vec3(uMirror == 1 ? -aNormal.x : aNormal.x, aNormal.yz);
  vHeight = aPosition.z;
  // Turned over, the sheet lies as quietly on the other page as it did on its own.
  vec2 rest = aUv * uSize;
  vMoved = min(length(aPosition.xy - rest), length(aPosition.xy - vec2(-rest.x, rest.y))) + abs(aPosition.z);
  if (uShadow == 1) {
    // From the lamp through the point onto the page: the higher the point, the farther (and larger) its shadow.
    float h = p.z + uLift * uScale, k = uLamp.z / max(uLamp.z - h, uLamp.z * 0.1);
    p.xy = uLamp.xy + (p.xy - uLamp.xy) * k;
    // The projection divides by the distance to the lamp: let the GPU do it (w), so that what is interpolated
    // across a triangle (the height) follows the projection, not a straight line on screen (which shows as stripes).
    w = 1.0 / k;
    p.z = 0.0;
  }
  vec2 xy = uSheet.xy + p.xy;
  if (uPerspective > 0.0) {
    // Camera straight above the sheet's centre: the plane z = 0 maps one to one, lifted parts grow.
    vec2 centre = uSheet.xy + uSheet.zw * 0.5;
    float eye = uSheet.w / uPerspective;
    xy = centre + (xy - centre) * (eye / (eye - p.z));
  }
  float range = max(uSheet.z, uSheet.w);
  gl_Position = vec4(xy.x / uViewport.x * 2.0 - 1.0, 1.0 - xy.y / uViewport.y * 2.0, -p.z / range, 1.0) * w;
  vUv = aUv;
  // Exactly 1 for a surface that faces the viewer, so a flat sheet keeps its texture's pixels.
  vLight = 1.0 - 0.35 * (1.0 - abs(normalize(aNormal).z));
}`;

/** The shade by the spine: its colour, and how far it reaches, as a fraction of the page's width. */
export const GUTTER_TINT = [60, 40, 0] as const, GUTTER_WIDTH = 0.09;

/** Points evenly over a disc of radius 1 and how much each counts (1 in all). */
const SPIRAL = ((n: number): [number, number, number][] => {
  const all = Array.from({ length: n }, (_, i): [number, number, number] => { const r = (i + 0.5) / n, a = i * 2.39996; return [Math.cos(a) * Math.sqrt(r), Math.sin(a) * Math.sqrt(r), Math.exp(-2.5 * r)]; });
  const sum = all.reduce((s, p) => s + p[2], 0);
  return all.map(([x, y, w]) => [x, y, w / sum]);
})(20);

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;   // uShadow is shared with the vertex shader, where int is highp

uniform sampler2D uTexture;
uniform vec4 uRect;          // where the content lies on the sheet: x, y, width, height in fractions
uniform vec3 uPaper;
uniform int uShadow;
uniform int uTwoSided;       // 1: the back shows the front through the paper
uniform int uExact;          // 1: the surface lies flat on the page: copy texels, do not filter
uniform vec2 uViewport;
uniform vec4 uSheet;
uniform int uMirror;         // the sheet lies left of the spine at rest: its front texture runs from the outer edge
uniform int uHasBack;        // 1: the back of the sheet shows uBack, a page of its own
uniform sampler2D uBack;
uniform vec4 uBackRect;
uniform float uLift;
uniform vec4 uShade;         // shadow: darkness at the page, darkness far above it, height (sheet units) it fades over, lamp height (sheet units)
uniform vec2 uGutter;        // how dark the page gets where it goes down to the spine: the front, the back (0: not)
uniform int uLeftFlat;       // a page lying left of the spine: its x runs from the outer edge
uniform float uShow;         // how much of the front shows through the back, 0..1
uniform float uFocus;        // depth of field: how fast what rises off the page goes out of focus (0: never)

in vec2 vUv;
in float vLight;
in float vHeight;
in float vMoved;
in vec3 vWhere;
in vec3 vNormal;
out vec4 color;

uniform vec3 uLamp;          // the lamp, device px from the sheet's corner
uniform vec4 uSelf;          // shade on the sheets themselves: how much of it (0: none), its softness and the least gap that casts it (device px), how much of it is kept at the spine
uniform float uCoarse;       // how coarse a copy of the mask those look-ups read (its mip level)
uniform float uFade;         // the height over which the shadow gets lighter, device px
uniform sampler2D uAbove;    // the shadow mask before it is blurred: g, the highest there is on the lamp's way down, as a fraction of its height

const vec3 SPIRAL[SPIRAL_COUNT] = vec3[](SPIRAL_POINTS);

/** How dark it is under what is highest at this place of the mask, seen from a point that high (device px): x; and whether it is wholly so: y. */
vec2 under(vec2 place, float lod, float gap) {
  vec2 uv = place / uViewport;
  float above = textureLod(uAbove, vec2(uv.x, 1.0 - uv.y), lod).g * uLamp.z - vWhere.z;
  if (above <= gap) return vec2(0.0);
  return vec2(smoothstep(gap, gap * 3.0, above) * mix(uShade.y, uShade.x, exp(-above / uFade)), above >= gap * 3.0 ? 1.0 : 0.0);
}

// The light that reaches this point of a sheet in the air: 1, or less where paper is between it and the lamp.
float lit() {
  if (uSelf.x <= 0.0) return 1.0;
  float k = uLamp.z / max(uLamp.z - vWhere.z, uLamp.z * 0.1);
  vec2 at = uSheet.xy + uLamp.xy + (vWhere.xy - uLamp.xy) * k;       // where its shadow would fall, device px
  // On a slope the sheet itself rises within the reach of the look-ups: that is no paper above it.
  float slope = min(length(vNormal.xy) / max(abs(vNormal.z), 0.001), 4.0), gap = uSelf.z + uSelf.y * slope;
  // The middle and four places about it tell where nothing is above, and where all is: most of a sheet is one or the other.
  float d = uSelf.y * 0.75; // (as far as the spiral reaches, or its rim would show)
  vec2 middle = under(at, uCoarse, gap), about = under(at + vec2(d, d), uCoarse, gap) + under(at + vec2(-d, d), uCoarse, gap) + under(at + vec2(d, -d), uCoarse, gap) + under(at - vec2(d, d), uCoarse, gap);
  if (middle.x + about.x == 0.0) return 1.0;
  float barred = middle.x * 0.724 + about.x * 0.069; // (weighed as the spiral is: the one goes over into the other)
  if (middle.y + about.y < 5.0) {
    // The edge: look-ups along a spiral that fills the disc evenly, fewer counted toward its rim, each as coarse as the way to
    // the next. It is turned differently at every pixel: a grain too fine to see, where a ripple along the edge would show.
    float start = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), c = cos(start) * uSelf.y, s = sin(start) * uSelf.y;
    mat2 turned = mat2(c, s, -s, c);
    barred = 0.0;
    for (int i = 0; i < SPIRAL_COUNT; i++) barred += SPIRAL[i].z * under(at + turned * SPIRAL[i].xy, uCoarse, gap).x;
  }
  // By the spine the sheet goes down to the page beside it: where that one is lit, no line between the two.
  return 1.0 - uSelf.x * barred * mix(uSelf.w, 1.0, smoothstep(0.0, uSelf.y * 2.0, abs(vWhere.x)));
}

// The eye is focused on the page: what rises off it is seen from a coarser mip level, the higher the coarser.
float defocus() { return uFocus > 0.0 ? log2(1.0 + max(vHeight, 0.0) * uFocus / 100.0) : 0.0; }

// Toward the spine a page of an open book goes down into the fold: the light falls off over its last GUTTER of the width.
vec3 fold(vec3 c, float strength, float fromSpine) {
  return mix(c, vec3(GUTTER_TINT), strength * clamp(1.0 - fromSpine / GUTTER_WIDTH, 0.0, 1.0));
}

// A page with no background of its own is plain paper.
vec3 onPaper(vec4 c) { return mix(uPaper, c.rgb, c.a); }

vec3 page(sampler2D t, vec4 rect, vec2 at) {
  vec2 uv = (at - rect.xy) / rect.zw;
  return (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? uPaper : onPaper(texture(t, uv, defocus()));
}

void main() {
  // Shadow mask: the darkness this point of the sheet casts. Opaque paper: one layer shades as much as two
  // (the mask keeps the darkest, see the renderer). Close to the page it is already clearly there.
  // Shadow mask: r the darkness this point casts (the closer to the page the darker; one layer shades as much as
  // two, the mask keeps the darkest), g its height as a fraction of the lamp's (the highest is kept), for the blur.
  if (uShadow == 1) {
    // Only a point that has moved off its place casts anything: by the spine, where the sheet is bound and does not
    // move, there is no shadow (in full from 4 units off).
    float h = max(vHeight + uLift, 0.0), off = clamp(vMoved / 4.0, 0.0, 1.0);
    color = vec4(mix(uShade.y, uShade.x, exp(-h / uShade.z)) * off, clamp(h / uShade.w, 0.0, 0.95), 0.0, 0.0);
    return;
  }
  bool back = uTwoSided == 1 && !gl_FrontFacing;
  // A pixel on the very edge is sampled a hair beyond it: that is still the page, not the paper around its content.
  vec2 on = clamp(vUv, 0.0, 1.0);
  // on.x runs from the spine outwards. A page lying left of the spine has its texture's x the other way round,
  // and so does the back of a sheet that lies right of it.
  if (back && uHasBack == 1) {
    vec2 at = vec2(uMirror == 1 ? on.x : 1.0 - on.x, on.y);
    color = vec4(fold(page(uBack, uBackRect, at), uGutter.y, on.x) * vLight * lit(), 1.0);
    return;
  }
  vec2 at = vec2(uMirror == 1 ? 1.0 - on.x : on.x, on.y);
  vec2 uv = (at - uRect.xy) / uRect.zw;
  vec3 c;
  ivec2 size = textureSize(uTexture, 0);
  if (uExact == 1 && size == ivec2(round(uRect.zw * uSheet.zw))) {
    // One texel per pixel: address it from the pixel's own position, so that no interpolation error can creep in.
    ivec2 pixel = ivec2(floor(vec2(gl_FragCoord.x - uSheet.x, uViewport.y - gl_FragCoord.y - uSheet.y)));
    ivec2 texel = pixel - ivec2(round(uRect.xy * uSheet.zw));
    bool inside = texel.x >= 0 && texel.y >= 0 && texel.x < size.x && texel.y < size.y;
    c = inside ? onPaper(texelFetch(uTexture, texel, 0)) : uPaper;
  } else c = page(uTexture, uRect, at);
  // The sheet is wound clockwise on screen, so with frontFace(CW) its face is "front" (CCW when mirrored).
  if (back) c = mix(uPaper, c, uShow);
  color = vec4(fold(c, uGutter.x, uLeftFlat == 1 ? 1.0 - on.x : on.x) * vLight * lit(), 1.0);
}`
  .replaceAll('SPIRAL_COUNT', String(SPIRAL.length)).replaceAll('SPIRAL_POINTS', SPIRAL.map(p => `vec3(${p.map(v => v.toFixed(5)).join(', ')})`).join(', '))
  .replaceAll('GUTTER_TINT', GUTTER_TINT.map(v => (v / 255).toFixed(5)).join(', ')).replaceAll('GUTTER_WIDTH', GUTTER_WIDTH.toFixed(4));

/** A triangle covering the whole target; vUv 0..1 over it. Drawn with no vertex attributes. */
export const QUAD_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * One direction of the shadow's blur. Its width follows the height of what casts it — a lamp of some size: the
 * penumbra grows as base + size · h / (H − h). The height is the highest within reach (g, looked up `uStep` apart),
 * so the blur also reaches out past the edge of what casts it. The blur itself takes 13 taps spread over ±3 of its
 * own width, each from the mip level as coarse as the gap between taps: a tap that saw a single texel would turn a
 * sharp edge into a staircase. uSigma: base and size, in texels.
 */
export const BLUR_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform vec2 uSigma;
in vec2 vUv;
out vec4 color;
void main() {
  float reach = length(uStep * vec2(textureSize(uSource, 0)));          // texels between the height look-ups
  vec2 texel = uStep / reach;                                           // one texel along the blur's direction
  float g = 0.0;
  for (int i = -6; i <= 6; i++) g = max(g, textureLod(uSource, vUv + uStep * float(i), log2(max(reach, 1.0))).g);
  float sigma = max(uSigma.x + uSigma.y * g / (1.0 - g), 0.5), gap = sigma * 0.5, lod = log2(max(gap, 1.0));
  float sum = 0.0, acc = 0.0;
  for (int i = -6; i <= 6; i++) {
    float x = float(i) * gap, w = exp(-x * x / (2.0 * sigma * sigma));
    acc += textureLod(uSource, vUv + texel * x, lod).r * w; sum += w;
  }
  color = vec4(acc / sum, g, 0.0, 0.0);
}`;

/**
 * The blurred shadow mask laid over the page as black of that opacity. uClip: while the whole sheet is on one side of
 * the spine, its shadow stops at the spine (the blur would carry it across): x of the spine in target fractions, and
 * how much of the shadow is kept left and right of it.
 * uBeyond: the same above and below the pages.
 * uSoft: beside the page that line is hard (the page itself is lit), but above and below the pages there is nothing to
 * hide the cut: there the shadow runs out softly toward the spine over uSoft.x, and toward the canvas's edges over uSoft.yz.
 * uPage: top and bottom of the pages, all in target fractions.
 */
export const SHADE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec3 uClip;
uniform vec2 uBeyond;
uniform vec3 uSoft;
uniform vec2 uPage;
in vec2 vUv;
out vec4 color;
void main() {
  bool beyond = vUv.y < uPage.x || vUv.y > uPage.y;
  vec2 sides = beyond ? uBeyond : uClip.yz;
  float keep = vUv.x < uClip.x ? sides.x : sides.y;
  if (beyond || uClip.z < 1.0) {
    // From nothing at the spine to all of it: a side with less of the shadow is run out to, the one with more runs out.
    float to = min(sides.x, sides.y);
    keep = to + (keep - to) * smoothstep(0.0, uSoft.x, abs(vUv.x - uClip.x));
  }
  if (uSoft.y > 0.0) {
    vec2 edge = smoothstep(vec2(0.0), uSoft.yz, min(vUv, 1.0 - vUv));
    keep *= edge.x * edge.y;
  }
  color = vec4(0.0, 0.0, 0.0, texture(uSource, vUv).r * keep);
}`;

/** A flat colour (the selection's highlight), drawn through a scissor rectangle. */
export const FILL_FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 color;
void main() { color = uColor; }`;

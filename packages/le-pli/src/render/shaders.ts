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
uniform vec2 uLight;         // shadow: how far it falls per unit of height (the light's direction)
uniform float uLift;         // shadow: the sheet casts it as if this much higher (sheet units): a pressed sheet still has an edge

out vec2 vUv;
out float vLight;
out float vHeight;

void main() {
  vec3 p = aPosition * uScale;                       // device px, relative to the sheet's corner
  if (uMirror == 1) p.x = -p.x;
  vHeight = aPosition.z;
  if (uShadow == 1) { p.xy += (p.z + uLift * uScale) * uLight; p.z = 0.0; }
  vec2 xy = uSheet.xy + p.xy;
  if (uPerspective > 0.0) {
    // Camera straight above the sheet's centre: the plane z = 0 maps one to one, lifted parts grow.
    vec2 centre = uSheet.xy + uSheet.zw * 0.5;
    float eye = uSheet.w / uPerspective;
    xy = centre + (xy - centre) * (eye / (eye - p.z));
  }
  float range = max(uSheet.z, uSheet.w);
  gl_Position = vec4(xy.x / uViewport.x * 2.0 - 1.0, 1.0 - xy.y / uViewport.y * 2.0, -p.z / range, 1.0);
  vUv = aUv;
  // Exactly 1 for a surface that faces the viewer, so a flat sheet keeps its texture's pixels.
  vLight = 1.0 - 0.35 * (1.0 - abs(normalize(aNormal).z));
}`;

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
uniform vec3 uShade;         // shadow: darkness of a sheet lying on the page, of one far above it, height (sheet units) between

in vec2 vUv;
in float vLight;
in float vHeight;
out vec4 color;

vec3 page(sampler2D t, vec4 rect, vec2 at) {
  vec2 uv = (at - rect.xy) / rect.zw;
  return (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? uPaper : texture(t, uv).rgb;
}

void main() {
  // Shadow mask: the darkness this point of the sheet casts. Opaque paper: one layer shades as much as two
  // (the mask keeps the darkest, see the renderer). Close to the page it is already clearly there.
  if (uShadow == 1) { float a = mix(uShade.x, uShade.y, 1.0 - exp(-max(vHeight + uLift, 0.0) / uShade.z)); color = vec4(a); return; }
  bool back = uTwoSided == 1 && !gl_FrontFacing;
  // vUv.x runs from the spine outwards. A page lying left of the spine has its texture's x the other way round,
  // and so does the back of a sheet that lies right of it.
  if (back && uHasBack == 1) {
    vec2 at = vec2(uMirror == 1 ? vUv.x : 1.0 - vUv.x, vUv.y);
    color = vec4(page(uBack, uBackRect, at) * vLight, 1.0);
    return;
  }
  vec2 at = vec2(uMirror == 1 ? 1.0 - vUv.x : vUv.x, vUv.y);
  vec2 uv = (at - uRect.xy) / uRect.zw;
  vec3 c;
  ivec2 size = textureSize(uTexture, 0);
  if (uExact == 1 && size == ivec2(round(uRect.zw * uSheet.zw))) {
    // One texel per pixel: address it from the pixel's own position, so that no interpolation error can creep in.
    ivec2 pixel = ivec2(floor(vec2(gl_FragCoord.x - uSheet.x, uViewport.y - gl_FragCoord.y - uSheet.y)));
    ivec2 texel = pixel - ivec2(round(uRect.xy * uSheet.zw));
    bool inside = texel.x >= 0 && texel.y >= 0 && texel.x < size.x && texel.y < size.y;
    c = inside ? texelFetch(uTexture, texel, 0).rgb : uPaper;
  } else c = page(uTexture, uRect, at);
  // The sheet is wound clockwise on screen, so with frontFace(CW) its face is "front" (CCW when mirrored).
  if (back) c = mix(c, uPaper, 0.5);
  color = vec4(c * vLight, 1.0);
}`;

/** A triangle covering the whole target; vUv 0..1 over it. Drawn with no vertex attributes. */
export const QUAD_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** One direction of a separable Gaussian blur: 9 taps `uStep` apart. */
export const BLUR_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uStep;
in vec2 vUv;
out vec4 color;
void main() {
  float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec4 c = texture(uSource, vUv) * w[0];
  for (int i = 1; i < 5; i++) { c += (texture(uSource, vUv + uStep * float(i)) + texture(uSource, vUv - uStep * float(i))) * w[i]; }
  color = c;
}`;

/** The blurred shadow mask laid over the page as black of that opacity. */
export const SHADE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource;
in vec2 vUv;
out vec4 color;
void main() { color = vec4(0.0, 0.0, 0.0, texture(uSource, vUv).r); }`;

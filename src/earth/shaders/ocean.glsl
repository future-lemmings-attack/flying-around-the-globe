// The moving water: two layers of waves on the ocean, and the glint of the light on the
// ocean and on the lakes. This text is placed before earth.frag.glsl, which calls
// addWaves().
// Input: two normal maps, their offsets in copies of the texture, the copies per scene
// unit, and the strength of the whole effect (0: static water).
uniform sampler2D waveMapA;
uniform sampler2D waveMapB;
uniform vec2 waveOffsetA;
uniform vec2 waveOffsetB;
uniform vec2 waveScale;
uniform float waveStrength;
uniform float waveSteepness;
uniform float rippleStrength;
uniform float glintStrength;
uniform float glintSharpness;
uniform float lakeGlintStrength;
uniform float lakeGlintSharpness;

// Returns the sum of the slopes of the two layers at a place of a projected texture.
vec2 waveSlope(vec2 place) {
  vec2 a = texture2D(waveMapA, place * waveScale.x - waveOffsetA).xy;
  vec2 b = texture2D(waveMapB, place * waveScale.y - waveOffsetB).xy;
  return ((a + b) * 2.0 - 2.0) * waveSteepness;
}

// Returns the shares of the projections along the three axes. A texture projected and
// blended like this has no seam and is not squeezed at the poles. Input: straight up.
vec3 axisWeights(vec3 up) {
  vec3 weight = pow(abs(up), vec3(4.0));
  return weight / (weight.x + weight.y + weight.z);
}

// Returns the direction of the wavy surface.
vec3 waveNormal(vec3 position, vec3 up) {
  vec3 weight = axisWeights(up);
  vec2 x = waveSlope(position.zy) * weight.x;
  vec2 y = waveSlope(position.xz) * weight.y;
  vec2 z = waveSlope(position.xy) * weight.z;
  vec3 slope = vec3(y.x + z.x, x.y + z.y, x.x + y.y);
  // Only the part along the surface tilts it.
  return normalize(up + slope - up * dot(slope, up));
}

// Adds the waves and the glint to the colour of the ocean, and a softer glint to the colour
// of the lakes.
// Input: the two colours, which are changed, the place, straight up, the direction of the
// shadows along the surface, and the direction of the light.
void addWaves(
  inout vec3 ocean,
  inout vec3 lake,
  vec3 position,
  vec3 up,
  vec3 toShadow,
  vec3 toLight
) {
  // The same for every pixel, so static water costs no texture reads.
  if (waveStrength <= 0.0) return;
  vec3 normal = waveNormal(position, up);
  vec3 toCamera = normalize(cameraPosition - position);
  // The Earth hides a light below the horizon, so it has no glint.
  float mirrored =
    max(dot(normal, normalize(toLight + toCamera)), 0.0) *
    smoothstep(0.0, 0.15, dot(up, toLight));

  float ripple = max(1.0 - rippleStrength * dot(normal, toShadow), 0.0);
  float glint = glintStrength * pow(mirrored, glintSharpness);
  ocean = mix(ocean, ocean * ripple + glint, waveStrength);
  lake +=
    waveStrength * lakeGlintStrength * pow(mirrored, lakeGlintSharpness);
}

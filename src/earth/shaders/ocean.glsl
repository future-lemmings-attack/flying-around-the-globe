// The moving ocean: two layers of waves and the glint of the light. This text is placed
// before earth.frag.glsl, which calls addWaves().
// Input: two normal maps, their offsets in copies of the texture, the copies per scene
// unit, the strength of the whole effect (0: static water), and the sine and cosine of the
// angle between the light and straight up.
uniform sampler2D waveMapA;
uniform sampler2D waveMapB;
uniform vec2 waveOffsetA;
uniform vec2 waveOffsetB;
uniform vec2 waveScale;
uniform float waveStrength;
uniform vec2 lightAngle;
uniform float waveSteepness;
uniform float rippleStrength;
uniform float glintStrength;
uniform float glintSharpness;

// Returns the sum of the slopes of the two layers at a place of a projected texture.
vec2 waveSlope(vec2 place) {
  vec2 a = texture2D(waveMapA, place * waveScale.x - waveOffsetA).xy;
  vec2 b = texture2D(waveMapB, place * waveScale.y - waveOffsetB).xy;
  return ((a + b) * 2.0 - 2.0) * waveSteepness;
}

// Returns the direction of the wavy surface. The textures are projected along the three
// axes and blended, so the waves have no seam and are not squeezed at the poles.
vec3 waveNormal(vec3 position, vec3 up) {
  vec3 weight = pow(abs(up), vec3(4.0));
  weight /= weight.x + weight.y + weight.z;
  vec2 x = waveSlope(position.zy) * weight.x;
  vec2 y = waveSlope(position.xz) * weight.y;
  vec2 z = waveSlope(position.xy) * weight.z;
  vec3 slope = vec3(y.x + z.x, x.y + z.y, x.x + y.y);
  // Only the part along the surface tilts it.
  return normalize(up + slope - up * dot(slope, up));
}

// Returns the colour of the ocean with the waves and the glint.
// Input: the colour of the map, the place, straight up, and the direction of the shadows.
vec3 addWaves(vec3 color, vec3 position, vec3 up, vec3 toShadow) {
  // The same for every pixel, so static water costs no texture reads.
  if (waveStrength <= 0.0) return color;
  vec3 normal = waveNormal(position, up);
  // The light comes from the side opposite to the shadows.
  vec3 toLight = up * lightAngle.y - toShadow * lightAngle.x;
  vec3 toCamera = normalize(cameraPosition - position);
  float ripple = 1.0 - rippleStrength * dot(normal, toShadow);
  float mirrored = max(dot(normal, normalize(toLight + toCamera)), 0.0);
  float glint = glintStrength * pow(mirrored, glintSharpness);
  return mix(color, color * max(ripple, 0.0) + glint, waveStrength);
}

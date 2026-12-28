// The foam at the shores of the ocean. This text is placed after ocean.glsl, whose
// axisWeights() it uses, and before earth.frag.glsl, which calls addFoam().
// Input: the noise, its offset in copies of the texture, the copies per scene unit, and the
// strength of the foam while it appears (0: no foam) and the opacity of the densest foam.
uniform sampler2D noiseMap;
uniform vec2 foamOffset;
uniform float foamScale;
uniform float foamStrength;
uniform float foamOpacity;

// Foam scatters all colours of the light almost equally. Linear light.
const vec3 FOAM_COLOR = vec3(0.86, 0.93, 0.96);
// How much the noise breaks up the band, and how soft the edges of the patches are.
const float FOAM_ROUGHNESS = 5.0;
const float FOAM_SOFTNESS = 0.4;
// The noise covers more than this part of the way to the shore; a larger number gives
// less foam.
const float FOAM_START = 0.5;

// Returns the colour of the ocean with the foam.
// Input: the colour of the water, the place, straight up, and the distance from the shore,
// from 0 to 1 (open water).
vec3 addFoam(vec3 color, vec3 position, vec3 up, float shoreDistance) {
  // The same for every pixel, so an ocean without foam costs no texture reads.
  if (foamStrength <= 0.0) return color;
  vec3 place = position * foamScale;
  vec3 noise = vec3(
    texture2D(noiseMap, place.zy - foamOffset).r,
    texture2D(noiseMap, place.xz - foamOffset).r,
    texture2D(noiseMap, place.xy - foamOffset).r
  );
  float nearShore = 1.0 - shoreDistance;
  float level =
    nearShore + (dot(noise, axisWeights(up)) - 0.5) * FOAM_ROUGHNESS;
  // The last factor makes sure that open water has none, whatever the noise is.
  float cover =
    smoothstep(FOAM_START, FOAM_START + FOAM_SOFTNESS, level) * nearShore;
  return mix(color, FOAM_COLOR, cover * foamOpacity * foamStrength);
}

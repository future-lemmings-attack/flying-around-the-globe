// The lights of the cities at night. This text is placed before earth.frag.glsl, which calls
// addCityLights(), and after SUN_SHADER of dayNight.ts, which gives the direction of the Sun.
// Input: the map of the lights (red channel, data and not colour), their linear colour, the
// height of the Sun where they are full (x) and where they end (y), and the strength (0: off).
uniform sampler2D cityLightMap;
uniform vec3 cityLightColor;
uniform vec2 cityLightTwilight;
uniform float cityLightStrength;

// Returns the colour of the ground with the lights added.
// Input: the linear colour in the light of the Sun, the place on the maps, straight up, and the
// share of the dry land. The slope of the ground is not an input on purpose: the dark side of
// a mountain has no lights by day.
vec3 addCityLights(vec3 color, vec2 place, vec3 up, float dryLand) {
  // Both are the same for every pixel, so the lights cost no texture read while they are off.
  if (cityLightStrength <= 0.0 || !hasSun()) return color;
  float light = texture2D(cityLightMap, place).r;
  float night =
    1.0 -
    smoothstep(cityLightTwilight.x, cityLightTwilight.y, dot(up, sunDirection));
  // The square makes the centres stand out from the glow around them.
  return color +
  cityLightColor * (cityLightStrength * night * dryLand * light * light);
}

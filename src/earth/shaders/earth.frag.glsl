// Fragment shader of the globe: mixes the land, the ocean and the lakes, and shades the
// slopes of the land. It does not use the lights of the scene.
// Input: the four maps, the linear lake colour, the direction of the shadows and the
// strength of the shading. The GPU converts the two sRGB colour maps while reading them,
// so the mixing is done in linear light.
uniform sampler2D landMap;
uniform sampler2D oceanMap;
uniform sampler2D surfaceMap;
uniform sampler2D lakesMap;
uniform vec3 lakeColor;
// The two parts of the direction of the shadows: along north and along up x north.
uniform vec2 shadowDirection;
uniform float reliefStrength;
varying vec2 vMapUv;
varying vec3 vSlopeNormal;
varying vec3 vPosition;

// Returns how much the ground leans towards the light: 0 on flat ground, positive on the
// lit side of a mountain and negative on the other side.
float slopeToLight() {
  vec3 up = normalize(vPosition);
  vec3 north = vec3(0.0, 1.0, 0.0) - up * up.y;
  // A pole has no north. The shading fades out there instead of dividing by zero.
  north /= max(length(north), 0.001);
  vec3 toShadow =
    north * shadowDirection.x + cross(up, north) * shadowDirection.y;
  return -dot(normalize(vSlopeNormal), toShadow);
}

void main() {
  vec3 land = texture2D(landMap, vMapUv).rgb;
  vec3 ocean = texture2D(oceanMap, vMapUv).rgb;
  // Red: 0 is ocean, 1 is land. Lakes count as land here.
  float landCover = texture2D(surfaceMap, vMapUv).r;
  // A partial cover is a small lake or a shore, so there is no threshold.
  float lakeCover = texture2D(lakesMap, vMapUv).r;

  vec3 color = mix(mix(ocean, land, landCover), lakeColor, lakeCover);
  // The coarse grid also raises some water at the shores; water is never shaded.
  float dryLand = landCover * (1.0 - lakeCover);
  color *= max(1.0 + reliefStrength * dryLand * slopeToLight(), 0.0);
  gl_FragColor = vec4(color, 1.0);
  // Three.js converts the linear colour to the colour space of the screen.
  #include <colorspace_fragment>
}

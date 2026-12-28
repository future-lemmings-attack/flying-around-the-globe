// Fragment shader of the globe: mixes the land, the ocean and the lakes without lights.
// Input: the four maps and the linear lake colour. The GPU converts the two sRGB colour
// maps while reading them, so the mixing is done in linear light.
uniform sampler2D landMap;
uniform sampler2D oceanMap;
uniform sampler2D surfaceMap;
uniform sampler2D lakesMap;
uniform vec3 lakeColor;
varying vec2 vMapUv;

void main() {
  vec3 land = texture2D(landMap, vMapUv).rgb;
  vec3 ocean = texture2D(oceanMap, vMapUv).rgb;
  // Red: 0 is ocean, 1 is land. Lakes count as land here.
  float landCover = texture2D(surfaceMap, vMapUv).r;
  // A partial cover is a small lake or a shore, so there is no threshold.
  float lakeCover = texture2D(lakesMap, vMapUv).r;

  vec3 color = mix(mix(ocean, land, landCover), lakeColor, lakeCover);
  gl_FragColor = vec4(color, 1.0);
  // Three.js converts the linear colour to the colour space of the screen.
  #include <colorspace_fragment>
}

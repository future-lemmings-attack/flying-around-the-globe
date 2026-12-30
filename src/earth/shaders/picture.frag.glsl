// Fragment shader of the globe that is drawn from earth.png: the picture in the light of the
// Sun. SUN_SHADER of dayNight.ts is placed before this text.
// Input: the picture; the GPU converts its sRGB colours to linear light.
uniform sampler2D map;
varying vec2 vMapUv;
varying vec3 vPosition;

void main() {
  vec3 color = texture2D(map, vMapUv).rgb * sunlight(normalize(vPosition));
  gl_FragColor = vec4(color, 1.0);
  // Three.js converts the linear colour to the colour space of the screen.
  #include <colorspace_fragment>
}

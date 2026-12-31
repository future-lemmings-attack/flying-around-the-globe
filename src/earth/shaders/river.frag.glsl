// Fragment shader of the rivers: one colour that fades out towards the horizon.
// Input: the linear colour, and the opacity and the light from river.vert.glsl.
uniform vec3 color;
varying float vOpacity;
varying vec3 vLight;

void main() {
  if (vOpacity <= 0.0) discard;
  gl_FragColor = vec4(color * vLight, vOpacity);
  // Three.js converts the linear colour to the colour space of the screen.
  #include <colorspace_fragment>
}

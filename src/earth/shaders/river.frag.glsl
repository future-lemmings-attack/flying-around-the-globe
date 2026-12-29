// Fragment shader of the rivers: one colour that fades out towards the horizon.
// Input: the linear colour, and the opacity from river.vert.glsl.
uniform vec3 color;
varying float vOpacity;

void main() {
  if (vOpacity <= 0.0) discard;
  gl_FragColor = vec4(color, vOpacity);
  // Three.js converts the linear colour to the colour space of the screen.
  #include <colorspace_fragment>
}

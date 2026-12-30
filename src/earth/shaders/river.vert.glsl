// Vertex shader of the rivers: widens the line on the ground to a strip that fits the view.
// Input: position, a point of the line on the ground; offset, the direction of this side of
// the strip for half a width; and width, the relative width of the river in the data.
// Output: vOpacity, which is 0 behind the horizon, and vLight, the light of the Sun.
// SUN_SHADER of dayNight.ts is placed before this text.
attribute vec3 offset;
attribute float width;
// Width of a river with the data 1, in scene units.
uniform float riverWidth;
// The smallest width of a river with the data 0, in CSS pixels; its own data is added.
uniform float minPixels;
// Height of the picture in CSS pixels.
uniform float viewHeight;
// How far the depth is ahead of the ground, straight above it, in scene units.
uniform float depthLead;
varying float vOpacity;
varying vec3 vLight;

void main() {
  vec4 center = modelViewMatrix * vec4(position, 1.0);
  float pixelsPerUnit =
    projectionMatrix[1][1] * 0.5 * viewHeight / max(-center.z, 0.001);
  // Near, the river has its place in the scene; far away it stays visible.
  float halfWidth =
    0.5 * max(width * riverWidth, (minPixels + width) / pixelsPerUnit);
  vec4 view = modelViewMatrix * vec4(position + offset * halfWidth, 1.0);
  gl_Position = projectionMatrix * view;

  vLight = sunlight(normalize(position));
  // 1 looking straight down, 0 at the horizon, negative on the other side of the Earth.
  float slant = dot(normalize(position), normalize(cameraPosition - position));
  vOpacity = smoothstep(0.02, 0.2, slant);
  // The strip lies in the ground, so the two would flicker. Only its depth moves towards the
  // camera, not its place in the picture. A flat view needs more, as if it were lifted.
  float lead = depthLead / max(slant, 0.2);
  vec4 nearer =
    projectionMatrix * vec4(view.xyz * (1.0 - lead / length(view.xyz)), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}

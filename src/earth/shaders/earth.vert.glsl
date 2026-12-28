// Vertex shader of the globe: passes on the place on the maps.
// Input: the position and uv attributes of the sphere; u grows from west to east, v from
// south to north. Output: vMapUv.
varying vec2 vMapUv;

void main() {
  vMapUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}

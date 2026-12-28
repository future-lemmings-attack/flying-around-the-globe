// Vertex shader of the globe: passes on the place on the maps and the slope.
// Input: the position, normal and uv attributes of the globe; u grows from west to east, v
// from south to north. Output: vMapUv; vSlopeNormal, the normal of the terrain; and
// vPosition, whose direction is up at this place. The globe is not moved or turned.
varying vec2 vMapUv;
varying vec3 vSlopeNormal;
varying vec3 vPosition;

void main() {
  vMapUv = uv;
  vSlopeNormal = normal;
  vPosition = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}

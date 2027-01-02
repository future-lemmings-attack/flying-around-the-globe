// Vertex shader of the globe: passes on the place on the maps and the slope.
// Input: the position, normal and uv attributes of the globe; u grows from west to east, v
// from south to north. Output: vMapUv; vSlopeNormal, the normal of the terrain; and
// vPosition, whose direction is up at this place. The globe is not moved or turned.
varying vec2 vMapUv;
varying vec3 vSlopeNormal;
varying vec3 vPosition;

// A terrain tile of 8K or 16K: every vertex moves from the High ground to its own height.
#ifdef TERRAIN_TILE
// The place in the tile from its western and northern edge, 0 to 1.
attribute vec2 local;
// The radius of the High ground and of the tile's own height.
attribute vec2 radii;
uniform float tileBlend;
// North, south, west, east; and north-west, north-east, south-west, south-east.
uniform vec4 tileEdges;
uniform vec4 tileCorners;
varying float vTileWeight;
varying vec2 vTileLocal;

// The same rule as vertexWeight() of tiles.ts, so that the drawn and the asked ground agree.
float tileWeight(vec2 place) {
  vec2 inner = smoothstep(0.0, 1.0, min(place, 1.0 - place) / TILE_BAND);
  bool west = place.x < 0.5;
  bool north = place.y < 0.5;
  float edgeU = west ? tileEdges.z : tileEdges.w;
  float edgeV = north ? tileEdges.x : tileEdges.y;
  float corner = north
    ? (west ? tileCorners.x : tileCorners.y)
    : (west ? tileCorners.z : tileCorners.w);
  return mix(mix(corner, edgeV, inner.x), mix(edgeU, tileBlend, inner.x), inner.y);
}
#endif

void main() {
  vMapUv = uv;
  vSlopeNormal = normal;
  vec3 place = position;
#ifdef TERRAIN_TILE
  vTileWeight = tileWeight(local);
  vTileLocal = local;
  place = normalize(position) * mix(radii.x, radii.y, vTileWeight);
#endif
  vPosition = place;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
}

// Fragment shader of the globe: mixes the land, the ocean and the lakes, shades the slopes
// of the land, and adds the waves of ocean.glsl, the foam of foam.glsl and the city lights of
// night.glsl. They and SUN_SHADER of dayNight.ts, which gives the light, are placed before this
// text.
// Input: the four maps, the linear lake colour, the direction of the Sun, the direction of the
// shadows of a day without a Sun, and the strength of the shading.
// The GPU converts the two sRGB colour maps while reading them,
// so the mixing is done in linear light.
uniform sampler2D landMap;
uniform sampler2D oceanMap;
uniform sampler2D surfaceMap;
uniform sampler2D lakesMap;
// At 16K the maps above cover the western half of the world, and these the eastern one.
uniform sampler2D landMapEast;
uniform sampler2D surfaceMapEast;
uniform sampler2D lakesMapEast;
uniform bool splitMaps;
uniform vec3 lakeColor;
// The two parts of the direction of the shadows: along north and along up x north.
uniform vec2 shadowDirection;
// Without a Sun: the sine and cosine of the angle between the light and straight up.
uniform vec2 lightAngle;
uniform float reliefStrength;
// The normal map of the 4K terrain: the east and north parts of the normal, 128 / 255 is 0.
// It replaces the normals of the mesh while its strength is above 0.
uniform sampler2D terrainNormalMap;
uniform float terrainNormalStrength;
uniform float detailReliefStrength;
varying vec2 vMapUv;
varying vec3 vSlopeNormal;
varying vec3 vPosition;

// Returns the direction of the shadows along the surface. Input: straight up.
vec3 directionToShadow(vec3 up) {
  if (hasSun()) {
    vec3 toSun = sunDirection - up * dot(up, sunDirection);
    // Full strength from 30 degrees away from overhead; right under the Sun it has no direction.
    return -toSun / max(length(toSun), 0.5);
  }
  vec3 north = vec3(0.0, 1.0, 0.0) - up * up.y;
  // A pole has no north. The direction fades out there instead of dividing by zero.
  north /= max(length(north), 0.001);
  return north * shadowDirection.x + cross(up, north) * shadowDirection.y;
}

#ifdef TERRAIN_TILE
// The normal map of the tile, with a gutter of its neighbours around it.
uniform sampler2D tileNormalMap;
// The share of the map that the tile itself covers, and where it starts.
uniform vec2 tileNormalPlace;
varying float vTileWeight;
varying vec2 vTileLocal;
#endif

// Returns the normal of the terrain from a normal map. Input: the map, the place on it and
// straight up.
vec3 mappedNormal(sampler2D map, vec2 place, vec3 up) {
  vec2 slope = (texture2D(map, place).rg * 255.0 - 128.0) / 127.0;
  vec3 east = vec3(up.z, 0.0, -up.x);
  // A pole has no east. The map is flat there, so any short vector will do.
  east /= max(length(east), 0.001);
  vec3 north = cross(up, east);
  return east * slope.x + north * slope.y
    + up * sqrt(max(1.0 - dot(slope, slope), 0.0));
}

// Reads a map that may be split at longitude 0. Both halves are read for every pixel, so
// that the choice of the mip level does not break at the join.
vec4 sampleMap(sampler2D west, sampler2D east, vec2 place) {
  if (!splitMaps) return texture2D(west, place);
  vec4 western = texture2D(west, vec2(place.x * 2.0, place.y));
  vec4 eastern = texture2D(east, vec2(place.x * 2.0 - 1.0, place.y));
  return mix(western, eastern, step(0.5, place.x));
}

void main() {
  vec3 land = sampleMap(landMap, landMapEast, vMapUv).rgb;
  vec3 ocean = texture2D(oceanMap, vMapUv).rgb;
  // Red: 0 is ocean, 1 is land. Green: the distance from the shore on the ocean; 1 is open
  // water. Lakes count as land in both.
  vec2 surface = sampleMap(surfaceMap, surfaceMapEast, vMapUv).rg;
  float landCover = surface.r;
  // A partial cover is a small lake or a shore, so there is no threshold.
  float lakeCover = sampleMap(lakesMap, lakesMapEast, vMapUv).r;

  vec3 up = normalize(vPosition);
  vec3 toShadow = directionToShadow(up);
  vec3 lake = lakeColor;
  vec3 toLight = hasSun()
    ? sunDirection
    : up * lightAngle.y - toShadow * lightAngle.x;
  addWaves(ocean, lake, vPosition, up, toShadow, toLight);
  // Only the ocean gets foam, so the mixing keeps it away from the land and the lakes.
  ocean = addFoam(ocean, vPosition, up, surface.g);

  vec3 color = mix(mix(ocean, land, landCover), lake, lakeCover);
  // The coarse grid also raises some water at the shores; water is never shaded.
  float dryLand = landCover * (1.0 - lakeCover);
  // How much the ground leans towards the light: 0 on flat ground, positive on the lit side
  // of a mountain and negative on the other side.
  bool mapped = terrainNormalStrength > 0.0;
  vec3 normal = mapped
    ? mappedNormal(terrainNormalMap, vMapUv, up)
    : normalize(vSlopeNormal);
#ifdef TERRAIN_TILE
  // The first row of the map is the northern edge, which is at v = 1.
  vec2 onTile = tileNormalPlace.y + vTileLocal * tileNormalPlace.x;
  vec3 fine = mappedNormal(tileNormalMap, vec2(onTile.x, 1.0 - onTile.y), up);
  normal = normalize(mix(normal, fine, vTileWeight));
#endif
  float slopeToLight = -dot(normal, toShadow);
  float strength = mapped ? detailReliefStrength : reliefStrength;
  color *= max(1.0 + strength * dryLand * slopeToLight, 0.0);
  // The lights shine by themselves, so neither the slope nor the Sun darkens them.
  color = addCityLights(color * sunlight(up), vMapUv, up, dryLand);
  gl_FragColor = vec4(color, 1.0);
  // Three.js converts the linear colour to the colour space of the screen.
  #include <colorspace_fragment>
}

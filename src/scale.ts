// A jelenet méretarányai egy helyen. Minden távolság a Föld sugarának aránya,
// ezért a sugár módosításakor együtt változnak. Az összefüggéseket és a
// hangolást a docs/scale.md írja le. Mértékegység: a jelenet egysége.

/** A Föld sugara; minden más méret ehhez viszonyul. */
export const RADIUS = 10;

/**
 * Height of the largest possible terrain sample above the sea. It must stay below
 * FLIGHT_ALTITUDE by more than half the wingspan, see docs/terrain.md.
 */
export const TERRAIN_HEIGHT = RADIUS * 0.03;
/** Radius of the ground whose average height the plane follows, see docs/terrain.md. */
export const TERRAIN_SMOOTHING = RADIUS * 0.04;

/** A repülőgép modellje egy egységének mérete a jelenetben. */
export const PLANE_SCALE = RADIUS * 0.04;
/** A hurok manőver sugara. */
export const LOOP_RADIUS = RADIUS * 0.03;

/** A felhők magassága a felszín felett. */
export const ALTITUDE = RADIUS * 0.052;
/**
 * Height of the plane above the smoothed terrain. Above the sea it flies among the clouds.
 */
export const FLIGHT_ALTITUDE = ALTITUDE;
/** Height of every shadow above the surface. */
export const SHADOW_ALTITUDE = RADIUS * 0.008;
/**
 * A függőleges kamera magassága a felszín felett. A döntött kamera is ilyen messze marad a
 * géptől (camera.ts). Ettől függ a gép látszó mérete, és az,
 * hogy hány képernyőpontra nyúlik a térkép egy képpontja.
 */
export const CAMERA_ALTITUDE = RADIUS * 0.48;
/**
 * How far the camera leans back from the vertical, around the plane (rad). It shows the sides
 * of the mountains and of the pin. It is an angle and not a ratio of the radius.
 */
export const CAMERA_TILT = (25 * Math.PI) / 180;

/** Ilyen közelről löki meg a gép a felhőt. Szög (rad), nem a sugár aránya. */
export const DISSIPATE_ANGLE = 0.03;
/** Initial speed of a cloud that the plane has pushed away (units/s). */
export const CLOUD_PUSH_SPEED = RADIUS * 0.03;
/** Egy felhő szélességének és magasságának határai. */
export const CLOUD_WIDTH = { min: RADIUS * 0.0495, max: RADIUS * 0.099 };
export const CLOUD_HEIGHT = { min: RADIUS * 0.0405, max: RADIUS * 0.1035 };
/** A felhők szórása a csoport közepe körül; egyes felhők 1,35-ször ekkorára. */
export const CLOUD_GROUP_SPREAD = RADIUS * 0.05;
/** Egy csoport két felhőjének legkisebb távolsága. */
export const CLOUD_MIN_DISTANCE = RADIUS * 0.005625;

/** A szárnyvégi csík félszélessége az elején és a végén. */
export const TRAIL_START_WIDTH = RADIUS * 0.0006;
export const TRAIL_END_WIDTH = RADIUS * 0.0021;

/** Egy füstpamacs mérete keletkezéskor és az élete végén. */
export const PUFF_START_SIZE = RADIUS * 0.02;
export const PUFF_END_SIZE = RADIUS * 0.06;
/** Két pamacs távolsága; sebességtől független. */
export const PUFF_SPACING = RADIUS * 0.006;
/** Ilyen közel érinti a gép a pamacsot. */
export const PUFF_CONTACT_RADIUS = RADIUS * 0.018;
/** Az érintett pamacs sodródási sebessége (egység/s). */
export const PUFF_DISPERSE_SPEED = RADIUS * 0.05;

/** Width of a river whose width is 1 in the data; the widest one is 2. See docs/rivers.md. */
export const RIVER_WIDTH = RADIUS * 0.003;
/**
 * How far the depth of the rivers is ahead of the ground, so that they do not flicker. It must
 * be larger than the distance of a strip from uneven ground, and smaller than SHADOW_ALTITUDE.
 */
export const RIVER_DEPTH_LEAD = RADIUS * 0.006;

/** Height of the pin of the destination, well below the flying plane. */
export const PIN_HEIGHT = RADIUS * 0.03;

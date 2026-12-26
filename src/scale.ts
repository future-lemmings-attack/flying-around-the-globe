// A jelenet méretarányai egy helyen. Minden távolság a Föld sugarának aránya,
// ezért a sugár módosításakor együtt változnak. Az összefüggéseket és a
// hangolást a docs/scale.md írja le. Mértékegység: a jelenet egysége.

/** A Föld sugara; minden más méret ehhez viszonyul. */
export const RADIUS = 10;

/** A repülőgép modellje egy egységének mérete a jelenetben. */
export const PLANE_SCALE = RADIUS * 0.02;
/** A hurok manőver sugara. */
export const LOOP_RADIUS = RADIUS * 0.015;

/** A felhők magassága a felszín felett. */
export const ALTITUDE = RADIUS * 0.007;
/** A repülőgép magassága a felszín felett, kevéssel a felhők fölött. */
export const FLIGHT_ALTITUDE = ALTITUDE + RADIUS * 0.004;
/** A kamera magassága a felszín felett; ettől függ a gép látszó mérete. */
export const CAMERA_ALTITUDE = RADIUS * 0.16;

/** Ilyen közelről löki meg a gép a felhőt. Szög (rad), nem a sugár aránya. */
export const DISSIPATE_ANGLE = 0.012;
/** Egy felhő szélességének és magasságának határai. */
export const CLOUD_WIDTH = { min: RADIUS * 0.0198, max: RADIUS * 0.0396 };
export const CLOUD_HEIGHT = { min: RADIUS * 0.0162, max: RADIUS * 0.0414 };
/** A felhők szórása a csoport közepe körül; egyes felhők 1,35-ször ekkorára. */
export const CLOUD_GROUP_SPREAD = RADIUS * 0.02;
/** Egy csoport két felhőjének legkisebb távolsága. */
export const CLOUD_MIN_DISTANCE = RADIUS * 0.00225;

/** A szárnyvégi csík félszélessége az elején és a végén. */
export const TRAIL_START_WIDTH = RADIUS * 0.0002;
export const TRAIL_END_WIDTH = RADIUS * 0.0007;

/** Egy füstpamacs mérete keletkezéskor és az élete végén. */
export const PUFF_START_SIZE = RADIUS * 0.01;
export const PUFF_END_SIZE = RADIUS * 0.03;
/** Két pamacs távolsága; sebességtől független. */
export const PUFF_SPACING = RADIUS * 0.003;
/** Ilyen közel érinti a gép a pamacsot. */
export const PUFF_CONTACT_RADIUS = RADIUS * 0.009;
/** Az érintett pamacs sodródási sebessége (egység/s). */
export const PUFF_DISPERSE_SPEED = RADIUS * 0.025;

// The Sun of the scene: one direction for the globe, the water, the sky, the plane, the clouds
// and the shadows, and the light of the twilight. The Earth never turns, only this direction
// may change. See docs/day-night.md.
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  Vector3,
  type Scene,
} from "three";
import { latLonToVector } from "../flight.ts";

type Rgb = readonly [red: number, green: number, blue: number];

/**
 * The twilight: the height of the Sun where the light starts to rise and where it is full, for
 * red, green and blue. The height is the sine of the angle above the horizon. Red comes first
 * and leaves last, so the sunset is warm.
 */
export const TWILIGHT: Readonly<Record<"start" | "end", Rgb>> = {
  start: [-0.2, -0.17, -0.12],
  end: [0.2, 0.27, 0.35],
};

/** The light at night, as a share of the daylight in linear light. The shores stay visible. */
export const NIGHT_LIGHT: Rgb = [0.04, 0.058, 0.12];

/** The plane, its trails and the smoke never get less than this share of the daylight. */
export const NEAR_NIGHT = 0.6;

/** Where the Sun is overhead at the start, in degrees. The flight starts by day. */
export const START_SUN = { lat: -15, lon: 60 } as const;

/** The farthest that the Sun of the constant day may be from the plane, in radians. */
const DAY_LIMIT = MathUtils.degToRad(25);
/** The fastest turn of the Sun, in radians per second. */
const SUN_RATE = MathUtils.degToRad(60);
/** The seconds of a whole day of the cycle at speed 1. */
export const DAY_SECONDS = 600;
/** The speeds of the cycle: the limits and the one at the start. */
export const DAY_SPEED = { min: 1, max: 10, start: 5 } as const;

/** The colour of the sky by day. */
const SKY_COLOR = 0x071e31;
/** The two colours of the light that comes from the sky and from the ground. */
const FROM_ABOVE = new Color(0xffffff);
const FROM_BELOW = new Color(0x8a9eb0);
const AMBIENT_INTENSITY = 1.4;
const SUN_INTENSITY = 1;

/** The shadows fade out between these heights of the Sun, before it reaches the horizon. */
const SHADOW_FADE = { min: 0.02, max: 0.3 };
/** The longest shadow, in heights of the object: that of a Sun 60 degrees from overhead. */
const LONGEST_SHADOW = Math.tan(Math.PI / 3);

/** Writes three numbers as a GLSL vector. */
const vec3 = (values: Rgb) =>
  `vec3(${values.map((value) => value.toFixed(4)).join(", ")})`;

/**
 * The same light for the shaders; put it before their text. It needs the uniform sunDirection:
 * the vector of createDayNight(), or a zero vector for a constant day without a Sun.
 */
export const SUN_SHADER = /* glsl */ `
uniform vec3 sunDirection;

// Whether there is a Sun. Without it every place has the same day.
bool hasSun() {
  return dot(sunDirection, sunDirection) > 0.5;
}

// Returns the light at a place, as a share of the daylight. Input: straight up.
vec3 sunlight(vec3 up) {
  if (!hasSun()) return vec3(1.0);
  vec3 share = smoothstep(
    ${vec3(TWILIGHT.start)},
    ${vec3(TWILIGHT.end)},
    vec3(dot(up, sunDirection))
  );
  return mix(${vec3(NIGHT_LIGHT)}, vec3(1.0), share);
}
`;

/**
 * Calculates the direction of the Sun.
 * Input: the place where it is overhead, in degrees, north and east positive.
 * Returns a new unit vector from the centre of the Earth.
 */
export function sunDirection(lat: number, lon: number): Vector3 {
  return latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));
}

/** Returns the share of the direct light, from 0 to 1. Input: height, channel (0 to 2). */
const directShare = (height: number, channel: number) =>
  MathUtils.smoothstep(height, TWILIGHT.start[channel], TWILIGHT.end[channel]);

/** Returns the light of a channel, between the given light of the night and 1. */
const mixLight = (share: number, night: number) => night * (1 - share) + share;

/**
 * Calculates the light at a place, like sunlight() of the shaders.
 * Input: the sine of the height of the Sun above the horizon, and the colour to write.
 * Returns that colour: the share of the daylight in linear light.
 */
export function sunlight(height: number, target: Color): Color {
  return target.setRGB(
    mixLight(directShare(height, 0), NIGHT_LIGHT[0]),
    mixLight(directShare(height, 1), NIGHT_LIGHT[1]),
    mixLight(directShare(height, 2), NIGHT_LIGHT[2]),
  );
}

/**
 * Creates the Sun, the two lamps that light the plane, and the colour of the sky.
 * Input: the scene, which gets them.
 * Returns the Sun. Its vector and colours are changed in place, so the materials can share them.
 */
export function createDayNight(scene: Scene) {
  /** From the centre of the Earth to the Sun, a unit vector. */
  const direction = sunDirection(START_SUN.lat, START_SUN.lon);
  const light = new Color(1, 1, 1);
  const nearLight = new Color(1, 1, 1);
  const sky = new Color(SKY_COLOR);
  const background = sky.clone();
  const ambient = new HemisphereLight(
    FROM_ABOVE,
    FROM_BELOW,
    AMBIENT_INTENSITY,
  );
  const lamp = new DirectionalLight(0xffffff, SUN_INTENSITY);
  lamp.position.copy(direction);
  scene.add(ambient, lamp);
  scene.background = background;
  const up = new Vector3();

  return {
    /** The uniform sunDirection of the shaders. Only setSun() may change it. */
    direction: direction as Readonly<Vector3>,
    /** The light at the place of the last update(), as a share of the daylight. */
    light: light as Readonly<Color>,
    /** The same for the plane, its trails and the smoke; never below NEAR_NIGHT. */
    nearLight: nearLight as Readonly<Color>,

    /**
     * Moves the Sun. The picture follows at the next update().
     * Input: the place where it is overhead, in degrees; throws if it is not finite.
     */
    setSun(lat: number, lon: number): void {
      if (!Number.isFinite(lat) || !Number.isFinite(lon))
        throw new Error("The place of the Sun must be finite.");
      direction.copy(sunDirection(lat, lon));
    },

    /**
     * Sets the lamps, the sky and the two colours. Call it in every frame.
     * Input: the place of the plane, a unit vector from the centre of the Earth.
     */
    update(position: Vector3): void {
      const height = position.dot(direction);
      const red = directShare(height, 0);
      const green = directShare(height, 1);
      const blue = directShare(height, 2);
      sunlight(height, light);
      nearLight.setRGB(
        mixLight(red, NEAR_NIGHT),
        mixLight(green, NEAR_NIGHT),
        mixLight(blue, NEAR_NIGHT),
      );
      background.copy(sky).multiply(light);
      // The light of the sky comes from above the plane, wherever it flies.
      ambient.position.copy(position);
      ambient.color.copy(FROM_ABOVE).multiply(nearLight);
      ambient.groundColor.copy(FROM_BELOW).multiply(nearLight);
      lamp.position.copy(direction);
      lamp.color.setRGB(red, green, blue);
    },

    /**
     * Calculates where the shadow of an object falls: a ShadowCaster of shadows.ts.
     * Input: the place of the object, its height above the ground, and the vector to write.
     * Returns the strength of the shadow, from 0 (no Sun) to 1. The vector becomes the way
     * from the object to its shadow, along the surface.
     */
    castShadow(position: Vector3, objectHeight: number, target: Vector3) {
      up.copy(position).normalize();
      const height = up.dot(direction);
      // The part of the direction along the surface points towards the Sun.
      target.copy(direction).addScaledVector(up, -height);
      const level = target.length();
      // Exact for a high Sun; a low one would throw an endless shadow.
      const length = Math.min(level / Math.max(height, 1e-6), LONGEST_SHADOW);
      target.multiplyScalar((-objectHeight * length) / Math.max(level, 1e-6));
      return MathUtils.smoothstep(height, SHADOW_FADE.min, SHADOW_FADE.max);
    },
  };
}

/**
 * Creates the time of the day: it turns the Sun, either to keep it near the plane (constant day)
 * or around the Earth (day-night cycle). It only needs a vector, so a test clock can drive it.
 * Input: the direction of the Sun, a unit vector, which is changed in place.
 * Returns the controls. The constant day is chosen at the start.
 */
export function createSolarTime(direction: Vector3) {
  let mode: "day" | "cycle" = "day";
  let speed: number = DAY_SPEED.start;
  /** The part of the day that has passed, from 0 to less than 1. */
  let phase = 0;
  let held = false;
  const axis = new Vector3();
  const target = new Vector3();

  /**
   * Turns the Sun towards a place along the shortest arc.
   * Input: the unit vector to turn to, the largest turn, and the distance to leave, all in
   * radians.
   */
  const turn = (to: Vector3, limit: number, keep = 0) => {
    const angle = direction.angleTo(to) - keep;
    if (angle <= 1e-12) return;
    if (keep === 0 && angle <= limit) {
      direction.copy(to);
      return;
    }
    axis.crossVectors(direction, to);
    // The exact opposite side has no shortest way: any axis across the Sun will do.
    if (axis.lengthSq() < 1e-12) {
      axis.set(-direction.y, direction.x, 0);
      if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
    }
    direction
      .applyAxisAngle(axis.normalize(), Math.min(angle, limit))
      .normalize();
  };

  return {
    /** "day" is the constant day, "cycle" the day-night cycle. */
    get mode() {
      return mode;
    },
    /** How fast the cycle goes, from DAY_SPEED.min to DAY_SPEED.max. */
    get speed() {
      return speed;
    },
    /** The part of the day in the cycle, 0 <= phase < 1; 0 is above the longitude 180. */
    get phase() {
      return phase;
    },

    /** Puts the Sun to its place at once. Input: the place of the plane, a unit vector. */
    start(position: Vector3): void {
      turn(position, Infinity, DAY_LIMIT);
    },

    /** Stops the Sun until the next choice of a mode. For the tests of the game. */
    hold(): void {
      held = true;
    },

    /**
     * Chooses the mode. The Sun moves at the next advance(). The cycle starts from the
     * longitude of the present Sun. Input: "day" or "cycle".
     */
    setMode(next: "day" | "cycle"): void {
      held = false;
      if (next === "cycle" && mode !== "cycle") {
        const longitude = Math.atan2(-direction.z, direction.x);
        phase = MathUtils.euclideanModulo(0.5 - longitude / (2 * Math.PI), 1);
      }
      mode = next;
    },

    /** Sets the speed of the cycle; throws if it is not between 1 and 10. */
    setSpeed(next: number): void {
      if (!(next >= DAY_SPEED.min && next <= DAY_SPEED.max))
        throw new Error("The speed must be between 1 and 10.");
      speed = next;
    },

    /**
     * Passes game time. Call it in every frame, before update() of createDayNight().
     * Input: the time in seconds, and the place of the plane, a unit vector.
     */
    advance(delta: number, position: Vector3): void {
      if (held || delta === 0) return;
      if (mode === "day") {
        turn(position, SUN_RATE * delta, DAY_LIMIT);
        return;
      }
      phase = MathUtils.euclideanModulo(
        phase + (delta * speed) / DAY_SECONDS,
        1,
      );
      // The Sun goes to the west above the latitude of the start.
      target.copy(sunDirection(START_SUN.lat, 180 - 360 * phase));
      turn(target, SUN_RATE * delta);
    },
  };
}

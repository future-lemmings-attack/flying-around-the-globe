import * as THREE from "three";

// A repülőgép generált textúrái: festés, fényesség és a tükröződő égbolt.
// Egyszer, induláskor készülnek el, képfájl és canvas nélkül.

/** A festés mérete képpontban (négyzetes). */
const PAINT_SIZE = 512;
/** A fényesség térképe csak színmintánként változik, ezért elég kicsi. */
const SURFACE_SIZE = 64;

/** A festés vízszintes sávjai: melyik rész a V tengely mely szakaszán van. */
const BANDS = {
  wingTop: [0, 0.25],
  wingBottom: [0.25, 0.5],
  fuselage: [0.5, 0.75],
  tail: [0.75, 0.875],
  swatch: [0.875, 1],
} as const;
export type Band = Exclude<keyof typeof BANDS, "swatch">;

type Rgb = readonly [number, number, number];
const YELLOW: Rgb = [255, 194, 14];
const NAVY: Rgb = [18, 30, 66];
const WHITE: Rgb = [244, 245, 246];
const GOLD: Rgb = [176, 142, 84];

/** Egyszínű anyagok: szín, érdesség és fémesség. */
const SWATCHES = {
  yellow: { rgb: YELLOW, roughness: 0.25, metalness: 0 },
  chrome: { rgb: [214, 218, 224], roughness: 0.12, metalness: 1 },
  rubber: { rgb: [24, 25, 27], roughness: 0.9, metalness: 0 },
  cockpit: { rgb: [44, 47, 52], roughness: 0.8, metalness: 0 },
} as const satisfies Record<
  string,
  { rgb: Rgb; roughness: number; metalness: number }
>;
export type Swatch = keyof typeof SWATCHES;
const SWATCH_NAMES = Object.keys(SWATCHES) as Swatch[];
/** A színmintasor celláinak száma. */
const CELLS = 8;

/** A sáv széle, hogy a kicsinyített textúrában ne folyjon át a szomszéd. */
const MARGIN = 0.008;

/**
 * Egy rész saját (0–1) koordinátáinak helye a festésen.
 *
 * @param u a rész hosszában (szárnytőtől a végéig, faroktól az orrig)
 * @param v a rész keresztben (belépőéltől a kilépőélig, gerinctől a hasig)
 * @returns textúrakoordináta
 */
export function paintUv(band: Band, u: number, v: number): [number, number] {
  const [from, to] = BANDS[band];
  return [
    MARGIN + u * (1 - 2 * MARGIN),
    from + MARGIN + v * (to - from - 2 * MARGIN),
  ];
}

/** Egy egyszínű anyag helye a festésen, textúrakoordinátában. */
export function swatchUv(name: Swatch): [number, number] {
  return [
    (SWATCH_NAMES.indexOf(name) + 0.5) / CELLS,
    (BANDS.swatch[0] + BANDS.swatch[1]) / 2,
  ];
}

/** 0 és 1 közti lágy átmenet `edge` körül; ettől nem recés a csíkok széle. */
const step = (edge: number, value: number, softness = 0.012) =>
  Math.min(1, Math.max(0, (value - edge) / softness + 0.5));

// A pontonkénti számítás ezt az egy színt írja, hogy ne foglaljon memóriát.
const pixel: [number, number, number] = [0, 0, 0];
const fill = (rgb: Rgb) => {
  for (let i = 0; i < 3; i++) pixel[i] = rgb[i];
};
/** Ráfesti a színt a mostanira `amount` (0–1) fedéssel. */
const over = (rgb: Rgb, amount: number) => {
  for (let i = 0; i < 3; i++) pixel[i] += (rgb[i] - pixel[i]) * amount;
};
/** Vékony, halvány panelvonal ott, ahol `distance` nulla. */
const seam = (distance: number) =>
  over(NAVY, 0.3 * (1 - step(0.005, Math.abs(distance), 0.006)));

/** A minták: a rész saját koordinátáiból a `pixel` színét állítják be. */
const PATTERNS: Record<Band, (u: number, v: number) => void> = {
  // Sárga szárny; a belépőéltől a vég felé szélesedő kék, fehér, arany ív.
  wingTop(u, v) {
    fill(YELLOW);
    const curve = 0.04 + 0.5 * u ** 2.4;
    over(WHITE, 1 - step(curve + 0.1 + 0.16 * u, v));
    over(GOLD, 1 - step(curve + 0.08 + 0.05 * u, v));
    over(WHITE, 1 - step(curve + 0.04 + 0.03 * u, v));
    over(NAVY, 1 - step(curve, v));
    // A tőnél kék ív, fehér szegéllyel.
    const root = 0.1 + 0.16 * (1 - v) ** 2;
    over(WHITE, 1 - step(root + 0.05, u));
    over(NAVY, 1 - step(root, u));
    // A csűrő vonalai.
    if (u > 0.34 && u < 0.84) seam(v - 0.74);
    if (v > 0.74) {
      seam((u - 0.34) * 2);
      seam((u - 0.84) * 2);
    }
    // A szárnyvég sárga, ferde fehér és kék csíkkal.
    const tip = u - 0.06 * v;
    over(WHITE, step(0.86, tip));
    over(YELLOW, step(0.89, tip));
  },
  // Sötétkék alsó oldal, hogy átfordulva azonnal látszódjon.
  wingBottom(u, v) {
    fill(NAVY);
    const curve = 0.2 + 0.5 * u ** 1.6;
    over(WHITE, step(curve, v) * (1 - step(curve + 0.2, v)));
    over(GOLD, step(curve + 0.24, v) * (1 - step(curve + 0.28, v)));
    over(WHITE, step(0.88, u));
  },
  // Sárga felső rész, hullámzó fehér-arany sáv, sötétkék has.
  fuselage(u, v) {
    fill(YELLOW);
    const wave = 0.56 + 0.14 * Math.sin(u * 5.2 + 0.4) - 0.1 * (1 - u);
    over(GOLD, step(wave - 0.035, v));
    over(WHITE, step(wave, v));
    over(NAVY, step(wave + 0.12 * (0.4 + u), v));
    // A motorburkolat és a törzs illesztése.
    seam((u - 0.8) * 1.5);
  },
  // Sárga farokfelület, kék belépőéllel és véggel.
  tail(u, v) {
    fill(YELLOW);
    const curve = 0.12 + 0.75 * u ** 2;
    over(WHITE, 1 - step(curve + 0.16, v, 0.03));
    over(NAVY, 1 - step(curve, v, 0.03));
    seam(v - 0.62);
  },
};

/** Textúra a kész képpontokból, kicsinyítéshez szűrve. */
function dataTexture(data: Uint8Array, width: number, height: number) {
  const texture = new THREE.DataTexture(data, width, height);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A festés textúrája.
 *
 * @returns sRGB színtextúra a `paintUv()` és `swatchUv()` kiosztásával
 */
export function createPaint() {
  const data = new Uint8Array(PAINT_SIZE * PAINT_SIZE * 4);
  const bands = Object.keys(PATTERNS) as Band[];
  const unit = (value: number) =>
    Math.min(1, Math.max(0, (value - MARGIN) / (1 - 2 * MARGIN)));
  for (let y = 0; y < PAINT_SIZE; y++) {
    const row = (y + 0.5) / PAINT_SIZE;
    const band = bands.find((name) => row < BANDS[name][1]);
    for (let x = 0; x < PAINT_SIZE; x++) {
      const column = (x + 0.5) / PAINT_SIZE;
      if (band) {
        const [from, to] = BANDS[band];
        const across = (row - from - MARGIN) / (to - from - 2 * MARGIN);
        PATTERNS[band](unit(column), Math.min(1, Math.max(0, across)));
      } else {
        const name = SWATCH_NAMES[Math.floor(column * CELLS)];
        fill(name ? SWATCHES[name].rgb : WHITE);
      }
      data.set(pixel, (y * PAINT_SIZE + x) * 4);
      data[(y * PAINT_SIZE + x) * 4 + 3] = 255;
    }
  }
  const texture = dataTexture(data, PAINT_SIZE, PAINT_SIZE);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Az érdesség (zöld) és a fémesség (kék csatorna) textúrája a festéssel azonos
 * kiosztásban. A festett részek fényes lakkot kapnak.
 */
export function createSurface() {
  const data = new Uint8Array(SURFACE_SIZE * SURFACE_SIZE * 4).fill(255);
  for (let y = 0; y < SURFACE_SIZE; y++)
    for (let x = 0; x < SURFACE_SIZE; x++) {
      const inSwatch = (y + 0.5) / SURFACE_SIZE > BANDS.swatch[0];
      const name = SWATCH_NAMES[Math.floor(((x + 0.5) / SURFACE_SIZE) * CELLS)];
      const { roughness, metalness } = SWATCHES[(inSwatch && name) || "yellow"];
      const i = (y * SURFACE_SIZE + x) * 4;
      data[i + 1] = roughness * 255;
      data[i + 2] = metalness * 255;
    }
  return dataTexture(data, SURFACE_SIZE, SURFACE_SIZE);
}

/**
 * Egyszerű égbolt a lakk és a króm tükröződéséhez: lent sötét talaj, világos
 * látóhatár, kék ég és egy lágy napfolt.
 *
 * @returns gömbpanoráma, a +Y a felfelé irány
 */
export function createSky() {
  const width = 128;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    // 0: egyenesen lefelé, 1: egyenesen felfelé.
    const up = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      if (up < 0.48) fill([70, 84, 88]);
      else {
        fill([236, 242, 247]);
        over([72, 134, 206], Math.min(1, (up - 0.48) * 2.6));
      }
      const sun = Math.hypot(((x + 0.5) / width - 0.3) * 2, up - 0.78);
      over([255, 252, 240], 1 - step(0.1, sun, 0.12));
      data.set(pixel, (y * width + x) * 4);
      data[(y * width + x) * 4 + 3] = 255;
    }
  }
  const texture = dataTexture(data, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

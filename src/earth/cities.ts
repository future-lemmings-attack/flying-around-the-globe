// The list of the cities: its check, its search and the labels. See docs/destination.md.

/** A city of cities/cities.json. */
export interface City {
  /** Unique; the name and the country together are not. */
  id: string;
  /** Local spelling, for example "København". */
  name: string;
  /** Country code of two letters, for example "DK"; null for a few places. */
  country: string | null;
  /** Degrees, north is positive. */
  lat: number;
  /** Degrees, east is positive. */
  lon: number;
}

/** Tells whether a value is a finite number between -limit and limit. */
export const isWithin = (value: unknown, limit: number) =>
  typeof value === "number" && Math.abs(value) <= limit;

/**
 * Checks the content of cities/cities.json.
 * Input: the parsed JSON.
 * Returns the same list; throws an Error that names the first wrong entry.
 */
export function parseCities(data: unknown): City[] {
  if (!Array.isArray(data)) throw new Error("the cities are not a list");
  const ids = new Set<string>();
  data.forEach((entry: Partial<City> | null, i) => {
    const { id, name, country, lat, lon } = entry ?? {};
    const valid =
      typeof id === "string" &&
      !ids.has(id) &&
      typeof name === "string" &&
      name !== "" &&
      (country === null ||
        (typeof country === "string" && /^[A-Z]{2}$/.test(country))) &&
      isWithin(lat, 90) &&
      isWithin(lon, 180);
    if (!valid) throw new Error(`wrong city at index ${i}`);
    ids.add(id);
  });
  return data as City[];
}

/** Letters that Unicode does not split into a plain letter and an accent. */
const PLAIN_LETTERS: Record<string, string> = {
  ...{ ø: "o", ł: "l", đ: "d", ð: "d", ı: "i", ß: "ss", æ: "ae", œ: "oe" },
};

/** Returns a text without accents, capitals and outer spaces, for comparing. */
const fold = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[øłđðıßæœ]/g, (letter) => PLAIN_LETTERS[letter]);

/**
 * Finds the cities whose name contains the text. Accents and capitals do not matter.
 * Input: the cities and the text; an empty text finds all of them.
 * Returns a new list: first the names that start with the text, both parts in the order of
 * the alphabet.
 */
export function searchCities(cities: readonly City[], query: string): City[] {
  const text = fold(query);
  return cities
    .map((city) => ({ city, name: fold(city.name) }))
    .filter(({ name }) => name.includes(text))
    .sort(
      (a, b) =>
        Number(b.name.startsWith(text)) - Number(a.name.startsWith(text)) ||
        a.name.localeCompare(b.name, "en") ||
        (a.city.country ?? "").localeCompare(b.city.country ?? "", "en"),
    )
    .map(({ city }) => city);
}

/** Returns a coordinate with one decimal. Input: degrees and the letters of its signs. */
const formatDegrees = (value: number, [positive, negative]: string) =>
  `${Math.abs(value).toFixed(1)}° ${value < 0 ? negative : positive}`;

/**
 * Makes the labels that the player sees: the name and the English name of the country. If
 * two cities would have the same, they get their coordinates too.
 * Input: all cities.
 * Returns the labels by the id of the city.
 */
export function cityLabels(cities: readonly City[]): Map<string, string> {
  const countries = new Intl.DisplayNames(["en"], { type: "region" });
  const label = ({ name, country }: City) =>
    country ? `${name}, ${countries.of(country)}` : name;
  const uses = new Map<string, number>();
  for (const city of cities)
    uses.set(label(city), (uses.get(label(city)) ?? 0) + 1);
  return new Map(
    cities.map((city) => {
      const text = label(city);
      const place = `${formatDegrees(city.lat, "NS")}, ${formatDegrees(city.lon, "EW")}`;
      return [city.id, uses.get(text) === 1 ? text : `${text} (${place})`];
    }),
  );
}

# KAN-42: Detect the Control Scheme

## Cél

A játék minden indításkor magától eldönti, hogy a játékos joystickkal vagy
billentyűzettel irányít. Telefonon és tableten joystick, laptopon és asztali gépen
billentyűzet a választott mód.

Forrás: `docs/ideas/07-mobil-iranyitas.md`, 01. Függőség nincs. Blokkolja: KAN-33,
KAN-43, KAN-44.

## Kizárások

- A joystick és a funkciógombok megjelenítése (KAN-43, KAN-44). A játékos ebben a
  jegyben még nem lát változást, telefonon a gép továbbra sem irányítható.
- Kiírás a kezdőképernyőn, kézi vezérlésválasztó.
- Menet közbeni módváltás.
- A felismert mód vagy a grafikai mód mentése.
- A billentyűkezelés módosítása: a billentyűzet joystick módban is működik.

## Döntések

- **Több jel együtt dönt.** Egyetlen jel sem megbízható: az iPad Macnek, az Android-tablet
  a Chrome alapértelmezett asztali módjában Linuxnak mutatja magát, a Firefox pedig egyes
  érintőkijelzős Windows-laptopokon csak érintést jelez.
- **Kétség esetén billentyűzet.** Az ismeretlen vagy ellentmondó jelek billentyűzetet
  adnak.
- **Egy döntés indulásonként.** A mód az oldal betöltésétől az újratöltésig változatlan,
  és semmi nem tárolja. Újratöltéskor a felismerés újra lefut.

Források: [Chrome asztali mód tableten](https://developer.chrome.com/blog/desktop-mode),
[iPad jelzései](https://developer.apple.com/forums/thread/119186), Firefox hibajegyek:
[1747942](https://bugzilla.mozilla.org/show_bug.cgi?id=1747942),
[1806259](https://bugzilla.mozilla.org/show_bug.cgi?id=1806259).

## Érintett komponensek

- Új `src/controls/deviceDetection.ts`: a jelek kiolvasása és a döntés, két külön
  függvényben.
- `src/main.ts`, `start()`: a felismerés a `selectResolution()` előtt fut le.
- `src/input.ts`, `createInput()` és `src/qualityScreen.ts`: nem változik.
- Tesztek: új `tests/deviceDetection.test.ts` és `e2e/device-detection.e2e.ts`.
- `vitest.config.ts`: az új modul bekerül a coverage-mérésbe.
- Fejlesztői dokumentáció, angolul: új `docs/controls.md`, frissített
  `docs/architecture.md`, `docs/browser-tests.md`, `docs/COVERAGE.md` és `README.md`.

Új függőség nem kell.

## Interfészek és adatok

### A jelek

| Jel                     | Forrás                            |
| ----------------------- | --------------------------------- |
| böngészőazonosító       | `navigator.userAgent`             |
| platform                | `navigator.platform`              |
| érintési pontok száma   | `navigator.maxTouchPoints`        |
| finom elsődleges mutató | `(pointer: fine)` media query     |
| durva elsődleges mutató | `(pointer: coarse)` media query   |
| rámutatás               | `(hover: hover)` media query      |
| bármilyen finom mutató  | `(any-pointer: fine)` media query |

Az ablak mérete és az érintési események nem szerepelnek a jelek között.

### A döntés

Tiszta függvény, eredménye `joystick` vagy `keyboard`. Az első teljesülő sor dönt:

| Sorrend | Feltétel                                                                                                                                   | Mód        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| 1       | Finom elsődleges mutató és rámutatás együtt                                                                                                | `keyboard` |
| 2       | Nincs érintési pont                                                                                                                        | `keyboard` |
| 3       | A böngészőazonosító iPhone, iPad, iPod vagy Android eszközt nevez meg                                                                      | `joystick` |
| 4       | Mac platform egynél több érintési ponttal (iPad)                                                                                           | `joystick` |
| 5       | Linux platform, amely nem ChromeOS, durva elsődleges mutatóval, rámutatás és bármilyen finom mutató nélkül (Android-tablet asztali módban) | `joystick` |
| 6       | Minden más, a Windows és a ChromeOS is                                                                                                     | `keyboard` |

### Bekötés

A `start()` egyszer olvassa ki a jeleket, és a módot állandóként tartja. Smoke módban a
`__flightSmoke()` `controlScheme` mezője mutatja.

## Szélső esetek

- **Billentyűzet nélküli Windows- vagy ChromeOS-tablet:** billentyűzetes módot kap.
  Ismert korlát, mert a jelei egy hibásan jelző laptopéval azonosak lehetnek.
- **iPad vagy Android-tablet egérrel, touchpaddal:** ha a böngésző finom mutatót és
  rámutatást jelez, billentyűzetes mód indul. Az asztali módú Android-tabletnél már egy
  csatlakoztatott finom mutató is ezt adja.
- **Rámutatást jelző telefon:** finom elsődleges mutató nélkül joystick marad.
- **Menet közben csatlakoztatott egér vagy billentyűzet:** a mód csak újratöltés után
  változhat.
- **Media query támogatása nélküli vagy üres jelek:** hiba nincs, az 1. és az 5. sor nem
  teljesül.

## Elfogadási kritériumok

Az AC1–AC4 a jegy számozását követi, az AC5–AC7 kiegészítés.

- **AC1:** A mód `joystick` ezeknél a jeleknél: iPhone; Android-telefon; Android-tablet
  mobil azonosítóval; iPad saját azonosítóval; iPad `MacIntel` platformmal és 5 érintési
  ponttal; Android-tablet asztali módban, `Linux x86_64` platformmal, durva mutatóval,
  rámutatás és finom mutató nélkül. Emulált telefonon és tableten a futó játék is
  `joystick` módot jelez.
- **AC2:** A mód `keyboard` ezeknél: Windows-, Mac- és Linux-gép érintés nélkül;
  Windows-, Linux- és ChromeOS-laptop érintőkijelzővel, finom mutatóval és rámutatással;
  érintőkijelzős Windows-laptop, amely csak durva mutatót jelez rámutatás nélkül. Emulált
  érintőkijelzős laptopon a futó játék is `keyboard` módot jelez.
- **AC3:** Érintőkijelzős laptopon 390 képpont szélesre szűkített ablak és a kijelző
  megérintése után, a kezdőképernyőn és repülés közben is `keyboard` marad a mód. Akkor is
  változatlan, ha a böngésző jelei indulás után telefonosra váltanak.
- **AC4:** Automatikus, 1K, 2K és 4K választással is a jeleknek megfelelő mód indul,
  telefonon és laptopon egyaránt. Ha két indítás között a jelek megváltoznak, az
  újratöltés után az új mód érvényes. A mentett módok a KAN-33-ban készülnek el; addig a
  kritérium a kézzel választott módokkal igazolható, mert a felismerés a grafikai
  választás előtt, attól függetlenül fut.
- **AC5:** Ellentmondó jeleknél: Android-azonosító finom mutatóval és rámutatással →
  `keyboard`; Android-telefon durva mutatóval és rámutatással → `joystick`; mobil
  azonosító nulla érintési ponttal → `keyboard`; Mac 1 érintési ponttal → `keyboard`;
  Linux durva elsődleges és elérhető finom mutatóval → `keyboard`; ChromeOS és Windows
  durva mutatóval, rámutatás nélkül → `keyboard`; csupa üres jel → `keyboard`.
- **AC6:** A billentyűzetes irányítás mindkét módban változatlan: joystick módban is
  fordul a gép az `A` billentyűre. A meglévő tesztek sikeresek.
- **AC7:** A `docs/controls.md` angolul leírja a jeleket, a döntési sorrendet, a mód
  élettartamát, az ismert korlátokat és a valódi eszközön végzendő ellenőrzést. A többi
  felsorolt dokumentum frissül. A `lint`, a `typecheck`, a `format:check` és az érintett
  tesztek sikeresek, a coverage-küszöbök teljesülnek.

## Kézi ellenőrzés

Valódi érintőkijelzős laptopon, Chrome-ban és Firefoxban is ellenőrizni kell az AC2 és az
AC3 eredményét. Ezt automatikus teszt nem pótolja, a fejlesztő végzi el.

## Graphify queries

- `graphify query "device detection touch joystick keyboard input controls mobile"`
- `graphify explain "src_main_start"`
- `graphify explain "createInput()"`
- `graphify explain "selectResolution()"`
- `graphify query "playwright e2e smoke flightSmoke startGame quality screen"`

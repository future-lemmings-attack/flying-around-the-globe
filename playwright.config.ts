import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  timeout: 180_000,
  // The CI shards share the single tests and not whole files, otherwise the shard
  // of the largest file would take far longer than the others.
  fullyParallel: true,
  // A CI szoftveres WebGL-je csak néhány képkockát rajzol másodpercenként, a
  // szimuláció pedig képkockánként legfeljebb 0,05 s-ot lép, ezért az
  // alapértelmezett 5 s kevés a repülő mozgására váró ellenőrzéseknek. Egy hurok
  // legalább 44 képkocka, ami párhuzamos tesztek mellett 20 s-nál tovább is tarthat.
  expect: { timeout: 60_000 },
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    headless: true,
    launchOptions: {
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    },
  },
  webServer: {
    command:
      "npm exec vite -- --host 127.0.0.1 --port 4173 --strictPort --mode smoke",
    url: "http://127.0.0.1:4173",
    // The developer's own .env file must not switch the diagnostics on.
    env: { VITE_EARTH_DEBUG: "false", VITE_EARTH_BENCHMARK: "false" },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

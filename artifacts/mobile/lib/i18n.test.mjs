import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createInstance } from "i18next";

import { buildI18nOptions, resolveLanguage } from "./i18n/config.ts";

const enCommon = JSON.parse(
  readFileSync(new URL("../locales/en/common.json", import.meta.url), "utf8"),
);

async function createI18n(resources, language) {
  const instance = createInstance();
  await instance.init(buildI18nOptions(resources, language));
  return instance;
}

test("resolveLanguage falls back to English when nothing is supported", () => {
  assert.equal(resolveLanguage([], ["en"]), "en");
  assert.equal(resolveLanguage(["de-DE", "fr"], ["en"]), "en");
  assert.equal(resolveLanguage([null, undefined, ""], ["en"]), "en");
});

test("resolveLanguage matches the base language of a regional tag", () => {
  assert.equal(resolveLanguage(["en-GB"], ["en"]), "en");
  assert.equal(resolveLanguage(["EN_us"], ["en"]), "en");
});

test("resolveLanguage keeps the user's order of preference", () => {
  const supported = ["en", "es", "pt-BR"];
  assert.equal(resolveLanguage(["fr-FR", "es-MX", "en-US"], supported), "es");
  assert.equal(resolveLanguage(["pt-BR"], supported), "pt-BR");
  assert.equal(resolveLanguage(["pt_br"], supported), "pt-BR");
  // A regional variant we do not ship does not match a different region.
  assert.equal(resolveLanguage(["pt-PT", "en"], supported), "en");
});

test("English strings resolve", async () => {
  const i18n = await createI18n({ en: { common: enCommon } }, "en");
  assert.equal(i18n.t("actions.cancel"), "Cancel");
  assert.equal(i18n.t("app.name"), "Bible Wake");
});

test("pluralization picks the right form", async () => {
  const i18n = await createI18n({ en: { common: enCommon } }, "en");
  assert.equal(i18n.t("streak.dayCount", { count: 0 }), "0 days");
  assert.equal(i18n.t("streak.dayCount", { count: 1 }), "1 day");
  assert.equal(i18n.t("streak.dayCount", { count: 7 }), "7 days");
});

test("a key missing from another language falls back to English", async () => {
  const i18n = await createI18n(
    { en: { common: enCommon }, es: { common: { actions: { cancel: "Cancelar" } } } },
    "es",
  );
  assert.equal(i18n.t("actions.cancel"), "Cancelar");
  assert.equal(i18n.t("actions.save"), "Save");
});

test("a language that is not registered falls back to English", async () => {
  const i18n = await createI18n({ en: { common: enCommon } }, "de");
  assert.equal(i18n.language, "en");
  assert.equal(i18n.t("actions.cancel"), "Cancel");
});

test("every English plural key has an _other form", () => {
  const missing = [];
  const walk = (node, path) => {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === "object") walk(value, [...path, key]);
      else if (key.endsWith("_one")) {
        const other = key.replace(/_one$/, "_other");
        if (!(other in node)) missing.push([...path, other].join("."));
      }
    }
  };
  walk(enCommon, []);
  assert.deepEqual(missing, []);
});

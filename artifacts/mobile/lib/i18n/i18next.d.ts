// Types t() keys against the English file, so a missing or misspelled key is a
// typecheck error. English is the source of truth for which keys exist.
import "i18next";

import type enCommon from "@/locales/en/common.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof enCommon;
    };
    returnNull: false;
    returnEmptyString: false;
  }
}

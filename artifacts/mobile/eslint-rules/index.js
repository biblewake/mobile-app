// Local ESLint plugin for Bible Wake. Registered in eslint.config.js as `bible-wake`.
"use strict";

module.exports = {
  meta: { name: "eslint-plugin-bible-wake" },
  rules: {
    "no-hardcoded-text": require("./no-hardcoded-text"),
  },
};

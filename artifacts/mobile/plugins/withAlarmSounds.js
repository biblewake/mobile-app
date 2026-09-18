const { withXcodeProject, withDangerousMod } = require("expo/config-plugins");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

function generateUuid() {
  return crypto.randomBytes(12).toString("hex").toUpperCase();
}

function collectMp3Files(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    if (fs.statSync(fullPath).isDirectory()) {
      results.push(...collectMp3Files(fullPath));
    } else if (entry.toLowerCase().endsWith(".mp3")) {
      results.push({ fullPath, name: entry });
    }
  }
  return results;
}

module.exports = function withAlarmSounds(config) {
  config = withAndroidRawSounds(config);
  config = withDangerousMod(config, [
    "ios",
    async (cfg) => {
      const srcDir = path.join(cfg.modRequest.projectRoot, "assets", "sounds");
      const destDir = cfg.modRequest.platformProjectRoot;

      const files = collectMp3Files(srcDir);
      for (const { fullPath, name } of files) {
        fs.copyFileSync(fullPath, path.join(destDir, name));
      }
      return cfg;
    },
  ]);

  config = withXcodeProject(config, (cfg) => {
    const xcodeProject = cfg.modResults;
    const srcDir = path.join(cfg.modRequest.projectRoot, "assets", "sounds");
    const files = collectMp3Files(srcDir);

    console.log(`\n[withAlarmSounds] Injecting ${files.length} MP3s into Xcode project...`);

    const objects = xcodeProject.hash.project.objects;
    objects["PBXFileReference"] = objects["PBXFileReference"] || {};
    objects["PBXBuildFile"] = objects["PBXBuildFile"] || {};
    objects["PBXResourcesBuildPhase"] = objects["PBXResourcesBuildPhase"] || {};
    objects["PBXGroup"] = objects["PBXGroup"] || {};

    for (const { name } of files) {
      const fileRef = generateUuid();
      const buildFileUuid = generateUuid();

      objects["PBXFileReference"][fileRef] = {
        isa: "PBXFileReference",
        name: `"${name}"`,
        path: `"${name}"`,
        sourceTree: '"<group>"',
        lastKnownFileType: "audio.mp3"
      };
      objects["PBXFileReference"][`${fileRef}_comment`] = name;

      objects["PBXBuildFile"][buildFileUuid] = {
        isa: "PBXBuildFile",
        fileRef: fileRef
      };
      objects["PBXBuildFile"][`${buildFileUuid}_comment`] = `${name} in Resources`;

      const phaseSection = objects["PBXResourcesBuildPhase"];
      for (const key in phaseSection) {
        if (!key.endsWith("_comment") && phaseSection[key].isa === "PBXResourcesBuildPhase") {
          phaseSection[key].files = phaseSection[key].files || [];
          phaseSection[key].files.push({
            value: buildFileUuid,
            comment: `${name} in Resources`
          });
          break;
        }
      }

      const mainGroupKey = xcodeProject.getFirstProject().firstProject.mainGroup;
      const mainGroup = objects["PBXGroup"][mainGroupKey];

      if (mainGroup) {
        mainGroup.children = mainGroup.children || [];
        mainGroup.children.push({
          value: fileRef,
          comment: name
        });
      }
    }

    console.log(`[withAlarmSounds] Successfully injected ${files.length} sound files.`);
    return cfg;
  });

  return config;
};

function withAndroidRawSounds(config) {
  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const srcDir = path.join(cfg.modRequest.projectRoot, "assets", "sounds");
      const destDir = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "raw"
      );
      fs.mkdirSync(destDir, { recursive: true });
      for (const { fullPath, name } of collectMp3Files(srcDir)) {
        // Android resource names cannot contain hyphens or nested directories.
        const safeName = name.toLowerCase().replace(/[^a-z0-9_.]/g, "_");
        fs.copyFileSync(fullPath, path.join(destDir, safeName));
      }
      return cfg;
    },
  ]);
}

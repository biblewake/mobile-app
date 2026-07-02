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
  // Step 1: Safely copy the files into the root of the ios/ directory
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

  // Step 2: Direct, raw injection into the Xcode AST (Bypassing ALL node-xcode helper functions)
  config = withXcodeProject(config, (cfg) => {
    const xcodeProject = cfg.modResults;
    const srcDir = path.join(cfg.modRequest.projectRoot, "assets", "sounds");
    const files = collectMp3Files(srcDir);

    console.log(`\n🔊 [withAlarmSounds] MANUALLY INJECTING ${files.length} MP3s...`);

    // Safely grab the raw Xcode JSON tree
    const objects = xcodeProject.hash.project.objects;
    objects["PBXFileReference"] = objects["PBXFileReference"] || {};
    objects["PBXBuildFile"] = objects["PBXBuildFile"] || {};
    objects["PBXResourcesBuildPhase"] = objects["PBXResourcesBuildPhase"] || {};
    objects["PBXGroup"] = objects["PBXGroup"] || {};

    for (const { name } of files) {
      const fileRef = generateUuid();
      const buildFileUuid = generateUuid();

      // 1. Manually write the PBXFileReference
      objects["PBXFileReference"][fileRef] = {
        isa: "PBXFileReference",
        name: `"${name}"`,
        path: `"${name}"`,
        sourceTree: '"<group>"',
        lastKnownFileType: "audio.mp3"
      };
      objects["PBXFileReference"][`${fileRef}_comment`] = name;

      // 2. Manually write the PBXBuildFile
      objects["PBXBuildFile"][buildFileUuid] = {
        isa: "PBXBuildFile",
        fileRef: fileRef
      };
      objects["PBXBuildFile"][`${buildFileUuid}_comment`] = `${name} in Resources`;

      // 3. Force push into the 'Copy Bundle Resources' build phase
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

      // 4. Force push into the Main Group using raw object access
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

    console.log(`✅ [withAlarmSounds] Successfully injected ${files.length} files without node-xcode bugs!`);
    return cfg;
  });

  return config;
};
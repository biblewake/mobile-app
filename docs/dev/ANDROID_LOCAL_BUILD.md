# Android dev build on this PC

How to build the Bible Wake Android dev build on the development PC and put it on the phone.
Since D-025, Android dev builds are made here, not on EAS (EAS is for iPhone builds only).
iPhone builds: [DEV_BUILDS.md](DEV_BUILDS.md).

A dev build is the app's native shell (alarm engine, AlarmKit, microphone and so on) plus
`expo-dev-client`. The JavaScript still comes from Metro on the PC (`pnpm start`), as before.
You need a new build only when native code changes (a config plugin, a native module, a patch).

## What the PC needs (already set up)

- **Android Studio**, which brings the Java runtime (`jbr`) and the Android SDK.
- **Node 24** and the repository's packages installed.

## 1. Open PowerShell in the app folder

Run each block in PowerShell. Start in the repository:

```powershell
cd C:\dev\biblewake\artifacts\mobile
```

Tell this PowerShell window where Java and the Android SDK are (needed once per window):

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"; $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
```

Make sure the packages are current (after pulling new code):

```powershell
npx --yes pnpm@10 install
```

## 2. Generate the Android project (prebuild)

The `android` folder is generated from `app.json` and the config plugins, and is not kept in
git. Regenerate it whenever native code has changed:

```powershell
npx expo prebuild --platform android --clean --no-install
```

If it asks whether to continue with uncommitted changes, answer **yes**.

Prebuild adds three lines to `package.json`. Undo that, so git stays clean:

```powershell
git checkout package.json
```

## 3. Build the APK

```powershell
cd android
```

```powershell
.\gradlew.bat assembleDebug
```

- **Time:** the first build takes about 15–25 minutes, because it downloads Gradle and the
  Android libraries. Later builds take a few minutes.
- **Success:** it ends with `BUILD SUCCESSFUL`.
- **The APK:** `C:\dev\biblewake\artifacts\mobile\android\app\build\outputs\apk\debug\app-debug.apk`.

Go back to the app folder afterwards:

```powershell
cd ..
```

**One-step alternative.** With the phone connected over USB (step 4a), this builds, installs and
starts Metro in one go:

```powershell
npx expo run:android --variant debug
```

## 4. Put it on the phone

**First time on this PC's builds: uninstall Bible Wake from the phone first.** Android only
installs an update signed with the same key as the app on the phone. These builds are signed
with this PC's debug key. The Play Store app and the earlier EAS dev builds were signed with
other keys, so Android refuses to install over them. Uninstalling deletes the app's alarms and
local data on the phone; data in Supabase is not affected. Builds from this PC after that
install over each other and keep the data.

Choose one of the two ways.

### 4a. Over USB (recommended)

1. On the phone, turn on **Developer options**: Settings → About phone → tap **Build number**
   seven times.
2. In Settings → System → Developer options, turn on **USB debugging**.
3. Connect the phone with a USB cable. On the phone, allow USB debugging for this PC.
4. Check that the PC sees the phone. It should list one device ending in `device`:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices
   ```

5. Install:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r android\app\build\outputs\apk\debug\app-debug.apk
   ```

   It ends with `Success`. If it says `INSTALL_FAILED_UPDATE_INCOMPATIBLE`, the phone still
   has a build with another signature: uninstall Bible Wake on the phone and run it again.

### 4b. By copying the APK

1. Copy `app-debug.apk` (path in step 3) to the phone: over the USB cable as a file, or
   through Google Drive.
2. On the phone, open the file. Allow your file app or browser to install unknown apps when
   Android asks, then install.

## 5. Run it

1. Start Metro on the PC, from the app folder:

   ```powershell
   npx --yes pnpm@10 start
   ```

   Check that the banner says `Supabase: NEW`.
2. Open Bible Wake on the phone. The dev client shows the PC's Metro server when both are on the
   same Wi-Fi; tap it. Over USB, this also works without Wi-Fi:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:8081 tcp:8081
   ```

3. Allow notifications, alarms & reminders, and the microphone when asked.

The alarm engine itself is native: once an alarm is set, it rings, snoozes and stops without
Metro or the PC.

## Alarm logs (optional)

With the phone on USB, this shows the alarm engine's warnings while you test
([ALARM_DEVICE_CHECKLIST.md](ALARM_DEVICE_CHECKLIST.md)):

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" logcat -s BibleWakeAlarm
```

## If something goes wrong

| Problem | What to do |
|---|---|
| `JAVA_HOME is not set` or `SDK location not found` | Run the `$env:JAVA_HOME = …` line in step 1 again, in the same window. |
| The build fails after pulling new code | Run step 1's install, then prebuild again with `--clean` (step 2). |
| `ninja: error: manifest 'build.ninja' still dirty` or CMake says a path `cannot be safely placed` | The folder path is too long for the native (C++) libraries: CMake allows 250 characters. Build from `C:\dev\biblewake`, not from a deeper copy such as a `.claude\worktrees\…` folder. Then delete `android` and run step 2 again. |
| `adb devices` lists nothing, or `unauthorized` | Unplug and replug; accept the USB debugging prompt on the phone; try another cable. |
| The app opens but shows a red error | Metro isn't running or isn't reachable: step 5. |

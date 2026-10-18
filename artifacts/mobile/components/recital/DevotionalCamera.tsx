import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  CameraView,
  useCameraPermissions,
  type CameraType,
} from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import { verifyDevotionalPhoto } from "@/services/devotionalService";
import type { PhotoVerification } from "@/lib/devotionalVerification";

const removeTemporaryPhoto = async (uri: string | null) => {
  if (uri?.startsWith("file://") && Platform.OS !== "web") {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
};

export default function DevotionalCamera({ onVerified }: { onVerified: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>("back");
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verification, setVerification] = useState<PhotoVerification | { status: "checking"; message: string } | null>(null);
  const photoRef = useRef<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestRef.current?.abort();
      void removeTemporaryPhoto(photoRef.current);
    };
  }, []);

  const verify = async (uri: string) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setVerification({ status: "checking", message: "Checking your Bible photo…" });
    const timeout = setTimeout(() => controller.abort(), 45_000);
    try {
      const result = await verifyDevotionalPhoto(uri, controller.signal);
      if (mounted.current && requestRef.current === controller) setVerification(result);
    } catch {
      if (mounted.current && requestRef.current === controller) {
        setVerification({ status: "unavailable", message: "Couldn't verify the photo. Check your connection and tap Retry verification." });
      }
    } finally {
      clearTimeout(timeout);
    }
  };

  const handleCapture = async () => {
    if (!cameraRef.current || !cameraReady || isCapturing) return;
    setIsCapturing(true);
    setCameraError(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        skipProcessing: false,
      });
      if (!photo?.uri) {
        throw new Error("The camera did not return a photo.");
      }
      const actions = Math.max(photo.width, photo.height) > 1280
        ? [{ resize: photo.width >= photo.height ? { width: 1280 } : { height: 1280 } }]
        : [];
      let compressed;
      try {
        compressed = await manipulateAsync(photo.uri, actions, { compress: 0.65, format: SaveFormat.JPEG });
      } finally {
        await removeTemporaryPhoto(photo.uri);
      }
      if (!mounted.current) {
        await removeTemporaryPhoto(compressed.uri);
        return;
      }
      photoRef.current = compressed.uri;
      setCapturedPhotoUri(compressed.uri);
      await verify(compressed.uri);
    } catch {
      if (mounted.current) setCameraError("Couldn't prepare the photo. Please try again.");
    } finally {
      if (mounted.current) setIsCapturing(false);
    }
  };

  const handleFlipCamera = () => {
    setCameraReady(false);
    setCameraError(null);
    setFlashEnabled(false);
    setFacing((current) => (current === "back" ? "front" : "back"));
  };

  const handleRetake = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    void removeTemporaryPhoto(photoRef.current);
    photoRef.current = null;
    setVerification(null);
    setIsCapturing(false);
    setCapturedPhotoUri(null);
    setCameraReady(false);
    setCameraError(null);
  };

  const cameraPermissionRequired = permission && !permission.granted;
  const permissionAction = async () => {
    try {
      if (permission?.canAskAgain || Platform.OS === "web") {
        await requestPermission();
        return;
      }
      if (permission && !permission.granted) {
        await Linking.openSettings();
      }
    } catch {
      setCameraError("Couldn't open camera settings. Please try again.");
    }
  };

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 16) + 12,
        },
      ]}
    >
      <StatusBar style="dark" />

      <Text style={[styles.title, { color: colors.foreground }]}>
        Take photo of your bible
      </Text>

      <View
        style={[
          styles.cameraFrame,
          { borderColor: colors.border, backgroundColor: colors.secondary },
        ]}
      >
        {capturedPhotoUri ? (
          <Image
            source={{ uri: capturedPhotoUri }}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Captured Bible photo"
          />
        ) : cameraPermissionRequired ? (
          <View style={styles.permissionContent}>
            <Ionicons
              name="camera-outline"
              size={42}
              color={colors.mutedForeground}
            />
            <Text
              style={[
                styles.permissionTitle,
                { color: colors.foreground },
              ]}
            >
              Camera access needed
            </Text>
            <Text
              style={[
                styles.permissionDescription,
                { color: colors.mutedForeground },
              ]}
            >
              Allow camera access to take a photo of your Bible.
            </Text>
            <Pressable
              onPress={() => void permissionAction()}
              accessibilityRole="button"
              accessibilityLabel={
                permission.canAskAgain || Platform.OS === "web"
                  ? "Allow camera access"
                  : "Open settings"
              }
              testID="devotional-camera-permission"
              style={[
                styles.permissionButton,
                { backgroundColor: colors.primary },
              ]}
            >
              <Text
                style={[
                  styles.permissionButtonText,
                  { color: colors.primaryForeground },
                ]}
              >
                {permission.canAskAgain || Platform.OS === "web"
                  ? "Allow camera"
                  : "Open Settings"}
              </Text>
            </Pressable>
            {cameraError ? (
              <Text
                style={[
                  styles.cameraErrorText,
                  { color: colors.destructive },
                ]}
              >
                {cameraError}
              </Text>
            ) : null}
          </View>
        ) : !permission ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
              flash={flashEnabled && facing === "back" ? "on" : "off"}
              mode="picture"
              onCameraReady={() => {
                setCameraReady(true);
                setCameraError(null);
              }}
              onMountError={(event) => {
                setCameraReady(false);
                setCameraError(event.message);
              }}
            />
            {cameraError ? (
              <View style={styles.cameraError}>
                <Text
                  style={[
                    styles.cameraErrorText,
                    { color: colors.destructive },
                  ]}
                >
                  {cameraError}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </View>

      {capturedPhotoUri ? (
        <View style={styles.capturedMessage}>
          <Text style={[styles.capturedTitle, { color: colors.foreground }]}>
            {verification?.status === "accepted" ? "Bible photo accepted" :
              verification?.status === "rejected" ? "Please retake your photo" :
              verification?.status === "checking" ? "Checking photo" : "Verification unavailable"}
          </Text>
          <Text
            style={[
              styles.capturedDescription,
              { color: colors.mutedForeground },
            ]}
          >
            {verification?.message}
          </Text>
          {verification?.status === "checking" && <ActivityIndicator color={colors.accent} />}
          {verification?.status === "accepted" && (
            <Pressable onPress={onVerified} accessibilityRole="button" testID="devotional-continue"
              style={[styles.retakeButton, { backgroundColor: colors.primary }]}>
              <Ionicons name="checkmark-circle" size={22} color={colors.primaryForeground} />
              <Text style={[styles.retakeText, { color: colors.primaryForeground }]}>Continue</Text>
            </Pressable>
          )}
          {verification?.status === "unavailable" && (
            <Pressable onPress={() => void verify(capturedPhotoUri)} accessibilityRole="button"
              testID="devotional-retry"
              style={[styles.retakeButton, { backgroundColor: colors.primary }]}>
              <Text style={[styles.retakeText, { color: colors.primaryForeground }]}>Retry verification</Text>
            </Pressable>
          )}
          <Pressable
            onPress={handleRetake}
            accessibilityRole="button"
            testID="devotional-retake"
            style={[
              styles.retakeButton,
              { borderColor: colors.border, backgroundColor: colors.card },
            ]}
          >
            <Ionicons name="refresh-outline" size={18} color={colors.foreground} />
            <Text style={[styles.retakeText, { color: colors.foreground }]}>
              Retake photo
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.controls}>
            <Pressable
              onPress={() => setFlashEnabled((enabled) => !enabled)}
              disabled={!permission?.granted || facing !== "back"}
              accessibilityRole="button"
              accessibilityLabel={flashEnabled ? "Turn flash off" : "Turn flash on"}
              accessibilityState={{
                disabled: !permission?.granted || facing !== "back",
                selected: flashEnabled,
              }}
              testID="devotional-flash"
              style={[
                styles.controlButton,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: facing === "back" ? 1 : 0.45,
                },
              ]}
            >
              <Ionicons
                name={flashEnabled ? "flash" : "flash-off"}
                size={22}
                color={colors.foreground}
              />
            </Pressable>

            <Pressable
              onPress={() => void handleCapture()}
              disabled={!permission?.granted || !cameraReady || isCapturing}
              accessibilityRole="button"
              accessibilityLabel="Take Bible photo"
              accessibilityState={{
                disabled: !permission?.granted || !cameraReady || isCapturing,
              }}
              testID="devotional-capture"
              style={[
                styles.captureButtonOuter,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: permission?.granted && cameraReady ? 1 : 0.55,
                },
              ]}
            >
              <View
                style={[
                  styles.captureButtonInner,
                  { backgroundColor: colors.accent },
                ]}
              >
                {isCapturing ? (
                  <ActivityIndicator color={colors.accentForeground} />
                ) : (
                  <Ionicons
                    name="camera"
                    size={28}
                    color={colors.accentForeground}
                  />
                )}
              </View>
            </Pressable>

            <Pressable
              onPress={handleFlipCamera}
              disabled={!permission?.granted}
              accessibilityRole="button"
              accessibilityLabel="Switch camera"
              accessibilityState={{ disabled: !permission?.granted }}
              testID="devotional-camera-flip"
              style={[
                styles.controlButton,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Ionicons
                name="camera-reverse-outline"
                size={22}
                color={colors.foreground}
              />
            </Pressable>
          </View>

          <Text style={[styles.helperText, { color: colors.mutedForeground }]}>
            Photograph an open Bible or visible scripture.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: 22,
    gap: 18,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
    paddingHorizontal: 12,
  },
  cameraFrame: {
    flex: 1,
    minHeight: 240,
    borderWidth: 2,
    borderRadius: 24,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  permissionContent: {
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  permissionTitle: {
    fontSize: 18,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
  },
  permissionDescription: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
    textAlign: "center",
  },
  permissionButton: {
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 12,
    marginTop: 4,
  },
  permissionButtonText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  cameraError: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  cameraErrorText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  controlButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  captureButtonOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  captureButtonInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
  },
  helperText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    lineHeight: 20,
  },
  capturedMessage: {
    alignItems: "center",
    gap: 10,
    paddingBottom: 8,
  },
  capturedTitle: {
    fontSize: 19,
    fontFamily: "Inter_700Bold",
  },
  capturedDescription: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
  retakeButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 11,
    marginTop: 4,
  },
  retakeText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
});

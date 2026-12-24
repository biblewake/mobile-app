import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { StatusBar } from "expo-status-bar";
import {
  CameraView,
  useCameraPermissions,
  type CameraType,
} from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { lightColors as c } from "@/lib/contracts/tokens";
import { useTranslation } from "react-i18next";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import { verifyDevotionalPhoto } from "@/services/devotionalService";
import type { CheckUnavailableReason } from "@/lib/wakeUpCheckFallback";
import type { PhotoVerification } from "@/lib/devotionalVerification";
import { bounded } from "@/lib/devotionalTransport";

const removeTemporaryPhoto = async (uri: string | null) => {
  if (uri?.startsWith("file://") && Platform.OS !== "web") {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
};

interface DevotionalCameraProps {
  onVerified: () => void;
  /** The photo was checked and isn't a Bible: a failed try toward the in-app Stop (D-027). */
  onRejected?: () => void;
  /**
   * The photo check can't run here (D-027): the camera is denied for good, doesn't start or
   * can't capture, or verification is unavailable (offline, signed out, server). The wake-up
   * check flow switches to the math check.
   */
  onUnavailable?: (reason: CheckUnavailableReason) => void;
}

export default function DevotionalCamera({ onVerified, onRejected, onUnavailable }: DevotionalCameraProps) {
  const outcome = useRef({ onRejected, onUnavailable });
  outcome.current = { onRejected, onUnavailable };
  const {t}=useTranslation();
  const colors = {
    background:c["bg.canvas"],foreground:c["text.primary"],mutedForeground:c["text.secondary"],card:c["bg.surface"],
    primary:c["fill.brand"],primaryForeground:c["bg.surface"],accent:c["fill.brand"],accentForeground:c["bg.surface"],
    destructive:c["text.retry"],border:c["border.subtle"],secondary:c["bg.info"],
  };
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>("back");
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraInstance, setCameraInstance] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verification, setVerification] = useState<PhotoVerification | { status: "checking"; message: string } | null>(null);
  const photoRef = useRef<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const cameraLifecycle = useRef({ id: 0, ready: false, failed: false, capturing: false });
  const captureRequest = useRef<AbortController | null>(null);
  const continuing = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestRef.current?.abort();
      captureRequest.current?.abort();
      void removeTemporaryPhoto(photoRef.current);
    };
  }, []);

  useEffect(() => {
    if (!permission?.granted || capturedPhotoUri || cameraReady) return;
    const id = cameraInstance;
    const timer = setTimeout(() => {
      if (!mounted.current || cameraLifecycle.current.id !== id || cameraLifecycle.current.ready) return;
      cameraLifecycle.current.failed = true;
      setCameraError(t("wakeFlow.cameraError"));
      outcome.current.onUnavailable?.("camera-failed");
    }, 12_000);
    return () => clearTimeout(timer);
  }, [permission?.granted, capturedPhotoUri, cameraInstance, cameraReady]);

  const restartCamera = (flip = false) => {
    if (cameraLifecycle.current.capturing) return;
    const id = cameraLifecycle.current.id + 1;
    cameraLifecycle.current = { id, ready: false, failed: false, capturing: false };
    cameraRef.current = null;
    setCameraReady(false);
    setCameraError(null);
    setFlashEnabled(false);
    if (flip) setFacing(current => current === "back" ? "front" : "back");
    setCameraInstance(id);
  };

  const verify = async (uri: string) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setVerification({ status: "checking", message: t("wakeFlow.photoLoading") });
    try {
      const result = await verifyDevotionalPhoto(uri, controller.signal);
      if (mounted.current && requestRef.current === controller) {
        setVerification(result);
        if (result.status === "rejected") outcome.current.onRejected?.();
        if (result.status === "unavailable") outcome.current.onUnavailable?.("verification-unavailable");
      }
    } catch {
      if (mounted.current && requestRef.current === controller) {
        setVerification({ status: "unavailable", message: t("wakeFlow.photoError") });
        outcome.current.onUnavailable?.("verification-unavailable");
      }
    }
  };

  const handleCapture = async () => {
    const lifecycle = cameraLifecycle.current;
    if (!cameraRef.current || !lifecycle.ready || lifecycle.failed || lifecycle.capturing || photoRef.current) return;
    lifecycle.capturing = true;
    const controller = new AbortController();
    captureRequest.current = controller;
    setIsCapturing(true);
    setCameraError(null);
    let originalUri: string | null = null;
    let preparedUri: string | null = null;
    try {
      const capture = cameraRef.current.takePictureAsync({
        quality: 0.6,
        skipProcessing: false,
      });
      void capture.then(photo => {
        if (controller.signal.aborted) void removeTemporaryPhoto(photo?.uri ?? null);
      }, () => {});
      const photo = await bounded(() => capture, controller.signal, 12_000);
      if (!photo?.uri) {
        throw new Error("The camera did not return a photo.");
      }
      originalUri = photo.uri;
      const actions = Math.max(photo.width, photo.height) > 1280
        ? [{ resize: photo.width >= photo.height ? { width: 1280 } : { height: 1280 } }]
        : [];
      const preparation = manipulateAsync(photo.uri, actions, { compress: 0.65, format: SaveFormat.JPEG });
      void preparation.then(result => {
        if (controller.signal.aborted) void removeTemporaryPhoto(result.uri);
      }, () => {});
      const compressed = await bounded(() => preparation, controller.signal, 10_000);
      preparedUri = compressed.uri;
      if (!mounted.current) {
        return;
      }
      photoRef.current = compressed.uri;
      setCapturedPhotoUri(compressed.uri);
      void verify(compressed.uri);
    } catch {
      if (mounted.current) {
        lifecycle.ready = false;
        lifecycle.failed = true;
        setCameraReady(false);
        setCameraError(t("wakeFlow.cameraError"));
        outcome.current.onUnavailable?.("camera-failed");
      }
    } finally {
      controller.abort();
      if (originalUri !== photoRef.current) void removeTemporaryPhoto(originalUri);
      if (preparedUri !== photoRef.current) void removeTemporaryPhoto(preparedUri);
      lifecycle.capturing = false;
      captureRequest.current = null;
      if (mounted.current) setIsCapturing(false);
    }
  };

  const handleFlipCamera = () => {
    if (!cameraLifecycle.current.ready || photoRef.current) return;
    restartCamera(true);
  };

  const handleRetake = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    void removeTemporaryPhoto(photoRef.current);
    photoRef.current = null;
    continuing.current = false;
    setVerification(null);
    setIsCapturing(false);
    setCapturedPhotoUri(null);
    restartCamera();
  };

  const cameraPermissionRequired = permission && !permission.granted;
  // Denied for good (the system won't ask again): the photo check can't run here (D-027).
  const cameraDeniedForGood = !!permission && !permission.granted && !permission.canAskAgain && Platform.OS !== "web";
  useEffect(() => {
    if (cameraDeniedForGood) outcome.current.onUnavailable?.("camera-denied");
  }, [cameraDeniedForGood]);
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
      setCameraError(t("wakeFlow.settingsError"));
    }
  };

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: colors.background,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 16) + 12,
        },
      ]}
    >
      <StatusBar style="dark" />

      <Text style={[styles.title, { color: colors.foreground }]}>
        {t("wakeFlow.photo")}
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
            accessibilityLabel={t("wakeFlow.photoLabel")}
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
              {t("wakeFlow.camera")}
            </Text>
            <Text
              style={[
                styles.permissionDescription,
                { color: colors.mutedForeground },
              ]}
            >
              {t("wakeFlow.allowBody")}
            </Text>
            <Pressable
              onPress={() => void permissionAction()}
              accessibilityRole="button"
              accessibilityLabel={
                permission.canAskAgain || Platform.OS === "web"
                  ? t("wakeFlow.allow")
                  : t("wakeFlow.settings")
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
                  ? t("wakeFlow.allow")
                  : t("wakeFlow.settings")}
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
              key={cameraInstance}
              ref={(camera) => {
                if (cameraLifecycle.current.id === cameraInstance) cameraRef.current = camera;
              }}
              style={StyleSheet.absoluteFill}
              facing={facing}
              flash={flashEnabled && facing === "back" ? "on" : "off"}
              mode="picture"
              onCameraReady={() => {
                if (!mounted.current || cameraLifecycle.current.id !== cameraInstance || cameraLifecycle.current.failed) return;
                cameraLifecycle.current.ready = true;
                setCameraReady(true);
                setCameraError(null);
              }}
              onMountError={() => {
                if (!mounted.current || cameraLifecycle.current.id !== cameraInstance) return;
                cameraLifecycle.current.ready = false;
                cameraLifecycle.current.failed = true;
                setCameraReady(false);
                setCameraError(t("wakeFlow.cameraError"));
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
                <Pressable onPress={() => restartCamera()} disabled={isCapturing}
                  accessibilityRole="button" testID="devotional-camera-restart"
                  style={[styles.retakeButton, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.retakeText, { color: colors.primaryForeground }]}>{t("wakeFlow.restart")}</Text>
                </Pressable>
              </View>
            ) : null}
          </>
        )}
      </View>

      {capturedPhotoUri ? (
        <View style={styles.capturedMessage}>
          <Text style={[styles.capturedTitle, { color: colors.foreground }]}>
            {verification?.status === "accepted" ? t("wakeFlow.accepted") :
              verification?.status === "rejected" ? t("wakeFlow.retake") :
              verification?.status === "checking" ? t("wakeFlow.photoLoading") : t("wakeFlow.photoError")}
          </Text>
          <Text
            style={[
              styles.capturedDescription,
              { color: colors.mutedForeground },
            ]}
          >
            {verification?.message}
          </Text>
          {verification?.status === "unavailable" && verification.diagnostic && (
            <Text selectable style={[styles.helperText, { color: colors.mutedForeground }]}>
              {[
                `Stage: ${verification.diagnostic.stage}`,
                verification.diagnostic.reason,
                verification.diagnostic.httpStatus && `HTTP ${verification.diagnostic.httpStatus}`,
                verification.diagnostic.gatewayCode,
                verification.diagnostic.requestId && `Request: ${verification.diagnostic.requestId}`,
              ].filter(Boolean).join(" · ")}
            </Text>
          )}
          {verification?.status === "checking" && <ActivityIndicator color={colors.accent} />}
          {verification?.status === "accepted" && (
            <Pressable onPress={() => {
              if (continuing.current || verification.status !== "accepted" || photoRef.current !== capturedPhotoUri) return;
              continuing.current = true;
              requestRef.current?.abort();
              requestRef.current = null;
              // Keep the photo until the parent actually advances/unmounts:
              // saving check progress can fail and offer a retry.
              onVerified();
            }} accessibilityRole="button" testID="devotional-continue"
              style={[styles.retakeButton, { backgroundColor: colors.primary }]}>
              <Ionicons name="checkmark-circle" size={22} color={colors.primaryForeground} />
              <Text style={[styles.retakeText, { color: colors.primaryForeground }]}>{t("actions.continue")}</Text>
            </Pressable>
          )}
          {verification?.status === "unavailable" && (
            <Pressable onPress={() => void verify(capturedPhotoUri)} accessibilityRole="button"
              testID="devotional-retry"
              style={[styles.retakeButton, { backgroundColor: colors.primary }]}>
              <Text style={[styles.retakeText, { color: colors.primaryForeground }]}>{t("wakeFlow.retryPhoto")}</Text>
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
              {t("wakeFlow.retake")}
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.controls}>
            <Pressable
              onPress={() => setFlashEnabled((enabled) => !enabled)}
              disabled={!permission?.granted || facing !== "back" || !cameraReady || isCapturing}
              accessibilityRole="button"
              accessibilityLabel={flashEnabled ? t("wakeFlow.flashOff") : t("wakeFlow.flashOn")}
              accessibilityState={{
                disabled: !permission?.granted || facing !== "back" || !cameraReady || isCapturing,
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
              accessibilityLabel={t("wakeFlow.capture")}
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
              disabled={!permission?.granted || !cameraReady || isCapturing}
              accessibilityRole="button"
              accessibilityLabel={t("wakeFlow.flip")}
              accessibilityState={{ disabled: !permission?.granted || !cameraReady || isCapturing }}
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
            {t("wakeFlow.photoPrivacy")}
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
    gap: 10,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: "Baloo2_800ExtraBold",
    textAlign: "center",
    paddingHorizontal: 12,
  },
  cameraFrame: {
    flex: 1,
    minHeight: 156,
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

/**
 * Development-only Rive runtime spike (BW-G2-04): /dev/rive plays the
 * companion's dove.riv and drives its view model. Release builds redirect to
 * Home, so it never ships as a screen. Labels are sample text for the spike,
 * not product copy, so they are not i18n keys.
 *
 * The screen body is loaded lazily: @rive-app/react-native creates native
 * objects when it is imported, and expo-router loads every route at start,
 * so a top-level import would crash any build without the Rive native module.
 */
import { Redirect } from "expo-router";
import React, { Component, lazy, Suspense, type ReactNode } from "react";

import { Screen, Text } from "@/components/ui";
import { riveLazyLoader, riveNativeDiagnostics } from "@/features/companion/riveNative";

function RiveUnavailable() {
  return (
    <Screen title="Rive spike">
      <Text variant="callout" color="text.secondary">
        The Rive native module isn&apos;t in this build (Expo Go or a dev build without Nitro), so the spike can&apos;t run.
      </Text>
      {Object.entries(riveNativeDiagnostics()).map(([k, v]) => (
        <Text key={k} variant="footnote" color="text.secondary">
          {`${k}: ${v}`}
        </Text>
      ))}
    </Screen>
  );
}

// Probed before the import: importing @rive-app/react-native without its native module is FATAL.
const RiveSpike = lazy(riveLazyLoader(() => import("@/components/dev/RiveSpike"), RiveUnavailable));

class NativeModuleBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Screen title="Rive spike">
        <Text variant="callout" color="text.secondary">
          The Rive native module isn&apos;t in this build (Expo Go or an older dev build): {this.state.error.message}
        </Text>
      </Screen>
    );
  }
}

export default function RiveSpikeScreen() {
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <NativeModuleBoundary>
      <Suspense
        fallback={
          <Screen title="Rive spike">
            <Text variant="callout">Loading…</Text>
          </Screen>
        }
      >
        <RiveSpike />
      </Suspense>
    </NativeModuleBoundary>
  );
}

import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

import { EmptyState, Pill, Screen } from "@/components/ui";
import type { ScreenId } from "@/lib/contracts/navigation";

import { hrefForScreen } from "./deepLinks";

export interface PlaceholderScreenProps {
  /** Large title, already translated. */
  title?: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  heading: string;
  body: string;
  /** The one next step: a screen from the route table and its button label. */
  next?: { screen: ScreenId; label: string; params?: Record<string, string> };
  inTabs?: boolean;
  testID?: string;
}

/**
 * A screen in the route table that isn't built yet (BW-G2-03): a "Coming
 * soon" badge, one line on what will be here, and one next step.
 */
export function PlaceholderScreen({ title, icon, heading, body, next, inTabs = true, testID }: PlaceholderScreenProps) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Screen
      testID={testID}
      title={title}
      inTabs={inTabs}
      headerRight={<Pill icon="construct-outline" tone="milestone" label={t("placeholder.badge")} />}
    >
      <EmptyState
        icon={icon}
        title={heading}
        body={body}
        actionLabel={next?.label}
        onAction={next ? () => router.push(hrefForScreen(next.screen, next.params ?? {}) as Href) : undefined}
      />
    </Screen>
  );
}

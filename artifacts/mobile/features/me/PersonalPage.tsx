import React from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button, IconButton, LoadingState, Screen, Text } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export function PersonalPage({ title, children, back }: { title: string; children: (id: string) => React.ReactNode; back?: () => void }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  return <Screen inTabs>
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <IconButton accessibilityLabel={t("onboarding.back")} icon="chevron-back"
        onPress={back ?? (() => router.canGoBack() ? router.back() : router.replace("/me"))} />
      <Text variant="title.3" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
    </View>
    {isLoading ? <LoadingState /> : user ? <React.Fragment key={user.id}>{children(user.id)}</React.Fragment> :
      <><Text>{t("meV2.signedOut")}</Text><Button label={t("meV2.account")} onPress={() => router.push("/me/settings")} /></>}
  </Screen>;
}


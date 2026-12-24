import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { Card, Text, useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";

export function Header({ title, back }: { title: string; back: () => void }) {
  const c = useTheme().colors;
  const { t } = useTranslation();
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
    <Pressable haptic="none" accessibilityRole="button" accessibilityLabel={t("onboarding.back")} onPress={back}
      style={{ width: 44, height: 44, backgroundColor: c["bg.surface"], borderRadius: 14, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name="chevron-back" size={22} color={c["text.primary"]} />
    </Pressable>
    <Text variant="title.2" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
  </View>;
}

export function Hero({ title, detail, dove }: {title: string; detail?: string; dove?: boolean}) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
    <View style={{ flex: 1, gap: 6 }}>
      <Text variant="title.1">{title}</Text>
      {detail && <Text color="text.secondary">{detail}</Text>}
    </View>
    {dove && <Companion size={86} pose="standing" />}
  </View>;
}

export function Group({ title, children }: React.PropsWithChildren<{title?: string}>) {
  const c = useTheme().colors;
  return <View style={{ gap: 9 }}>
    {title && <Text variant="footnote" color="text.secondary" style={{ textTransform: "uppercase", fontWeight: "700" }}>{title}</Text>}
    <Card style={{ paddingVertical: 0 }}>
      {React.Children.toArray(children).map((child, index) => (
        <View key={index} style={{ borderTopWidth: index ? 1 : 0, borderColor: c["border.subtle"] }}>{child}</View>
      ))}
    </Card>
  </View>;
}

export function Row({ title, icon, value, detail, art, onPress, destructive }: {
  title: string; detail?: string; value?: string; art?: React.ReactNode;
  icon?: React.ComponentProps<typeof Ionicons>["name"]; onPress?: () => void; destructive?: boolean;
}) {
  const c = useTheme().colors;
  return <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 62, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, opacity: pressed ? 0.62 : 1 })}>
    {art}
    {icon && <View style={{ borderRadius: 10, padding: 8, backgroundColor: c[icon === "leaf-outline" ? "bg.success" : icon === "flame-outline" ? "bg.streak" : "bg.info"] }}>
      <Ionicons name={icon} size={19} color={c["text.link"]} />
    </View>}
    <View style={{ flex: 1, gap: 3 }}>
      <Text variant="headline" color={destructive ? "text.retry" : "text.primary"}>{title}</Text>
      {detail && <Text variant="footnote" color="text.secondary">{detail}</Text>}
    </View>
    {value && <Text variant="footnote" align="right" color="text.link" style={{ maxWidth: "44%" }}>{value}</Text>}
    {onPress && <Ionicons name="chevron-forward" size={18} color={c["text.secondary"]} />}
  </Pressable>;
}

import React from "react";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BlurView } from "expo-blur";
import { Ionicons } from "@expo/vector-icons";
import { Haptics } from "@/lib/haptics";

import BottomSheet from "@/components/BottomSheet";
import { useColors } from "@/hooks/useColors";
import { requestBatteryOptimizationExemption } from "@/lib/batteryOptimization";
import { openAndroidAppSettings } from "@/lib/androidAlarmPermissions";

interface TroubleshootSheetProps {
  visible: boolean;
  onClose: () => void;
}

function Card({
  children,
  colors,
}: {
  children: React.ReactNode;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.secondary,
          borderColor: colors.border,
        },
      ]}
    >
      {children}
    </View>
  );
}

function CardTitle({
  icon,
  label,
  iconColor,
  colors,
}: {
  icon: string;
  label: string;
  iconColor: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={styles.cardTitleRow}>
      <Ionicons name={icon as any} size={18} color={iconColor} />
      <Text style={[styles.cardTitle, { color: colors.foreground }]}>
        {label}
      </Text>
    </View>
  );
}

function PermissionRow({
  icon,
  label,
  colors,
}: {
  icon: string;
  label: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={styles.permRow}>
      <View style={[styles.permIconWrap, { backgroundColor: "#FF950022" }]}>
        <Ionicons name={icon as any} size={16} color="#FF9500" />
      </View>
      <Text style={[styles.permLabel, { color: colors.foreground }]}>
        {label}
      </Text>
    </View>
  );
}

function BulletRow({
  text,
  colors,
}: {
  text: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={styles.bulletRow}>
      <Text style={[styles.bulletDot, { color: colors.mutedForeground }]}>
        •
      </Text>
      <Text style={[styles.bulletText, { color: colors.mutedForeground }]}>
        {text}
      </Text>
    </View>
  );
}

export default function TroubleshootSheet({
  visible,
  onClose,
}: TroubleshootSheetProps) {
  const colors = useColors();

  const openAppSettings = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (Platform.OS === "android") {
      void openAndroidAppSettings();
    } else {
      Linking.openURL("app-settings:");
    }
  };

  const openSupport = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Linking.openURL("mailto:support@trybiblewake.com");
  };

  const handleBatteryOptimization = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    requestBatteryOptimizationExemption();
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} height="auto" showCloseButton={false}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onClose();
          }}
          hitSlop={4}
        >
          <BlurView intensity={65} tint="light" style={styles.closeBtn}>
            <Ionicons name="close" size={20} color="rgba(0,0,0,0.55)" />
          </BlurView>
        </Pressable>
        <Text style={[styles.sheetTitle, { color: colors.foreground }]}>
          Alarm Troubleshooting
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {Platform.OS !== "android" && <Card colors={colors}>
          <CardTitle
            icon="volume-high-outline"
            label="Check Your Volume"
            iconColor="#FF9500"
            colors={colors}
          />
          <Text style={[styles.cardBody, { color: colors.mutedForeground }]}>
            Bible Wake uses a volume automation to ensure the alarm is audible. Follow these steps to verify your volume is set correctly:
          </Text>
          {[
            "Open iOS Settings",
            'Tap "Sounds & Haptics"',
            'Under "Ringer & Alerts", drag the slider to full volume',
            'Disable "Change with Buttons" so buttons don\'t lower the ringer',
            "Return to Bible Wake and set a test alarm 1 minute from now",
            "Lock your phone and wait",
            "The alarm should sound at full volume",
          ].map((step, i) => (
            <View key={i} style={styles.stepRow}>
              <View style={[styles.stepNum, { backgroundColor: colors.border }]}>
                <Text style={[styles.stepNumText, { color: colors.foreground }]}>
                  {i + 1}
                </Text>
              </View>
              <Text style={[styles.stepText, { color: colors.foreground }]}>
                {step}
              </Text>
            </View>
          ))}
        </Card>}

        <Card colors={colors}>
          <CardTitle
            icon="shield-checkmark-outline"
            label="Permissions"
            iconColor="#FF9500"
            colors={colors}
          />
          <Text style={[styles.cardBody, { color: colors.mutedForeground }]}>
            Bible Wake needs the following permissions to fire alarms reliably:
          </Text>
          {Platform.OS !== "android" && <PermissionRow
            icon="alarm-outline"
            label="Alarms & Reminders"
            colors={colors}
          />}
          <PermissionRow
            icon="notifications-outline"
            label="Notifications"
            colors={colors}
          />
          {Platform.OS === "android" && <PermissionRow
            icon="scan-outline"
            label="Full-screen alarm access"
            colors={colors}
          />}
          <PermissionRow
            icon="camera-outline"
            label="Camera (Wake-up Check)"
            colors={colors}
          />
          <PermissionRow
            icon="mic-outline"
            label="Microphone (Wake-up Check)"
            colors={colors}
          />
          <Pressable
            onPress={openAppSettings}
            style={({ pressed }) => [
              styles.settingsBtn,
              {
                backgroundColor: pressed ? colors.border : colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons
              name="settings-outline"
              size={16}
              color={colors.foreground}
            />
            <Text style={[styles.settingsBtnText, { color: colors.foreground }]}>
              Open App Settings
            </Text>
          </Pressable>
        </Card>

        <Card colors={colors}>
          <CardTitle
            icon="information-circle-outline"
            label="How the Alarm Works"
            iconColor="#007AFF"
            colors={colors}
          />
          <BulletRow
            text={Platform.OS === "android"
              ? "Bible Wake schedules exact alarm-clock notifications using Android's install-time alarm capability."
              : "Bible Wake schedules alarms using iOS local notifications with a critical-alert sound."}
            colors={colors}
          />
          <BulletRow
            text="The app must have notification permission granted to deliver alarms."
            colors={colors}
          />
          <BulletRow
            text={Platform.OS === "android"
              ? "If full-screen access is unavailable, Android shows a heads-up notification instead; check the app's notification settings."
              : "Do Not Disturb and Focus modes can silence alarms — check your Focus settings."}
            colors={colors}
          />
          <BulletRow
            text={Platform.OS === "android"
              ? "Battery optimisation and Do Not Disturb are controlled by Android and your device manufacturer."
              : "Low Power Mode does not affect alarms, but Background App Refresh should be enabled."}
            colors={colors}
          />
        </Card>

        {Platform.OS === "android" && (
          <Card colors={colors}>
            <CardTitle
              icon="battery-charging-outline"
              label="Background Activity (Android)"
              iconColor="#34C759"
              colors={colors}
            />
            <Text style={[styles.cardBody, { color: colors.mutedForeground }]}>
              Samsung, Xiaomi, OnePlus, Huawei, and other Android manufacturers aggressively kill background apps when you swipe them from the recent-apps list — including Bible Wake's scheduled alarms.
            </Text>
            <BulletRow
              text='Tap "Allow Background Activity" below to open the system dialog and exempt Bible Wake from battery optimisation.'
              colors={colors}
            />
            <BulletRow
              text={`On some devices you can also go to Settings → Battery → Battery optimisation → All apps → Bible Wake → "Don't optimise" or "Unrestricted".`}
              colors={colors}
            />
            <BulletRow
              text="This setting persists across reboots and keeps your alarms firing even when the app is closed."
              colors={colors}
            />
            <Pressable
              onPress={handleBatteryOptimization}
              style={({ pressed }) => [
                styles.settingsBtn,
                {
                  backgroundColor: pressed ? "#34C75922" : "#34C75915",
                  borderColor: "#34C75944",
                },
              ]}
            >
              <Ionicons
                name="battery-charging-outline"
                size={16}
                color="#34C759"
              />
              <Text style={[styles.settingsBtnText, { color: "#34C759" }]}>
                Allow Background Activity
              </Text>
            </Pressable>
          </Card>
        )}

        <Card colors={colors}>
          <CardTitle
            icon="help-circle-outline"
            label="Still Not Working?"
            iconColor="#FF3B30"
            colors={colors}
          />
          <Text style={[styles.cardBody, { color: colors.mutedForeground }]}>
            If you've tried everything above and your alarm still isn't firing, reach out and we'll help you get it sorted.
          </Text>
          <Pressable
            onPress={openSupport}
            style={({ pressed }) => [
              styles.supportBtn,
              { opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Ionicons name="mail-outline" size={16} color="#fff" />
            <Text style={styles.supportBtnText}>Contact Support</Text>
          </Pressable>
        </Card>

        <View style={{ height: 32 }} />
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
    gap: 12,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.1)",
  },
  sheetTitle: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 12,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 2,
  },
  cardTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  cardBody: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 2,
  },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: 1,
  },
  stepNumText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  stepText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
    flex: 1,
  },
  permRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  permIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  permLabel: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  settingsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
  },
  settingsBtnText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  bulletDot: {
    fontSize: 14,
    lineHeight: 20,
  },
  bulletText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
    flex: 1,
  },
  supportBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FF3B30",
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 4,
  },
  supportBtnText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
  },
});

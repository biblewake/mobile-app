/** Development only: the alarm access page. /dev/alarm-access?type=alarmKit|notification|fullScreen */
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import AlarmPermissionSheet, { type AlarmPermissionType } from "@/components/AlarmPermissionSheet";

export default function AlarmAccessGallery() {
  const router = useRouter();
  const { type = "alarmKit" } = useLocalSearchParams<{ type?: AlarmPermissionType }>();
  if (!__DEV__) return <Redirect href="/" />;
  return <AlarmPermissionSheet visible permissionType={type} onClose={() => router.replace("/")} />;
}

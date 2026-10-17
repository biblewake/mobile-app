import React from "react";
import { StyleProp, StyleSheet, ViewStyle } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";

interface PhoneDemoVideoProps {
  style?: StyleProp<ViewStyle>;
}

export function PhoneDemoVideo({ style }: PhoneDemoVideoProps) {
  const player = useVideoPlayer(require("../../assets/videos/bible-wake-phone.mp4"), (player) => {
    player.loop = true;
    player.muted = true;
    player.play();
  });

  return (
    <VideoView
      player={player}
      style={[styles.video, style]}
      contentFit="contain"
      nativeControls={false}
      playsInline
    />
  );
}

const styles = StyleSheet.create({
  video: {
    width: "100%",
    aspectRatio: 9 / 19,
  },
});

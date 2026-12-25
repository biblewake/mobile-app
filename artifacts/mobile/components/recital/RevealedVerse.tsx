import React, { memo, useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { NATIVE_DRIVER, useTheme } from "@/components/ui";
import { WORD_FADE_MS, wordReveal } from "@/lib/alarm/wordReveal";

/** Words not reached yet stay faint, so a faster reader never has to wait. */
const WAITING = 0.22;

/**
 * The Declare verse, its words fading in at reading speed once `reading` starts. With Reduce Motion
 * on, the whole verse shows at once. Screen readers get the verse as one text.
 */
function RevealedVerse({ text, reading, showAll = false }: { text: string; reading: boolean; showAll?: boolean }) {
  const { colors, reducedMotion } = useTheme();
  const clock = useRef(new Animated.Value(0)).current;
  const { words, totalMs } = useMemo(() => wordReveal(text), [text]);
  useEffect(() => {
    if (!reading || reducedMotion || totalMs === 0) return;
    clock.setValue(0);
    const run = Animated.timing(clock, { toValue: totalMs, duration: totalMs, easing: Easing.linear, useNativeDriver: NATIVE_DRIVER });
    run.start();
    return () => run.stop();
  }, [clock, reading, reducedMotion, totalMs]);
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={text} style={styles.verse}>
      {words.map(({ word, startMs }, index) => (
        <Animated.Text
          key={index}
          style={[
            styles.word,
            {
              color: colors["text.primary"],
              opacity: reducedMotion || showAll
                ? 1
                : clock.interpolate({ inputRange: [startMs, startMs + WORD_FADE_MS], outputRange: [WAITING, 1], extrapolate: "clamp" }),
            },
          ]}
        >
          {word}
        </Animated.Text>
      ))}
    </View>
  );
}

/** Memoized: the recorder re-renders the page several times a second. */
export default memo(RevealedVerse);

const styles = StyleSheet.create({
  verse: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 7 },
  word: { fontSize: 24, lineHeight: 36, fontFamily: "Inter_700Bold" },
});

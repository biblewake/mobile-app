import React, { useState } from "react";
import { TextInput, View, type TextInputProps } from "react-native";

import { Text } from "./Text";
import { useTheme } from "./theme";

export interface TextFieldProps extends Omit<TextInputProps, "style" | "placeholderTextColor"> {
  /** Read by screen readers, already translated. */
  label: string;
  /** Shown under the field in the retry colour, already translated. */
  error?: string | null;
  /** Shown under the field when there is no error, already translated. */
  hint?: string | null;
  testID?: string;
}

/**
 * A large rounded input on the sunken surface, like a word tile (radius.md,
 * a 2 pt outline that turns to the focus colour). Scales with the OS font
 * size; long names scroll inside it rather than overflow.
 */
export function TextField({ label, error, hint, testID, onFocus, onBlur, ...rest }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? theme.colors["text.retry"] : focused ? theme.colors["border.focus"] : theme.colors["border.subtle"];
  return (
    <View style={{ gap: theme.space[2] }}>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        placeholderTextColor={theme.colors["text.secondary"]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          theme.type("title.2"),
          {
            color: theme.colors["text.primary"],
            backgroundColor: theme.colors["bg.surface"],
            borderColor,
            borderWidth: focused || error ? 2 : 1,
            borderRadius: theme.radius.md,
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[3],
            minHeight: theme.touchTarget.min + 8,
          },
        ]}
        {...rest}
      />
      {error ? (
        <Text variant="footnote" color="text.retry" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="footnote" color="text.secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

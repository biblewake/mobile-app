import React from "react";
import { Text as RNText, type TextProps as RNTextProps } from "react-native";

import type { ColorRole, TypeRole } from "@/lib/contracts/tokens";

import { useTheme } from "./theme";

export type TextColor = Extract<ColorRole, `text.${string}`>;

export interface TextProps extends RNTextProps {
  /** A type role from the tokens contract. Default `body`. */
  variant?: TypeRole;
  /** A `text.*` colour role. Default `text.primary`. */
  color?: TextColor;
  align?: "left" | "center" | "right";
}

/**
 * Text in a type role and a text colour role. Children must come from
 * `t()` or content (the i18n lint rule checks this in the rebuild folders).
 * Scales with the OS font size; long strings wrap.
 */
export function Text({ variant = "body", color = "text.primary", align, style, ...rest }: TextProps) {
  const theme = useTheme();
  return (
    <RNText
      {...rest}
      style={[theme.type(variant), { color: theme.colors[color] }, align ? { textAlign: align } : null, style]}
    />
  );
}

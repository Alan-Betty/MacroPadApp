export const colors = {
  ground: "#000000",
  surface: "#111111",
  raised: "#222222",
  active: "#2a2a2a",
  border: "#2e2e2e",
  rule: "#222222",
  text: "#ffffff",
  muted: "#b4b4b4",
  faint: "#949494",
  accent: "#c6f24e",
  negative: "#ff7b78",
  primary: "#ffffff",
  primaryInk: "#000000",
} as const;

const theme = {
  background: "hsl(0 0% 0%)",
  foreground: "hsl(0 0% 100%)",
  card: "hsl(0 0% 6.7%)",
  cardForeground: "hsl(0 0% 100%)",
  popover: "hsl(0 0% 6.7%)",
  popoverForeground: "hsl(0 0% 100%)",
  primary: "hsl(0 0% 100%)",
  primaryForeground: "hsl(0 0% 0%)",
  secondary: "hsl(0 0% 13.3%)",
  secondaryForeground: "hsl(0 0% 100%)",
  muted: "hsl(0 0% 13.3%)",
  mutedForeground: "hsl(0 0% 70.6%)",
  accent: "hsl(75 85% 63%)",
  accentForeground: "hsl(0 0% 0%)",
  destructive: "hsl(0 72% 55%)",
  border: "hsl(0 0% 18%)",
  input: "hsl(0 0% 27%)",
  ring: "hsl(75 85% 63%)",
  radius: "0.75rem",
} as const;

export const THEME = {
  light: theme,
  dark: theme,
} as const;

export const NAV_THEME = {
  light: {
    dark: false,
    colors: {
      primary: colors.accent,
      background: colors.ground,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.negative,
    },
  },
  dark: {
    dark: true,
    colors: {
      primary: colors.accent,
      background: colors.ground,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.negative,
    },
  },
} as const;

export const AUCTION_COLOR_THEME_OPTIONS = [
  { value: "blue", label: "Ocean Blue", swatch: "#0e7490" },
  { value: "emerald", label: "Forest Green", swatch: "#047857" },
  { value: "crimson", label: "Crimson", swatch: "#be123c" },
  { value: "violet", label: "Royal Purple", swatch: "#7e22ce" },
  { value: "orange", label: "Sunset Orange", swatch: "#c2410c" },
  { value: "teal", label: "Deep Teal", swatch: "#0f766e" },
  { value: "magenta", label: "Vibrant Magenta", swatch: "#a21caf" },
  { value: "gold", label: "Golden Amber", swatch: "#a16207" },
  { value: "light-sky", label: "Light Sky", swatch: "#bae6fd" },
  { value: "light-mint", label: "Light Mint", swatch: "#a7f3d0" },
  { value: "light-lavender", label: "Light Lavender", swatch: "#ddd6fe" },
  { value: "light-peach", label: "Light Peach", swatch: "#fed7aa" },
] as const;

export type AuctionColorTheme = typeof AUCTION_COLOR_THEME_OPTIONS[number]["value"];

export function isAuctionColorTheme(value: unknown): value is AuctionColorTheme {
  return AUCTION_COLOR_THEME_OPTIONS.some((theme) => theme.value === value);
}

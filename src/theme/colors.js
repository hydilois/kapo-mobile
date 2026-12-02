// Charte graphique Kapo — mêmes tokens que tailwind.config.js du site web.
export const colors = {
  primary: "#F26178",
  primaryDark: "#e0445d",
  primaryLight: "#f8919f",
  // Fonds de bouton à texte blanc (FRONT-07 du site) : 4,6:1 et 4,7:1.
  primaryStrong: "#D43B57",
  secondary: "#F18A00",
  secondaryDark: "#d57b00",
  secondaryStrong: "#B35C00",
  navy: "#002b5e",
  ink: "#222222",
  muted: "#6B6B6B", // 5,3:1 sur blanc
  white: "#ffffff",
  background: "#ffffff",
  surface: "#f8f9fa",
  border: "#e5e7eb",
  danger: "#dc2626",
  success: "#16a34a",
};

// Tons des pastilles et bandeaux d'état (SYS-04 du site) : nuance 700 sur 50,
// conformes AA en petit texte. Source unique pour <Badge> et <Notice>.
export const tones = {
  neutral: { bg: "#F3F4F6", fg: "#222222", border: "#E5E7EB" },
  info: { bg: "#EFF6FF", fg: "#1D4ED8", border: "#BFDBFE" },
  success: { bg: "#F0FDF4", fg: "#15803D", border: "#BBF7D0" },
  warning: { bg: "#FFFBEB", fg: "#B45309", border: "#FDE68A" },
  danger: { bg: "#FEF2F2", fg: "#B91C1C", border: "#FECACA" },
};

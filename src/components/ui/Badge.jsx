import { View, Text, StyleSheet } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { fonts, tones } from "@/theme";

// Icône par ton, pour ne pas porter l'information par la seule couleur
// (même principe que <Badge> du site, src/components/ui/StatusPill.jsx).
const TONE_ICONS = {
  neutral: "minus-circle",
  info: "info",
  success: "check-circle",
  warning: "clock",
  danger: "alert-circle",
};

// Pastille d'état : <Badge tone="success" icon>Publiée</Badge>.
export default function Badge({ tone = "neutral", icon = false, children, style }) {
  const t = tones[tone] || tones.neutral;
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, style]}>
      {icon ? <Feather name={TONE_ICONS[tone] || TONE_ICONS.neutral} size={11} color={t.fg} /> : null}
      <Text style={[styles.text, { color: t.fg }]} numberOfLines={1}>{children}</Text>
    </View>
  );
}

// Bandeau d'information (équivalent de <Alert> du site).
export function Notice({ tone = "info", title, children, style }) {
  const t = tones[tone] || tones.info;
  return (
    <View style={[styles.notice, { backgroundColor: t.bg, borderColor: t.border }, style]}>
      <Feather name={TONE_ICONS[tone] || "info"} size={16} color={t.fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={[styles.noticeTitle, { color: t.fg }]}>{title}</Text> : null}
        <Text style={[styles.noticeText, { color: t.fg }]}>{children}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  text: { fontFamily: fonts.bodySemiBold, fontSize: 10.5 },
  notice: {
    flexDirection: "row",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  noticeTitle: { fontFamily: fonts.bodySemiBold, fontSize: 13 },
  noticeText: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
});

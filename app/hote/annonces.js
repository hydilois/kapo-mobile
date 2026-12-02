import { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, Pressable, Alert, StyleSheet } from "react-native";
import RemoteImage from "@/components/ui/RemoteImage";
import { useRouter, useFocusEffect, useLocalSearchParams } from "expo-router";
import Feather from "@expo/vector-icons/Feather";
import {
  getHostProperties, setPublished, deleteProperty, duplicateProperty,
} from "@/lib/data/host";
import { deletePropertyDocuments } from "@/lib/data/hostDocuments";
import { LISTING_STATES, listingState } from "@/lib/constants";
import Badge, { Notice } from "@/components/ui/Badge";
import { useAuth } from "@/context/AuthContext";
import { useFetch } from "@/hooks/useFetch";
import { formatPrice } from "@/lib/utils";
import { colors, fonts, radius } from "@/theme";

// Retours du formulaire d'annonce (recette 02/12/2026, point 14).
const NOTICES = {
  soumise: "Votre annonce est en cours d'analyse par l'équipe Kapo. Vous serez prévenu dès sa mise en ligne.",
  brouillon: "Brouillon enregistré. Complétez-le puis soumettez-le pour validation quand il est prêt.",
};

// Explication de l'état affichée sous le titre de l'annonce.
const STATE_HINTS = {
  review: "L'équipe Kapo vérifie l'annonce et ses documents. Vous serez prévenu dès sa mise en ligne.",
  offline: "Validée par Kapo : vous pouvez la remettre en ligne quand vous le souhaitez.",
  draft: "Brouillon : complétez l'annonce et ses documents, puis soumettez-la pour validation.",
};

export default function HostListings() {
  const router = useRouter();
  const { user } = useAuth();
  const { etat } = useLocalSearchParams();
  const { data, loading, reload } = useFetch(() => getHostProperties(user.uid), [user.uid]);
  const [actingId, setActingId] = useState(null);
  const [notice, setNotice] = useState("");

  // Message de retour du formulaire (?etat=soumise|brouillon), lu une fois puis
  // retiré des paramètres pour ne pas réapparaître.
  useEffect(() => {
    if (!etat) return;
    setNotice(NOTICES[etat] || "");
    router.setParams({ etat: undefined });
  }, [etat]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  const list = data || [];

  // Hors ligne / en ligne : annonce validée par Kapo seulement (états
  // « Publiée » et « Hors ligne »), sans nouvelle analyse.
  async function togglePublish(p) {
    if (p.isPublished) {
      const ok = await new Promise((resolve) => {
        Alert.alert(
          "Mettre l'annonce hors ligne ?",
          `« ${p.title} » sera retirée du catalogue et ne pourra plus être réservée. Vous pourrez la remettre en ligne à tout moment, sans nouvelle vérification.`,
          [
            { text: "Annuler", style: "cancel", onPress: () => resolve(false) },
            { text: "Mettre hors ligne", style: "destructive", onPress: () => resolve(true) },
          ],
          { cancelable: true, onDismiss: () => resolve(false) }
        );
      });
      if (!ok) return;
    }
    setNotice("");
    setActingId(p.id);
    try {
      await setPublished(p.id, !p.isPublished);
      reload();
    } catch (e) {
      Alert.alert("Erreur", e?.message || "Action impossible.");
    } finally {
      setActingId(null);
    }
  }

  async function duplicate(p) {
    setActingId(p.id);
    try {
      const newId = await duplicateProperty(user.uid, p.id);
      router.push(`/hote/annonce/${newId}`);
    } catch (e) {
      Alert.alert("Erreur", e?.message || "Duplication impossible.");
    } finally {
      setActingId(null);
    }
  }

  function remove(p) {
    Alert.alert("Supprimer cette annonce ?", `« ${p.title} » sera supprimée définitivement, avec ses photos. Cette action est irréversible.`, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer définitivement",
        style: "destructive",
        onPress: async () => {
          setActingId(p.id);
          try {
            await deleteProperty(p.id);
            // Justificatifs propres à l'annonce (la pièce d'identité est conservée).
            await deletePropertyDocuments(user.uid, p.id).catch(() => {});
            reload();
          } catch (e) {
            Alert.alert("Erreur", `La suppression de « ${p.title} » a échoué : ${e?.message || "réessayez."}`);
          } finally {
            setActingId(null);
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 90 }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        onRefresh={reload}
        refreshing={loading}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.empty}>
              <Feather name="home" size={34} color={colors.muted} />
              <Text style={styles.emptyText}>Aucune annonce. Créez votre première annonce.</Text>
            </View>
          ) : null
        }
        ListHeaderComponent={
          notice ? (
            <Pressable onPress={() => setNotice("")} accessibilityHint="Masquer le message">
              <Notice tone="success" style={{ marginBottom: 12 }}>{notice}</Notice>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          const state = listingState(item);
          const editable = state === "draft" || state === "refused";
          const busy = actingId === item.id;
          return (
            <View style={styles.card}>
              <Pressable style={styles.cardTop} onPress={() => router.push(`/hote/annonce/${item.id}`)}>
                <RemoteImage source={item.image ? { uri: item.image } : null} style={styles.image} />
                <View style={styles.cardBody}>
                  <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                  <Badge tone={LISTING_STATES[state].tone} icon>{LISTING_STATES[state].label}</Badge>
                  {item.address ? <Text style={styles.muted} numberOfLines={1}>{item.address}</Text> : null}
                  <Text style={styles.price}>{formatPrice(item.price)} <Text style={styles.muted}>/ nuit</Text></Text>
                </View>
              </Pressable>

              {STATE_HINTS[state] ? <Text style={styles.hint}>{STATE_HINTS[state]}</Text> : null}
              {state === "hidden" ? (
                <Text style={styles.hintDanger}>
                  {item.hiddenReason ? `Motif : ${item.hiddenReason}. ` : ""}Contactez le support pour la remettre en ligne.
                </Text>
              ) : null}
              {state === "refused" ? (
                <Text style={styles.hintDanger}>
                  Motif : {item.reviewNote}. Corrigez l'annonce puis soumettez-la de nouveau.
                </Text>
              ) : null}

              <View style={styles.actions}>
                {state === "published" ? (
                  <Action icon="eye-off" label="Hors ligne" onPress={() => togglePublish(item)} disabled={busy} />
                ) : null}
                {state === "offline" ? (
                  <Action icon="eye" label="En ligne" strong onPress={() => togglePublish(item)} disabled={busy} />
                ) : null}
                {editable ? (
                  <Action icon="send" label={state === "refused" ? "Corriger" : "Compléter"} strong
                    onPress={() => router.push(`/hote/annonce/${item.id}`)} />
                ) : (
                  <Action icon="edit-2" label="Modifier" onPress={() => router.push(`/hote/annonce/${item.id}`)} />
                )}
                <Action icon="copy" label="Dupliquer" onPress={() => duplicate(item)} disabled={busy} />
                <Action icon="trash-2" label="Supprimer" danger onPress={() => remove(item)} disabled={busy} />
              </View>
            </View>
          );
        }}
      />

      <Pressable style={styles.fab} onPress={() => router.push("/hote/annonce/nouvelle")}>
        <Feather name="plus" size={20} color={colors.white} />
        <Text style={styles.fabText}>Nouvelle annonce</Text>
      </Pressable>
    </View>
  );
}

function Action({ icon, label, onPress, danger, strong, disabled }) {
  const color = danger ? colors.danger : strong ? colors.secondaryStrong : colors.navy;
  return (
    <Pressable style={[styles.action, disabled && { opacity: 0.4 }]} onPress={onPress} disabled={disabled}
      accessibilityRole="button" accessibilityLabel={label}>
      <Feather name={icon} size={15} color={color} />
      <Text style={[styles.actionText, { color }, strong && { fontFamily: fonts.bodySemiBold }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.kapo, overflow: "hidden" },
  cardTop: { flexDirection: "row", gap: 10, padding: 10 },
  image: { width: 92, height: 82, borderRadius: 8, backgroundColor: colors.surface },
  cardBody: { flex: 1, gap: 3, justifyContent: "center" },
  title: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.ink },
  hint: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, paddingHorizontal: 10, paddingBottom: 8, lineHeight: 17 },
  hintDanger: { fontFamily: fonts.body, fontSize: 12, color: colors.danger, paddingHorizontal: 10, paddingBottom: 8, lineHeight: 17 },
  muted: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  price: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.primary },
  actions: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  action: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
  },
  actionText: { fontFamily: fonts.bodyMedium, fontSize: 11.5, color: colors.navy },
  empty: { alignItems: "center", gap: 10, marginTop: 60, paddingHorizontal: 24 },
  emptyText: { fontFamily: fonts.body, fontSize: 13.5, color: colors.muted, textAlign: "center" },
  fab: {
    position: "absolute",
    right: 16,
    bottom: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.secondary,
    borderRadius: 999,
    paddingHorizontal: 18,
    height: 50,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  fabText: { color: colors.white, fontFamily: fonts.bodySemiBold, fontSize: 14 },
});

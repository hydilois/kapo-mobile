import { useEffect, useState } from "react";
import { Text, View, ScrollView, Pressable, KeyboardAvoidingView, Platform, StyleSheet, Alert } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import Feather from "@expo/vector-icons/Feather";
import RequireAuth from "@/components/layout/RequireAuth";
import { PasswordField } from "@/components/ui/TextField";
import Button from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { reauthenticate } from "@/lib/data/profile";
import { accountDeletionStatusApi, deleteAccountApi } from "@/lib/api";
import { API_BASE_URL } from "@/lib/config";
import { colors, fonts, radius } from "@/theme";

// Suppression du compte par l'utilisateur (App Store 5.1.1 v, Google Play).
// Le serveur refuse tant qu'une réservation, un versement ou un remboursement
// est en cours, et exige une saisie récente du mot de passe.
export default function DeleteAccountScreen() {
  return (
    <RequireAuth message="Connectez-vous pour supprimer votre compte." next="/compte/supprimer">
      <DeleteAccountContent />
    </RequireAuth>
  );
}

function DeleteAccountContent() {
  const router = useRouter();
  const { logout } = useAuth();
  const [blockers, setBlockers] = useState(null); // null : vérification en cours
  const [password, setPassword] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    accountDeletionStatusApi()
      .then((d) => alive && setBlockers(d.blockers || []))
      .catch((e) => {
        if (!alive) return;
        setError(e?.message || "Vérification impossible. Réessayez dans un instant.");
        setBlockers([]);
      });
    return () => { alive = false; };
  }, []);

  async function submit() {
    if (!password) return setError("Saisissez votre mot de passe.");
    if (!understood) return setError("Cochez la case pour confirmer que la suppression est définitive.");
    setError("");
    setDeleting(true);
    try {
      await reauthenticate(password);
      await deleteAccountApi();
      await logout().catch(() => {});
      router.replace("/");
      Alert.alert("Compte supprimé", "Votre compte Kapo a été supprimé. Merci d'avoir utilisé Kapo.");
    } catch (err) {
      setError(err?.message || "La suppression a échoué. Réessayez ou contactez l'équipe Kapo.");
      setDeleting(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: "Supprimer mon compte" }} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.text}>
          Votre profil, vos favoris, vos moyens de réception, vos justificatifs et votre photo sont effacés, et vos
          annonces sont retirées. L'historique des réservations, des paiements et des messages est conservé pour nos
          obligations comptables.
        </Text>
        <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(`${API_BASE_URL}/suppression-compte`)}>
          En savoir plus
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {blockers === null ? (
          <Text style={styles.text}>Vérification de votre compte…</Text>
        ) : blockers.length ? (
          <View style={styles.warning}>
            <Text style={styles.warningTitle}>Suppression impossible pour le moment</Text>
            {blockers.map((b) => (
              <Text key={b} style={styles.warningText}>• {b}</Text>
            ))}
            <Text style={styles.warningText}>
              Une fois ces points réglés, vous pourrez supprimer votre compte. Besoin d'aide ? Contactez l'équipe Kapo.
            </Text>
          </View>
        ) : (
          <>
            <PasswordField label="Votre mot de passe, pour confirmer" value={password} onChangeText={setPassword} />
            <Pressable
              style={styles.check}
              onPress={() => setUnderstood((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: understood }}
            >
              <Feather name={understood ? "check-square" : "square"} size={20} color={understood ? colors.primaryStrong : colors.muted} />
              <Text style={styles.checkText}>
                Je comprends que la suppression est définitive : mon compte ne pourra pas être récupéré.
              </Text>
            </Pressable>
            <Button title="Supprimer définitivement" onPress={submit} loading={deleting} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 14 },
  text: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink },
  link: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.primaryStrong, textDecorationLine: "underline" },
  error: {
    backgroundColor: "#FEF2F2",
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 13,
    borderRadius: radius.kapo,
    padding: 12,
  },
  warning: { backgroundColor: "#FFFBEB", borderRadius: radius.kapo, padding: 14, gap: 6 },
  warningTitle: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.ink },
  warningText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.ink },
  check: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  checkText: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink },
});

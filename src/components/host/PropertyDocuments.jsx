import { useState } from "react";
import { View, Text, Pressable, ActivityIndicator, Alert, StyleSheet } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import Feather from "@expo/vector-icons/Feather";
import { HOST_DOCUMENTS } from "@/lib/contact";
import {
  uploadHostDocument, deleteHostDocument, openHostDocument, documentFileError, DOCUMENT_PICKER_TYPES,
} from "@/lib/data/hostDocuments";
import Badge from "@/components/ui/Badge";
import { colors, fonts, radius } from "@/theme";

// Étape « Documents » du formulaire d'annonce (recette 02/12/2026, point 13),
// port de src/components/host/PropertyDocuments.jsx du site : copies scannées
// demandées par Kapo pour vérifier l'authenticité du logement. `docs` :
// { [type]: métadonnée } (pièce d'identité de l'hôte comprise, reprise d'une
// annonce à l'autre) ; `onChange` reçoit la nouvelle table.
// Sections de l'étape : pièces demandées à tous, pièces selon le statut, puis
// pièces de l'ancienne liste déjà fournies.
const GROUPS = [
  { key: "all", title: "Pièces demandées à tous les hôtes" },
  { key: "status", title: "Selon votre statut" },
  { key: "legacy", title: "Autres documents déjà fournis" },
];

export default function PropertyDocuments({ ownerUid, propertyId, docs, onChange, loading = false, error }) {
  const [busyType, setBusyType] = useState(null);
  const [rowErrors, setRowErrors] = useState({});

  const setRowError = (type, msg) => setRowErrors((e) => ({ ...e, [type]: msg || undefined }));

  // Fichier (PDF ou image, via l'app Fichiers / le gestionnaire de documents)
  // ou photo de la galerie (document photographié).
  function choose(def) {
    Alert.alert(docs[def.key] ? "Remplacer le document" : "Ajouter un document", def.label, [
      { text: "Fichier (PDF ou image)", onPress: () => pickFile(def) },
      { text: "Photo de la galerie", onPress: () => pickPhoto(def) },
      { text: "Annuler", style: "cancel" },
    ]);
  }

  async function pickFile(def) {
    const res = await DocumentPicker.getDocumentAsync({
      type: DOCUMENT_PICKER_TYPES,
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    send(def, { uri: a.uri, name: a.name, type: a.mimeType, size: a.size });
  }

  async function pickPhoto(def) {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    const name = a.fileName || a.uri.split("/").pop() || "photo.jpg";
    send(def, { uri: a.uri, name, type: a.mimeType, size: a.fileSize });
  }

  async function send(def, file) {
    const invalid = documentFileError(file);
    if (invalid) {
      setRowError(def.key, invalid);
      return;
    }
    setRowError(def.key, "");
    setBusyType(def.key);
    try {
      const previous = docs[def.key];
      const created = await uploadHostDocument(ownerUid, { type: def.key, propertyId, file });
      onChange({ ...docs, [def.key]: created });
      // Remplacement : l'ancien document part une fois le nouveau enregistré.
      if (previous) await deleteHostDocument(previous).catch(() => {});
    } catch (err) {
      setRowError(def.key, err?.message || "L'envoi du document a échoué. Réessayez dans un instant.");
    } finally {
      setBusyType(null);
    }
  }

  function remove(def) {
    const d = docs[def.key];
    if (!d) return;
    Alert.alert(
      "Supprimer ce document ?",
      def.scope === "host"
        ? "Ce document est commun à toutes vos annonces. S'il est obligatoire, il devra être fourni de nouveau pour soumettre une annonce."
        : "Le fichier sera supprimé. Un document obligatoire devra être fourni de nouveau pour soumettre l'annonce.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Supprimer le document",
          style: "destructive",
          onPress: async () => {
            setRowError(def.key, "");
            setBusyType(def.key);
            try {
              await deleteHostDocument(d);
              const next = { ...docs };
              delete next[def.key];
              onChange(next);
            } catch (err) {
              setRowError(def.key, err?.message || "Suppression impossible.");
            } finally {
              setBusyType(null);
            }
          },
        },
      ]
    );
  }

  async function open(def) {
    setRowError(def.key, "");
    try {
      await openHostDocument(docs[def.key]);
    } catch (err) {
      setRowError(def.key, err?.message || "Le document n'a pas pu être ouvert.");
    }
  }

  return (
    <View>
      <Text style={styles.title}>Documents justificatifs</Text>
      <View style={styles.privacy}>
        <Feather name="lock" size={14} color={colors.secondaryStrong} style={{ marginTop: 2 }} />
        <Text style={styles.privacyText}>
          Copies scannées ou photos (PDF, JPG ou PNG, 10 Mo maximum) qui permettent à l'équipe Kapo de vérifier
          l'authenticité du logement avant sa mise en ligne. Ces documents ne sont visibles que par
          l'équipe Kapo, jamais par les locataires.
        </Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {GROUPS.map((g) => {
        const defs = HOST_DOCUMENTS.filter((def) => (def.legacy ? g.key === "legacy" && docs[def.key] : def.group === g.key));
        if (!defs.length) return null;
        return (
          <View key={g.key} style={styles.group}>
            <Text style={styles.groupTitle}>{g.title}</Text>
            <View style={styles.list}>
              {defs.map((def, i) => {
                const d = docs[def.key];
                const busy = busyType === def.key;
                return (
                  <View key={def.key} style={[styles.row, i > 0 && styles.rowBorder]}>
                    <Text style={styles.label}>{def.label}</Text>
                    {d ? (
                      <Badge tone="success" icon>Fourni</Badge>
                    ) : def.required ? (
                      <Badge tone="warning" icon>À fournir</Badge>
                    ) : (
                      <Badge tone="neutral">Facultatif</Badge>
                    )}
                    {d ? (
                      <View style={styles.fileRow}>
                        <Feather name="file-text" size={12} color={colors.muted} />
                        <Text style={styles.small} numberOfLines={1}>{d.fileName || "Document"}</Text>
                      </View>
                    ) : null}
                    {def.why ? <Text style={styles.small}>{def.why}</Text> : null}
                    {def.scope === "host" ? (
                      <Text style={styles.small}>Demandé une seule fois : vaut pour toutes vos annonces.</Text>
                    ) : null}
                    {busy ? (
                      <View style={styles.fileRow}>
                        <ActivityIndicator size="small" color={colors.secondary} />
                        <Text style={styles.small}>Envoi en cours…</Text>
                      </View>
                    ) : null}
                    {rowErrors[def.key] ? <Text style={styles.rowError}>{rowErrors[def.key]}</Text> : null}

                    <View style={styles.actions}>
                      {d ? (
                        <RowButton icon="external-link" label="Ouvrir" onPress={() => open(def)} />
                      ) : null}
                      <RowButton
                        icon="upload-cloud"
                        label={d ? "Remplacer" : "Téléverser"}
                        strong={!d}
                        disabled={Boolean(busyType) || loading}
                        onPress={() => choose(def)}
                      />
                      {d ? (
                        <RowButton icon="trash-2" label="Supprimer" danger disabled={Boolean(busyType)} onPress={() => remove(def)} />
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
      {loading ? (
        <View style={[styles.fileRow, { marginTop: 8 }]}>
          <ActivityIndicator size="small" color={colors.secondary} />
          <Text style={styles.small}>Chargement des documents déjà fournis…</Text>
        </View>
      ) : null}
    </View>
  );
}

function RowButton({ icon, label, onPress, strong, danger, disabled }) {
  const color = strong ? colors.white : danger ? colors.danger : colors.navy;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={[styles.rowBtn, strong && styles.rowBtnStrong, disabled && { opacity: 0.4 }]}
    >
      <Feather name={icon} size={14} color={color} />
      <Text style={[styles.rowBtnText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: 14 },
  groupTitle: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink, marginBottom: 8 },
  title: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.navy, marginBottom: 6 },
  privacy: { flexDirection: "row", gap: 8, marginBottom: 12 },
  privacyText: { flex: 1, fontFamily: fonts.body, fontSize: 12.5, color: colors.muted, lineHeight: 18 },
  error: { fontFamily: fonts.body, fontSize: 13, color: colors.danger, marginBottom: 10 },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.kapo },
  row: { padding: 12, gap: 6 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  label: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.ink },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  small: { flexShrink: 1, fontFamily: fonts.body, fontSize: 11.5, color: colors.muted },
  rowError: { fontFamily: fonts.body, fontSize: 11.5, color: colors.danger },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  rowBtn: {
    flexDirection: "row", alignItems: "center", gap: 5,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.kapo,
    paddingHorizontal: 12, minHeight: 40,
  },
  rowBtnStrong: { backgroundColor: colors.secondaryStrong, borderColor: colors.secondaryStrong },
  rowBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 12.5 },
});

import { useEffect, useState } from "react";
import {
  View, Text, ScrollView, Pressable, TextInput, ActivityIndicator, Alert, StyleSheet,
} from "react-native";
import RemoteImage from "@/components/ui/RemoteImage";
import { Stack, useRouter, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import Feather from "@expo/vector-icons/Feather";
import { getCategories, getTowns, getConforts, getRegions, getDepartments } from "@/lib/data/taxonomy";
import { getProperty, createProperty, updateProperty, newPropertyId } from "@/lib/data/host";
import { listHostDocuments, documentsForProperty, missingRequiredDocuments } from "@/lib/data/hostDocuments";
import { MAX_TRAVELERS, PROPERTY_STATUS, LISTING_STATES, listingState } from "@/lib/constants";
import { uploadPropertyImage, deleteStorageObject } from "@/lib/storage";
import { useAuth } from "@/context/AuthContext";
import { useFetch } from "@/hooks/useFetch";
import { formatPrice } from "@/lib/utils";
import SelectField from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import Button from "@/components/ui/Button";
import BlockedDatesCalendar from "@/components/host/BlockedDatesCalendar";
import PropertyDocuments from "@/components/host/PropertyDocuments";
import { CANCELLATION } from "@/lib/contact";
import { API_BASE_URL } from "@/lib/config";
import * as WebBrowser from "expo-web-browser";
import Badge, { Notice } from "@/components/ui/Badge";
import { colors, fonts, radius } from "@/theme";

const STEPS = ["Infos", "Équipements", "Photos", "Documents"];
const NUMERIC_DEFAULTS = {
  price: "", surface: "", rooms: "1", bedrooms: "1", bathrooms: "1", beds: "1",
  travelers: "1", reduction: "0", nbreNuitsLimite: "0",
};

export default function PropertyFormScreen() {
  const { id } = useLocalSearchParams();
  const isEdit = id && id !== "nouvelle";

  const { data, loading } = useFetch(async () => {
    const [categories, towns, conforts, regions, departments, existing] = await Promise.all([
      getCategories(),
      getTowns(),
      getConforts(),
      getRegions(),
      getDepartments(),
      isEdit ? getProperty(id) : Promise.resolve(null),
    ]);
    return { categories, towns, conforts, regions, departments, existing };
  }, [id]);

  if (loading) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: isEdit ? "Modifier" : "Nouvelle annonce" }} />
        <ActivityIndicator color={colors.secondary} />
      </View>
    );
  }
  if (isEdit && !data?.existing) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: "Annonce" }} />
        <Text style={styles.muted}>Annonce introuvable.</Text>
      </View>
    );
  }

  return <Form isEdit={isEdit} propertyId={id} {...data} />;
}

function Form({ isEdit, propertyId, categories = [], towns = [], conforts = [], regions = [], departments = [], existing }) {
  const router = useRouter();
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  // Mode en cours d'enregistrement ("keep", "draft", "submit", "offline",
  // "online") ou null.
  const [saving, setSaving] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [photoUrl, setPhotoUrl] = useState("");

  // Région/département dérivés de la ville pour une annonce existante.
  const initTown = existing?.townId ? towns.find((t) => t.id === existing.townId) : null;

  const [form, setForm] = useState(() => ({
    title: existing?.title || "",
    categoryId: existing?.categoryId || "",
    regionId: existing?.regionId || initTown?.regionId || "",
    departmentId: existing?.departmentId || initTown?.departmentId || "",
    townId: existing?.townId || "",
    lat: typeof existing?.lat === "number" ? existing.lat : null,
    lng: typeof existing?.lng === "number" ? existing.lng : null,
    address: existing?.address || "",
    description: existing?.description || "",
    debutDisponibilite: existing?.debutDisponibilite || "",
    finDisponibilite: existing?.finDisponibilite || "",
    ...Object.fromEntries(
      Object.keys(NUMERIC_DEFAULTS).map((k) => [k, String(existing?.[k] ?? NUMERIC_DEFAULTS[k])])
    ),
  }));
  const [confortIds, setConfortIds] = useState(existing?.confortIds || []);
  const [disabledDates, setDisabledDates] = useState(existing?.disabledDates || []);
  const [photos, setPhotos] = useState(
    (existing?.photos || []).map((url, i) => ({ url, path: existing?.photoPaths?.[i] || null }))
  );
  const [coverIndex, setCoverIndex] = useState(() => {
    const list = existing?.photos || [];
    const idx = existing?.image ? list.indexOf(existing.image) : -1;
    return idx >= 0 ? idx : 0;
  });

  // Validation avant mise en ligne (recette 02/12/2026, point 14), comme
  // src/components/host/PropertyForm.jsx du site. L'hôte soumet ses brouillons
  // à l'analyse de Kapo ; une annonce déjà validée (ou déjà en ligne) se met
  // hors ligne et se remet en ligne sans nouvelle analyse.
  const wasPublished = isEdit && Boolean(existing?.isPublished);
  const state = isEdit ? listingState(existing) : "draft";
  const isValidated = isEdit && existing?.status === PROPERTY_STATUS.VALIDATED;
  const managed = isEdit && (isValidated || wasPublished) && state !== "hidden";
  const canSubmit = !managed && (state === "draft" || state === "refused");

  // Justificatifs (point 13) : rattachés à l'annonce par son id, réservé dès
  // l'ouverture pour une nouvelle annonce (createProperty l'utilise ensuite).
  const [docPropertyId] = useState(() => (isEdit ? propertyId : newPropertyId()));
  const [docs, setDocs] = useState({});
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState("");
  // Acceptation des CGU et de la politique d'annulation, exigée à chaque
  // soumission (point 6.4 du 03/12/2026) ; datée sur l'annonce (termsAcceptedAt).
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Documents déjà fournis : ceux de l'annonce et la pièce d'identité de
  // l'hôte, reprise d'une annonce à l'autre.
  useEffect(() => {
    let alive = true;
    listHostDocuments(user.uid)
      .then((all) => alive && setDocs(documentsForProperty(all, docPropertyId)))
      .catch(() => alive && setDocsError("Les documents déjà fournis n'ont pas pu être chargés. Rouvrez l'annonce."))
      .finally(() => alive && setDocsLoading(false));
    return () => { alive = false; };
  }, [user.uid, docPropertyId]);

  function changeDocs(next) {
    setDocs(next);
    setDocsError("");
  }

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggleConfort = (cid) =>
    setConfortIds((ids) => (ids.includes(cid) ? ids.filter((x) => x !== cid) : [...ids, cid]));

  async function pickImages() {
    setError("");
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      quality: 0.7,
    });
    if (res.canceled || !res.assets?.length) return;
    setUploading(true);
    try {
      for (const asset of res.assets) {
        const uploaded = await uploadPropertyImage(user.uid, asset.uri);
        setPhotos((p) => [...p, uploaded]);
      }
    } catch (e) {
      setError(`${e?.message || "Téléversement impossible."} Vous pouvez aussi ajouter une image par son URL.`);
    } finally {
      setUploading(false);
    }
  }

  function addPhotoByUrl() {
    const url = photoUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      setError("Saisissez une URL d'image valide (http/https).");
      return;
    }
    setError("");
    setPhotos((p) => [...p, { url, path: null }]);
    setPhotoUrl("");
  }

  async function removePhoto(idx) {
    const photo = photos[idx];
    setPhotos((p) => p.filter((_, i) => i !== idx));
    setCoverIndex((c) => (idx === c ? 0 : idx < c ? c - 1 : c));
    if (photo?.path) await deleteStorageObject(photo.path);
  }

  // Premier problème trouvé, avec son étape (HOT-04 du site). `steps` :
  // étapes contrôlées ; `publish` : exigences de mise en ligne en plus (prix
  // > 0, au moins une photo, titre sans « (copie) ») ; `documents` :
  // justificatifs obligatoires présents (soumission).
  function findError({ steps = [0, 1, 2, 3], publish = false, documents = false } = {}) {
    if (steps.includes(0)) {
      if (!form.title.trim() || !form.categoryId || !form.regionId || !form.departmentId || !form.townId || form.price === "") {
        return { step: 0, message: "Renseignez le titre, la catégorie, la région, le département, la ville et le prix." };
      }
      const price = Number(form.price);
      if (!Number.isFinite(price) || price < 0) return { step: 0, message: "Le prix doit être un nombre positif." };
      if (publish && price <= 0) return { step: 0, message: "Le prix doit être supérieur à 0 pour publier." };
      if (Number(form.travelers) > MAX_TRAVELERS) {
        return { step: 0, message: `Un logement accueille ${MAX_TRAVELERS} personnes au maximum.` };
      }
      // Une annonce dupliquée garde « (copie) » dans son titre tant que l'hôte ne
      // l'a pas renommée : brouillon possible, publication non (PUB-02).
      if (publish && /\(copie\)\s*$/i.test(form.title)) {
        return { step: 0, message: "Renommez l'annonce avant de la publier : son titre se termine encore par « (copie) »." };
      }
    }
    if (steps.includes(1)) {
      const r = Number(form.reduction || 0);
      if (!Number.isFinite(r) || r < 0 || r > 100) return { step: 1, message: "La réduction doit être comprise entre 0 et 100 %." };
    }
    if (steps.includes(2) && publish && photos.length === 0) {
      return { step: 2, message: "Ajoutez au moins une photo pour publier (trois ou plus recommandées)." };
    }
    if (steps.includes(3) && documents) {
      if (docsLoading) return { step: 3, message: "Patientez pendant le chargement des documents déjà fournis." };
      const missing = missingRequiredDocuments(docs);
      if (missing.length) {
        return {
          step: 3,
          message: `Pour soumettre l'annonce, fournissez : ${missing.map((d) => d.label.replace(/^(Une|Un|Le|La|Les) /, (m) => m.toLowerCase())).join(", ")}.`,
        };
      }
      if (!termsAccepted) {
        return { step: 3, message: "Acceptez les conditions générales et la politique d'annulation pour soumettre l'annonce." };
      }
    }
    return null;
  }

  function showError(found) {
    if (!found) {
      setError("");
      return true;
    }
    setError(found.message);
    setStep(found.step);
    return false;
  }

  function next() {
    if (showError(findError({ steps: [step] }))) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  function prev() {
    setError("");
    setStep((s) => Math.max(s - 1, 0));
  }

  // mode : "keep" (état conservé), "draft" (brouillon), "submit" (soumission
  // à l'analyse de Kapo), "offline" / "online" (annonce validée retirée ou
  // remise en ligne par l'hôte, sans nouvelle analyse).
  async function submit(mode) {
    const staysOnline = mode === "online" || (mode === "keep" && wasPublished);
    const checks = mode === "submit" ? { publish: true, documents: true } : { publish: staysOnline };
    if (!showError(findError(checks))) return;
    if (mode === "offline") {
      const ok = await new Promise((resolve) => {
        Alert.alert(
          "Mettre l'annonce hors ligne ?",
          isValidated
            ? "Elle sera retirée du catalogue et ne pourra plus être réservée. Vous pourrez la remettre en ligne à tout moment depuis « Mes annonces », sans nouvelle vérification. Vos modifications seront enregistrées."
            : "Elle sera retirée du catalogue et ne pourra plus être réservée. Pour revenir en ligne, elle devra être soumise à la validation de l'équipe Kapo. Vos modifications seront enregistrées.",
          [
            { text: "Annuler", style: "cancel", onPress: () => resolve(false) },
            { text: "Mettre hors ligne", style: "destructive", onPress: () => resolve(true) },
          ],
          { cancelable: true, onDismiss: () => resolve(false) }
        );
      });
      if (!ok) return;
    }
    setSaving(mode);
    setError("");
    try {
      const data = {
        ...form,
        confortIds,
        disabledDates,
        photos: photos.map((p) => p.url),
        photoPaths: photos.map((p) => p.path).filter(Boolean),
        image: photos[coverIndex]?.url || photos[0]?.url || existing?.image || "",
      };
      if (isEdit) {
        await updateProperty(propertyId, data, { transition: mode === "keep" ? undefined : mode });
      } else {
        await createProperty(user.uid, data, { submit: mode === "submit", id: docPropertyId || undefined });
      }
      // Message de confirmation affiché par « Mes annonces » (paramètre etat).
      const notice = mode === "submit" ? "soumise" : !isEdit ? "brouillon" : null;
      router.replace(notice ? `/hote/annonces?etat=${notice}` : "/hote/annonces");
    } catch (e) {
      // Refus des règles Firestore (HOT-10) : message lisible plutôt que le code brut.
      setError(
        e?.code === "permission-denied"
          ? isEdit
            ? "L'enregistrement a été refusé : cette annonce doit d'abord être vérifiée par l'équipe Kapo. Contactez le support en indiquant son titre, vos modifications pourront ensuite être enregistrées."
            : "L'enregistrement a été refusé : votre compte ne peut pas créer d'annonce pour le moment. Contactez le support Kapo."
          : e?.message || "Enregistrement impossible."
      );
      setSaving(null);
    }
  }

  const busy = Boolean(saving) || uploading;
  const isLast = step === STEPS.length - 1;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isEdit ? "Modifier l'annonce" : "Nouvelle annonce" }} />

      {/* Stepper */}
      <View style={styles.stepper}>
        {STEPS.map((label, i) => (
          <View key={label} style={styles.stepItem}>
            <View style={[styles.stepDot, i <= step && styles.stepDotActive]}>
              {i < step ? (
                <Feather name="check" size={13} color={colors.white} />
              ) : (
                <Text style={[styles.stepNum, i <= step && { color: colors.white }]}>{i + 1}</Text>
              )}
            </View>
            {/* Quatre étapes : seul le libellé de l'étape courante tient en largeur. */}
            {i === step ? <Text style={[styles.stepLabel, { color: colors.navy }]} numberOfLines={1}>{label}</Text> : null}
            {i < STEPS.length - 1 && <View style={[styles.stepBar, i < step && { backgroundColor: colors.secondary }]} />}
          </View>
        ))}
      </View>

      {/* État de la validation par Kapo, rappelé à l'hôte (point 14). */}
      {isEdit ? (
        <View style={styles.stateRow}>
          <Text style={styles.muted}>État :</Text>
          <Badge tone={LISTING_STATES[state].tone} icon>{LISTING_STATES[state].label}</Badge>
        </View>
      ) : null}
      {state === "review" ? (
        <Notice style={styles.notice}>
          Votre annonce est en cours d'analyse par l'équipe Kapo. Vous serez prévenu dès sa mise en ligne. Vous pouvez encore la modifier.
        </Notice>
      ) : null}
      {state === "refused" ? (
        <Notice tone="warning" title="Annonce à corriger" style={styles.notice}>
          Motif indiqué par l'équipe Kapo : {existing.reviewNote}. Corrigez l'annonce puis soumettez-la de nouveau pour validation.
        </Notice>
      ) : null}
      {state === "hidden" ? (
        <Notice tone="danger" style={styles.notice}>
          Cette annonce a été masquée par l'équipe Kapo{existing.hiddenReason ? ` (motif : ${existing.hiddenReason})` : ""}. Vous pouvez la modifier, mais pas la remettre en ligne : contactez le support.
        </Notice>
      ) : null}
      {state === "offline" ? (
        <Notice style={styles.notice}>
          Annonce validée, actuellement hors ligne : vous pouvez la remettre en ligne sans nouvelle vérification.
        </Notice>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {/* Étape 0 : Infos */}
      {step === 0 && (
        <View style={{ gap: 12 }}>
          <TextField label="Titre de l'annonce *" value={form.title} onChangeText={(v) => set("title", v)} placeholder="Ex : Appartement moderne à Bonapriso" />
          <SelectField placeholder="Catégorie *" value={form.categoryId} onChange={(v) => set("categoryId", v)} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
          {/* Cascade Région → Département → Ville */}
          <SelectField
            placeholder="Région *"
            value={form.regionId}
            onChange={(v) => setForm((f) => ({ ...f, regionId: v, departmentId: "", townId: "" }))}
            options={regions.map((r) => ({ value: r.id, label: r.name }))}
          />
          <SelectField
            placeholder={form.regionId ? "Département *" : "Choisir une région d'abord"}
            value={form.departmentId}
            onChange={(v) => setForm((f) => ({ ...f, departmentId: v, townId: "" }))}
            options={departments.filter((d) => d.regionId === form.regionId).map((d) => ({ value: d.id, label: d.name }))}
          />
          <SelectField
            placeholder={form.departmentId ? "Ville *" : "Choisir un département d'abord"}
            value={form.townId}
            onChange={(v) => {
              const t = towns.find((x) => x.id === v);
              setForm((f) => ({
                ...f,
                townId: v,
                lat: f.lat == null && t?.lat != null ? t.lat : f.lat,
                lng: f.lng == null && t?.lng != null ? t.lng : f.lng,
              }));
            }}
            options={towns.filter((t) => t.departmentId === form.departmentId).map((t) => ({ value: t.id, label: t.name }))}
          />
          <TextField label="Adresse" value={form.address} onChangeText={(v) => set("address", v)} placeholder="Quartier, ville" />
          <View>
            <Text style={styles.label}>Description</Text>
            <TextInput style={styles.textarea} multiline value={form.description} onChangeText={(v) => set("description", v)} placeholder="Décrivez votre logement…" placeholderTextColor={colors.muted} textAlignVertical="top" />
          </View>
          <View style={styles.row}>
            <NumField label="Prix / nuit (FCFA) *" value={form.price} onChange={(v) => set("price", v)} />
            <NumField label="Surface (m²)" value={form.surface} onChange={(v) => set("surface", v)} />
          </View>
          <View style={styles.row}>
            <NumField label="Personnes" value={form.travelers} onChange={(v) => set("travelers", v)} />
            <NumField label="Pièces" value={form.rooms} onChange={(v) => set("rooms", v)} />
          </View>
          <View style={styles.row}>
            <NumField label="Chambres" value={form.bedrooms} onChange={(v) => set("bedrooms", v)} />
            <NumField label="Lits" value={form.beds} onChange={(v) => set("beds", v)} />
            <NumField label="Sdb" value={form.bathrooms} onChange={(v) => set("bathrooms", v)} />
          </View>
        </View>
      )}

      {/* Étape 1 : Équipements */}
      {step === 1 && (
        <View style={{ gap: 16 }}>
          <View>
            <Text style={styles.sectionLabel}>Équipements proposés</Text>
            <View style={styles.chips}>
              {conforts.map((c) => {
                const on = confortIds.includes(c.id);
                return (
                  <Pressable key={c.id} style={[styles.chip, on && styles.chipOn]} onPress={() => toggleConfort(c.id)}>
                    {on ? <Feather name="check" size={13} color={colors.secondary} /> : null}
                    <Text style={[styles.chipText, on && { color: colors.ink }]}>{c.libelle}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.row}>
            <NumField label="Réduction (%)" value={form.reduction} onChange={(v) => set("reduction", v)} />
            <NumField label="Nuits min. pour réduction" value={form.nbreNuitsLimite} onChange={(v) => set("nbreNuitsLimite", v)} />
          </View>
          <View style={styles.row}>
            <TextField label="Disponible du (AAAA-MM-JJ)" value={form.debutDisponibilite} onChangeText={(v) => set("debutDisponibilite", v)} placeholder="2026-07-01" style={{ flex: 1 }} />
            <TextField label="Jusqu'au (AAAA-MM-JJ)" value={form.finDisponibilite} onChangeText={(v) => set("finDisponibilite", v)} placeholder="2026-12-31" style={{ flex: 1 }} />
          </View>
          <View>
            <Text style={styles.sectionLabel}>Dates indisponibles</Text>
            <BlockedDatesCalendar value={disabledDates} onChange={setDisabledDates} />
          </View>
        </View>
      )}

      {/* Étape 2 : Photos */}
      {step === 2 && (
        <View style={{ gap: 14 }}>
          <Pressable style={styles.uploadBox} onPress={pickImages} disabled={uploading}>
            <Feather name={uploading ? "loader" : "upload-cloud"} size={26} color={colors.secondary} />
            <Text style={styles.uploadText}>{uploading ? "Téléversement…" : "Choisir des photos (galerie)"}</Text>
          </Pressable>

          <View style={styles.urlRow}>
            <TextInput style={styles.urlInput} value={photoUrl} onChangeText={setPhotoUrl} placeholder="…ou collez l'URL d'une image (https://…)" placeholderTextColor={colors.muted} autoCapitalize="none" />
            <Pressable style={styles.urlBtn} onPress={addPhotoByUrl}><Text style={styles.urlBtnText}>Ajouter</Text></Pressable>
          </View>
          <Text style={styles.hint}>Stockage désactivé ? Référencez une image par son URL.</Text>

          {photos.length > 0 && (
            <View style={styles.photoGrid}>
              {photos.map((p, i) => (
                <View key={`${p.url}-${i}`} style={[styles.photoItem, i === coverIndex && styles.photoCover]}>
                  <RemoteImage source={{ uri: p.url }} style={styles.photoImg} />
                  <Pressable style={styles.coverBtn} onPress={() => setCoverIndex(i)}>
                    <Feather name="star" size={11} color={i === coverIndex ? colors.secondary : colors.white} />
                    <Text style={[styles.coverText, i === coverIndex && { color: colors.secondary }]}>
                      {i === coverIndex ? "Couverture" : "Définir"}
                    </Text>
                  </Pressable>
                  <Pressable style={styles.delBtn} onPress={() => removePhoto(i)}>
                    <Feather name="x" size={13} color={colors.white} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}

        </View>
      )}

      {/* Étape 3 : Documents (point 13) */}
      {step === 3 && (
        <View style={{ gap: 14 }}>
          <PropertyDocuments
            ownerUid={user.uid}
            propertyId={docPropertyId}
            docs={docs}
            onChange={changeDocs}
            loading={docsLoading}
            error={docsError}
          />
          <View style={styles.summary}>
            <Text style={styles.summaryText}>
              Récap : <Text style={styles.summaryStrong}>{form.title || "Sans titre"}</Text> ·{" "}
              {form.price ? formatPrice(form.price) : "prix non défini"} / nuit · {confortIds.length} équipement(s) · {photos.length} photo(s) · {Object.keys(docs).length} document(s)
            </Text>
          </View>
          {canSubmit ? (
            <Pressable
              style={styles.terms}
              onPress={() => setTermsAccepted((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: termsAccepted }}
            >
              <Feather name={termsAccepted ? "check-square" : "square"} size={20} color={termsAccepted ? colors.secondary : colors.muted} />
              <Text style={styles.termsText}>
                J'accepte les{" "}
                <Text style={styles.termsLink} onPress={() => WebBrowser.openBrowserAsync(`${API_BASE_URL}/conditions-generales`)}>conditions générales</Text>
                {" "}et la{" "}
                <Text style={styles.termsLink} onPress={() => WebBrowser.openBrowserAsync(`${API_BASE_URL}/conditions-generales#annulations`)}>politique d'annulation</Text>
                {" "}de Kapo, dont le remboursement intégral du locataire qui annule dans les délais ({CANCELLATION.villaHours} h avant l'arrivée pour une villa, {CANCELLATION.defaultHours} h pour les autres logements).
              </Text>
            </Pressable>
          ) : null}
          {canSubmit ? (
            <Text style={styles.hint}>
              « Soumettre pour validation » transmet l'annonce à l'équipe Kapo, qui vérifie le logement et les documents avant de la publier. Vous serez prévenu dès sa mise en ligne.
            </Text>
          ) : null}
        </View>
      )}

      {/* Navigation */}
      <View style={styles.nav}>
        <Pressable style={[styles.navBtn, (step === 0 || busy) && { opacity: 0.4 }]} onPress={prev} disabled={step === 0 || busy}>
          <Feather name="arrow-left" size={16} color={colors.navy} />
          <Text style={styles.navBtnText}>Précédent</Text>
        </Pressable>

        {!isLast ? (
          <Pressable style={[styles.nextBtn, busy && { opacity: 0.5 }]} onPress={next} disabled={busy}>
            <Text style={styles.nextBtnText}>Suivant</Text>
            <Feather name="arrow-right" size={16} color={colors.white} />
          </Pressable>
        ) : null}
      </View>

      {/* Actions d'enregistrement, mêmes règles que le formulaire du site. */}
      <View style={styles.actions}>
        {/* Annonce validée (ou déjà en ligne) : hors ligne / en ligne sans nouvelle analyse. */}
        {managed && isLast && wasPublished ? (
          <Button title="Mettre hors ligne" variant="outline" onPress={() => submit("offline")}
            loading={saving === "offline"} disabled={busy} />
        ) : null}
        {managed && isLast && !wasPublished ? (
          <Button title={saving === "online" ? "Mise en ligne…" : "Enregistrer et remettre en ligne"} variant="host"
            onPress={() => submit("online")} loading={saving === "online"} disabled={busy} />
        ) : null}
        {/* « Enregistrer » sans changer l'état : à chaque étape en édition (HOT-05),
            et seule action pour une annonce en analyse ou masquée. */}
        {isEdit && (!isLast || !canSubmit) ? (
          <Button title={saving === "keep" ? "Enregistrement…" : "Enregistrer"}
            variant={isLast && !(managed && !wasPublished) ? "host" : "outline"}
            onPress={() => submit("keep")} loading={saving === "keep"} disabled={busy} />
        ) : null}
        {/* Nouvelle annonce : le brouillon s'enregistre à toute étape. */}
        {!isEdit ? (
          <Button title="Enregistrer le brouillon" variant="outline" onPress={() => submit("draft")}
            loading={saving === "draft"} disabled={busy} />
        ) : null}
        {isEdit && canSubmit && isLast ? (
          <Button title="Enregistrer le brouillon" variant="outline" onPress={() => submit("keep")}
            loading={saving === "keep"} disabled={busy} />
        ) : null}
        {canSubmit && isLast ? (
          <Button title={saving === "submit" ? "Envoi…" : "Soumettre pour validation"} variant="host"
            onPress={() => submit("submit")} loading={saving === "submit"} disabled={busy || docsLoading} />
        ) : null}
      </View>
    </ScrollView>
  );
}

function NumField({ label, value, onChange }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.numInput} value={String(value)} onChangeText={onChange} keyboardType="numeric" placeholderTextColor={colors.muted} />
    </View>
  );
}

const styles = StyleSheet.create({
  terms: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  termsText: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink },
  termsLink: { fontFamily: fonts.bodyMedium, color: colors.primaryStrong, textDecorationLine: "underline" },
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  muted: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  stepper: { flexDirection: "row", alignItems: "center", marginBottom: 18 },
  stepItem: { flexDirection: "row", alignItems: "center", flexGrow: 1, flexShrink: 1 },
  stepDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#e5e7eb", alignItems: "center", justifyContent: "center" },
  stepDotActive: { backgroundColor: colors.secondary },
  stepNum: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.muted },
  stepLabel: { marginLeft: 6, fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted },
  stepBar: { flex: 1, height: 2, backgroundColor: "#e5e7eb", marginHorizontal: 6 },
  error: { backgroundColor: "#FEF2F2", color: colors.danger, fontFamily: fonts.body, fontSize: 13, borderRadius: radius.kapo, padding: 12, marginBottom: 12 },
  label: { fontFamily: fonts.bodySemiBold, fontSize: 12.5, color: colors.ink, marginBottom: 5 },
  sectionLabel: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.navy, marginBottom: 10 },
  row: { flexDirection: "row", gap: 10 },
  textarea: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.kapo, padding: 12, minHeight: 96,
    fontFamily: fonts.body, fontSize: 14, color: colors.ink, backgroundColor: colors.white,
  },
  numInput: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.kapo, paddingHorizontal: 12, height: 46,
    fontFamily: fonts.body, fontSize: 14, color: colors.ink, backgroundColor: colors.white,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 8,
  },
  chipOn: { borderColor: colors.secondary, backgroundColor: "#FFF8EF" },
  chipText: { fontFamily: fonts.body, fontSize: 12.5, color: colors.muted },
  uploadBox: {
    alignItems: "center", justifyContent: "center", gap: 8,
    borderWidth: 2, borderColor: colors.border, borderStyle: "dashed", borderRadius: radius.kapo, paddingVertical: 28,
  },
  uploadText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.muted },
  urlRow: { flexDirection: "row", gap: 8 },
  urlInput: {
    flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.kapo, paddingHorizontal: 12, height: 46,
    fontFamily: fonts.body, fontSize: 13, color: colors.ink, backgroundColor: colors.white,
  },
  urlBtn: { borderWidth: 1, borderColor: colors.secondary, borderRadius: radius.kapo, paddingHorizontal: 16, justifyContent: "center" },
  urlBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.secondary },
  hint: { fontFamily: fonts.body, fontSize: 11.5, color: colors.muted },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photoItem: { width: "31.5%", aspectRatio: 4 / 3, borderRadius: 8, overflow: "hidden", borderWidth: 2, borderColor: colors.border },
  photoCover: { borderColor: colors.secondary },
  photoImg: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  coverBtn: {
    position: "absolute", left: 4, top: 4, flexDirection: "row", alignItems: "center", gap: 3,
    backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2,
  },
  coverText: { fontFamily: fonts.bodySemiBold, fontSize: 9, color: colors.white },
  delBtn: { position: "absolute", right: 4, top: 4, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 999, padding: 4 },
  summary: { backgroundColor: colors.surface, borderRadius: radius.kapo, padding: 12 },
  summaryText: { fontFamily: fonts.body, fontSize: 12.5, color: colors.muted, lineHeight: 18 },
  summaryStrong: { fontFamily: fonts.bodySemiBold, color: colors.ink },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 22 },
  actions: { gap: 10, marginTop: 14 },
  stateRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  notice: { marginBottom: 12 },
  navBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 8 },
  navBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.navy },
  nextBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: colors.secondary, borderRadius: radius.kapo, paddingHorizontal: 22, height: 46, justifyContent: "center",
  },
  nextBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.white },
});

// Justificatifs de l'hôte (recette 02/12/2026, point 13) : copies scannées
// déposées dans Storage sous `verifications/<uid>/` (privé : propriétaire et
// admins, cf. storage.rules du site) et décrites dans la collection
// `hostDocuments` (cf. firestore.rules du site). La pièce d'identité (scope
// "host") vaut pour toutes les annonces de l'hôte : propertyId null.
// Adaptation de src/lib/data/hostDocuments.js du site : mêmes chemins, mêmes
// champs de métadonnée et mêmes contrôles. En React Native, le fichier choisi
// (expo-document-picker ou expo-image-picker) arrive sous la forme
// { uri, name, type, size } et part en Blob via readUriAsBlob, comme les photos.
import {
  collection, doc, setDoc, deleteDoc, getDocs, query, where, serverTimestamp,
} from "firebase/firestore";
import { ref, uploadBytes, deleteObject } from "firebase/storage";
import { getHostDocumentLink } from "@/lib/api";
import * as WebBrowser from "expo-web-browser";
import { db, storage } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/constants";
import { HOST_DOCUMENTS } from "@/lib/contact";
import { storageErrorMessage, readUriAsBlob } from "@/lib/storage";

// Plafond et formats alignés sur storage.rules (isDocumentUpload).
export const DOCUMENT_MAX_SIZE = 10 * 1024 * 1024;
// Types proposés par le sélecteur de fichiers (expo-document-picker).
export const DOCUMENT_PICKER_TYPES = [
  "application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif",
];
const DOCUMENT_TYPE = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/;
const TYPE_BY_EXT = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  webp: "image/webp", heic: "image/heic", heif: "image/heif",
};

export const REQUIRED_DOCUMENTS = HOST_DOCUMENTS.filter((d) => d.required);

function assertReady() {
  if (!db || !storage) throw new Error("Firebase n'est pas configuré (voir CLAUDE.md).");
}

// Type MIME d'un fichier choisi : celui du sélecteur s'il est reconnu, sinon
// déduit de l'extension (certains Android renvoient application/octet-stream).
export function documentContentType(file) {
  const declared = (file?.type || "").toLowerCase();
  if (DOCUMENT_TYPE.test(declared)) return declared;
  const ext = (file?.name || file?.uri || "").split("?")[0].split(".").pop()?.toLowerCase();
  return TYPE_BY_EXT[ext] || declared;
}

// Contrôle avant envoi : message lisible plutôt qu'un refus brut de Storage.
export function documentFileError(file) {
  if (!file?.uri) return "Aucun fichier sélectionné.";
  if (!DOCUMENT_TYPE.test(documentContentType(file))) return "Format non accepté : envoyez un PDF, un JPG ou un PNG.";
  if (file.size != null && file.size >= DOCUMENT_MAX_SIZE) return "Fichier trop volumineux : 10 Mo maximum.";
  return "";
}

// Message d'échec d'envoi : ceux de lib/storage parlent de photos.
function uploadErrorMessage(e) {
  switch (e?.code) {
    case "storage/unauthorized":
      return "Envoi refusé : envoyez un PDF, un JPG ou un PNG de moins de 10 Mo.";
    case "storage/unauthenticated":
    case "storage/canceled":
    case "storage/retry-limit-exceeded":
      return storageErrorMessage(e);
    default:
      return "L'envoi du document a échoué. Réessayez dans un instant.";
  }
}

// Tous les justificatifs d'un hôte (pièce d'identité et documents de toutes ses
// annonces), du plus récent au plus ancien. Une seule clause d'égalité : pas
// d'index composite, et la requête respecte la règle de lecture (ownerId).
export async function listHostDocuments(ownerId) {
  assertReady();
  const snap = await getDocs(query(collection(db, COLLECTIONS.HOST_DOCUMENTS), where("ownerId", "==", ownerId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

// Documents utiles à une annonce : pièce d'identité de l'hôte et documents
// propres à l'annonce. Retourne { [type]: document le plus récent }.
export function documentsForProperty(all, propertyId) {
  const byType = {};
  for (const d of all) {
    const def = HOST_DOCUMENTS.find((x) => x.key === d.type);
    if (!def) continue;
    const matches = def.scope === "host" ? d.propertyId == null : d.propertyId === propertyId;
    if (matches && !byType[d.type]) byType[d.type] = d;
  }
  return byType;
}

export async function listPropertyDocuments(ownerId, propertyId) {
  return documentsForProperty(await listHostDocuments(ownerId), propertyId);
}

// Documents requis absents (définitions de HOST_DOCUMENTS).
export function missingRequiredDocuments(byType) {
  return REQUIRED_DOCUMENTS.filter((d) => !byType[d.key]);
}

// Envoie un justificatif et enregistre sa métadonnée. `propertyId` est ignoré
// pour un document de scope "host". `file` : { uri, name, type, size }.
// Retourne la métadonnée créée.
export async function uploadHostDocument(uid, { type, propertyId, file }) {
  assertReady();
  const def = HOST_DOCUMENTS.find((d) => d.key === type);
  if (!def) throw new Error("Type de document inconnu.");
  const invalid = documentFileError(file);
  if (invalid) throw new Error(invalid);

  const contentType = documentContentType(file);
  const blob = await readUriAsBlob(file.uri, "Lecture du document impossible.");
  if (blob.size >= DOCUMENT_MAX_SIZE) {
    blob.close?.();
    throw new Error("Fichier trop volumineux : 10 Mo maximum.");
  }

  const metaRef = doc(collection(db, COLLECTIONS.HOST_DOCUMENTS));
  const safeName = (file.name || "document").replace(/[^a-zA-Z0-9.\-_]/g, "_").slice(-120);
  const path = `verifications/${uid}/${Date.now().toString(36)}-${type}-${safeName}`;
  const objectRef = ref(storage, path);
  try {
    await uploadBytes(objectRef, blob, { contentType });
  } catch (e) {
    console.warn("[documents] envoi échoué :", e?.code || e?.message);
    throw new Error(uploadErrorMessage(e));
  } finally {
    blob.close?.();
  }

  const meta = {
    ownerId: uid,
    propertyId: def.scope === "host" ? null : propertyId,
    type,
    fileName: (file.name || safeName).slice(0, 300),
    path,
    contentType,
    size: blob.size || file.size || 0,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(metaRef, meta);
  } catch (e) {
    // Métadonnée refusée : le fichier envoyé ne serait référencé nulle part.
    await deleteObject(objectRef).catch(() => {});
    throw e;
  }
  return { id: metaRef.id, ...meta, createdAt: { seconds: Math.floor(Date.now() / 1000) } };
}

// Supprime un justificatif : la métadonnée d'abord (c'est elle qui compte pour
// la validation), puis le fichier (silencieux s'il est déjà absent).
export async function deleteHostDocument(document) {
  assertReady();
  await deleteDoc(doc(db, COLLECTIONS.HOST_DOCUMENTS, document.id));
  if (document.path) await deleteObject(ref(storage, document.path)).catch(() => {});
}

// Supprime les documents propres à une annonce (à la suppression de celle-ci).
// La pièce d'identité, commune aux annonces de l'hôte, est conservée.
export async function deletePropertyDocuments(ownerId, propertyId) {
  const all = await listHostDocuments(ownerId);
  await Promise.all(all.filter((d) => d.propertyId === propertyId).map(deleteHostDocument));
}

// Lien de consultation (URL signée par jeton Storage).
export async function documentUrl(document) {
  assertReady();
  const { url } = await getHostDocumentLink(document.id);
  return url;
}

// Ouvre un justificatif dans le navigateur intégré (PDF ou image).
export async function openHostDocument(document) {
  let url;
  try {
    url = await documentUrl(document);
  } catch (e) {
    throw new Error(e?.code === "storage/unauthorized"
      ? "Accès au document refusé."
      : "Le document n'a pas pu être ouvert. Réessayez dans un instant.");
  }
  await WebBrowser.openBrowserAsync(url);
}

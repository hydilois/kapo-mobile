// Upload d'images vers Firebase Storage (mobile).
// Adaptation de src/lib/storage.js du web : en React Native on reçoit une URI
// locale (expo-image-picker) qu'on convertit en Blob avant uploadBytes.
// Storage exige une facturation active : sans elle, l'envoi échoue avec un
// message en français (storageErrorMessage), comme sur le web.
import { storage } from "@/lib/firebase/client";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";

const MAX_SIZE = 5 * 1024 * 1024; // 5 Mo

// Sous Hermes/RN, `fetch(uri).blob()` produit un blob que le SDK Firebase ne
// sait pas réuploader (« Creating blobs from 'ArrayBuffer'… not supported »).
// XMLHttpRequest renvoie un blob natif RN compatible avec uploadBytes.
// Exportée pour les justificatifs de l'hôte (src/lib/data/hostDocuments.js).
export function readUriAsBlob(uri, failMessage = "Lecture du fichier impossible.") {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => resolve(xhr.response);
    xhr.onerror = () => reject(new Error(failMessage));
    xhr.responseType = "blob";
    xhr.open("GET", uri, true);
    xhr.send(null);
  });
}

async function uriToBlob(uri) {
  const blob = await readUriAsBlob(uri, "Lecture de l'image impossible.");
  if (blob.size > MAX_SIZE) throw new Error("Image trop volumineuse (max 5 Mo).");
  return blob;
}

// Formats acceptés, alignés sur storage.rules (SEC-19) : le SVG est exclu.
// Le type vient du blob ; s'il est absent ou générique, on le déduit de
// l'extension. Tout autre format est refusé avant l'envoi, avec un message clair.
const IMAGE_TYPE = /^image\/(jpeg|png|webp|avif|gif|heic|heif)$/;
const TYPE_BY_EXT = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  avif: "image/avif", gif: "image/gif", heic: "image/heic", heif: "image/heif",
};
function imageContentType(blob, ext) {
  if (IMAGE_TYPE.test(blob.type || "")) return blob.type;
  const byExt = TYPE_BY_EXT[ext];
  if (byExt) return byExt;
  throw new Error("Format non accepté : JPEG, PNG, WebP, AVIF, GIF ou HEIC.");
}

// Envoi et URL publique. Le message brut de Firebase (anglais, nom du bucket,
// lien de tarification) reste dans la console ; l'écran reçoit un message
// en français.
async function sendImage(path, blob, contentType) {
  const objectRef = ref(storage, path);
  try {
    await uploadBytes(objectRef, blob, { contentType });
    const url = await getDownloadURL(objectRef);
    return { url, path };
  } catch (e) {
    console.warn("[storage] envoi échoué :", e?.code || e?.message);
    throw new Error(storageErrorMessage(e));
  }
}

// Même table que src/lib/storage.js du site.
export function storageErrorMessage(err) {
  switch (err?.code) {
    case "storage/quota-exceeded":
    case "storage/server-file-wrong-size":
      return "L'envoi de photos est momentanément indisponible. Réessayez plus tard ou contactez le support Kapo.";
    case "storage/unauthenticated":
      return "Votre session a expiré : reconnectez-vous puis réessayez.";
    case "storage/unauthorized":
      return "Vous n'avez pas l'autorisation d'envoyer cette image.";
    case "storage/canceled":
      return "Envoi annulé.";
    case "storage/retry-limit-exceeded":
      return "La connexion est trop lente ou a été interrompue : réessayez.";
    default:
      return "L'envoi de la photo a échoué. Réessayez dans un instant.";
  }
}

function stamp() {
  return Date.now().toString(36);
}

// Téléverse une photo de profil et retourne { url, path }.
export async function uploadUserAvatar(uid, uri) {
  if (!storage) throw new Error("L'envoi de photos n'est pas disponible pour le moment.");
  const blob = await uriToBlob(uri);
  const ext = (uri.split(".").pop() || "jpg").toLowerCase().slice(0, 4);
  const path = `users/${uid}/${stamp()}-avatar.${ext}`;
  return sendImage(path, blob, imageContentType(blob, ext));
}

// Téléverse une photo d'annonce et retourne { url, path }.
export async function uploadPropertyImage(uid, uri) {
  if (!storage) throw new Error("L'envoi de photos n'est pas disponible pour le moment.");
  const blob = await uriToBlob(uri);
  const ext = (uri.split(".").pop() || "jpg").toLowerCase().slice(0, 4);
  const path = `properties/${uid}/${stamp()}-${Math.round(Math.random() * 1e6)}.${ext}`;
  return sendImage(path, blob, imageContentType(blob, ext));
}

// Supprime un objet Storage à partir de son chemin (silencieux si absent).
export async function deleteStorageObject(path) {
  if (!storage || !path) return;
  try {
    await deleteObject(ref(storage, path));
  } catch {
    /* objet déjà absent : on ignore */
  }
}

// Upload d'images vers Firebase Storage (mobile).
// Adaptation de src/lib/storage.js du web : en React Native on reçoit une URI
// locale (expo-image-picker) qu'on convertit en Blob avant uploadBytes.
// ⚠️ Storage nécessite le forfait Blaze : si non activé sur le projet,
// l'upload échoue avec un message explicite (comme sur le web).
import { storage } from "@/lib/firebase/client";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";

const MAX_SIZE = 5 * 1024 * 1024; // 5 Mo

// Sous Hermes/RN, `fetch(uri).blob()` produit un blob que le SDK Firebase ne
// sait pas réuploader (« Creating blobs from 'ArrayBuffer'… not supported »).
// XMLHttpRequest renvoie un blob natif RN compatible avec uploadBytes.
async function uriToBlob(uri) {
  const blob = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => resolve(xhr.response);
    xhr.onerror = () => reject(new Error("Lecture de l'image impossible."));
    xhr.responseType = "blob";
    xhr.open("GET", uri, true);
    xhr.send(null);
  });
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

function stamp() {
  return Date.now().toString(36);
}

// Téléverse une photo de profil et retourne { url, path }.
export async function uploadUserAvatar(uid, uri) {
  if (!storage) throw new Error("Firebase Storage non configuré.");
  const blob = await uriToBlob(uri);
  const ext = (uri.split(".").pop() || "jpg").toLowerCase().slice(0, 4);
  const path = `users/${uid}/${stamp()}-avatar.${ext}`;
  const objectRef = ref(storage, path);
  await uploadBytes(objectRef, blob, { contentType: imageContentType(blob, ext) });
  const url = await getDownloadURL(objectRef);
  return { url, path };
}

// Téléverse une photo d'annonce et retourne { url, path }.
export async function uploadPropertyImage(uid, uri) {
  if (!storage) throw new Error("Firebase Storage non configuré.");
  const blob = await uriToBlob(uri);
  const ext = (uri.split(".").pop() || "jpg").toLowerCase().slice(0, 4);
  const path = `properties/${uid}/${stamp()}-${Math.round(Math.random() * 1e6)}.${ext}`;
  const objectRef = ref(storage, path);
  await uploadBytes(objectRef, blob, { contentType: imageContentType(blob, ext) });
  const url = await getDownloadURL(objectRef);
  return { url, path };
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

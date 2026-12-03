// Gestion des annonces de l'hôte connecté (côté client, autorisé par les règles
// Firestore : create si connecté, update/delete si agentId == uid).

import {
  collection, addDoc, setDoc, updateDoc, deleteDoc, doc, getDoc, getDocs,
  query, where, serverTimestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { COLLECTIONS, PROPERTY_STATUS } from "@/lib/constants";
import { slugify } from "@/lib/utils";
import { revalidateCatalog } from "@/lib/api";

function assertDb() {
  if (!db) throw new Error("Firebase n'est pas configuré (voir CLAUDE.md).");
}

// Identifiant d'une annonce pas encore enregistrée : le formulaire le génère
// à l'ouverture pour y rattacher les justificatifs envoyés avant le premier
// enregistrement (hostDocuments.propertyId).
// Sans base (rendu serveur, démo) : null, createProperty génère alors l'id.
export function newPropertyId() {
  return db ? doc(collection(db, COLLECTIONS.PROPERTIES)).id : null;
}

// Crée une annonce, jamais en ligne d'emblée (recette 02/12/2026, point 14) :
// brouillon (« En cours ») ou, avec `submit`, soumise à l'analyse de l'équipe
// Kapo (« En attente »). `id` : identifiant réservé par newPropertyId().
export async function createProperty(uid, data, { submit = false, id } = {}) {
  assertDb();
  const ref = id ? doc(db, COLLECTIONS.PROPERTIES, id) : doc(collection(db, COLLECTIONS.PROPERTIES));
  await setDoc(ref, {
    ...normalize(data),
    agentId: uid,
    slug: slugify(data.title || ""),
    status: submit ? PROPERTY_STATUS.REVIEW : PROPERTY_STATUS.PENDING,
    // Soumission : la case « J'accepte les CGU et la politique d'annulation »
    // est cochée (formulaire), d'où termsAcceptedAt.
    ...(submit ? { submittedAt: serverTimestamp(), termsAcceptedAt: serverTimestamp() } : {}),
    isComplete: true,
    isPublished: false,
    rating: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  // Le créateur d'une annonce devient hôte
  await markUserAsHost(uid);
  return ref.id;
}

// Met à jour une annonce. `transition` change son état en plus des champs :
//   undefined : statut et mise en ligne conservés (édition simple) ;
//   "draft"   : brouillon, hors catalogue (annonce pas encore validée) ;
//   "submit"  : soumise à l'analyse de Kapo, hors catalogue ;
//   "offline" / "online" : annonce validée retirée ou remise en ligne par
//               l'hôte, sans nouvelle analyse (refusé par les règles sinon).
export async function updateProperty(id, data, { transition } = {}) {
  assertDb();
  const patch = {
    ...normalize(data),
    ...transitionPatch(transition),
    slug: slugify(data.title || ""),
    updatedAt: serverTimestamp(),
  };
  await updateDoc(doc(db, COLLECTIONS.PROPERTIES, id), patch).catch(moderationError(transition === "online"));
  revalidateCatalog(id);
}

function transitionPatch(transition) {
  switch (transition) {
    case "draft":
      return { isPublished: false, status: PROPERTY_STATUS.PENDING };
    case "submit":
      return {
        isPublished: false, status: PROPERTY_STATUS.REVIEW,
        submittedAt: serverTimestamp(), termsAcceptedAt: serverTimestamp(),
      };
    case "offline":
      return { isPublished: false };
    case "online":
      return { isPublished: true };
    default:
      return {};
  }
}

// Mise hors ligne / remise en ligne d'une annonce validée par l'hôte : le
// statut « Validé » est conservé, aucune nouvelle analyse n'est demandée.
export async function setPublished(id, published) {
  assertDb();
  await updateDoc(doc(db, COLLECTIONS.PROPERTIES, id), {
    isPublished: published,
    updatedAt: serverTimestamp(),
  }).catch(moderationError(published));
  revalidateCatalog(id);
}

// Une annonce masquée par la modération ne peut pas être republiée par l'hôte
// (firestore.rules, SEC-03), et seule une annonce validée par Kapo peut être
// mise en ligne par l'hôte : message lisible au lieu du refus brut.
export const MODERATION_MESSAGE =
  "Cette annonce ne peut pas être mise en ligne : elle a été masquée par l'équipe Kapo ou n'a pas encore été validée. Contactez le support si besoin.";
function moderationError(published) {
  return (e) => {
    if (published === true && e?.code === "permission-denied") throw new Error(MODERATION_MESSAGE);
    throw e;
  };
}

export async function deleteProperty(id) {
  assertDb();
  await deleteDoc(doc(db, COLLECTIONS.PROPERTIES, id));
  revalidateCatalog(id);
}

export async function getProperty(id) {
  assertDb();
  const snap = await getDoc(doc(db, COLLECTIONS.PROPERTIES, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// Duplique une annonce : crée un brouillon (non publié, à soumettre à son
// tour) reprenant ses champs, sans l'état de modération ni de validation.
export async function duplicateProperty(uid, propertyId) {
  assertDb();
  const src = await getProperty(propertyId);
  if (!src) throw new Error("Annonce introuvable.");
  // On retire les champs propres à l'original
  const {
    id, slug, createdAt, updatedAt, rating, ratingCount, isPublished, status, agentId, photoPaths,
    hiddenAt, hiddenReason, reviewNote, reviewedAt, submittedAt, termsAcceptedAt, ...rest
  } = src;
  const title = `${src.title || "Annonce"} (copie)`;
  const ref = await addDoc(collection(db, COLLECTIONS.PROPERTIES), {
    ...normalize(rest),
    title,
    agentId: uid,
    slug: slugify(title),
    status: PROPERTY_STATUS.PENDING,
    isComplete: true,
    isPublished: false,
    rating: 0,
    photoPaths: [], // ne s'approprie pas les objets Storage de l'original
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await markUserAsHost(uid);
  return ref.id;
}

export async function getHostProperties(uid) {
  assertDb();
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.PROPERTIES), where("agentId", "==", uid))
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

export async function markUserAsHost(uid) {
  try {
    await updateDoc(doc(db, COLLECTIONS.USERS, uid), {
      isHost: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    /* document utilisateur absent : non bloquant */
  }
}

// Force les champs numériques en nombres.
function normalize(data) {
  const numbers = ["price", "surface", "rooms", "bedrooms", "bathrooms", "beds", "travelers", "reduction", "nbreNuitsLimite"];
  const out = { ...data };
  for (const k of numbers) if (out[k] != null) out[k] = Number(out[k]) || 0;
  // Coordonnées : nombre valide ou null (jamais NaN/chaîne).
  for (const k of ["lat", "lng"]) {
    if (out[k] === "" || out[k] == null || Number.isNaN(Number(out[k]))) out[k] = null;
    else out[k] = Number(out[k]);
  }
  return out;
}

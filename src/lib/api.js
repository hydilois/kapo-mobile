// Appels API authentifiés vers le site Kapo (joint le jeton Firebase).
// Adaptation mobile de src/lib/api.js du web : mêmes fonctions, URLs
// préfixées par API_BASE_URL (le mobile n'a pas de chemin relatif).
import { auth } from "@/lib/firebase/client";
import { API_BASE_URL } from "@/lib/config";

async function authHeaders() {
  const user = auth?.currentUser;
  if (!user) throw new Error("Vous devez être connecté.");
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

async function handle(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Une erreur est survenue.");
  return data;
}

const url = (path) => `${API_BASE_URL}${path}`;

// Connexion via le proxy serveur (throttling + contrôle bannissement).
// Pas d'en-tête d'auth : on n'est pas encore connecté. Renvoie { token } (jeton
// personnalisé) ou lève une erreur portant code/retryAfter/attemptsLeft.
export async function loginApi({ email, password }) {
  const res = await fetch(url("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Connexion impossible.");
    err.code = data.code;
    err.retryAfter = data.retryAfter;
    err.attemptsLeft = data.attemptsLeft;
    throw err;
  }
  return data; // { token }
}

export async function createReservation({ propertyId, arrivee, depart }) {
  const res = await fetch(url("/api/reservations"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ propertyId, arrivee, depart }),
  });
  return handle(res); // { reservation }
}

// --- PayUnit (Mobile Money, checkout hébergé) ---
export async function initiatePayunitPayment({ reservationId }) {
  const res = await fetch(url("/api/payments/payunit"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ reservationId }),
  });
  return handle(res); // { url, simulated }
}

export async function confirmPayunitPayment({ reservationId }) {
  const res = await fetch(
    url(`/api/payments/payunit/confirm?reservationId=${encodeURIComponent(reservationId)}`),
    { headers: await authHeaders() }
  );
  return handle(res); // { status }
}

// --- Stripe ---
export async function initiateStripePayment({ reservationId }) {
  const res = await fetch(url("/api/payments/stripe"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ reservationId }),
  });
  return handle(res); // { url, simulated }
}

export async function confirmStripePayment({ reservationId, sessionId }) {
  const res = await fetch(
    url(
      `/api/payments/stripe/confirm?reservationId=${encodeURIComponent(reservationId)}&session_id=${encodeURIComponent(sessionId)}`
    ),
    { headers: await authHeaders() }
  );
  return handle(res); // { status }
}

// --- PayPal ---
export async function initiatePaypalPayment({ reservationId }) {
  const res = await fetch(url("/api/payments/paypal"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ reservationId }),
  });
  return handle(res); // { url, simulated }
}

export async function capturePaypalPayment({ reservationId, token }) {
  const res = await fetch(
    url(
      `/api/payments/paypal/capture?reservationId=${encodeURIComponent(reservationId)}&token=${encodeURIComponent(token)}`
    ),
    { headers: await authHeaders() }
  );
  return handle(res); // { status }
}

// --- Annulation par le voyageur d'une réservation non payée ---
export async function cancelReservationApi({ reservationId }) {
  const res = await fetch(url("/api/reservations/cancel"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ reservationId }),
  });
  return handle(res); // { status: "Annulée" }
}

// --- Décision hôte sur une réservation reçue (accepter/refuser) ---
// Met à jour le statut + notifie + e-mail le voyageur (côté serveur).
export async function decideReservationApi({ reservationId, accept }) {
  const res = await fetch(url("/api/reservations/decision"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ reservationId, accept }),
  });
  return handle(res); // { status }
}

// --- Vérification e-mail (Resend) ---
export async function sendVerificationEmail() {
  const res = await fetch(url("/api/auth/send-verification"), {
    method: "POST",
    headers: await authHeaders(),
  });
  return handle(res); // { sent, simulated } | { alreadyVerified }
}

// --- Signalement d'annonce : le serveur l'enregistre et alerte les admins ---
export async function notifyAdminReport({ propertyId, propertyTitle, reason, details }) {
  const res = await fetch(url("/api/reports"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ propertyId, propertyTitle, reason, details }),
  });
  return handle(res);
}

// --- Avis vérifié (réservé aux voyageurs ayant séjourné) ---
export async function createReviewApi({ propertyId, content, rating }) {
  const res = await fetch(url("/api/reviews"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ propertyId, content, rating }),
  });
  return handle(res); // { id, rating, ratingCount }
}

// --- Vérification du téléphone (OTP SMS) ---
export async function sendPhoneCodeApi({ phoneNumber }) {
  const res = await fetch(url("/api/auth/phone/send-code"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ phoneNumber }),
  });
  return handle(res); // { sent, simulated, phone }
}

export async function verifyPhoneCodeApi({ code }) {
  const res = await fetch(url("/api/auth/phone/verify"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ code }),
  });
  return handle(res); // { verified, phone }
}

// --- Messagerie hôte ↔ voyageur ---
export async function sendMessageApi({ convId, propertyId, content }) {
  const res = await fetch(url("/api/messages"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ convId, propertyId, content }),
  });
  return handle(res); // { conversationId, messageId }
}

export async function markConversationReadApi({ convId }) {
  const res = await fetch(url("/api/messages/read"), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ convId }),
  });
  return handle(res); // { ok }
}

// Invalide le cache du catalogue public du site après une mise en ligne, une
// mise hors ligne ou une suppression d'annonce (sinon ~60 s de délai).
// Best-effort, comme sur le web : un échec n'empêche rien.
export async function revalidateCatalog(propertyId) {
  try {
    await fetch(url("/api/revalidate"), {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ propertyId: propertyId || null }),
    });
  } catch {
    /* silencieux */
  }
}

// Lien signé (5 min) d'un justificatif d'hôte, vérifié par le serveur
// (propriétaire ou admin) : pas de lien permanent getDownloadURL (parité site).
export async function getHostDocumentLink(documentId) {
  const res = await fetch(url(`/api/host-documents/${encodeURIComponent(documentId)}`), {
    headers: await authHeaders(),
  });
  return handle(res); // { url }
}

// --- Suppression de son compte (App Store 5.1.1 v, Google Play) ---
// Ce qui empêche encore la suppression : { blockers: [...] }.
export async function accountDeletionStatusApi() {
  const res = await fetch(url("/api/account/delete"), { headers: await authHeaders() });
  return handle(res);
}

// À appeler juste après reauthenticate() : le serveur exige un jeton émis
// après une saisie récente du mot de passe (auth_time).
export async function deleteAccountApi() {
  const user = auth?.currentUser;
  if (!user) throw new Error("Vous devez être connecté.");
  const token = await user.getIdToken(true);
  const res = await fetch(url("/api/account/delete"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  return handle(res);
}

// Constantes métier reprises du projet Symfony source.

// Noms des collections Firestore
export const COLLECTIONS = {
  USERS: "users",
  PROPERTIES: "properties",
  RESERVATIONS: "reservations",
  COMMENTS: "comments",
  CATEGORIES: "categories",
  TOWNS: "towns",
  REGIONS: "regions",
  DEPARTMENTS: "departments",
  CONFORTS: "conforts", // équipements
  TESTIMONIALS: "testimonials",
  PAYMENT_METHODS: "paymentMethods",
  NOTIFICATIONS: "notifications",
  FAVORITES: "favorites",
  BANK: "bank", // configuration paiement globale (singleton)
  REPORTS: "reports", // signalements d'annonces
  PAYOUTS: "payouts", // versements dus aux hôtes
  CONVERSATIONS: "conversations", // fils de discussion hôte ↔ voyageur
  MESSAGES: "messages", // messages d'un fil de discussion
  HOST_DOCUMENTS: "hostDocuments", // justificatifs de l'hôte (métadonnées, fichiers privés dans Storage)
};

// Nombre maximum de personnes par logement, tous types confondus (retour client
// du 11/12/2026).
export const MAX_TRAVELERS = 20;

// Statuts d'un versement à l'hôte (payout).
// Cycle : À venir (séquestre) → À verser (libéré, prêt à payer) → Versé.
export const PAYOUT_STATUS = {
  UPCOMING: "À venir",
  DUE: "À verser",
  PAID: "Versé",
  FAILED: "Échec",
  CANCELLED: "Annulé",
};

// Commission Kapo par défaut (%) si non définie dans bank/default.commissionRate.
export const DEFAULT_COMMISSION_RATE = 12;

// Motifs de signalement / masquage d'annonce
export const REPORT_REASONS = [
  "Annonce frauduleuse / arnaque",
  "Photos trompeuses ou volées",
  "Logement inexistant",
  "Contenu inapproprié",
  "Prix ou informations erronés",
  "Autre",
];

// Rôles utilisateur (cf. User::roles dans Symfony)
export const ROLES = {
  USER: "ROLE_USER",
  HOST: "ROLE_HOST",
  ADMIN: "ROLE_ADMIN",
  SUPER_ADMIN: "ROLE_SUPER_ADMIN",
};

// Types de compte (User::typeCompte)
export const USER_TYPES = ["Propriétaire", "Professionnel du tourisme"];

// Statuts d'une annonce (Property::STATUS). Cycle : En cours (brouillon de
// l'hôte, ou refusée avec un motif reviewNote) → En attente (soumise, analysée
// par Kapo) → Validé (acceptée ; l'hôte peut ensuite la mettre hors ligne et la
// remettre en ligne sans nouvelle analyse).
export const PROPERTY_STATUS = {
  PENDING: "En cours",
  REVIEW: "En attente",
  VALIDATED: "Validé",
};

// Statuts d'une réservation (Reservation::STATUS)
export const RESERVATION_STATUS = {
  SENT: "Envoyée",
  ACCEPTED: "Acceptée",
  REFUSED: "Refusée",
  CANCELLED: "Annulée",
  COMPLETED: "Terminée",
};

// Options de paiement (méthode africaine en premier)
export const PAYMENT_OPTIONS = {
  MOBILE_MONEY: "Mobile Money",
  VISA: "Visa",
  PAYPAL: "Paypal",
  PAYLIB: "Paylib",
};

// Types de moyen de paiement hôte (PaymentMethod::OPTIONS)
export const PAYMENT_METHOD_TYPES = ["Compte Bancaire", "Compte MoMo"];

// État affiché d'une annonce (HOT-08, ADM-05), commun à l'hôte et à l'admin
// (copie de src/lib/constants.js du site). `tone` : ton du badge, `tab` :
// libellé de l'onglet admin du site.
export const LISTING_STATES = {
  review: { tone: "warning", label: "En cours d'analyse", tab: "À valider" },
  published: { tone: "success", label: "Publiée", tab: "Publiées" },
  offline: { tone: "neutral", label: "Hors ligne", tab: "Hors ligne" },
  refused: { tone: "danger", label: "À corriger", tab: "À corriger" },
  draft: { tone: "neutral", label: "En cours d'enregistrement", tab: "Brouillons" },
  hidden: { tone: "danger", label: "Masquée par Kapo", tab: "Masquées par Kapo" },
};

// Priorité : en ligne, masquée par Kapo (date ou motif de masquage), soumise
// à l'analyse, validée mais retirée par l'hôte, refusée (motif reviewNote),
// sinon brouillon.
export function listingState(p) {
  if (p.isPublished) return "published";
  if (p.hiddenAt || p.hiddenReason) return "hidden";
  if (p.status === PROPERTY_STATUS.REVIEW) return "review";
  if (p.status === PROPERTY_STATUS.VALIDATED) return "offline";
  if (p.reviewNote) return "refused";
  return "draft";
}

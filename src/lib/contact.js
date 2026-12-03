// Extrait de src/lib/contact.js du site : la liste des justificatifs demandés à
// un hôte et les délais d'annulation. Copie verbatim, à synchroniser si le site la modifie.

// Documents demandés à un hôte pour publier une annonce (copies scannées ou
// photos, téléversées à l'étape « Documents » du formulaire, visibles par
// l'équipe Kapo seulement). Liste validée par la responsable le 03/12/2026
// (document « Informations KAPO-retour », point 6.4).
// `scope` : "host" pour un document unique par hôte, réutilisé pour toutes ses
// annonces ; "property" pour un document propre à l'annonce. `group` :
// "all" (demandé à tous les hôtes) ou "status" (selon le statut de l'hôte ou
// du logement). `why` : ce que l'équipe Kapo vérifie avec. `legacy` : pièce
// de l'ancienne liste, plus demandée, affichée seulement si elle a été fournie.
// `key` est la valeur stockée (hostDocuments.type), reprise dans
// firestore.rules : ne pas la renommer.
export const HOST_DOCUMENTS = [
  {
    key: "identity",
    label: "Une pièce d'identité en cours de validité (CNI, passeport ou carte de séjour)",
    why: "Vérifier l'identité de l'hôte.",
    scope: "host", group: "all", required: true,
  },
  {
    key: "selfie",
    label: "Un selfie avec la pièce d'identité",
    why: "Confirmer que c'est bien la même personne.",
    scope: "host", group: "all", required: true,
  },
  {
    key: "title",
    label: "Le titre foncier, une attestation de propriété ou le contrat de bail avec l'accord écrit du propriétaire pour la sous-location",
    why: "Prouver que vous pouvez louer le logement.",
    scope: "property", group: "all", required: true,
  },
  {
    key: "address",
    label: "Un justificatif d'adresse du logement (facture ENEO ou Camwater, plan de localisation)",
    why: "Vérifier que le logement existe et où il se trouve.",
    scope: "property", group: "all", required: true,
  },
  {
    key: "rccm",
    label: "Le RCCM de l'entreprise",
    why: "Pour une entreprise (agence, gestionnaire, hôtel).",
    scope: "host", group: "status", required: false,
  },
  {
    key: "niu",
    label: "Le NIU de l'entreprise",
    why: "Pour une entreprise (agence, gestionnaire, hôtel).",
    scope: "host", group: "status", required: false,
  },
  {
    key: "mandate",
    label: "Le pouvoir du signataire",
    why: "Pour une entreprise : la personne qui publie agit en son nom.",
    scope: "host", group: "status", required: false,
  },
  {
    key: "mintoul",
    label: "L'autorisation d'exploitation du ministère du Tourisme (MINTOUL)",
    why: "Pour un hôtel, un motel, une auberge ou un appartement meublé exploité en continu (loi n° 2016/006 du 18 avril 2016).",
    scope: "property", group: "status", required: false,
  },
  { key: "rentIncome", label: "Le justificatif de paiement des revenus locatifs", scope: "property", required: false, legacy: true },
  {
    key: "taxes",
    label: "Les justificatifs d'enregistrement et de paiement des impôts sur les loyers",
    scope: "property", required: false, legacy: true,
  },
  { key: "maintenance", label: "Les documents relatifs à l'entretien du bien", scope: "property", required: false, legacy: true },
];

// Pièces de la liste en vigueur (sans l'ancienne liste).
export const CURRENT_HOST_DOCUMENTS = HOST_DOCUMENTS.filter((d) => !d.legacy);

// Ce qui est demandé à tous les hôtes en plus des pièces à téléverser.
export const HOST_OTHER_REQUIREMENTS = [
  "Des coordonnées de paiement à votre nom (compte MTN Mobile Money ou Orange Money, ou RIB), à enregistrer dans la rubrique « Paiements » de l'espace hôte, pour recevoir vos revenus sans risque de fraude.",
  "L'acceptation des conditions générales et de la politique d'annulation, au moment de soumettre l'annonce.",
];

// Délais d'annulation (extrait de CANCELLATION du site), rappelés au moment
// de soumettre une annonce.
export const CANCELLATION = {
  villaHours: 48,
  defaultHours: 24,
  hostHours: 48,
  refundDelay: "sous 7 jours",
};

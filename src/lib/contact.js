// Extrait de src/lib/contact.js du site : la liste des justificatifs demandés à
// un hôte. Copie verbatim, à synchroniser si le site la modifie.

// Documents demandés à un hôte pour publier une annonce (copies scannées,
// téléversées à l'étape « Documents » du formulaire, visibles par l'équipe Kapo
// seulement). `scope` : "host" pour un document unique par hôte, réutilisé
// pour toutes ses annonces ; "property" pour un document propre à l'annonce.
// `key` est la valeur stockée (hostDocuments.type), reprise dans
// firestore.rules : ne pas la renommer.
export const HOST_DOCUMENTS = [
  { key: "identity", label: "Une pièce d'identité de l'hôte", scope: "host", required: true },
  { key: "title", label: "Le titre de propriété du logement", scope: "property", required: true },
  { key: "rentIncome", label: "Le justificatif de paiement des revenus locatifs", scope: "property", required: false },
  {
    key: "taxes",
    label: "Les justificatifs d'enregistrement et de paiement des impôts sur les loyers (impôt foncier, déclaration des revenus fonciers, enregistrement du bail)",
    scope: "property",
    required: false,
  },
  { key: "maintenance", label: "Les documents relatifs à l'entretien du bien", scope: "property", required: false },
];

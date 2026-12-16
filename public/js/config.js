/* Réglages publics de Nuptia (visibles par tous : rien de secret ici).
   La liste des clients et leurs mots de passe sont côté serveur :
   netlify/functions/clients.json */
window.NUPTIA_CONFIG = {
  /* Indicatif ajouté aux numéros WhatsApp écrits sans indicatif (226 = Burkina Faso) */
  defaultCountryCode: "226",
  /* Mise à jour automatique des réponses, en secondes (0 = désactivée) */
  refreshSeconds: 60
};

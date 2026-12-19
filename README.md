# Nuptia

Espace de gestion des invités pour les mariages. Un seul site pour tous les clients.

Le client ouvre le site et entre son **identifiant** (court) et son **mot de passe**. Le serveur en déduit son Google Sheets (celui du formulaire de réponses) et lit les réponses. Il accède à :

- **Aperçu** : réponses, personnes inscrites, détail par événement
- **Invités** : liste, recherche, filtre par événement, message WhatsApp personnalisé (bouton « Envoyer » qui ouvre WhatsApp Web), lien d'image ou de QR code à ajouter au message
- **Statistiques** : par événement, par jour, combinaisons d'événements, taille des groupes
- **Livre d'or** : les mots des invités en post-it

Les réponses sont lues en direct dans le Sheets (bouton « Actualiser » + mise à jour automatique toutes les 60 s). Rien n'est copié : les données restent dans le Sheets du client.

## Comment c'est construit

```
public/                 le site (ce que voit le navigateur)
netlify/functions/      le petit serveur (invisible pour les visiteurs)
  login.js              vérifie le lien + le mot de passe + la date de fin d'accès
  data.js               lit le Sheets du client, seulement avec un jeton valide
  clients.json          LA LISTE DE TES CLIENTS (mots de passe chiffrés)
tools/                  outils pour toi (essai local, fabriquer un mot de passe)
netlify.toml            réglages de l'hébergement et de la sécurité
```

Le mot de passe est vérifié **côté serveur**. Sans jeton valide, le serveur ne renvoie aucune donnée. Les mots de passe sont enregistrés chiffrés (scrypt avec un sel). Un client ne peut ouvrir que son propre Sheets. Chaque client a une **date de fin d'accès** (`expires`) : après ce jour, la connexion est refusée.

## Essayer en local

```
node tools/serve.js
```

Puis http://localhost:5173. Compte de démonstration (fichier `tools/clients.demo.json`, jamais mis en ligne) : identifiant `demo`, mot de passe `#NuptiaClient26`.

## Mise en ligne (Netlify)

Les fonctions serveur demandent d'envoyer le site avec l'outil Netlify (le simple glisser-déposer ne les prend pas en compte).

1. Créer un compte gratuit sur netlify.com.
2. Dans un terminal, dans le dossier `Nuptia` :
   ```
   npx netlify-cli login
   npx netlify-cli init            (créer un nouveau site, nom au choix)
   ```
3. Définir la clé secrète des jetons (une longue suite de caractères au hasard, à garder) :
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   npx netlify-cli env:set NUPTIA_SECRET "<la suite générée>"
   ```
4. Envoyer le site :
   ```
   npx netlify-cli deploy --prod
   ```
5. Brancher ton nom de domaine : Netlify, « Domain management ».

## Ajouter un client

1. Le client partage son Sheets avec « Tous les utilisateurs disposant du lien », en **lecteur**.
2. Choisir un identifiant court (ex. `awa-paul`) et un mot de passe, puis fabriquer l'empreinte du mot de passe : `node tools/hash.js "mot-de-passe"`
3. Ajouter une entrée dans `netlify/functions/clients.json` :
   ```json
   {
     "name": "Awa et Paul (pour toi seulement, jamais affiché)",
     "username": "awa-paul",
     "sheetId": "(la partie du lien après /d/)",
     "hash": "(le résultat de hash.js)",
     "expires": "2027-08-20"
   }
   ```
   `expires` = la date de fin d'accès (un mois après l'événement). Option : `"gid": "123"` si les réponses sont dans un autre onglet que le premier.
4. Envoyer le site (`git push`, Netlify redéploie).
5. Envoyer au client : le lien du site, son identifiant et son mot de passe.

Pour supprimer l'espace d'un client : retirer son entrée de `clients.json` et renvoyer le site. Demande-lui aussi de retirer le partage de son Sheets.

## Colonnes lues dans le Sheets

Les colonnes sont reconnues par leur titre (celui d'un Google Forms) :

| Contenu | Titre reconnu |
|---|---|
| Date | Timestamp / Horodateur |
| Nom | contient « Nom » |
| Événements | contient « Confirmer », « présence » ou « événement » (valeurs séparées par des virgules) |
| Mot pour les mariés | contient « mot », « message » ou « commentaire » |
| Téléphone | contient « WhatsApp », « téléphone » ou « numéro » |

Le nombre de personnes est lu dans la ligne « Nombre de personnes : N » ajoutée au mot. Les événements sont détectés tout seuls. Les lignes « Test » sont ignorées et seule la dernière réponse d'une même personne est gardée.

Numéros WhatsApp sans indicatif : `defaultCountryCode` dans `public/js/config.js` (226 par défaut).

## Limites à connaître

- **Le Sheets reste partagé « avec le lien ».** Quiconque a ce lien peut le lire, numéros de téléphone compris. Nuptia protège l'espace, pas le Sheets lui-même. À dire au client, et à faire retirer après la fin d'accès.
- **Les réglages du message** (texte, lien d'image) sont mémorisés dans le navigateur du client, pas sur le serveur : ils ne suivent pas d'un appareil à l'autre.
- **WhatsApp** : le bouton ouvre la conversation avec le message prêt, l'envoi reste un clic. Une image ne peut pas être jointe automatiquement : on ajoute un lien dans le message.
- **QR code** : pas encore généré par Nuptia. On colle pour l'instant le lien d'une image de QR code existante.
- **Jetons** : la connexion dure 12 heures (ou jusqu'à la date de fin d'accès si elle arrive avant). Il n'y a pas encore de limite de tentatives de mot de passe, seulement un petit délai après un échec.

## À faire ensuite

1. Un petit tableau de bord pour toi (ajouter / suspendre un client sans toucher aux fichiers).
2. Génération du QR code dans la page.
3. Livre d'or : mode plein écran ou export PDF.

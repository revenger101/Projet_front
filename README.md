# Suivi des dépenses — Angular + Firebase

Application web (SPA) de gestion des finances personnelles : enregistrer, suivre et analyser ses dépenses,
définir des budgets par catégorie, planifier les dépenses à venir et recevoir des alertes.

Projet du module *Software Engineering 5* — Université Sésame.

**Application en ligne : https://suivi-depenses-a1b2c.web.app** (Firebase Hosting)

## Stack technique

| Couche | Technologie |
|---|---|
| Frontend | Angular 21 (composants standalone, signals, zoneless), TypeScript |
| UI | Angular Material 21 |
| Authentification | Firebase Authentication (email / mot de passe) |
| Base de données | Cloud Firestore (temps réel) |
| Hébergement | Firebase Hosting |
| Accès Firebase | SDK JavaScript Firebase (API modulaire), encapsulé dans des services Angular |
| Graphiques | ng2-charts (Chart.js) |
| Import CSV | PapaParse |
| Tests | Vitest |

## Prérequis

- **Node.js 24.15+** (ou 22.22+) et npm
- **Java 11+** (requis par l'émulateur Firestore)
- Git

> Si `npm install` échoue avec `Cannot read properties of null (reading 'edgesOut')`,
> c'est un bug de npm 11.5 : mettez à jour Node.js / npm, ou lancez `npx npm@latest install`.

La CLI Firebase (`firebase-tools`) est installée comme dépendance de développement : pas besoin de l'installer globalement.

## Installation

```bash
git clone <url-du-depot>
cd Projet_Frontend
npm install
```

## Lancement en local avec l'émulateur (recommandé)

En développement, l'application se connecte à la **Firebase Emulator Suite** : aucun projet Firebase
réel n'est nécessaire. Le projet `demo-expense-tracker` est un projet de démonstration hors ligne.

Ouvrir **deux terminaux** :

```bash
# Terminal 1 — émulateurs Auth + Firestore (+ interface sur http://127.0.0.1:4000)
npm run emulators

# Terminal 2 — application Angular sur http://localhost:4200
npm start
```

- Les données sont sauvegardées dans `emulator-data/` à l'arrêt (Ctrl+C).
  Pour les recharger au prochain lancement : `npm run emulators:saved`.
- **Vérification d'email** : l'émulateur n'envoie pas de vrai email. Le lien de vérification
  (et celui de réinitialisation du mot de passe) s'affiche dans le **terminal 1**. Ouvrez-le,
  puis cliquez sur « J'ai vérifié mon email » dans l'application.
- L'interface de l'émulateur (http://127.0.0.1:4000) permet de consulter les utilisateurs et les documents Firestore.

## Configuration d'un vrai projet Firebase (production)

1. Créer un projet sur la [console Firebase](https://console.firebase.google.com).
2. **Authentication** → activer le fournisseur *Email/Mot de passe*.
3. **Firestore Database** → créer la base en **mode production** (jamais en mode test).
4. **Paramètres du projet** → *Vos applications* → ajouter une application Web, puis copier
   la configuration dans [src/environments/environment.ts](src/environments/environment.ts).
5. Remplacer `demo-expense-tracker` par l'id du projet dans [.firebaserc](.firebaserc).

> L'`apiKey` n'est pas un secret : elle identifie seulement le projet. La protection des données
> repose sur les règles de sécurité Firestore.

## Déploiement

```bash
npx firebase login
npm run deploy      # ng build + déploiement Hosting + règles et index Firestore
```

## Scripts

| Commande | Rôle |
|---|---|
| `npm start` | Serveur de développement (connecté aux émulateurs) |
| `npm run emulators` | Émulateurs Auth + Firestore, export des données à l'arrêt |
| `npm run emulators:saved` | Idem, en rechargeant les données sauvegardées |
| `npm run build` | Build de production dans `dist/expense-tracker/browser` |
| `npm test` | Tests unitaires (Vitest) |
| `npm run deploy` | Build et déploiement sur Firebase |

## Architecture

```
src/app/
├── core/                    # Code transverse, sans interface
│   ├── firebase/            # Initialisation du SDK + connexion aux émulateurs (InjectionTokens)
│   ├── auth/                # AuthService (signals) + guards fonctionnels
│   ├── models/              # Interfaces du modèle de données Firestore
│   ├── data/                # Catégories et paramètres par défaut
│   ├── utils/               # Conversion des montants (unité mineure)
│   └── pipes/               # Pipe `money`
├── layout/shell/            # Barre d'outils + menu latéral de l'espace connecté
└── features/                # Une page par fonctionnalité (chargée en différé)
    ├── auth/                # login, register, forgot-password, verify-email
    ├── dashboard/  transactions/  budgets/  planned/
    ├── reports/  categories/  import/  notifications/  profile/
```

### Modèle de données Firestore

Toutes les données d'un utilisateur sont rangées sous `users/{uid}` :

| Collection | Champs |
|---|---|
| `users/{uid}` | displayName, email, currency, alertThreshold, unusualFactor, alertsEnabled, createdAt |
| `users/{uid}/categories/{id}` | name, color, icon, isDefault |
| `users/{uid}/transactions/{id}` | amount, date, categoryId, description, tags[], source, createdAt |
| `users/{uid}/budgets/{AAAAMM_categoryId}` | month, categoryId, limit |
| `users/{uid}/planned/{id}` | label, amount, dueDate, categoryId, recurrence, status |
| `users/{uid}/notifications/{id}` | type, message, read, createdAt |

- **Montants** : entiers dans l'unité mineure de la devise (12,500 TND sont stockés sous la forme `12500` millimes), afin d'éviter les erreurs d'arrondi.
- **Dates** : `Timestamp` Firestore, jamais de chaînes.

## Sécurité

- **Règles Firestore** ([firestore.rules](firestore.rules)) : chaque utilisateur ne lit et n'écrit que
  sous `users/{son uid}` ; chaque écriture est validée (champs autorisés, montant entier > 0,
  date de type timestamp, id de budget `AAAAMM_categoryId`, seul le champ `read` d'une notification est modifiable…).
- **Mots de passe** : hachés par Firebase Authentication, jamais stockés dans Firestore.
- **XSS** : affichage via l'interpolation Angular (échappement natif) ; aucun `[innerHTML]` sur des données saisies, aucun `bypassSecurityTrust…`.
- **CSRF** : l'authentification ne repose pas sur un cookie de session envoyé automatiquement par le navigateur.
  Le SDK Firebase ajoute explicitement un jeton d'identité (JWT) à chaque requête. Un site tiers ne peut ni lire
  ce jeton ni le faire joindre automatiquement par le navigateur : l'attaque CSRF classique ne s'applique donc pas.
- **CSV** : chaque ligne importée est validée ; à l'export, les cellules commençant par `=`, `+`, `-` ou `@` sont neutralisées.

## Compte de démonstration

*À compléter après le déploiement* (email / mot de passe d'un compte de test avec des données d'exemple).

# Suivi des dépenses — Angular + Firebase

Application web (SPA) de gestion des finances personnelles : enregistrer, suivre et analyser ses dépenses,
définir des budgets par catégorie, planifier les dépenses à venir et recevoir des alertes.

Projet du module *Software Engineering 5* — Université Sésame.

**Application en ligne : https://suivi-depenses-a1b2c.web.app** (Firebase Hosting)
— compte de démonstration : `demo@example.com` / `Demo2026!` (voir [plus bas](#compte-de-démonstration)).

## Fonctionnalités

| Page | Ce qu'elle permet |
|---|---|
| Inscription / connexion | Email + mot de passe, vérification de l'email obligatoire, mot de passe oublié |
| Tableau de bord | Dépenses du mois, comparaison au mois dernier à la même date, prévisionnel de fin de mois, graphiques (évolution sur 12 mois, répartition par catégorie) |
| Transactions | Ajout / modification / suppression, recherche, filtres (période, catégorie, tag), tri, pagination |
| Budgets | Un budget par catégorie et par mois, jauge avec seuil d'alerte, copie du mois précédent |
| Planification | Dépenses à venir ponctuelles ou mensuelles, « Marquer comme payée » (crée la transaction), annulation |
| Rapports | Synthèse par catégorie sur une période, export CSV, impression / PDF |
| Catégories | Catégories par défaut + personnalisées (nom, couleur, icône), réaffectation avant suppression |
| Import CSV | Assistant en 4 étapes : fichier, correspondance des colonnes, validation ligne par ligne, détection des doublons |
| Notifications | Budget proche du seuil ou dépassé, dépense inhabituelle, échéance à venir ; compteur des non-lues |
| Profil | Nom affiché, devise (conversion des montants à un taux saisi), paramétrage des alertes |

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
git clone https://github.com/revenger101/Projet_front.git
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

- **Données d'exemple** : avec les émulateurs lancés, `npm run seed:demo` crée le compte
  `demo@example.com` / `Demo2026!` (email déjà vérifié) et le remplit (voir [Compte de démonstration](#compte-de-démonstration)).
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
5. Remplacer `suivi-depenses-a1b2c` par l'id de votre projet dans [.firebaserc](.firebaserc)
   (le projet `demo` reste celui des émulateurs).
6. `npm run deploy` publie l'application, les règles ([firestore.rules](firestore.rules)) et les
   index composites ([firestore.indexes.json](firestore.indexes.json)) nécessaires aux requêtes.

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
| `npm run deploy` | Build et déploiement sur Firebase (Hosting + règles + index) |
| `npm run seed:demo` | Crée / réinitialise le compte de démonstration sur les émulateurs (`-- --prod` : projet réel) |

## Architecture

```
src/app/
├── core/                    # Code transverse, sans interface
│   ├── firebase/            # Initialisation du SDK + connexion aux émulateurs (InjectionTokens)
│   ├── auth/                # AuthService (signals) + guards fonctionnels
│   ├── models/              # Interfaces du modèle de données Firestore
│   ├── services/            # Un service par collection + AlertService (génération des alertes)
│   ├── data/                # Catégories et paramètres par défaut
│   ├── utils/               # Fonctions pures testées : montants, statistiques, échéances, alertes, CSV
│   ├── import/              # Analyse et validation de l'import CSV
│   ├── validators/          # Validateurs de formulaires réactifs
│   ├── date/                # Adaptateur de dates français (jj/mm/aaaa)
│   └── pipes/               # Pipes `money`, `toDate`
├── layout/shell/            # Barre d'outils + menu latéral de l'espace connecté
└── features/                # Une page par fonctionnalité (chargée en différé)
    ├── auth/                # login, register, forgot-password, verify-email
    ├── dashboard/  transactions/  budgets/  planned/
    ├── reports/  categories/  import/  notifications/  profile/
scripts/seed-demo.mjs        # Compte de démonstration et données d'exemple
```

### Choix techniques

- **Signals partout** : état des services (`signal`, `computed`), flux Firestore convertis avec
  `toSignal` / `toObservable` + `switchMap` (changement de filtre = nouvel écouteur), `linkedSignal`
  pour garder la liste affichée pendant un chargement. Application **zoneless**.
- **Routage** : toutes les pages en `loadComponent` (lazy loading), guards fonctionnels
  `authGuard` (connecté + email vérifié), `guestGuard`, `unverifiedGuard`.
- **`@defer (on viewport)`** pour les graphiques du tableau de bord (Chart.js n'est chargé que s'il est visible).
- **Temps réel** : `onSnapshot` encapsulé dans un `Observable` ; l'arrêt de l'abonnement ferme l'écouteur.
- **Pagination** des transactions par curseur : `orderBy` + `limit` + `startAfter(dernier document)`.
- **Écritures groupées** : `writeBatch` (import CSV, suppression d'une catégorie avec réaffectation,
  copie des budgets, changement de devise, « tout marquer comme lu »), découpé par lots de 500.
- **Transactions Firestore** (`runTransaction`) quand il faut lire avant d'écrire : paiement d'une
  dépense planifiée (refuse un double paiement depuis un autre onglet) et création d'une notification
  seulement si elle n'existe pas (ids déterministes, ex. `budget_exceeded_202611_food`).
- **Formulaires réactifs typés** (`NonNullableFormBuilder`) avec validateurs de groupe.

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

Sur **https://suivi-depenses-a1b2c.web.app** :

| Email | Mot de passe |
|---|---|
| `demo@example.com` | `Demo2026!` |

Le compte contient environ 4 mois de données générées à partir de la date du jour :

- ~110 transactions (loyer, courses, transport, sorties, factures…) dans 8 catégories ;
- des budgets du mois dans les trois états : sous le seuil, **seuil atteint** (Alimentation, ~85 %)
  et **dépassé** (Shopping) ;
- 5 dépenses planifiées (loyer, abonnements mensuels, assurance à échéance dans 2 jours…) ;
- une dépense inhabituelle (« Réparation voiture ») et son alerte ; les alertes de budget et les
  rappels d'échéance sont créés par l'application dès la connexion.

C'est un compte partagé : chacun peut modifier ses données. Pour le remettre à zéro :

```bash
npx firebase login             # une seule fois
npm run seed:demo -- --prod    # supprime puis réécrit toutes les données du compte de démo
```

Le script [scripts/seed-demo.mjs](scripts/seed-demo.mjs) crée le compte s'il n'existe pas.
L'application exige un email vérifié et personne ne lit la boîte `demo@example.com` (domaine réservé) :
le compte est donc importé **déjà vérifié** avec `firebase auth:import` (mot de passe haché en SHA-256,
re-haché par Firebase à la première connexion). Sur les émulateurs, `npm run seed:demo` fait de même
via l'API d'administration de l'émulateur.

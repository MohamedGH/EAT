# CarnetCal (EAT)

CarnetCal est une application React de suivi alimentaire et hydrique. Elle permet de tenir un journal daté, calculer les apports à partir des quantités, gérer un catalogue personnel, consulter les tendances et synchroniser les données avec Firebase. Quatre profils d’interface (Essentiel, Accompagné, Détaillé et Personnalisé) permettent d’adapter la présentation. Le profil Personnalisé règle séparément l’affichage et l’ordre des cartes du journal, des cartes d’analyse, des graphiques et des indicateurs. Le bloc Ajout rapide propose automatiquement les quatre prises personnelles les plus fréquentes ou les plus récentes pour le moment de consommation choisi (détecté à partir de l’heure locale, ou sélectionnable manuellement). Le classement s’appuie sur les six dernières semaines, privilégie les jours distincts de consommation et les récurrences du même jour de semaine ; les prises postérieures à la date consultée sont exclues. Un indice prédictif explicable classe les propositions selon la récurrence récente, le rythme hebdomadaire, le contexte du repas et la dernière prise. Ce score heuristique (0–100) n’est pas une probabilité statistique ; chaque proposition affiche le signal retenu. Sans historique récent pour un moment donné, l’application retombe sur les habitudes générales. Un onglet Entrées fournit un tableau de bord personnel avec indicateurs de volume et calories, comparaison à la période précédente, activité dans le temps, répartition interactive par repas et catégorie, classement cliquable des prises fréquentes, recherche et filtres, édition/suppression, liste progressive et export CSV. Les entrées de démonstration sont exclues ; lorsque l’historique cloud est paginé, un contrôle permet de charger les pages plus anciennes et les statistiques signalent leur périmètre. Les suggestions reprennent la quantité, l’unité, le moment et les paramètres nutritionnels de la dernière prise, y compris les poids saisis manuellement. Les éléments peuvent être déplacés par glisser-déposer ou avec les commandes accessibles Monter/Descendre ; les préférences sont conservées localement, sans modifier les données nutritionnelles ni les objectifs. Le moteur prend également en compte les retours personnels sur les suggestions : les avis des 180 derniers jours, associés au même repas et à un jour déjà terminé, calibrent légèrement le score après trois votes minimum. Les avis positifs renforcent le classement, les avis très négatifs le modèrent ; les signaux mixtes restent neutres. Le mode « Récents » conserve strictement l’ordre chronologique. Le gestionnaire « Mes routines personnelles » permet de nommer et modifier des repas composés depuis le catalogue, d’ajuster les quantités, de choisir un moment, une heure et les jours de la semaine, de mettre une routine en pause et de la supprimer. Une routine peut être ajoutée au journal de la date consultée en conservant l’heure prévue et les calculs nutritionnels. Les routines créées hors connexion sont conservées localement puis importées dans le compte lors de la première synchronisation ; les routines connectées sont stockées dans la sous-collection privée `users/{uid}/mealRoutines`, avec validation des règles Firestore. Elles sont distinctes des repas antérieurs détectés automatiquement et ne déclenchent pas de notifications système. La carte « Repas à reprendre » détecte les compositions multi-éléments répétées dans les 90 derniers jours, sans utiliser les lignes de démonstration ni les prises postérieures à la date consultée. Elle présente la dernière occurrence de chaque composition, indique sur combien de jours elle a été observée et laisse sélectionner ou retirer chaque élément avant de la reprendre. Le report conserve les quantités, unités et paramètres nutritionnels, applique la date consultée et enregistre la sélection en une seule écriture atomique (lot Firestore ou mise à jour locale), afin d’éviter les repas partiellement dupliqués.

## Stack

- React 19, TypeScript et Vite
- Tailwind CSS 4
- Firebase Authentication (Google)
- Cloud Firestore
- Bun pour les dépendances et les scripts

## Développement

```bash
bun install
bun run dev
```

## Contrôles locaux

```bash
bun run typecheck
bun run lint
bun run test
bun run build
```

Les tests de navigateur automatisent les parcours principaux sur Chromium, sur mobile, tablette et ordinateur. Ils vérifient les noms accessibles des contrôles, le focus de la fenêtre modale, les quatre profils d’interface, la persistance des réglages personnalisés, le masquage indépendant et le réordonnancement des cartes, graphiques et indicateurs, ainsi que les suggestions contextuelles par moment du repas, leur classement sur six semaines et par jour de semaine, l’exclusion des prises futures lors de la consultation d’une date passée, la réutilisation de la quantité, du poids manuel et du moment choisi, et les navigations principales et les débordements horizontaux :

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
bun run test:e2e
```

Les tests de sécurité utilisent l'émulateur Firestore et le package `@firebase/rules-unit-testing` :

```bash
npm install --no-save --package-lock=false @firebase/rules-unit-testing firebase-tools
bun run test:rules
```

## Synchronisation et historique

Le journal cloud écoute les 300 prises les plus récentes. Les prises plus anciennes sont récupérées par pages de 300 éléments depuis le bouton « Voir les prises plus anciennes ». La requête utilise un index composite déclaré dans `firestore.indexes.json`. L’export CSV parcourt toutes les pages du journal cloud, sans dépendre des pages déjà consultées dans l’interface.

L'import local ignore les entrées de démonstration `seed_*`, traite l'historique par lots, crée des identifiants de migration stables et ignore les documents déjà importés lors d'une nouvelle tentative. Les anciennes données ne sont pas supprimées du stockage local à l'issue de l'import.

## Firebase

Le client utilise le projet Firebase classique `eatmange-94fe6`, avec la base Firestore par défaut `(default)` en région `europe-west2`. La configuration Web est centralisée dans `firebase-applet-config.json`. Le site est construit par Vite dans `dist/`, puis publié sur Firebase Hosting. Les routes de l'application monopage retombent sur `index.html`.

Le fichier `firebase.json` associe les règles `firestore.rules` et les index `firestore.indexes.json` à la base par défaut. Le code initialise Firestore avec `getFirestore(app)` afin de ne plus cibler l'ancienne base nommée AI Studio.

Le workflow GitHub Actions `.github/workflows/deploy-firebase.yml` est temporairement manuel (`workflow_dispatch`) pendant la configuration des droits et du secret du nouveau projet. Il exécute le contrôle TypeScript, les tests unitaires et le build avant le déploiement.

### Authentification GitHub Actions

Le déploiement utilise un compte de service Google Cloud autorisé sur le projet `eatmange-94fe6` à gérer Firebase Hosting, les règles Firestore et les index. Le secret GitHub du dépôt doit contenir le JSON complet du compte de service sous le nom :

`FIREBASE_SERVICE_ACCOUNT_EATMANGE_94FE6`

Le compte de service existant de QuranAI peut être réutilisé après attribution des rôles IAM nécessaires sur le nouveau projet. Ne jamais committer la clé JSON dans le dépôt. Une fois le secret et les autorisations vérifiés, le workflow peut être lancé manuellement depuis GitHub Actions ; le déclenchement automatique sur chaque push pourra ensuite être réactivé.

L'URL Hosting sera confirmée après le premier déploiement réussi et la vérification du site Firebase Hosting.

## Sécurité

Les règles Firestore imposent l'authentification, la vérification de l'adresse e-mail, l'isolation par utilisateur, les listes de champs autorisés, les bornes numériques et les horodatages serveur.

Les tests d'émulateur couvrent les accès non authentifiés, les accès inter-comptes, les comptes non vérifiés, les champs injectés et les horodatages falsifiés.

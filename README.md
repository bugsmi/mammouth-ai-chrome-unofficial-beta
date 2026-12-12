# Mammouth AI pour Chrome — bêta non officielle

**Français** · [English](README.en.md)

> **Projet communautaire indépendant, non officiel, expérimental et en version bêta, réalisé avec l’aide d’une IA.** Il n’est ni développé, ni approuvé, ni pris en charge par Mammouth AI. Il est fourni sans garantie. Mammouth AI est une marque de son propriétaire ; ce projet ne prétend pas représenter l’entreprise.

Extension Chrome Manifest V3 : discuter avec Mammouth AI depuis un panneau latéral, lire une page ou plusieurs onglets, puis interagir avec les pages sur instruction.

<p align="center"><img src="docs/screenshot.png" alt="Panneau latéral de l’extension Mammouth AI pour Chrome" width="351"></p>

## Fonctionnalités

- Chat streaming avec `https://api.mammouth.ai/v1/chat/completions` et appels d’outils.
- Modèles lus depuis `/v1/models` ou `/public/models`.
- Clé API stockée dans `chrome.storage.local`, envoyée uniquement à `api.mammouth.ai`.
- Lecture du texte visible, de la sélection et de plusieurs onglets ; références d’éléments interactifs.
- Clics, formulaires, touches, défilement et navigation.
- Accord avant les actions par défaut ; mode autonome optionnel pour les actions navigateur.
- Mots de passe, codes OTP et données de paiement masqués et bloqués à la saisie.
- Texte de page traité comme contenu non fiable ; pages Chrome protégées inaccessibles.
- Accès facultatif à des fichiers choisis et dossiers autorisés dans les options. Aucune exécution de commandes ni accès général au disque.

## Accès local facultatif aux fichiers

Dans les options de l’extension, choisissez des fichiers précis ou un dossier. Chrome affiche son sélecteur natif ; aucun autre emplacement du PC n’est accessible. Les autorisations sont révocables dans la même page et Chrome peut demander de les rétablir après redémarrage.

- Les dossiers sont en **lecture seule par défaut**. Un bouton séparé permet de choisir explicitement un dossier en lecture/écriture.
- L’agent ne peut lister que les dossiers autorisés ; il refuse les chemins absolus, `..` et les chemins sortant du dossier.
- Les fichiers de plus de 5 Mo sont refusés. Seul le texte est transmis ; les binaires ne sont pas interprétés.
- Avant chaque lecture de contenu, l’interface demande un accord ponctuel indiquant que le texte sera envoyé à l’API Mammouth.
- Avant chaque écriture ou remplacement de fichier, l’interface demande un accord ponctuel, même en mode autonome. L’autorisation permanente par site est désactivée pour ces opérations.
- L’extension ne peut pas lancer d’application, exécuter une commande, inspecter les processus ou accéder à des répertoires non choisis.

## Installation

1. Ouvrir `chrome://extensions` et activer **Mode développeur**.
2. Cliquer **Charger l’extension non empaquetée** et choisir le dossier `extension/`.
3. Ouvrir les options, saisir la clé API Mammouth, choisir un modèle et cliquer **Tester la connexion**.
4. Cliquer l’icône de l’extension pour ouvrir le panneau ; raccourci par défaut : `Alt+Shift+M`.

Sous Linux, le script `scripts/installer-desktop.sh` ouvre la page Chrome nécessaire. Le chargement de l’extension non empaquetée requiert le clic manuel de l’utilisateur.

## Développement et tests

Node.js 26+ :

```sh
npm ci
npm test
npm run check
npm run e2e
npm run smoke
npm run package
```

Le test E2E utilise Chrome for Testing et des pages/faux endpoints locaux. Aucun secret utilisateur n’est inclus.

## Confidentialité et limites

- La clé de `chrome.storage.local` n’est pas synchronisée, mais l’extension ne la chiffre pas.
- L’historique des conversations et la conservation des extraits de page sont deux options distinctes, désactivées par défaut. Les noms/contenus locaux des outils fichier sont exclus de l’historique persistant.
- Les poignées de fichiers/dossiers sont enregistrées localement dans IndexedDB et sont limitées aux sélections explicites.
- L’accès à `<all_urls>` est demandé pour permettre la lecture multi-onglets.
- Les clics et saisies sont des événements DOM synthétiques ; certains sites les refusent.
- Vérifier les actions avant tout envoi, achat, publication ou suppression.
- `keys/key.pem` est une clé privée de développement : ne pas la publier ni l’inclure dans une archive.

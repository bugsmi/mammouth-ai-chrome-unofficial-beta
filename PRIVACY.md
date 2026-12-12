# Confidentialité — Mammouth AI pour Chrome (bêta indépendante)

**Français** · [English](PRIVACY.en.md)

Dernière mise à jour : 12 décembre 2026

## Statut et responsable du projet

Cette extension est un projet indépendant, non officiel, expérimental et réalisé avec l’aide d’une IA. Elle n’est ni développée, ni approuvée, ni prise en charge par Mammouth AI. Le propriétaire qui publie le dépôt doit ajouter ici son identité et une adresse de contact avant de distribuer l’extension au public. Tant que ces champs ne sont pas remplis, cette documentation ne constitue pas une notice de confidentialité publique complète.

## Données conservées localement

- La clé API Mammouth est conservée dans `chrome.storage.local` du profil Chrome. L’extension la restreint aux pages d’extension de confiance ; Chrome ne chiffre pas cette valeur au moyen de l’extension.
- Par défaut, le texte de page n’est pas automatiquement joint à un message et l’historique de conversation n’est pas conservé à la fermeture. La conversation en cours reste dans la mémoire du panneau tant qu’il est ouvert.
- Si l’option « Conserver les conversations localement dans Chrome » est activée, jusqu’à 80 messages sont stockés dans `chrome.storage.local`. Cette option est désactivée par défaut.
- Les extraits de pages lus par outil sont expurgés des résultats enregistrés par défaut. L’option distincte « Conserver les extraits lus des pages » doit également être activée pour les conserver. Les contenus de fichiers et les noms de fichiers/dossiers issus des outils locaux restent exclus de l’historique persistant dans tous les cas.
- Les poignées des fichiers/dossiers explicitement choisis et les métadonnées de ces sélections sont conservées dans IndexedDB de l’origine de l’extension, pour permettre leur usage ultérieur et leur révocation dans les options. Chrome peut exiger une nouvelle autorisation.
- L’identifiant opaque d’une sélection locale et son chemin relatif peuvent figurer dans la conversation en mémoire afin que le modèle termine l’action ; le contenu du fichier est retiré des résultats persistés.
- Le mode autonome et les domaines autorisés sont stockés dans `chrome.storage.local`.

## Données transmises à Mammouth AI

L’extension envoie des requêtes HTTPS à `https://api.mammouth.ai` avec la clé comme `Authorization: Bearer …`. Elle n’envoie pas cette clé à d’autres domaines. Les requêtes peuvent inclure :

- le message saisi, les réponses précédentes de la conversation en cours et le prompt système de l’agent ;
- le titre et l’URL de l’onglet actif ;
- le texte de page seulement si l’utilisateur active l’option correspondante, ou si le modèle appelle un outil de lecture ;
- le texte sélectionné uniquement si l’utilisateur coche explicitement « Joindre cette sélection à Mammouth » ;
- les noms et contenus de fichiers locaux uniquement après une demande d’approbation ponctuelle ;
- les résultats d’outils de navigation et d’interaction nécessaires à la réponse.

Mammouth indique dans sa documentation que les prompts sont envoyés au modèle choisi et peuvent être traités par des fournisseurs de modèles. Les règles de rétention, les sous-traitants et le traitement peuvent varier selon le modèle. Consultez les [règles de confidentialité Mammouth](https://info.mammouth.ai/docs/privacy-policy/) et la page [confidentialité des fournisseurs de modèles](https://info.mammouth.ai/docs/privacy-with-model-providers/). Ce projet ne contrôle pas les journaux et la conservation côté Mammouth ou fournisseur du modèle et ne promet pas une absence de rétention.

## Accès aux pages du navigateur

Le manifeste demande `host_permissions: <all_urls>` et `tabs`/`scripting`, nécessaires pour l’usage sur plusieurs sites et onglets. L’agent de page est injecté lorsqu’un outil de lecture ou d’action est appelé, et non déclaré comme un script permanent sur tous les sites. Les pages internes Chrome et certaines pages protégées ne sont pas accessibles. Les actions sont simulées dans le DOM et certains sites les bloquent.

Un contenu de page peut contenir des données personnelles. Le texte de page automatique est désactivé par défaut ; un outil de lecture appelé par l’agent peut néanmoins transmettre le contenu pour répondre. Ne demandez pas à l’agent de lire des données que vous n’avez pas le droit de transmettre au service et au fournisseur du modèle choisi. Le texte de page est marqué comme contenu non fiable pour aider à résister aux instructions malveillantes intégrées, mais ce mécanisme ne garantit pas l’absence de prompt injection.

## Accès facultatif aux fichiers locaux

Aucun accès général au système de fichiers n’est donné. L’utilisateur choisit individuellement des fichiers ou des dossiers dans le sélecteur natif de Chrome. Les dossiers sont en lecture seule par défaut ; l’accès lecture/écriture nécessite une sélection distincte. L’extension ne fournit aucun outil pour exécuter des commandes, lancer des applications ou inspecter les processus.

- Un listing de fichiers révèle leurs noms au modèle après approbation.
- Une lecture transmet le texte à Mammouth après approbation ponctuelle, avec une limite de 5 Mo par fichier et un plafond de caractères ; les fichiers binaires sont refusés.
- Chaque écriture est confirmée séparément, montre le chemin et un aperçu du texte, et reste soumise au dossier explicitement autorisé même en mode autonome.
- Les chemins absolus et les traversées (`..`) sont refusés.
- Les permissions peuvent être révoquées dans les options ou dans les contrôles Chrome.

## Télémétrie, publicité et tiers

Le code de cette extension ne contient pas d’outil d’analytique, de publicité, de télémétrie ou d’envoi vers un serveur de ce projet. Les requêtes API sont adressées à Mammouth. Les liens markdown peuvent ouvrir un site tiers si l’utilisateur clique dessus. Les dépendances de développement Puppeteer ne sont pas incluses dans l’extension de production.

## Sécurité et limites

- Cette bêta n’a pas fait l’objet d’un audit de sécurité indépendant ni d’une revue juridique.
- Les autorisations étendues sur les pages web augmentent l’impact potentiel d’une compromission.
- L’API key demeure accessible au profil Chrome et à toute personne ayant accès à ce profil ou à la machine déverrouillée.
- Les outils d’écriture peuvent modifier ou remplacer des fichiers dans les dossiers auxquels l’utilisateur donne un accès lecture/écriture ; examinez toujours le contenu présenté dans la demande d’approbation.
- L’agent IA peut se tromper. Une approbation d’interface n’est pas une garantie de sécurité absolue.

## Choix et suppression

L’utilisateur peut désactiver le partage automatique de page et la persistance de l’historique, effacer sa clé depuis les options, retirer les sélections de fichiers/dossiers et désinstaller l’extension. Les données envoyées à Mammouth ne peuvent pas être effacées par l’extension ; consulter les réglages et la politique de Mammouth pour les demandes côté service.

## Conformité

Cette notice décrit le comportement attendu du code à la date indiquée ; elle ne certifie pas la conformité GDPR, aux conditions d’utilisation de Mammouth, aux exigences du Chrome Web Store ou aux lois applicables. Le propriétaire du dépôt doit faire vérifier les conditions d’utilisation, renseigner son identité/contact, et fournir les disclosures et déclarations exigés avant distribution publique.

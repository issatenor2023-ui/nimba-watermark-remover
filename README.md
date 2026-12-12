# Nimba Watermark Remover

Application web statique pour retirer les marques de provenance laissées par les outils d'IA sur des documents que vous possédez : caractères Unicode invisibles, propriétés de document Office, miniatures, parties `customXml`, métadonnées XMP / EXIF / C2PA.

Le fichier rendu est un **document Word (.docx)** : les PDF sont convertis en Word (pages fidèles en image ou texte éditable), les textes et images sont habillés en .docx, les DOCX nettoyés restent des .docx.

Tout est traité **dans le navigateur** : aucun fichier n'est envoyé à un serveur.

## Formats pris en charge

| Famille | Formats | Nettoyage |
|---|---|---|
| Word / Office | DOCX, XLSX, PPTX, ODT, EPUB | docProps (auteur, société, titre…), miniatures, customXml, propriétés personnalisées, Unicode invisible dans toutes les parties XML, texte masqué `w:vanish` en option |
| PDF | PDF → DOCX | Métadonnées effacées, puis conversion Word : pages fidèles (image pleine page) ou texte éditable au choix |
| Images | PNG, JPG, WEBP (GIF/BMP convertis) | Ré-encodage canvas : EXIF, XMP, C2PA, chunks texte supprimés |
| Texte | TXT, MD, HTML, CSV, JSON, SVG | Unicode invisible, frontmatter IA, balises `generator` / `data-ai` / commentaires de provenance |

## Fonctionnement

1. **Analyse** — comptage des caractères invisibles par catégorie (largeur nulle, bidi, tag chars, sélecteurs de variation, espaces exotiques, traits d'union conditionnels) et repérage des métadonnées.
2. **Nettoyage déterministe** — suppression des marques sans réécrire la prose ; les conteneurs Office (ZIP) et PDF sont reconstruits proprement.
3. **Aperçu réel** — le fichier nettoyé est rendu dans le navigateur : rendu Word via docx-preview, PDF via la visionneuse native, image avant/après, texte intégral.

## Limites connues

- Les filigranes **visibles** incrustés dans une image ne sont pas retirés.
- Les filigranes statistiques de texte (SynthID-Text, Kirchenbauer) ne sont pas détectables de façon déterministe ; l'outil ne garantit pas qu'un détecteur échouera.
- Un PDF protégé par mot de passe ou signé numériquement n'est pas modifié (la reconstruction invaliderait la signature).
- La reconstruction PDF ne conserve pas les signets, formulaires et annotations complexes.

## Technique

- `index.html` — interface (HTML/CSS, aucune dépendance de build)
- `app.js` — moteur de nettoyage et aperçus
- Bibliothèques chargées par CDN : JSZip 3.10, pdf-lib 1.17, docx-preview 0.3
- `?selftest=1` lance un autotest du moteur (texte, DOCX, PDF, image) et affiche les résultats

## Crédits et usage

Inspiré de [guillaumemeyer/watermarks-remover](https://github.com/guillaumemeyer/watermarks-remover) (MIT), qui documente les couches A (Unicode) et Fichiers (C2PA/EXIF/XMP/docProps).

À utiliser uniquement sur des contenus que vous avez produits ou que vous êtes autorisé à modifier.


## Humaniseur (humanizer.html)

Fenêtre séparée de réécriture humaine, accessible depuis l’application ou en direct.

- Entrée : texte collé, fichier .docx, .txt ou .md ; reprise d’un document nettoyé via le bouton « Humaniser dans une autre fenêtre ».
- Trois niveaux : léger (formules évidentes), équilibré (formules + rythme), fort (variété, coupes, simplifications).
- Règles françaises : suppression des clichés de rédaction automatique, remplacement des connecteurs en série, variation des ouvertures, découpage des phrases longues, fusion des phrases trop courtes.
- Diagnostic : indice de tournures IA avant/après, formules repérées, longueur moyenne et écart-type des phrases, ouvertures répétées.
- Sortie : document Word (.docx), bouton « Télécharger en Word (.docx) ».

Approche inspirée des projets du topic GitHub [text-humanizer](https://github.com/topics/text-humanizer) ; moteur de règles original, sans appel à un service externe.

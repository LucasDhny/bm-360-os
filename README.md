# BM-360 OS — Architecture Layer 2 Portable (PWA)

**Web App Autonome 100 % côté navigateur** de pilotage Ingénieur d'Affaires ESN 360° (React 19, TypeScript, Vite, Tailwind CSS v4, PWA hors-ligne, SQLite-WASM + IndexedDB).

- **Zéro serveur backend, zéro compte cloud, zéro droit administrateur requis** : fonctionne sur n'importe quel PC professionnel verrouillé (Chrome / Edge) et s'installe en icône bureau PWA.
- **Zéro dépendance CDN externe** : `sql-wasm-browser.wasm` et `pdf.worker.min.mjs` sont embarqués directement dans `dist/wasm/`.
- **Bouclier RSSI intégré** : anonymisation PII & NDA systématique avant tout appel API IA, verrou bloquant anti-fuite sur les Dossiers de Compétences (DC) et **zéro envoi autonome** (toute communication sortante passe par le Sas d'Approbation 1-Clic → `.eml` RFC-2822 ou copie LinkedIn).

---

## Les 6 Modules du Cockpit

1. **Sas d'Approbation 1-Clic** : édition en direct des emails et messages LinkedIn en attente, export `.eml` RFC-2822 (ouvrable dans Outlook/Mail), copie + deep-link LinkedIn, refus motivé injecté dans les futurs prompts IA.
2. **Dashboard KPIs 360° & Morning Brief (0 token)** : Top 6 ROI du Jour (3 clients + 3 candidats), Entonnoir 360°, Pipe pondéré CA/Marge, alertes Relances, Dossiers stagnants (`> 7 j`) et RGPD (`24 mois`).
3. **Radar de Besoins & Pipeline Kanban** : Radar Search Grounding / collage page carrière, Kanban Glisser-Déposer 8 colonnes persisté dans IndexedDB, fiches comptes, concurrents ESN et séquences J0/J+4/J+10.
4. **Vivier Talents, Import CV PDF & Push Profil** : parsing CV PDF 100 % local (`pdf.js`), calcul Talent P&L immédiat, générateur 3 requêtes booléennes (0 token), stratégie d'acquisition et Push Profil avec verrou bloquant anti-fuite PII/NDA + DC PDF vectoriel.
5. **Simulateur Talent P&L Interactif (0 token)** : curseurs temps réel (Brut Fixe, Variable, Prime de mobilité sur Brut Fixe uniquement, CJM, 3 scénarios TJM, jauge tolérance intercontrat $J_{\text{ic, max}}$, comparatif CDI vs Freelance, 4 verdicts automatiques).
6. **Usine à Propales 3 Scénarios & Mode « Prépa Entretien ESN »** : parsing CCTP PDF local, 3 scénarios chiffrés (AT / Binôme / Workpackage SLA) avec contrôle marge plancher + PDF vectoriel, et générateur de Mini Business Plan Territorial 180 jours pour entretien ESN.

---

## Développement & Tests Locaux

```bash
npm install          # Installe les dépendances et copie les binaires WASM/PDF dans public/wasm/
npm run dev          # Lance le serveur de développement Vite
npm run typecheck    # Vérification TypeScript stricte
npm run test         # Suite complète Vitest (SQLite, P&L, Anonymiseur, Crypto, Outbox, IA, Propales)
npm run build        # Compile le bundle statique autonome PWA dans dist/
npm run preview      # Prévisualise le build de production localement
```

---

## Déploiement Statique Gratuit (0 €/mois)

Le dossier `dist/` produit par `npm run build` utilise des chemins relatifs (`base: './'`) et fonctionne partout sans configuration serveur :

### Option 1 — Cloudflare Pages (Recommandé)
1. Connectez ce dépôt à **Cloudflare Pages** (ou glissez-déposez directement le dossier `dist/` via *Direct Upload*).
2. Commande de build : `npm run build` · Dossier de sortie : `dist`.
3. Activez éventuellement *Cloudflare Access* si vous souhaitez protéger l'URL par email.

### Option 2 — GitHub Pages (Sous-chemin `/bm-360-os/`)
1. Publiez le contenu de `dist/` sur la branche `gh-pages` (ou via GitHub Actions `actions/deploy-pages`).
2. Grâce à `base: './'` et au manifeste PWA relatif, tous les assets (`sql-wasm-browser.wasm`, `pdf.worker.min.mjs`, service worker) se chargent sans modification sur `https://<user>.github.io/<repo>/`.

### Option 3 — Netlify / Serveur Interne / Clé USB
- Glissez-déposez `dist/` sur **Netlify Drop**, ou servez `dist/` avec n'importe quel serveur statique HTTP local (`npx serve dist`).

---

## Portabilité, Partage Collègues (BYOK) & Exports ERP

- **Synchro PC Perso ↔ PC Pro (Coffre `.enc`) :** cliquez sur **Coffre .enc** dans la barre supérieure pour exporter votre base SQLite complète chiffrée en **AES-256-GCM** (PBKDF2-SHA256, 250 000 itérations, salt & IV aléatoires).
- **Partager à un collègue :** envoyez-lui simplement l'URL déployée — il démarre sur sa propre instance isolée (avec modale d'accueil 3 choix) et configure sa propre clé API (*Bring Your Own Key*). Pour lui partager un coffre modèle sans exposer vos clés, décochez **« Inclure mes clés API BYOK »** lors de l'export `.enc`.
- **Mode 0 € / Pare-feu strict :** aucune clé API n'est requise ; chaque bouton IA propose l'option **Mode 0 €** qui copie le prompt déjà anonymisé pour votre chat IA autorisé puis importe la réponse JSON.
- **Export ERP (CSV UTF-8 BOM) :** dans *Paramètres → Coffre, CSV & Démo*, exportez `comptes.csv`, `opportunites.csv` et `talents.csv` (protégés contre l'injection de formules Excel, importables dans BoondManager, Salesforce, HubSpot ou Excel).

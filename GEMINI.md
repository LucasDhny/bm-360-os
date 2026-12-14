# GEMINI.md — Règles de Fabrication Logicielle BM-360 OS (Layer 2)

Ce dépôt contient **BM-360 OS**, une Web App statique Layer 2 100 % côté navigateur (React 19 / TypeScript / Vite / Tailwind CSS / PWA / SQLite-WASM).

## Principes Architecturaux Non Négociables

1. **Zéro Backend & Zéro CDN Externe :**
   - L'application compilée (`dist/`) doit tourner sur un poste professionnel verrouillé (Chrome / Edge, zéro droit admin, hors-ligne PWA).
   - Configuration Vite universelle (`base: './'`) ; les binaires `sql-wasm.wasm` et `pdf.worker.mjs` sont bundlés localement dans `public/` / `dist/`.
2. **Stockage 100 % Local & Coffre Chiffré :**
   - Base SQLite-WASM (`sql.js`) persistée dans IndexedDB (`idb-keyval`).
   - Export/Import chiffré AES-256-GCM + PBKDF2 (250 000 itérations, salt 16 octets, IV 12 octets) via Web Crypto API native.
   - Option `includeApiKeys` à l'export `.enc` (incluse par défaut, décochable pour partage collègue sans jamais altérer la base active).
3. **FinOps IA — 70 % Déterministe (0 Token) :**
   - Tous les calculs financiers (`src/domain/talentPnl.ts`), KPIs 360° (`src/domain/kpiEngine.ts`), grilles verticales (`src/domain/verticals.ts`), requêtes booléennes (`src/domain/booleanBuilder.ts`) et anonymisation (`src/domain/anonymizer.ts`) sont 100 % déterministes en TypeScript local. Ne jamais déléguer un calcul financier à un LLM.
   - La prime de mobilité (+10 % par défaut, curseur 0–20 %) s'applique sur le **Brut Fixe uniquement**.
4. **Bouclier RSSI & Sas d'Approbation Humaine 1-Clic :**
   - Tout appel IA externe (et tout prompt copié en Mode 0 €) passe **systématiquement** par `src/domain/anonymizer.ts` avant départ.
   - Tout livrable client (DC anonymisé, Push Profil) est vérifié par le verrou bloquant `assertClientExportSafe`.
   - **Zéro envoi autonome :** aucune API SMTP, aucun bot LinkedIn, aucun envoi réseau vers un humain. Toute communication sortante est déposée dans `outbox_queue` (`PENDING_APPROVAL`).
5. **Direction Visuelle :**
   - Thème Clair « Executive SaaS » par défaut + bascule Dark Mode dans la TopBar.
   - Marqueur de verticale discret : Indigo (`it-digital`) ↔ Ambre (`ingenierie-industrie`).
   - Impressions PDF (`@media print`) toujours vectorielles, propres et forcées en thème clair.
6. **Qualité & Validation :**
   - Strict TypeScript (`npx tsc --noEmit`), tests unitaires Vitest (`npm run test`) 100 % verts et build production (`npm run build`) vérifié à chaque lot.

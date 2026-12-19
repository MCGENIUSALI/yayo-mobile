# Mise en production de YA YO

État au 13 décembre 2026. Rien de ce qui suit n'a été fait en production sans l'accord de Rich-man.

## 1. Premium : rappel, fin et renouvellement (US-33d)

Figma : page 07, section « US-33d · Renouveler Premium et fin de l'abonnement » (SV24, SV25, SV26, SV20b + règles).

| Quoi | Où | Comment le mettre en ligne |
|---|---|---|
| Fin automatique | déjà en place | `premium_active()` (premium_until > maintenant) : à l'échéance, la page reprend l'apparence standard, les produits restent en ligne, les réglages sont gardés. |
| Rappel J-3 et avis de fin par SMS | migration `20261216000000_premium_renewal.sql` + fonction `premium-reminders` | 1) appliquer la migration ; 2) déployer la fonction (Verify JWT coupé) ; 3) choisir un secret long, le mettre dans le secret `CRON_SECRET` des fonctions **et** dans le coffre : `select vault.create_secret('<secret>', 'yayo_cron_secret');` ; 4) lancer le bloc `yayo-premium` de `supabase/cron.sql`. |
| Équivalent en dollars au taux du jour de la BCC | migration `20261219000000_bcc_rate.sql` + fonction `bcc-rate` | 1) appliquer la migration (crée `fx_rates` avec le dernier cours connu, 2 267 FC) ; 2) déployer la fonction (Verify JWT coupé, pas de secret) ; 3) lancer le bloc `yayo-taux-bcc` de `supabase/cron.sql`. Sans ces étapes, l'app affiche le dernier taux qu'elle connaît. |
| Bouton « Renouveler » et alertes | app (Ma boutique, écran de paiement) | Arrive avec la fusion dans la branche de prod (Vercel). |

Compte d'essai Infobip : seul le numéro vérifié de Rich-man reçoit les SMS. Les autres échouent, sont notés dans `premium_notices` et retentés pendant 24 h. Passer Infobip en compte payant et faire enregistrer l'expéditeur YAYO avant le lancement.

Couper les SMS sans rien redéployer : `update app_settings set value = 'false' where key = 'premium_sms_enabled';`

## 2. Paiements : passer du sandbox à la production (préparé, PAS fait)

Deux verrous doivent être tournés ensemble, sinon `pawapay-deposit` et `pawapay-payout` refusent tout paiement (« en maintenance ») :

1. **Base** (migration `20261216010000_payment_mode.sql`) :
   `update app_settings set value = '"production"' where key = 'payment_mode';`
2. **Secrets des fonctions Edge** :
   - `PAYMENT_MODE=production`
   - pawaPay : `PAWAPAY_API_TOKEN_LIVE` (jeton du compte pawaPay de production ; le jeton sandbox `PAWAPAY_API_TOKEN` n'est jamais utilisé en production). L'URL passe seule à `https://api.pawapay.io`.
   - Makuta (à la place de pawaPay) : `PAYMENT_PROVIDER=makuta` dans les secrets **et** `payment_provider = "makuta"` dans la base, plus `MAKUTA_BASE_URL`, `MAKUTA_CLIENT_ID`, `MAKUTA_CLIENT_SECRET`, `MAKUTA_PRIVATE_KEY` (clé PKCS#8 du Mac, jamais dans le dépôt), `MAKUTA_EXTENSION`, et les chemins `MAKUTA_TOKEN_PATH` / `MAKUTA_DEPOSIT_PATH` à lire dans la doc Postman. L'adaptateur (`_shared/makuta.ts` : jeton Basic, signature RSA-SHA256) est prêt et testé, mais la demande de paiement Makuta n'est pas encore branchée dans `pawapay-deposit`.
3. Côté pawaPay production : enregistrer les 4 adresses de rappel (`…/functions/v1/pawapay-callback`), comme en sandbox.
4. Puis redéployer `pawapay-deposit`, `pawapay-payout` et `pawapay-callback` (le code vit dans `_shared/pawapay.ts` + `_shared/paymentEnv.ts`).

Avant d'ouvrir : un vrai paiement de 1 $ par Rich-man, avec son PIN, puis un remboursement.

## 3. Fusionner dans `main`

- PR #1 (`claude/project-thread-n8vh3c` → `main`) : ne pas fusionner sans le « go » de Rich-man.
- Migrations à appliquer en production, dans l'ordre, si ce n'est pas déjà fait : `20261216000000_premium_renewal.sql`, `20261216010000_payment_mode.sql` (copies dans le dossier du projet : `backend/yayo-supabase-23-…`, `-24-…`).
- Vercel sert aujourd'hui `claude/project-thread-n8vh3c` en production : après la fusion, repasser la branche de production de Vercel sur `main`.

## 4. Ce que demandent les stores

Bloquant : **compte Apple Developer (99 $/an)**, pas encore pris. Sans lui, ni TestFlight ni App Store.

| | App Store (iPhone) | Google Play (Android) |
|---|---|---|
| Compte | Apple Developer Program, 99 $/an. Compte « organisation » = numéro D-U-N-S de la société (YA YO pas encore immatriculée). | Play Console, 25 $ une fois. Compte personnel récent : test fermé avec 12 testeurs pendant 14 jours avant la production. |
| Build | `npx eas-cli build -p ios --profile production` puis `eas submit` (eas.json prêt, bundle `cd.yayo.marketplace`). | `npx eas-cli build -p android --profile production` (AAB) puis `eas submit`. |
| Fiche | Nom, sous-titre, description, mots-clés, captures 6,7" et 6,5", icône 1024 px, catégorie (Shopping). | Description courte et longue, captures, icône 512 px, bannière 1024×500. |
| Pages web obligatoires | Politique de confidentialité et page d'assistance (URL publiques). | Politique de confidentialité. |
| Données | « App Privacy » (téléphone, e-mail, position, photos, achats). | Formulaire « Sécurité des données ». |
| Revue | Compte de démo vendeur et acheteur pour Apple (connexion par code : prévoir un compte e-mail de test). | Idem, dans « Accès à l'application ». |
| Connexion | Google proposé → Apple exige aussi une connexion équivalente respectueuse de la vie privée (en pratique « Se connecter avec Apple », règle 4.8). **À coder.** | — |
| Suppression du compte | Déjà dans l'app (D9–D12). | Idem + lien web de suppression demandé. |
| Premium payé dans l'app | Point à trancher : un abonnement numérique vendu dans l'app relève en principe de l'achat intégré Apple (règle 3.1.1) ; les commandes de produits physiques payées par Mobile Money, non. | Même question avec Google Play Billing. |

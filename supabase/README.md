# Serveur YA YO sur Supabase

La base, ses règles d'accès et les règles métier des commandes. L'app mobile s'y connecte avec `src/lib/supabase.ts` ; aucun écran ne l'utilise encore.

## Contenu

| Fichier | Rôle |
|---|---|
| `migrations/…_schema.sql` | Tables : comptes, boutiques, produits (une variante par couleur), adresses, favoris, paiements, commandes, codes secrets, journal, litiges, livreurs, fil social, collections, support. |
| `migrations/…_access.sql` | Qui lit et écrit quoi (RLS), colonne par colonne. Un utilisateur ne change jamais un statut de commande lui-même. |
| `migrations/…_orders.sql` | Les étapes de la commande, reprises de `src/domain/orderMachine.ts` : prix calculés par la base, stock réservé, séquestre, mission proposée au livreur YA YO le moins chargé (refus = au suivant), code de remise vendeur → livreur, code de réception acheteur → livreur (5 essais), incident avec photo, annulation avant remise, litige, remboursement, libération des fonds. |
| `migrations/…_storage.sql` | Deux espaces de fichiers : `media` (public : photos, vidéos) et `private` (pièces d'identité, photos de litige). Chacun écrit dans son dossier. |
| `migrations/…_social.sql` | Modération des commentaires et données de référence de l'app (catégories, créneaux, code YAYO10). Aucune donnée fictive. |
| `tests/run.sh` | Joue toutes les migrations et un parcours complet (commande, refus de mission, codes, annulation, nouvel essai de paiement, litige, fil social, fichiers) sur un PostgreSQL jetable. |

Règles chiffrées (fonction `rules()`) : livraison 5 000 FC par vendeur, commission 10 %, participation livraison du vendeur 5 %, livreur 3 000 FC + 500 FC/km (base seule si échec), demande Mobile Money valable 105 s, commande gardée 30 min après un échec.

## Mettre en ligne

1. Crée le projet sur supabase.com (région Europe de l'Ouest).
2. Applique les migrations, depuis le dossier `yayo-mobile` :
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref du projet>
   npx supabase db push --remote
   ```
3. **Codes par SMS (Infobip)** : voir « Connexion par téléphone » plus bas.
4. **Database → Extensions** : active `pg_cron`, puis dans l'éditeur SQL :
   ```sql
   select cron.schedule('yayo-paiements', '* * * * *', 'select public.expire_payments()');
   select cron.schedule('yayo-dispatch', '* * * * *', 'select public.dispatch_waiting()');
   ```
5. Dans `.env` de l'app :
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<clé anon>
   ```
   La clé `service_role` ne va jamais dans l'app ni dans le dépôt.
6. Pour donner les droits YA YO à un compte : `update public.profiles set is_admin = true where phone = '+243…';`

## Premium : rappel, fin et renouvellement · bascule de production

Voir `docs/mise-en-production.md` : SMS de rappel J-3 et de fin (fonction `premium-reminders`, tâche `yayo-premium` de `cron.sql`, secret `CRON_SECRET` + coffre `yayo_cron_secret`), et les deux verrous sandbox → production (`payment_mode` dans la base, `PAYMENT_MODE` + clés LIVE dans les secrets).

## Paiement par Makuta (préparé, pas activé)

Fonctions `makuta-deposit` (même contrat que `pawapay-deposit`) et `makuta-callback`, table
`makuta_transactions` (migration `20261217000000_makuta.sql`). Doc : https://wolftech-online.docs.buildwithfern.com.
L'app appelle `makuta-deposit` seulement quand le réglage `payment_provider` vaut `makuta`.

1. Appliquer les migrations `20261217000000_makuta.sql` puis `20261224000000_makuta_payouts.sql`
   (aucun effet sur l'argent tant que pawaPay reste choisi).
2. Déployer `makuta-deposit`, `makuta-callback`, `makuta-payout` (retraits de gains) et `makuta-refund`
   (remboursements, appelée par la tâche `yayo-remboursements` de `cron.sql`), « Verify JWT » coupé pour les quatre
   (le rappel de Makuta n'a pas de jeton ; il n'est jamais cru, le statut est relu par un GET signé).
3. Secrets : `MAKUTA_CLIENT_ID`, `MAKUTA_CLIENT_SECRET`, `MAKUTA_EXTENSION` (donnés par Makuta),
   `MAKUTA_PRIVATE_KEY` = contenu de `makuta_private.pem` (« BEGIN PRIVATE KEY », PKCS#8).
   `PAYMENT_MODE=sandbox` vise `dev-pg.makuta.cash`, `production` vise `pg.makuta.cash`.
4. Basculer : secret `PAYMENT_PROVIDER=makuta` ET réglage `payment_provider = "makuta"` (deux verrous ;
   s'ils diffèrent, tout paiement est refusé). Retour à pawaPay : remettre les deux à `pawapay`.

Remboursements : Makuta n'a pas d'API de remboursement. Une commande payée en ligne qui passe en
« refunded » (annulation D18 ou litige) est mise en file dans `makuta_payouts` et reversée (btoc) au
numéro qui a payé ; le rappel ou la relecture conclut avec `refund_received` (alerte « Remboursement reçu »).
Échec ou refus : événement `refund.failed` / `refund.rejected` sur la commande, YA YO rembourse à la main.

Adresses déclarées à Makuta : rappel `https://<ref>.supabase.co/functions/v1/makuta-callback`,
retour `https://yayo-mobile.vercel.app/paiement/retour`.

## Ce qui reste à faire

- **Paiement Mobile Money** : une fonction Edge qui envoie la demande à l'agrégateur choisi (CinetPay, FlexPay, MaxiCash…) et reçoit sa réponse, puis appelle `payment_result()`. Il faut un contrat avec l'agrégateur.
- **Versements** : une fonction Edge qui paie le vendeur après livraison puis appelle `release_escrow()`, et qui rembourse puis appelle `refund_received()`.
- **Distance des missions** : `orders.distance_km` est vide tant qu'aucun service de cartes ne la calcule ; la paie du livreur en dépend.
- **Back-office** : validation des boutiques et des livreurs, décisions de litige, modération (`posts.status = 'masked'`).
- **Notifications** : rien d'envoyé pour l'instant.
- **Brancher les écrans** de l'app sur Supabase, écran par écran, à la place du mode démo.

## Connexion par téléphone (Infobip)

Supabase génère le code (6 chiffres, 10 min), puis appelle la fonction `send-sms-infobip` (Send SMS Hook), qui l'envoie par Infobip. Seuls les numéros mobiles +243 sont servis. L'e-mail reste disponible.

1. Chez Infobip : l'URL de base du compte (`xxxxx.api.infobip.com`), une clé d'API avec le droit `sms:message:send`, et un expéditeur (par ex. `YAYO`) autorisé pour la RDC. Un compte d'essai n'envoie qu'au numéro vérifié du compte.
2. Déployer la fonction et ses secrets, depuis le dossier `yayo-mobile` :
   ```bash
   npx supabase functions deploy send-sms-infobip --no-verify-jwt --project-ref <ref>
   npx supabase secrets set --project-ref <ref> INFOBIP_BASE_URL=https://xxxxx.api.infobip.com INFOBIP_API_KEY=<clé> INFOBIP_SENDER=YAYO
   ```
3. **Authentication → Sign In / Providers → Phone** : activer, longueur du code 6, expiration 600 s.
4. **Authentication → Hooks → Send SMS hook** : type HTTPS, URL `https://<ref>.supabase.co/functions/v1/send-sms-infobip`, générer le secret, puis :
   ```bash
   npx supabase secrets set --project-ref <ref> SEND_SMS_HOOK_SECRET='v1,whsec_…'
   ```
5. **Authentication → Rate Limits** : « SMS sent per hour » (30 par défaut) à ajuster au lancement.

Les erreurs d'Infobip sont dans les journaux de la fonction (numéro masqué) ; l'app affiche « Le SMS n'a pas pu partir… » et propose l'e-mail.

## Connexion avec Google

L'app appelle `signInWithOAuth({ provider: 'google' })` ; Supabase fait l'échange avec Google.
Un compte Google dont l'e-mail existe déjà chez YA YO (connexion par e-mail) retrouve le même compte.

1. **Google Cloud** (console.cloud.google.com) : *API et services › Écran de consentement OAuth* :
   type Externe, nom « YA YO », e-mail d'assistance, domaine autorisé `supabase.co`,
   champs `email`, `profile`, `openid`. Publier l'application (sinon seuls les testeurs ajoutés peuvent se connecter).
2. *Identifiants › Créer des identifiants › ID client OAuth* : type **Application Web**.
   - Origines JavaScript autorisées : `https://yayo-mobile.vercel.app`
   - URI de redirection autorisés : `https://yllteyygjmetckkcxfxx.supabase.co/auth/v1/callback`
3. **Supabase** › *Authentication › Sign In / Providers › Google* : activer, coller l'ID client et le code secret.
4. **Supabase** › *Authentication › URL Configuration* :
   - Site URL : `https://yayo-mobile.vercel.app`
   - Redirect URLs : `https://yayo-mobile.vercel.app/**`, `yayo://**`, `exp://**` (Expo Go), `http://localhost:8081/**` (tests).

Sur téléphone, Google s'ouvre dans une fenêtre du navigateur (expo-web-browser) qui revient sur `yayo://`
(ou `exp://…` dans Expo Go). Sur le web, la page part chez Google puis revient sur la page d'origine ;
les jetons du retour sont lus au lancement (`useGoogleReturn`). Un nouveau compte passe par A7, nom prérempli.

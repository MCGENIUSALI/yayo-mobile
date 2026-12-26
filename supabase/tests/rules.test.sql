-- Parcours complet d'une commande et règles d'accès, joués avec les vrais rôles.
-- Comptes : acheteur B, vendeuse S (boutique validée), livreur C, admin A, intrus X.

\set B '''00000000-0000-0000-0000-0000000000b1'''
\set S '''00000000-0000-0000-0000-0000000000a5'''
\set C '''00000000-0000-0000-0000-0000000000c1'''
\set C2 '''00000000-0000-0000-0000-0000000000c2'''
\set A '''00000000-0000-0000-0000-0000000000ad'''
\set X '''00000000-0000-0000-0000-0000000000ee'''

-- Attend une erreur portant ce code (hint) ; échoue sinon.
create function pg_temp.expect(p_sql text, p_hint text) returns void language plpgsql as $$
declare h text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    if coalesce(nullif(h, ''), sqlstate) <> p_hint then raise exception 'attendu %, reçu % (%)', p_hint, coalesce(nullif(h, ''), sqlstate), sqlerrm; end if;
    return;
  end;
  raise exception 'attendu l''erreur %, mais l''appel a réussi : %', p_hint, p_sql;
end $$;
create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'échec : %', p_msg; end if;
end $$;
create function pg_temp.act(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_user, false)
$$;

-- ── Comptes (le déclencheur crée les profils) ──
insert into auth.users (id, phone) values (:B, '243812345678'), (:S, '243897654321'), (:C, '243998765432'), (:C2, '243991111111'), (:A, '243810000001'), (:X, '243810000002');
do $$ begin assert (select phone from public.profiles where id = '00000000-0000-0000-0000-0000000000b1') = '+243812345678', 'téléphone du profil'; end $$;
update public.profiles set name = 'Jean Mukendi' where id = :B;
update public.profiles set is_admin = true where id = :A;

-- ── La vendeuse ouvre sa boutique : invisible tant que YA YO ne l'a pas validée ──
set role authenticated;
select pg_temp.act(:S);
insert into public.shops (owner_id, name, handle, category, commune) values (:S, 'JBL Store Kin', 'jblstorekin', 'Électronique et audio', 'Gombe');
select pg_temp.expect($$update public.shops set status = 'approved'$$, '42501');
insert into public.products (shop_id, name, price, status, stock, category_id)
  select public.my_shop_id(), 'JBL Flip 6', 189000, 'active', 4, (select id from public.categories where name = 'Électronique › Enceintes');
-- Un seul stock pour le produit (V10), deux couleurs au choix.
insert into public.product_variants (product_id, color) select id, 'Noir' from public.products;
insert into public.product_variants (product_id, color) select id, 'Bleu' from public.products;
select pg_temp.expect($$update public.products set rating = 5$$, '42501');
-- Ce que fait l'app vendeur (V1, V9, V10) : catégorie modifiable, brouillon sans prix, photos.
update public.shops set category = 'Électronique et audio', pickup_address = '45, bd du 30 Juin' where owner_id = :S;
insert into public.products (shop_id, name, price, status, stock) select public.my_shop_id(), 'Brouillon sans prix', 0, 'draft', 0;
select pg_temp.expect($$insert into public.products (shop_id, name, price, status) select public.my_shop_id(), 'Publié sans prix', 0, 'active'$$, '23514');
insert into public.product_photos (product_id, position, path) select id, 0, :'S' || '/products/' || id || '/a.jpg' from public.products where name = 'Brouillon sans prix';
insert into public.product_variants (product_id, color) select id, '' from public.products where name = 'Brouillon sans prix';
delete from public.products where name = 'Brouillon sans prix';
-- V10 comme l'app (PostgREST : insert … returning) dans une boutique pas encore validée.
do $$ declare pid uuid; begin
  insert into public.products (shop_id, name, price, status, stock) values (public.my_shop_id(), 'Avant validation', 28000, 'active', 2) returning id into pid;
  insert into public.product_photos (product_id, position, path) values (pid, 0, 'x/a.jpg') returning product_id into pid;
end $$;
delete from public.products where name = 'Avant validation';
-- V2 comme l'app : premier envoi (insert), puis renvoi (update) ; l'upsert de PostgREST est refusé (colonnes).
insert into public.shop_kyc (shop_id, id_document_path, selfie_path) values (public.my_shop_id(), :'S' || '/kyc/piece.jpg', :'S' || '/kyc/selfie.jpg');
update public.shop_kyc set id_document_path = :'S' || '/kyc/piece-2.jpg', submitted_at = now() where shop_id = public.my_shop_id();
select pg_temp.expect($$insert into public.shop_kyc (shop_id, id_document_path, selfie_path, submitted_at) values (public.my_shop_id(), 'a', 'b', now())$$, '42501');
select pg_temp.act(:B);
do $$ begin assert (select count(*) from public.products) = 0, 'produit d’une boutique non validée visible'; end $$;
reset role;
update public.shops set status = 'approved';
set role authenticated;
do $$ begin assert (select count(*) from public.products) = 1, 'produit visible après validation'; end $$;
do $$ begin assert (select verified from public.shops) , 'badge vérifié'; end $$;

-- ── Le livreur s'inscrit ; YA YO le valide ; il se met en ligne ──
select pg_temp.act(:C);
insert into public.couriers (user_id, transport, plate, zone, payout_phone) values (:C, 'Moto', 'KN 1234 BB', 'Gombe', '+243998765432');
select pg_temp.expect($$update public.couriers set status = 'approved'$$, '42501');
select pg_temp.act(:C2);
insert into public.couriers (user_id, transport, zone, payout_phone) values (:C2, 'Vélo', 'Gombe', '+243991111111');
reset role;
update public.couriers set status = 'approved', online = true;

-- ── L'acheteur commande : prix et frais calculés par la base ──
set role authenticated;
select pg_temp.act(:B);
insert into public.addresses (user_id, label, street, commune, phone, is_default) values (:B, 'Maison', '12 av. Kasa-Vubu', 'Kalamu', '+243812345678', true);
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":5}]', (select id from public.addresses), 'asap', 'cash')$$,
  (select id from public.product_variants where color = 'Noir')), 'OUT_OF_STOCK');
-- Stock partagé entre les couleurs : 2 noires + 3 bleues dépassent les 4 en stock.
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":2},{"variant_id":"%s","qty":3}]', (select id from public.addresses), 'asap', 'cash')$$,
  (select id from public.product_variants where color = 'Noir'), (select id from public.product_variants where color = 'Bleu')), 'OUT_OF_STOCK');
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses), 'asap', 'mobile_money', '0901234567')$$,
  (select id from public.product_variants where color = 'Noir')), 'UNKNOWN_OPERATOR');
-- Mobile Money fermé par défaut (momo_enabled) : le serveur refuse, pas seulement l'app.
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses), 'asap', 'mobile_money', '0812345678')$$,
  (select id from public.product_variants where color = 'Noir')), 'MOMO_CLOSED');
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses), 'asap', 'card')$$,
  (select id from public.product_variants where color = 'Noir')), 'CARD_CLOSED');
select pg_temp.expect('select count(*) from public.pawapay_deposits', '42501');
reset role;
update public.app_settings set value = 'true' where key = 'momo_enabled';
set role authenticated;
select pg_temp.act(:B);
select public.place_checkout(
  jsonb_build_array(jsonb_build_object('variant_id', (select id from public.product_variants where color = 'Noir'), 'qty', 2)),
  (select id from public.addresses), 'asap', 'mobile_money', '81 234 5678', 'yayo10', 'Sonner deux fois') as ck \gset
do $$
declare o public.orders := (select o from public.orders o);
begin
  -- 2 × 189 000 = 378 000 ; remise 10 % plafonnée à 20 000 ; livraison 5 000.
  assert o.items_total = 378000 and o.discount = 20000 and o.delivery_fee = 5000 and o.total = 363000, 'montants : ' || row(o.items_total, o.discount, o.total)::text;
  assert (select amount from public.checkouts) = 363000, 'montant payé';
  assert (select operator from public.checkouts) = 'M-Pesa', 'opérateur détecté';
  assert o.buyer_label = 'Jean M.' and o.buyer_commune = 'Kalamu', 'ce que voit le vendeur';
  assert o.payment = 'initiated', 'pas encore payé';
end $$;
do $$ begin assert (select stock from public.products) = 2, 'stock réservé'; end $$;
select pg_temp.expect($$select * from public.order_codes$$, '42501');
select pg_temp.expect($$update public.orders set payment = 'released'$$, '42501');
select pg_temp.expect($$select public.payment_result((select id from public.checkouts), 1, 'approved')$$, '42501');
select public.my_receipt_code((select id from public.orders)) is null as code_avant_paiement \gset
select pg_temp.ok(:'code_avant_paiement'::boolean, 'pas de code tant que ce n’est pas payé');

-- Un intrus ne voit rien.
select pg_temp.act(:X);
do $$ begin assert (select count(*) from public.orders) = 0 and (select count(*) from public.addresses) = 0, 'intrus'; end $$;
select pg_temp.expect($$select public.seller_start_preparing((select id from public.orders limit 1))$$, 'NOT_FOUND');

-- ── L'opérateur confirme (fonction Edge, rôle service) ──
reset role;
set role service_role;
select public.payment_result(:'ck', 1, 'approved', 'MPESA-TX-1');
select public.payment_result(:'ck', 1, 'declined');  -- réponse en double : ignorée
reset role;
do $$ begin assert (select payment from public.orders) = 'held_in_escrow', 'séquestre'; end $$;

-- ── Vendeuse : préparation puis colis prêt → mission proposée à un livreur ──
set role authenticated;
select pg_temp.act(:S);
do $$ begin assert (select count(*) from public.orders) = 1, 'la vendeuse voit sa commande'; end $$;
select pg_temp.expect($$select public.seller_mark_ready((select id from public.orders))$$, 'INVALID_TRANSITION');
select public.seller_start_preparing(id) from public.orders;
select public.seller_mark_ready(id) from public.orders;
select public.my_pickup_code(id) as pickup from public.orders \gset
reset role;
do $$ begin assert (select delivery from public.orders) = 'assigned' and (select courier_id from public.orders) is not null, 'mission proposée'; end $$;

-- Le livreur qui reçoit la mission la refuse : elle passe à l'autre, et ne lui revient jamais.
select courier_id as first_courier from public.orders \gset
set role authenticated;
select pg_temp.act(:'first_courier');
select public.courier_decline(id) from public.orders;
reset role;
do $$ begin
  assert (select courier_id from public.orders) is not null and (select courier_id::text from public.orders) <> current_setting('request.jwt.claim.sub'), 'mission passée au suivant';
end $$;
select courier_id as courier from public.orders \gset
set role authenticated;
select pg_temp.act(:'courier');
select public.courier_decline(id) from public.orders;
reset role;
do $$ begin assert (select delivery from public.orders) = 'unassigned' and (select courier_id from public.orders) is null, 'plus de livreur : en attente'; end $$;
-- Pour la suite, on remet la mission au livreur C (comme le ferait YA YO).
update public.orders set declined_by = '{}';
update public.couriers set online = false where user_id = :C2;
select public.dispatch_waiting();

-- ── Livreur C : accepte, collecte avec le code de remise, livre avec le code de réception ──
set role authenticated;
select pg_temp.act(:C);
do $$ begin assert (select count(*) from public.orders) = 1, 'le livreur voit sa mission'; end $$;
select public.courier_accept(id) from public.orders;
select pg_temp.expect($$select public.courier_collect((select id from public.orders), 'Z999')$$, 'WRONG_PICKUP_CODE');
select public.courier_collect(id, lower(:'pickup')) from public.orders;
select pg_temp.ok(public.my_receipt_code((select id from public.orders)) is null, 'le livreur ne lit pas le code de réception');

-- Pendant la livraison, l'acheteur ne peut plus annuler.
select pg_temp.act(:B);
select pg_temp.expect($$select public.buyer_cancel((select id from public.orders), 'too_slow')$$, 'INVALID_TRANSITION');
select public.my_receipt_code(id) as receipt from public.orders \gset

select pg_temp.act(:C);
select public.courier_arrive(id) from public.orders;
select public.courier_confirm_delivery(id, case when :'receipt' = '0000' then '1111' else '0000' end) as wrong from public.orders \gset
select pg_temp.ok(not :'wrong'::boolean, 'code faux refusé');
select public.courier_confirm_delivery(id, :'receipt') as ok from public.orders \gset
select pg_temp.ok(:'ok'::boolean, 'code juste accepté');
reset role;
do $$ begin assert (select payment from public.orders) = 'delivered' and (select delivered_at from public.orders) is not null, 'livrée'; end $$;
do $$ begin assert (select failed_receipt_attempts from public.order_codes) = 1, 'essai raté compté'; end $$;

-- Le versement au vendeur (rôle service) libère les fonds.
set role service_role;
select public.release_escrow(id) from public.orders;
reset role;
do $$ begin assert (select payment from public.orders) = 'released', 'fonds libérés'; end $$;
do $$ begin assert public.order_net(378000) = '{"items":378000,"commission":37800,"delivery":18900,"net":321300}'::jsonb, 'net vendeur'; end $$;
do $$ begin assert public.mission_pay(4.3, false) = 5200 and public.mission_pay(4.3, true) = 3000, 'paie livreur'; end $$;

-- ── Annulation (D18) : paiement à la livraison, avant la remise ; le stock revient ──
set role authenticated;
select pg_temp.act(:B);
select public.place_checkout(jsonb_build_array(jsonb_build_object('variant_id', (select id from public.product_variants where color = 'Bleu'), 'qty', 1)),
  (select id from public.addresses), 'tomorrow-am', 'cash') as ck2 \gset
do $$ begin assert (select stock from public.products) = 1, 'stock réservé (cash)'; end $$;
select public.buyer_cancel(id, 'cheaper', 'Trouvé moins cher') from public.orders where checkout_id = :'ck2';
reset role;
select pg_temp.ok((select payment from public.orders where checkout_id = :'ck2') = 'failed' and (select refund from public.orders where checkout_id = :'ck2') = 'none', 'annulée sans remboursement');
select pg_temp.ok((select stock from public.products) = 2, 'stock rendu');

-- ── Paiement refusé (C6) puis nouvel essai sur la même commande ──
set role authenticated;
select pg_temp.act(:B);
select public.place_checkout(jsonb_build_array(jsonb_build_object('variant_id', (select id from public.product_variants where color = 'Bleu'), 'qty', 1)),
  (select id from public.addresses), 'asap', 'mobile_money', '+243 850 674 579') as ck3 \gset
reset role;
set role service_role;
select public.payment_result(:'ck3', 1, 'insufficient_funds');
reset role;
select pg_temp.ok((select hold_until from public.checkouts where id = :'ck3') > now(), 'commande gardée 30 min');
set role authenticated;
select pg_temp.act(:B);
select public.retry_payment(:'ck3', 'mobile_money', '0812345678') as attempt \gset
select pg_temp.ok(:'attempt' = 2, 'deuxième essai');
reset role;
set role service_role;
select public.payment_result(:'ck3', 1, 'approved');  -- réponse de l'ancien essai : ignorée
reset role;
select pg_temp.ok((select status from public.checkouts where id = :'ck3') = 'pending', 'ancien essai ignoré');

-- ── Litige (D4) pendant la livraison ──
set role service_role;
select public.payment_result(:'ck3', 2, 'approved');
reset role;
update public.orders set seller = 'handed_over', delivery = 'delivering', payment = 'in_delivery', courier_id = :C where checkout_id = :'ck3';
set role authenticated;
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.buyer_open_dispute('%s', 'not_as_described', 'Couleur différente de la photo', '{}')$$, (select id from public.orders where checkout_id = :'ck3')), 'PROOF_REQUIRED');
select public.buyer_open_dispute(id, 'not_as_described', 'Couleur différente de la photo', array[:B || '/litige/1.jpg']) from public.orders where checkout_id = :'ck3';
select public.buyer_dispute_note(id, 'Le vendeur ne répond pas.') from public.orders where checkout_id = :'ck3';
select pg_temp.act(:C);
select pg_temp.expect(format($$select public.courier_confirm_delivery('%s', '0000')$$, (select id from public.orders where checkout_id = :'ck3')), 'DISPUTED');
select pg_temp.act(:S);
do $$ begin assert (select count(*) from public.disputes) = 1, 'la vendeuse voit le litige'; end $$;
select pg_temp.expect(format($$select public.decide_dispute('%s', 'refund')$$, (select id from public.orders where checkout_id = :'ck3')), 'NOT_FOUND');
select pg_temp.act(:A);
select public.decide_dispute(id, 'refund') from public.orders where checkout_id = :'ck3';
reset role;
select pg_temp.ok((select payment from public.orders where checkout_id = :'ck3') = 'refunded', 'acheteur remboursé');

-- ── Fil social : publication, commentaires, modération ──
set role authenticated;
select pg_temp.act(:S);
insert into public.posts (shop_id, kind, caption, media_paths, status) values (public.my_shop_id(), 'photo', 'Nouveau Flip 6', array[:S || '/posts/1.jpg'], 'published');
select pg_temp.expect($$update public.posts set status = 'masked'$$, 'P0001');
insert into public.post_products (post_id, product_id) select (select id from public.posts), id from public.products;
select pg_temp.act(:B);
insert into public.post_likes (post_id, user_id) select id, :B from public.posts;
insert into public.comments (post_id, author_id, text) select id, :B, 'Livraison à Kalamu ?' from public.posts;
insert into public.follows (user_id, shop_id) select :B, id from public.shops;
select pg_temp.act(:X);
do $$ begin assert (select likes from public.post_counts) = 1 and (select comments from public.post_counts) = 1, 'compteurs'; end $$;
do $$ begin assert (select count(*) from public.post_likes) = 0, 'on ne voit pas qui a aimé'; end $$;
do $$ begin assert (select followers from public.shop_counts) = 1, 'abonnés'; end $$;
select pg_temp.act(:S);
select public.moderate_comment(id, 'hide') from public.comments;
select pg_temp.act(:X);
do $$ begin assert (select count(*) from public.comments) = 0, 'commentaire masqué invisible'; end $$;
select pg_temp.act(:B);
do $$ begin assert (select count(*) from public.comments) = 1, 'l’auteur voit encore le sien'; end $$;
reset role;

-- ── Fil social en mode serveur (20261121010000) ──
set role authenticated;
select pg_temp.act(:S);
-- La boutique relit sa publication à l'écriture.
insert into public.posts (shop_id, kind, caption, media_paths, status)
  values (public.my_shop_id(), 'photo', 'Appelle le 0812345678 ou va sur wa.me/243812345678', array[:S || '/posts/2.jpg'], 'published') returning id \gset post2_
select pg_temp.ok((select caption from public.posts where id = :'post2_id') = 'Appelle le [Numéro masqué par YA YO] ou va sur [Lien masqué par YA YO]', 'légende filtrée par la base');
insert into public.posts (shop_id, kind, caption, status) values (public.my_shop_id(), 'photo', 'brouillon 0812345678', 'draft') returning id \gset draft_
select pg_temp.ok((select caption from public.posts where id = :'draft_id') = 'brouillon 0812345678', 'un brouillon garde la saisie');
select pg_temp.act(:X);
do $$ begin assert (select count(*) from public.posts where caption like 'brouillon%') = 0, 'brouillon invisible des autres'; end $$;
select pg_temp.act(:B);
insert into public.comments (post_id, author_id, text) values (:'post2_id', :B, 'Mon numéro : +243 81 234 5678') returning id \gset cm_
select pg_temp.ok((select status from public.comment_feed where id = :'cm_id') = 'masked', 'commentaire avec numéro masqué');
select pg_temp.ok((select text from public.comment_feed where id = :'cm_id') = 'Mon numéro : [Numéro masqué par YA YO]', 'numéro remplacé');
insert into public.comments (post_id, author_id, text) values (:'post2_id', :B, 'Il reste du rouge ?');
select pg_temp.act(:X);
do $$ begin assert (select count(*) from public.comment_feed) = 1, 'les autres voient seulement le commentaire visible'; end $$;
select pg_temp.act(:S);
do $$ begin assert (select count(*) from public.comment_feed where post_id in (select id from public.posts where caption like 'Appelle%')) = 2, 'la boutique voit tout pour modérer'; end $$;
-- La boutique ne commente pas ses publications (décision du 2026-12-01).
select pg_temp.expect(format($$insert into public.comments (post_id, author_id, text) values ('%s', '%s', 'Oui, il reste du rouge')$$, :'post2_id', :S), 'SELLER_NO_COMMENT');
reset role;

-- ── Fichiers : chacun dans son dossier ──
set role authenticated;
select pg_temp.act(:B);
insert into storage.objects (bucket_id, name) values ('private', :B || '/litige/1.jpg');
select pg_temp.expect(format($$insert into storage.objects (bucket_id, name) values ('media', '%s/x.jpg')$$, :S), '42501');
select pg_temp.act(:S);
do $$ begin assert (select count(*) from storage.objects where bucket_id = 'private') = 0, 'pièces privées des autres invisibles'; end $$;
reset role;

-- ── E-mail ajouté en A7 : recopié dans le profil seulement une fois confirmé ──
update auth.users set email = 'jean@exemple.cd' where id = :B;
select pg_temp.ok((select email from public.profiles where id = :B) is null, 'e-mail non confirmé non recopié');
update auth.users set email_confirmed_at = now() where id = :B;
select pg_temp.ok((select email from public.profiles where id = :B) = 'jean@exemple.cd', 'e-mail confirmé recopié');

-- ── Réglages (20261130000000) : valeurs actuelles, modifiables par un admin seulement ──
select pg_temp.act('');
set role anon;
select pg_temp.ok((public.rules() ->> 'commission_rate')::numeric = 0.10, 'commission inchangée : 10 %');
select pg_temp.ok((public.order_net(100000) ->> 'net')::int = 85000, 'net vendeur inchangé');
select pg_temp.ok(public.mission_pay(6.2, false) = 6100, 'paie livreur inchangée');
reset role;
set role authenticated;
select pg_temp.act(:X);
update public.app_settings set value = '0.5' where key = 'commission_rate';
select pg_temp.ok((public.rules() ->> 'commission_rate')::numeric = 0.10, 'un utilisateur ne change pas les réglages');
select pg_temp.act(:A);
update public.app_settings set value = 'false' where key = 'cash_enabled';
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses), 'asap', 'cash')$$,
  (select id from public.product_variants where color = 'Bleu')), 'CASH_CLOSED');
select pg_temp.act(:A);
update public.app_settings set value = 'true' where key = 'cash_enabled';
reset role;

-- ── Lien de paiement : créé par la vendeuse, ouvert sans compte, payé par l'acheteur ──
set role authenticated;
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.create_payment_link('%s')$$, (select id from public.products where name = 'JBL Flip 6')), 'NOT_YOUR_PRODUCT');
select pg_temp.act(:S);
select pg_temp.expect(format($$select public.create_payment_link('%s', null, 1, 'Appelle 0812345678')$$, (select id from public.products where name = 'JBL Flip 6')), 'CONTACT_IN_TEXT');
select public.create_payment_link((select id from public.products where name = 'JBL Flip 6'), null, 1, 'Patrick') as link \gset
select pg_temp.ok((select status from public.my_payment_links where code = :'link') = 'sent', 'lien envoyé');
-- La vendeuse qui relit sa page ne compte pas une ouverture.
select public.open_payment_link(:'link');
select pg_temp.ok((select opened_count from public.payment_links where code = :'link') = 0, 'la boutique ne compte pas');
reset role;
select pg_temp.act('');
set role anon;
select pg_temp.ok((public.open_payment_link(:'link') -> 'product' ->> 'price')::int = 189000, 'prix venu de la base');
select pg_temp.expect($$select public.pay_payment_link('ABCDEF', null, null, 'asap', 'cash')$$, '42501');
do $$ begin assert (select count(*) from public.payment_links) = 0, 'invité : aucun lien listé'; end $$;
reset role;
set role authenticated;
select pg_temp.act(:S);
select pg_temp.ok((select status from public.my_payment_links where code = :'link') = 'opened', 'lien ouvert');
select pg_temp.act(:X);
do $$ begin assert (select count(*) from public.payment_links) = 0, 'liens des autres invisibles'; end $$;
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.pay_payment_link('%s', null, (select id from public.addresses), 'asap', 'cash')$$, :'link'), 'BAD_VARIANT');
select public.pay_payment_link(:'link', (select id from public.product_variants where color = 'Bleu'), (select id from public.addresses), 'asap', 'cash') as lck \gset
select pg_temp.ok((select total from public.orders where checkout_id = :'lck') = 189000 + 5000, 'total = prix + livraison');
select pg_temp.expect(format($$select public.pay_payment_link('%s', null, (select id from public.addresses), 'asap', 'cash')$$, :'link'), 'LINK_PAID');
select pg_temp.act(:S);
select pg_temp.ok((select status from public.my_payment_links where code = :'link') = 'paid', 'lien payé');
select pg_temp.ok((select paid_total from public.my_payment_links where code = :'link') = 194000, 'montant encaissé visible');
-- Lien expiré, puis prolongé.
select public.create_payment_link((select id from public.products where name = 'JBL Flip 6')) as link2 \gset
reset role;
update public.payment_links set expires_at = now() - interval '1 hour' where code = :'link2';
set role authenticated;
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.pay_payment_link('%s', (select id from public.product_variants where color = 'Bleu'), (select id from public.addresses), 'asap', 'cash')$$, :'link2'), 'LINK_EXPIRED');
select pg_temp.act(:S);
select pg_temp.ok((select status from public.my_payment_links where code = :'link2') = 'expired', 'lien expiré');
select public.extend_payment_link(:'link2');
select pg_temp.ok((select status from public.my_payment_links where code = :'link2') = 'sent', 'lien prolongé');
reset role;

-- ── Livraison au prix de la distance (20261202000000) ──
update public.products set stock = 20;
-- 1 500 + 4,2 km × 300 + 18 min × 50 = 3 660 → 4 000 FC (arrondi au 500 supérieur).
select pg_temp.ok((public.delivery_price(4.2, 18) ->> 'fee')::int = 4000, 'devis simple');
update public.app_settings set value = '["00:00-23:59"]' where key = 'delivery_peak_windows';
-- 1 500 + 2 940 + 1 750 = 6 190 × 1,2 = 7 428 → 7 500 FC.
select pg_temp.ok((public.delivery_price(9.8, 35) ->> 'fee')::int = 7500, 'heure de pointe');
update public.app_settings set value = '[]' where key = 'delivery_peak_windows';
update public.app_settings set value = '6000' where key = 'delivery_max_fee';
select pg_temp.ok((public.delivery_price(30, 90) ->> 'fee')::int = 6000, 'plafond');
update public.app_settings set value = 'null' where key = 'delivery_max_fee';
update public.app_settings set value = 'true' where key = 'distance_pricing_enabled';
set role authenticated;
select pg_temp.act(:B);
select pg_temp.expect($$select public.save_delivery_quote(auth.uid(), (select id from public.addresses), (select id from public.shops), 4.2, 18)$$, '42501');
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses), 'asap', 'mobile_money', '0812345678')$$,
  (select id from public.product_variants where color = 'Bleu')), 'QUOTE_EXPIRED');
reset role;
select (public.save_delivery_quote(:B, (select id from public.addresses where user_id = :B), (select id from public.shops), 4.2, 18)).id as quote \gset
set role authenticated;
select pg_temp.act(:B);
select pg_temp.ok((select fee from public.delivery_quotes where id = :'quote') = 4000, 'l’acheteur lit son devis');
select public.place_checkout(jsonb_build_array(jsonb_build_object('variant_id', (select id from public.product_variants where color = 'Bleu'), 'qty', 1)),
  (select id from public.addresses), 'asap', 'mobile_money', '0812345678', null, null, array[:'quote']::uuid[]) as ckd \gset
select pg_temp.ok((select delivery_fee from public.orders where checkout_id = :'ckd') = 4000, 'livraison figée au devis');
select pg_temp.ok((select distance_km from public.orders where checkout_id = :'ckd') = 4.2, 'distance gardée pour le livreur');
select pg_temp.act(:X);
do $$ begin assert (select count(*) from public.delivery_quotes) = 0, 'devis des autres invisibles'; end $$;
reset role;
update public.delivery_quotes set expires_at = now() - interval '1 minute' where id = :'quote';
set role authenticated;
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses), 'asap', 'mobile_money', '0812345678', null, null, array['%s']::uuid[])$$,
  (select id from public.product_variants where color = 'Bleu'), :'quote'), 'QUOTE_EXPIRED');
reset role;
update public.app_settings set value = 'false' where key = 'distance_pricing_enabled';

-- ── Affiliation (20261203000000) ──
set role authenticated;
select pg_temp.act(:X);
select public.my_ref_code() as xcode \gset
select pg_temp.ok(public.my_ref_code() = :'xcode' and :'xcode' ~ '^[A-Z0-9]{6}$', 'code personnel stable');
select pg_temp.ok(public.track_ref(:'xcode') is null, 'fermé : aucun clic gardé');
select pg_temp.act(:B);
select pg_temp.ok((public.attach_referral(:'ckd', :'xcode') ->> 'reason') = 'closed', 'fermé : pas d’attribution');
reset role;
update public.app_settings set value = 'true' where key = 'affiliation_enabled';
set role authenticated;
select pg_temp.act(:S);
select pg_temp.expect($$update public.shops set affiliate_rate = 20 where owner_id = auth.uid()$$, 'AFFILIATE_RATE');
update public.shops set affiliate_rate = 8 where owner_id = auth.uid();
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.attach_referral('%s', 'ZZZZZZ')$$, :'ckd'), 'REF_UNKNOWN');
select pg_temp.ok(public.ref_code_valid(lower(:'xcode')) and not public.ref_code_valid('ZZZZZZ'), 'code vérifié avant la commande');
select public.track_ref(:'xcode') as click \gset
select pg_temp.ok(:'click' <> '', 'clic gardé sans rien révéler');
do $$ begin assert (select count(*) from public.affiliate_clicks) = 0, 'clics invisibles'; exception when insufficient_privilege then null; end $$;
-- Clic : 8 % du prix des articles, pas de la livraison.
select pg_temp.ok((public.attach_referral(:'ckd', null, :'click') ->> 'reason') = 'link', 'attribué par le lien');
reset role;
select pg_temp.ok((select affiliate_fee from public.orders where checkout_id = :'ckd') = floor((select items_total - discount from public.orders where checkout_id = :'ckd') * 0.08), '8 % hors livraison');
select pg_temp.ok((select affiliate_id::text from public.orders where checkout_id = :'ckd') = :X, 'affilié X');
set role authenticated;
select pg_temp.act(:B);
-- Son propre code ne rapporte rien.
select public.my_ref_code() as bcode \gset
select pg_temp.ok((public.attach_referral(:'ckd', :'bcode') ->> 'reason') = 'self', 'jamais pour soi-même');
reset role;
select pg_temp.ok((select affiliate_id from public.orders where checkout_id = :'ckd') is null, 'attribution retirée');
update public.affiliate_clicks set created_at = now() - interval '8 days';
set role authenticated;
select pg_temp.act(:B);
select pg_temp.ok((public.attach_referral(:'ckd', null, :'click') ->> 'reason') = 'none', 'clic de plus de 7 jours ignoré');
select pg_temp.ok((public.attach_referral(:'ckd', lower(:'xcode'), :'click') ->> 'reason') = 'code', 'le code saisi compte');
select pg_temp.act(:X);
select pg_temp.ok((public.my_affiliate_summary() ->> 'pending')::int = 0, 'pas payé : rien en attente');
reset role;
update public.orders set payment = 'delivered' where checkout_id = :'ckd';
set role authenticated;
select pg_temp.act(:X);
select pg_temp.ok((public.my_affiliate_summary() ->> 'pending')::int > 0, 'gain en attente jusqu’à la libération');
select pg_temp.act(:B);
select pg_temp.expect(format($$select public.attach_referral('%s', null)$$, :'ckd'), 'ALREADY_PAID');
reset role;
select public.release_escrow(o.id) from public.orders o where checkout_id = :'ckd';
select affiliate_fee as afee from public.orders where checkout_id = :'ckd' \gset
set role authenticated;
select pg_temp.act(:X);
select pg_temp.ok((public.my_affiliate_summary() ->> 'available')::int = :afee, 'gain disponible après la libération');
select pg_temp.ok((public.my_affiliate_summary() -> 'recent' -> 0 ->> 'state') = 'available', 'dernier gain listé');
select pg_temp.act(:S);
update public.shops set affiliate_rate = null where owner_id = auth.uid();
reset role;
-- ── Payer avec ses gains d'affiliation (20261207010000) ──
reset role;
update public.products set stock = 50;
insert into public.addresses (user_id, label, street, commune, phone, is_default) values (:X, 'Maison', '3 av. Lumumba', 'Gombe', '+243810000002', true);
select pg_temp.ok((select affiliate_balance(:X)) = :afee, 'solde = gains disponibles');
-- Solde plus petit que le panier : une partie en gains, le reste en Mobile Money.
set role authenticated;
select pg_temp.act(:X);
select pg_temp.ok(public.my_credit_balance() = :afee, 'solde visible');
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses where user_id = auth.uid()), 'asap', 'cash', null, null, null, null, true)$$, (select id from public.product_variants where color = 'Bleu')), 'CREDIT_CASH');
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses where user_id = auth.uid()), 'asap', 'credit')$$, (select id from public.product_variants where color = 'Bleu')), 'CREDIT_SHORT');
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses where user_id = auth.uid()), 'asap', 'mobile_money', null, null, null, null, true)$$, (select id from public.product_variants where color = 'Bleu')), 'UNKNOWN_OPERATOR');
select public.place_checkout(format('[{"variant_id":"%s","qty":1}]', (select id from public.product_variants where color = 'Bleu'))::jsonb, (select id from public.addresses where user_id = auth.uid()), 'asap', 'mobile_money', '0812345678', null, null, null, true) as ckp \gset
select pg_temp.ok(public.my_credit_balance() = 0, 'gains réservés dès la commande');
reset role;
select pg_temp.ok((select credit_used from public.checkouts where id = :'ckp') = :afee and (select method from public.checkouts where id = :'ckp') = 'mobile_money', 'partiel : Mobile Money pour le reste');
select pg_temp.ok((select sum(credit_used) from public.orders where checkout_id = :'ckp') = :afee, 'part des gains répartie sur les commandes');
-- Le paiement du reste échoue et le délai passe : les gains sont rendus.
select public.payment_result(:'ckp', 1, 'declined');
update public.checkouts set hold_until = now() - interval '1 minute' where id = :'ckp';
select public.expire_payments();
select pg_temp.ok((select affiliate_balance(:X)) = :afee, 'gains rendus après l’échec');
select public.expire_payments();
select pg_temp.ok((select affiliate_balance(:X)) = :afee, 'rendus une seule fois');
-- Solde qui couvre tout : paiement tout de suite, sans Mobile Money, puis remboursement.
update public.orders set affiliate_fee = 900000 where checkout_id = :'ckd';
set role authenticated;
select pg_temp.act(:X);
select public.place_checkout(format('[{"variant_id":"%s","qty":1}]', (select id from public.product_variants where color = 'Bleu'))::jsonb, (select id from public.addresses where user_id = auth.uid()), 'asap', 'credit') as ckc \gset
reset role;
select pg_temp.ok((select method from public.checkouts where id = :'ckc') = 'credit' and (select status from public.checkouts where id = :'ckc') = 'succeeded', 'tout en gains : payé');
select pg_temp.ok((select bool_and(payment = 'held_in_escrow' and method = 'credit') from public.orders where checkout_id = :'ckc'), 'commande en séquestre');
select pg_temp.ok((select affiliate_balance(:X)) = 900000 - (select amount from public.checkouts where id = :'ckc'), 'gains dépensés');
update public.orders set payment = 'refunded' where checkout_id = :'ckc';
select pg_temp.ok((select affiliate_balance(:X)) = 900000, 'remboursement : gains rendus');
update public.orders set payment = 'refunded' where checkout_id = :'ckc';
select pg_temp.ok((select affiliate_balance(:X)) = 900000, 'rendus une seule fois');

-- ── Retrait des gains (20261209010000) ──
set role authenticated;
select pg_temp.act(:X);
select pg_temp.expect($$select public.request_withdrawal(20000, '81 234 5678')$$, 'WITHDRAWAL_CLOSED');
reset role;
update public.app_settings set value = 'true' where key = 'withdrawal_enabled';
set role authenticated;
select pg_temp.act(:X);
select pg_temp.expect($$select public.request_withdrawal(20000, '12 345')$$, 'UNKNOWN_OPERATOR');
select pg_temp.expect($$select public.request_withdrawal(100, '81 234 5678')$$, 'AMOUNT_TOO_LOW');
select pg_temp.expect($$select public.request_withdrawal(99999999, '81 234 5678')$$, 'BALANCE_SHORT');
select public.request_withdrawal(20000, '81 234 5678') as wid \gset
select pg_temp.ok(public.my_credit_balance() = 900000 - 20000, 'retrait : gains réservés');
select pg_temp.expect($$select public.request_withdrawal(20000, '81 234 5678')$$, 'WITHDRAWAL_PENDING');
select pg_temp.ok((select count(*) from public.affiliate_withdrawals) = 1, 'je vois mon retrait');
select pg_temp.expect($$update public.affiliate_withdrawals set status = 'completed'$$, '42501');
reset role;
update public.affiliate_withdrawals set status = 'failed', failure_code = 'DECLINED' where id = :'wid';
select pg_temp.ok((select affiliate_balance(:X)) = 900000, 'retrait échoué : gains rendus');
update public.affiliate_withdrawals set status = 'completed' where id = :'wid';
select pg_temp.ok((select affiliate_balance(:X)) = 900000 - 20000, 'retrait versé : gains retirés du solde');
delete from public.affiliate_withdrawals;
update public.app_settings set value = 'false' where key = 'withdrawal_enabled';
update public.app_settings set value = 'false' where key = 'affiliation_enabled';
set role authenticated;
select pg_temp.act(:X);
select pg_temp.ok(public.my_credit_balance() = 0, 'fermé : solde non utilisable');
select pg_temp.expect(format($$select public.place_checkout('[{"variant_id":"%s","qty":1}]', (select id from public.addresses where user_id = auth.uid()), 'asap', 'credit')$$, (select id from public.product_variants where color = 'Bleu')), 'CREDIT_CLOSED');
reset role;

-- ── Apparence Premium (20261204000000) ──
set role authenticated;
select pg_temp.act(:S);
select pg_temp.ok((public.my_look() ->> 'active')::boolean = false, 'pas Premium par défaut');
select pg_temp.expect($$select public.publish_look('{"accent":"blue"}')$$, 'NOT_PREMIUM');
select pg_temp.expect(format($$select public.admin_set_premium('%s', now() + interval '30 days')$$, public.my_shop_id()), 'FORBIDDEN');
select pg_temp.expect($$update public.shops set premium_until = now() + interval '1 year' where owner_id = auth.uid()$$, '42501');
select pg_temp.expect($$select public.start_premium_trial()$$, 'PREMIUM_CLOSED');
reset role;
update public.app_settings set value = 'true' where key = 'premium_enabled';
update public.app_settings set value = '["Mode"]' where key = 'premium_categories';
update public.shops set category = 'Électronique et audio';
set role authenticated;
select pg_temp.act(:S);
select pg_temp.expect($$select public.start_premium_trial()$$, 'PREMIUM_CATEGORY');
reset role;
update public.shops set category = 'Mode';
set role authenticated;
select pg_temp.act(:S);
select pg_temp.ok((public.start_premium_trial() ->> 'active')::boolean, 'mois offert : Premium actif');
select pg_temp.expect($$select public.start_premium_trial()$$, 'TRIAL_USED');
reset role;
select pg_temp.ok((select premium_until::date from public.shops) = (now() + interval '30 days')::date, '30 jours offerts');
update public.app_settings set value = 'false' where key = 'premium_enabled';
set role authenticated;
select pg_temp.act(:S);
select pg_temp.expect($$select public.publish_look('{"accent":"pink"}')$$, 'BAD_ACCENT');
select pg_temp.expect($$select public.publish_look('{"slogan":"Appelle le 0812345678"}')$$, 'SLOGAN_CONTACT');
select pg_temp.expect($$select public.publish_look('{"slogan":"0123456789012345678901234567890123456789012345678901234567890"}')$$, 'SLOGAN_TOO_LONG');
select pg_temp.expect(format($$select public.publish_look('{"featured":["%s"]}')$$, gen_random_uuid()), 'FEATURED_NOT_ONLINE');
select pg_temp.expect($$select public.publish_look('{"sections":["featured","reviews"]}')$$, 'BAD_SECTIONS');
select pg_temp.expect($$select public.publish_look('{"banner_path":"someone-else/banner.jpg"}')$$, 'BAD_FILE');
select pg_temp.ok((public.publish_look(jsonb_build_object('accent', 'green', 'slogan', 'Le wax de Kinshasa', 'sections', '["reviews","featured","collections"]'::jsonb,
  'hidden', '["collections"]'::jsonb, 'featured', jsonb_build_array((select id from public.products where name = 'JBL Flip 6')), 'banner_path', :S || '/banner-1.jpg'))
  -> 'look' ->> 'accent') = 'green', 'apparence publiée');
select pg_temp.act(:B);
select pg_temp.ok((public.shop_look((select id from public.shops)) ->> 'slogan') = 'Le wax de Kinshasa', 'vue par l’acheteur');
select pg_temp.ok(jsonb_array_length(public.shop_look((select id from public.shops)) -> 'featured') = 1, 'vedette en ligne');
select pg_temp.ok((public.shop_look((select id from public.shops)) -> 'sections' ->> 0) = 'reviews', 'ordre des sections');
select pg_temp.act(:S);
select pg_temp.ok((public.hide_look() -> 'look' ->> 'visible')::boolean = false, 'retour à l’apparence standard');
select pg_temp.act(:B);
select pg_temp.ok(public.shop_look((select id from public.shops)) is null, 'standard : rien pour l’acheteur');
select pg_temp.act(:S);
-- ── US-33b · Templates (20261206000000) ──
select pg_temp.expect($$select public.publish_look('{"template":"neon"}')$$, 'BAD_TEMPLATE');
select pg_temp.expect($$select public.publish_look('{"template":"douce","custom_accent":"#f2f0ee"}')$$, 'LOW_CONTRAST');
select pg_temp.expect($$select public.publish_look('{"template":"lin"}')$$, 'BAD_TEMPLATE');
select pg_temp.expect($$select public.publish_look('{"font":"elegante"}')$$, 'BAD_FONT');
select pg_temp.expect($$select public.publish_look('{"cards":"verre"}')$$, 'BAD_CARDS');
select pg_temp.ok((public.publish_look('{"palette":"noir","custom_accent":"#f2f2f2"}') -> 'look' ->> 'custom_accent') = '#f2f2f2', 'couleur claire lisible sur fond noir');
select pg_temp.expect($$select public.publish_look('{"sections":["featured","collections","reviews","drop"],"drop_title":"Wax d’été"}')$$, 'DROP_INCOMPLETE');
select pg_temp.expect($$select public.publish_look('{"sections":["featured","collections","reviews","drop"],"drop_title":"Wax","drop_at":"2020-01-01T00:00:00Z"}')$$, 'DROP_DATE');
select pg_temp.ok((select true from (select public.publish_look('{"sections":["featured","collections","reviews","drop"],"hidden":["drop"]}')) x), 'drop masqué : pas de date demandée');
select pg_temp.expect($$select public.publish_look('{"sections":["featured","collections","reviews","story"]}')$$, 'STORY_EMPTY');
select pg_temp.expect($$select public.publish_look('{"sections":["featured","collections","reviews","story"],"story_text":"Écris-nous sur wa.me/243812345678"}')$$, 'TEXT_CONTACT');
select pg_temp.expect($$select public.publish_look('{"sections":["featured","collections","reviews","featured"]}')$$, 'BAD_SECTIONS');
select pg_temp.ok((public.publish_look(jsonb_build_object('template', 'douce', 'palette', 'gris', 'font', 'prestige', 'buttons', 'leger', 'cards', 'ombre', 'cover_focus', 0.3,
  'sections', '["drop","featured","collections","reviews","story","hours"]'::jsonb, 'drop_title', 'Collection d’été', 'drop_at', now() + interval '5 days',
  'story_text', 'Atelier familial depuis 2009.', 'hours_text', 'Lun–sam 9 h–18 h · Gombe, Limete', 'banner_path', :S || '/banner-2.jpg', 'logo_path', :S || '/logo-2.jpg'))
  -> 'look' -> 'pending' ->> 'banner_path') = :S || '/banner-2.jpg', 'nouvelle couverture en attente de vérification');
select pg_temp.act(:B);
select pg_temp.ok((public.shop_look((select id from public.shops)) ->> 'banner_path') is null, 'acheteur : pas de nouvelle couverture tant que YA YO n’a pas vérifié');
select pg_temp.ok((public.shop_look((select id from public.shops)) ->> 'template') = 'douce' and (public.shop_look((select id from public.shops)) ->> 'drop_title') = 'Collection d’été', 'template et drop visibles');
select pg_temp.ok(public.shop_look((select id from public.shops)) -> 'pending' is null, 'acheteur : pas d’images en attente');
select pg_temp.expect(format($$select public.admin_review_look('%s', true)$$, (select id from public.shops)), 'FORBIDDEN');
select pg_temp.act(:A);
select pg_temp.ok((select count(*) from public.admin_pending_looks()) = 1, 'YA YO voit la boutique à vérifier');
select public.admin_review_look((select id from public.shops), true);
select pg_temp.act(:B);
select pg_temp.ok((public.shop_look((select id from public.shops)) ->> 'banner_path') = :S || '/banner-2.jpg', 'couverture visible après vérification');
reset role;
select pg_temp.ok((select avatar_path from public.shops) = :S || '/logo-2.jpg', 'logo vérifié appliqué');
set role authenticated;
select pg_temp.act(:S);
select public.publish_look(jsonb_build_object('banner_path', :S || '/banner-3.jpg'));
select pg_temp.act(:A);
select public.admin_review_look((select id from public.shops), false);
select pg_temp.act(:S);
select pg_temp.ok((public.my_look() -> 'look' ->> 'images_rejected_at') is not null, 'image refusée : le vendeur le voit');
select public.publish_look('{"accent":"green","slogan":"Le wax de Kinshasa"}');
reset role;
update public.shops set premium_until = now() - interval '1 day';
set role authenticated;
select pg_temp.act(:B);
select pg_temp.ok(public.shop_look((select id from public.shops)) is null, 'fin de Premium : page standard');
reset role;
select pg_temp.ok((select slogan from public.shop_looks) = 'Le wax de Kinshasa', 'réglages gardés pour une réactivation');
update public.shops set premium_until = null;

-- ── Abonnement Premium payé (20261205000000) ──
update public.app_settings set value = 'true' where key = 'premium_enabled';
update public.app_settings set value = 'false' where key = 'momo_enabled';
set role authenticated;
select pg_temp.act(:S);
select pg_temp.expect($$select public.start_premium_payment('month', '0812345678')$$, 'MOMO_CLOSED');
reset role;
update public.app_settings set value = 'true' where key = 'momo_enabled';
set role authenticated;
select pg_temp.act(:S);
select pg_temp.expect($$select public.start_premium_payment('week', '0812345678')$$, 'BAD_PLAN');
select pg_temp.expect($$select public.start_premium_payment('month', '0712345678')$$, 'UNKNOWN_OPERATOR');
select public.start_premium_payment('month', '0812345678') as pp \gset
select pg_temp.expect($$select public.start_premium_payment('year', '0812345678')$$, 'PAYMENT_PENDING');
select pg_temp.ok((public.my_premium_payment(:'pp') ->> 'status') = 'pending', 'paiement en attente');
select pg_temp.expect(format($$select public.premium_payment_result('%s', 'approved')$$, :'pp'), '42501');
select pg_temp.act(:B);
select pg_temp.ok(public.my_premium_payment(:'pp') is null, 'invisible des autres');
reset role;
select pg_temp.ok((select amount from public.premium_payments) = 5 and (select currency from public.premium_payments) = 'USD', '5 $ relus dans la base');
update public.shops set premium_until = now() + interval '10 days';
select public.premium_payment_result(:'pp', 'approved');
select pg_temp.ok((select premium_until::date from public.shops) = (now() + interval '10 days' + interval '1 month')::date, 'le mois payé s’ajoute');
select public.premium_payment_result(:'pp', 'approved');
select pg_temp.ok((select premium_until::date from public.shops) = (now() + interval '10 days' + interval '1 month')::date, 'pas compté deux fois');
update public.shops set premium_until = null;
update public.app_settings set value = 'false' where key = 'premium_enabled';

-- ── US-33d · rappel J-3 et fin de Premium (20261216000000) ──
set role authenticated;
select pg_temp.act(:S);
select pg_temp.expect($$select * from public.premium_notices_due()$$, '42501');
select pg_temp.expect($$select * from public.premium_notices$$, '42501');
reset role;
update public.shops set premium_until = now() + interval '10 days';
select pg_temp.ok((select count(*) from public.premium_notices_due()) = 0, 'pas de rappel à 10 jours');
update public.shops set premium_until = now() + interval '2 days 23 hours';
select pg_temp.ok((select count(*) from public.premium_notices_due() where kind = 'reminder') = 1, 'rappel à J-3');
select pg_temp.ok((select phone from public.premium_notices_due()) is not null, 'numéro de la boutique trouvé');
select public.premium_notice_done((select id from public.premium_notices), 'sent');
select pg_temp.ok((select count(*) from public.premium_notices_due()) = 0, 'rappel envoyé une seule fois');
-- Renouvelée : nouvelle échéance, nouveau rappel le moment venu, pas tout de suite.
update public.shops set premium_until = premium_until + interval '1 month';
select pg_temp.ok((select count(*) from public.premium_notices_due()) = 0, 'renouvelée : pas de nouveau rappel avant J-3');
-- Échéance passée : avis de fin, apparence standard, produits en ligne.
update public.shops set premium_until = now() - interval '1 hour';
select pg_temp.ok((select count(*) from public.premium_notices_due() where kind = 'expired') = 1, 'avis de fin à l’échéance');
select pg_temp.ok(not public.premium_active((select id from public.shops)), 'Premium terminé');
select pg_temp.ok((select count(*) from public.premium_notices where kind = 'reminder' and status = 'pending') = 0, 'aucun rappel en retard envoyé après la fin');
select public.premium_notice_done(n.id, 'failed', 'Infobip HTTP 400') from public.premium_notices n where n.kind = 'expired';
update public.shops set premium_until = now() - interval '5 days';
select pg_temp.ok((select count(*) from public.premium_notices_due()) = 0, 'vieilles échéances : pas de SMS');
update public.app_settings set value = 'false' where key = 'premium_sms_enabled';
update public.shops set premium_until = now() + interval '1 day';
select pg_temp.ok((select count(*) from public.premium_notices_due()) = 0, 'SMS coupés par le réglage');
update public.app_settings set value = 'true' where key = 'premium_sms_enabled';
update public.shops set premium_until = null;
delete from public.premium_notices;

-- ── Bascule de paiement (20261216010000) ──
select pg_temp.ok((public.payment_config() ->> 'mode') = 'sandbox' and (public.payment_config() ->> 'provider') = 'pawapay', 'sandbox et pawaPay par défaut');
set role authenticated;
select pg_temp.act(:S);
select pg_temp.expect($$select public.payment_config()$$, '42501');
select pg_temp.ok(not exists (select 1 from public.app_settings where key = 'payment_mode'), 'mode de paiement caché aux vendeurs');
reset role;

-- ── Console YA YO (20261208000000) ──
update public.shops set status = 'pending';
select id as shopid from public.shops \gset
set role authenticated;
select pg_temp.act(:B);
select pg_temp.expect($$select public.admin_review_queue()$$, 'FORBIDDEN');
select pg_temp.expect(format($$select public.admin_decide_shop('%s', 'approved')$$, :'shopid'), 'FORBIDDEN');
select pg_temp.act(:A);
select pg_temp.ok(jsonb_array_length(public.admin_review_queue() -> 'shops') = 1, 'la boutique en attente est dans la file');
select pg_temp.ok((public.admin_review_queue() -> 'shops' -> 0 ->> 'name') = 'JBL Store Kin', 'nom de la boutique');
select pg_temp.expect(format($$select public.admin_decide_shop('%s', 'pending')$$, :'shopid'), 'BAD_STATUS');
select public.admin_decide_shop(:'shopid', 'rejected', 'Photo floue');
reset role;
select pg_temp.ok((select status from public.shops) = 'rejected', 'boutique refusée');
set role authenticated;
select pg_temp.act(:A);
select pg_temp.ok(jsonb_array_length(public.admin_review_queue() -> 'shops') = 0, 'plus dans la file');
select public.admin_decide_shop(:'shopid', 'approved');
reset role;
select pg_temp.ok((select status from public.shops) = 'approved', 'boutique validée');
select pg_temp.ok((select reviewed_at from public.shop_kyc) is not null or not exists (select 1 from public.shop_kyc), 'pièces marquées relues');
set role authenticated;
select pg_temp.act(:A);
select pg_temp.expect(format($$select public.admin_decide_courier('%s', 'approved')$$, '00000000-0000-0000-0000-00000000dead'), 'NOT_FOUND');
reset role;

select 'tous les tests passent' as resultat;

/* ---------- Numéro de versement privé ---------- */
set role anon;
select pg_temp.expect($$select payout_phone from public.shops limit 1$$, '42501');
select pg_temp.ok((select count(*) from public.shops) >= 0, 'les autres colonnes de la boutique restent lisibles');
reset role;
update public.shops set payout_phone = '+243812345678' where owner_id = :S;
select pg_temp.act(:S);
set role authenticated;
select pg_temp.ok(public.my_payout_phone() = '+243812345678', 'la vendeuse relit son numéro de versement');
select pg_temp.expect($$select payout_phone from public.shops limit 1$$, '42501');
reset role;

/* ---------- Temps réel : journal des paiements (alerte « Paiement sécurisé ») ---------- */
reset role;
create temp table paiements_b as select c.id from public.checkouts c where c.buyer_id = :B;
grant select on paiements_b to authenticated;
set role authenticated;
select pg_temp.act(:B);
select pg_temp.ok(exists (select 1 from public.order_events where order_id is null and type = 'payment.held_in_escrow'), 'l''acheteur lit le séquestre de son paiement');
select pg_temp.act(:X);
select pg_temp.ok(not exists (select 1 from public.order_events where order_id is null and checkout_id in (select id from paiements_b)), 'un intrus ne lit pas les paiements de l''acheteur');
select pg_temp.act(:S);
select pg_temp.ok(not exists (select 1 from public.order_events where order_id is null and checkout_id in (select id from paiements_b)), 'la vendeuse ne lit pas les paiements de l''acheteur');
reset role;
select pg_temp.ok((select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('orders', 'checkouts', 'order_events', 'posts', 'comments', 'products')) = 6, 'tables diffusées en temps réel');
/* ---------- Communes, point sur la carte, devis de secours (20261214010000) ---------- */
select pg_temp.ok((select count(*) from public.communes where city = 'Kinshasa') = 24, '24 communes de Kinshasa');
select pg_temp.ok(exists (select 1 from public.communes where name = 'Mont-Ngafula'), 'Mont-Ngafula présente');
select id as baddr from public.addresses where user_id = :B limit 1 \gset
set role authenticated;
select pg_temp.act(:B);
select pg_temp.ok((select count(*) from public.communes) = 24, 'liste lisible par l’app');
select pg_temp.expect($$update public.addresses set lat = 48.85, lng = 2.35 where user_id = auth.uid()$$, '23514');
select (public.estimate_delivery_quotes((select id from public.addresses where user_id = :B limit 1), array[(select id from public.shops limit 1)])).fee as fee_commune \gset
select pg_temp.ok(:fee_commune >= 1500, 'devis de secours au centre de la commune');
update public.addresses set lat = -4.44, lng = 15.27 where user_id = auth.uid();
select pg_temp.ok((select (public.estimate_delivery_quotes((select id from public.addresses where user_id = :B limit 1), array[(select id from public.shops limit 1)])).distance_km) > 0, 'devis de secours depuis le point placé');
select pg_temp.expect($$select public.estimate_delivery_quotes((select id from public.addresses limit 1), array['00000000-0000-0000-0000-00000000dead']::uuid[])$$, 'UNAVAILABLE');
select pg_temp.act(:X);
select pg_temp.expect(format($$select public.estimate_delivery_quotes('%s', array[(select id from public.shops limit 1)])$$, :'baddr'), 'NO_ADDRESS');
reset role;
set role anon;
select pg_temp.expect($$select public.estimate_delivery_quotes(gen_random_uuid(), array[gen_random_uuid()])$$, '42501');
reset role;
/* ---------- App livreur branchée (20261215000000) ---------- */
update public.profiles set name = 'Patrick Kabongo' where id = :C;
select id as corder from public.orders where courier_id = :C limit 1 \gset
set role authenticated;
select pg_temp.act(:B);
select pg_temp.ok((select name from public.order_courier_cards(array[:'corder'::uuid])) = 'Patrick K.', 'carte du livreur lue par l’acheteur');
select pg_temp.ok((select vehicle from public.order_courier_cards(array[:'corder'::uuid])) = 'Moto', 'véhicule du livreur');
select pg_temp.act(:X);
select pg_temp.ok((select count(*) from public.order_courier_cards(array[:'corder'::uuid])) = 0, 'carte invisible pour un intrus');
select pg_temp.expect($$select public.courier_set_online(true)$$, 'NOT_COURIER');
select pg_temp.act(:C);
update public.couriers set registration_path = :'C' || '/kyc/carte-grise.jpg', selfie_path = :'C' || '/kyc/selfie.jpg' where user_id = auth.uid();
select public.courier_set_online(false);
select pg_temp.ok(not (select online from public.couriers where user_id = auth.uid()), 'hors ligne');
select public.courier_set_online(true);
select pg_temp.ok((select online from public.couriers where user_id = auth.uid()), 'en ligne');
reset role;
-- Une mission proposée à un livreur qui passe hors ligne repart ; sans autre livreur, elle attend.
update public.couriers set online = false where user_id <> :C;
update public.orders set seller = 'ready', delivery = 'assigned', courier_id = :C, cancelled_at = null, declined_by = '{}' where id = :'corder';
set role authenticated;
select pg_temp.act(:C);
select public.courier_set_online(false);
reset role;
select pg_temp.ok((select courier_id is null and delivery = 'unassigned' from public.orders where id = :'corder'), 'proposition rendue en passant hors ligne');
set role authenticated;
select pg_temp.act(:C);
select public.courier_set_online(true);
reset role;
select pg_temp.ok((select courier_id = :C and delivery = 'assigned' from public.orders where id = :'corder'), 'commande en attente proposée dès la mise en ligne');

/* ---------- Suivi du livreur en direct (20261217000000) ---------- */
-- Les missions des tests précédents sont closes : seule corder reste.
update public.orders set delivery = 'delivered' where courier_id = :C and id <> :'corder' and delivery in ('picking_up', 'delivering');
set role authenticated;
select pg_temp.act(:C);
-- Mission proposée mais pas acceptée : rien n'est partagé.
select pg_temp.ok(not public.courier_report_position(-4.32, 15.31), 'pas de partage avant l’acceptation');
select public.courier_accept(:'corder'::uuid);
select pg_temp.ok(public.courier_report_position(-4.32, 15.31, 90, 25, 12), 'position partagée pendant la mission');
select pg_temp.ok(not public.courier_report_position(48.85, 2.35), 'position hors Kinshasa ignorée');
select pg_temp.act(:B);
select pg_temp.ok((select count(*) from public.courier_positions) = 1, 'l’acheteur voit la position');
select pg_temp.ok((public.order_live_map(:'corder'::uuid) -> 'courier' ->> 'lat')::numeric = -4.32, 'carte D2 : position du livreur');
select pg_temp.ok(public.order_live_map(:'corder'::uuid) -> 'shop' ->> 'lat' is not null, 'carte D2 : boutique');
select pg_temp.ok(public.order_live_map(:'corder'::uuid) ->> 'transport' = 'Moto', 'carte D2 v2 : véhicule du livreur');
select pg_temp.act(:S);
select pg_temp.ok((select count(*) from public.courier_positions) = 1, 'la vendeuse voit la position');
select pg_temp.act(:X);
select pg_temp.ok((select count(*) from public.courier_positions) = 0, 'position invisible pour un intrus');
select pg_temp.expect(format($$select public.order_live_map('%s')$$, :'corder'), 'FORBIDDEN');
select pg_temp.expect($$insert into public.courier_positions (courier_id, lat, lng) values (auth.uid(), -4.3, 15.3)$$, '42501');
reset role;
-- Mission terminée : la position s'efface.
update public.orders set delivery = 'delivered', delivered_at = now() where id = :'corder';
select pg_temp.ok((select count(*) from public.courier_positions) = 0, 'position effacée après la livraison');
select pg_temp.act(:B);
select pg_temp.ok(public.order_live_map(:'corder'::uuid) ->> 'plate' is null, 'plaque cachée après la livraison');
reset role;

/* ---------- Remboursements Makuta (20261224000000) ---------- */
-- Commande payée par Makuta puis annulée : remboursement mis en file sur le même numéro.
set role authenticated;
select pg_temp.act(:B);
select public.place_checkout(jsonb_build_array(jsonb_build_object('variant_id', (select id from public.product_variants where color = 'Bleu'), 'qty', 1)),
  (select id from public.addresses), 'asap', 'mobile_money', '0812345678') as mk \gset
reset role;
insert into public.makuta_transactions (checkout_id, attempt, operator, phone, amount, currency, status)
  select id, attempt, 'DRC_MPESA', '243812345678', amount - credit_used, 'CDF', 'completed' from public.checkouts where id = :'mk';
set role service_role;
select public.payment_result(:'mk', 1, 'approved', 'MK-1');
reset role;
update public.orders set seller = 'new', delivery = 'unassigned' where checkout_id = :'mk';
set role authenticated;
select pg_temp.act(:B);
select public.buyer_cancel(id, 'cheaper') from public.orders where checkout_id = :'mk';
reset role;
select pg_temp.ok((select refund = 'sent' from public.orders where checkout_id = :'mk'), 'remboursement marqué envoyé');
select pg_temp.ok((select count(*) = 1 from public.makuta_payouts p join public.orders o on o.id = p.order_id
  where o.checkout_id = :'mk' and p.kind = 'refund' and p.status = 'queued' and p.operator = 'DRC_MPESA' and p.phone = '243812345678' and p.amount = o.total - o.credit_used), 'remboursement Makuta en file, même numéro et montant');
set role service_role;
select pg_temp.ok((select count(*) from public.makuta_refunds_due()) >= 1, 'file lisible par le service');
reset role;
set role authenticated;
select pg_temp.act(:B);
select pg_temp.expect('select * from public.makuta_payouts', '42501');
select pg_temp.expect('select * from public.makuta_refunds_due()', '42501');
reset role;
-- Litige tranché « remboursement » : la commande passe aussi en « remboursement envoyé ».
select pg_temp.ok((select bool_and(refund = 'sent') from public.orders where payment = 'refunded' and method <> 'cash'), 'toute commande remboursée en ligne est marquée envoyée');

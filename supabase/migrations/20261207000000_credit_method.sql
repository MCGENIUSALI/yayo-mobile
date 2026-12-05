-- Payer avec ses gains d'affiliation : nouveau moyen de paiement « credit »
-- (commande réglée entièrement avec le solde). Dans un fichier à part : une valeur
-- d'enum ajoutée ne s'utilise qu'après la fin de la transaction qui l'a créée.
alter type public.payment_method add value if not exists 'credit';

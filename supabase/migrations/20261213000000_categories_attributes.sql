-- US-02b (2026-12-05) : Univers › Catégorie › Type, et détails produit pour les filtres.
-- Mode d'abord : 13 catégories, des types pour Chaussures, Sacs, Bijoux et Tissus.
-- Les filtres Mode (pour qui, tailles, style, matière) et l'état vivent dans products.attributes.

-- 1. Anciens noms : leurs produits suivent le renommage.
do $$
begin
  if exists (select 1 from public.categories where name = 'Mode › Vêtements')
     and not exists (select 1 from public.categories where name = 'Mode › Hauts et t-shirts') then
    update public.categories set name = 'Mode › Hauts et t-shirts' where name = 'Mode › Vêtements';
  end if;
  if exists (select 1 from public.categories where name = 'Électronique › Enceintes')
     and not exists (select 1 from public.categories where name = 'Électronique › Audio › Enceintes') then
    update public.categories set name = 'Électronique › Audio › Enceintes' where name = 'Électronique › Enceintes';
  end if;
end $$;

-- 2. Arbre complet (le nom est la clé ; la position fixe l'ordre de l'app).
insert into public.categories (name, department, position) values
  ('Mode › Robes', 'mode', 20),
  ('Mode › Hauts et t-shirts', 'mode', 40),
  ('Mode › Chemises', 'mode', 60),
  ('Mode › Pantalons et jeans', 'mode', 80),
  ('Mode › Jupes et shorts', 'mode', 100),
  ('Mode › Ensembles', 'mode', 120),
  ('Mode › Vestes et manteaux', 'mode', 140),
  ('Mode › Costumes et abacost', 'mode', 160),
  ('Mode › Sous-vêtements et pyjamas', 'mode', 180),
  ('Mode › Chaussures', 'mode', 200),
  ('Mode › Chaussures › Sneakers', 'mode', 201),
  ('Mode › Chaussures › Talons', 'mode', 202),
  ('Mode › Chaussures › Sandales et mules', 'mode', 203),
  ('Mode › Chaussures › Mocassins', 'mode', 204),
  ('Mode › Chaussures › Bottes', 'mode', 205),
  ('Mode › Sacs', 'mode', 220),
  ('Mode › Sacs › Sacs à main', 'mode', 221),
  ('Mode › Sacs › Sacs à dos', 'mode', 222),
  ('Mode › Sacs › Pochettes', 'mode', 223),
  ('Mode › Bijoux, montres et accessoires', 'mode', 240),
  ('Mode › Bijoux, montres et accessoires › Bijoux', 'mode', 241),
  ('Mode › Bijoux, montres et accessoires › Montres', 'mode', 242),
  ('Mode › Bijoux, montres et accessoires › Lunettes', 'mode', 243),
  ('Mode › Bijoux, montres et accessoires › Ceintures', 'mode', 244),
  ('Mode › Bijoux, montres et accessoires › Casquettes et chapeaux', 'mode', 245),
  ('Mode › Bijoux, montres et accessoires › Foulards', 'mode', 246),
  ('Mode › Tissus et pagnes', 'mode', 260),
  ('Mode › Tissus et pagnes › Wax', 'mode', 261),
  ('Mode › Tissus et pagnes › Bazin', 'mode', 262),
  ('Mode › Tissus et pagnes › Dentelle', 'mode', 263),
  ('Mode › Tissus et pagnes › Autres tissus', 'mode', 264),
  ('Électronique › Téléphones et tablettes', 'electronique', 1020),
  ('Électronique › Audio', 'electronique', 1040),
  ('Électronique › Audio › Enceintes', 'electronique', 1041),
  ('Électronique › Audio › Casques', 'electronique', 1042),
  ('Électronique › Audio › Écouteurs', 'electronique', 1043),
  ('Électronique › Accessoires', 'electronique', 1060),
  ('Électronique › Accessoires › Batteries et chargeurs', 'electronique', 1061),
  ('Électronique › Accessoires › Câbles', 'electronique', 1062),
  ('Électronique › Accessoires › Coques et protections', 'electronique', 1063),
  ('Beauté › Soins', 'beaute', 2020),
  ('Beauté › Maquillage', 'beaute', 2040),
  ('Beauté › Parfums', 'beaute', 2060),
  ('Beauté › Cheveux', 'beaute', 2080),
  ('Maison › Déco', 'maison', 3020),
  ('Maison › Éclairage', 'maison', 3040),
  ('Maison › Cuisine', 'maison', 3060),
  ('Maison › Linge de maison', 'maison', 3080)
on conflict (name) do update set department = excluded.department, position = excluded.position;

-- 3. Détails produit : { for, sizes[], style, material, condition }.
alter table public.products add column if not exists attributes jsonb not null default '{}'::jsonb;
alter table public.products drop constraint if exists products_attributes_shape;
alter table public.products add constraint products_attributes_shape check (
  jsonb_typeof(attributes) = 'object'
  and pg_column_size(attributes) < 2048
  and (not attributes ? 'for' or attributes ->> 'for' in ('femme', 'homme', 'mixte', 'fille', 'garcon', 'bebe'))
  and (not attributes ? 'style' or attributes ->> 'style' in ('decontracte', 'chic', 'soiree', 'sport', 'traditionnel'))
  and (not attributes ? 'material' or attributes ->> 'material' in ('coton', 'wax', 'bazin', 'jean', 'lin', 'soie', 'cuir', 'synthetique'))
  and (not attributes ? 'condition' or attributes ->> 'condition' in ('neuf', 'occasion'))
  and (not attributes ? 'sizes' or jsonb_typeof(attributes -> 'sizes') = 'array')
);
grant insert (attributes), update (attributes) on public.products to authenticated;
create index if not exists products_attributes_idx on public.products using gin (attributes);

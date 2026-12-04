-- El codi DESCUENTO9 passa a dir-se DESCOMTE9 (mateixes condicions: 9 € fixos,
-- sense comanda mínima, només el 04/12/2026, una vegada per client).
-- Només es reanomena si encara no l'ha fet servir cap comanda, perquè la
-- comprovació d'una vegada per client busca les comandes pel nom del codi.
update public.discount_codes set code = 'DESCOMTE9'
where code = 'DESCUENTO9'
  and not exists (select 1 from public.orders where discount_code = 'DESCUENTO9');

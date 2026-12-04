-- Codis de descompte d'una sola vegada per client.
--   once_per_customer  si és true, cada client (reconegut pel telèfon o pel
--                      correu, perquè cada comanda crea una fitxa de client
--                      nova) només el pot fer servir una vegada. No compten
--                      les comandes cancel·lades, les de pagament fallit ni
--                      les online sense pagar de fa més de 15 minuts.
-- El valida _shared/discount.ts (place-order el fa complir; check-discount-code
-- només avisa al client abans de pagar).
alter table public.discount_codes add column if not exists once_per_customer boolean not null default false;

-- DESCUENTO9: 9 € de descompte, sense comanda mínima, només el 04/12/2026
-- i una vegada per client.
insert into public.discount_codes (code, kind, value, active, starts_at, expires_at, min_subtotal, max_uses, once_per_customer, description)
values ('DESCUENTO9', 'fixed', 9, true,
        (timestamp '2026-12-04 00:00:00') at time zone 'Europe/Madrid',
        (timestamp '2026-12-05 00:00:00') at time zone 'Europe/Madrid',
        0, null, true, '9 € de descompte, sense comanda mínima. Només el 04/12/2026 i una vegada per client')
on conflict (code) do update set once_per_customer = true;

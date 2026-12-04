import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Codis de descompte (taula discount_codes, veure
// migrations/20261029120000_discount_codes_and_surname.sql). Ho fan servir
// place-order (que és qui de veritat aplica el descompte a l'import de la
// comanda i, per tant, al que es cobra a Stripe) i check-discount-code (que
// només ensenya al client quant es descomptarà abans de pagar).

export type DiscountResult =
  | { ok: true; code: string; kind: "percent" | "fixed"; value: number; amount: number }
  | { ok: false; error: string };

export function normalizeCode(raw: unknown): string {
  return String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

// Codis d'una sola vegada per client (discount_codes.once_per_customer). Cada
// comanda crea una fitxa de client nova, així que el client es reconeix pel
// telèfon (els 9 últims dígits, sense +34 / 0034) o pel correu (en minúscules):
// si coincideix un dels dos amb una comanda anterior que ha fet servir el codi,
// ja l'ha fet servir.
export interface DiscountCustomer { phone?: unknown; email?: unknown }
export interface DiscountOptions {
  customer?: DiscountCustomer;
  // place-order: sense telèfon ni correu no es pot comprovar, així que es rebutja.
  // check-discount-code (informatiu): si el client encara no ha omplert les dades, no es comprova.
  requireCustomer?: boolean;
}

export function phoneKey(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("0034")) d = d.slice(4);
  else if (d.length === 11 && d.startsWith("34")) d = d.slice(2);
  return d.length >= 9 ? d.slice(-9) : null;
}

export function emailKey(raw: unknown): string | null {
  const e = String(raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

const STALE_PROCESSING_MS = 15 * 60 * 1000;

async function alreadyUsedByCustomer(
  sb: ReturnType<typeof createClient>,
  code: string,
  pk: string | null,
  ek: string | null,
): Promise<boolean | "error"> {
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from("orders")
      .select("id, payment_status, created_at, customers(phone, email)")
      .eq("discount_code", code)
      .neq("status", "cancelled")
      .neq("payment_status", "failed")
      .range(from, from + 999);
    if (error) {
      console.error("[discount] usos per client", error.message);
      return "error";
    }
    for (const o of (data ?? []) as { payment_status: string; created_at: string; customers: unknown }[]) {
      // Una comanda online sense pagar de fa més de 15 min és abandonada: no compta.
      if (o.payment_status === "processing" && Date.now() - new Date(o.created_at).getTime() > STALE_PROCESSING_MS) continue;
      const c = (Array.isArray(o.customers) ? o.customers[0] : o.customers) as { phone?: string; email?: string } | null;
      if (!c) continue;
      if (pk && phoneKey(c.phone) === pk) return true;
      if (ek && emailKey(c.email) === ek) return true;
    }
    if (!data || data.length < 1000) return false;
  }
}

// `subtotal` és el de pizzes i begudes, sense propina. L'import descomptat
// mai supera el subtotal.
export async function resolveDiscount(
  sb: ReturnType<typeof createClient>,
  rawCode: unknown,
  subtotal: number,
  opts: DiscountOptions = {},
): Promise<DiscountResult> {
  const code = normalizeCode(rawCode);
  const invalid = { ok: false as const, error: "Aquest codi de descompte no és vàlid." };
  if (code.length < 3 || code.length > 30) return invalid;

  const { data: row, error } = await sb
    .from("discount_codes")
    .select("code, kind, value, active, starts_at, expires_at, min_subtotal, max_uses, once_per_customer")
    .eq("code", code)
    .maybeSingle();
  if (error) {
    console.error("[discount] discount_codes", error.message);
    return { ok: false, error: "No s'ha pogut comprovar el codi. Torna-ho a provar." };
  }
  if (!row || !row.active) return invalid;

  const now = Date.now();
  if (row.starts_at && new Date(row.starts_at).getTime() > now) return invalid;
  if (row.expires_at && new Date(row.expires_at).getTime() <= now) {
    return { ok: false, error: "Aquest codi de descompte ha caducat." };
  }

  const minSubtotal = Number(row.min_subtotal) || 0;
  if (subtotal < minSubtotal) {
    return { ok: false, error: `Aquest codi és per a comandes a partir de ${minSubtotal.toFixed(2).replace(".", ",")} €.` };
  }

  // Una vegada per client.
  if (row.once_per_customer) {
    const pk = phoneKey(opts.customer?.phone);
    const ek = emailKey(opts.customer?.email);
    if (!pk && !ek) {
      if (opts.requireCustomer) {
        return { ok: false, error: "Per fer servir aquest codi cal indicar el telèfon o el correu." };
      }
    } else {
      const used = await alreadyUsedByCustomer(sb, code, pk, ek);
      if (used === "error") return { ok: false, error: "No s'ha pogut comprovar el codi. Torna-ho a provar." };
      if (used) return { ok: false, error: "Aquest codi només es pot fer servir una vegada per client i ja l'has fet servir." };
    }
  }

  // Usos: comandes amb aquest codi que no han fallat (una comanda online
  // abandonada passa a 'failed' i deixa de comptar).
  if (row.max_uses) {
    const { count, error: cErr } = await sb
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("discount_code", code)
      .neq("payment_status", "failed");
    if (cErr) console.error("[discount] usos", cErr.message);
    if ((count ?? 0) >= row.max_uses) {
      return { ok: false, error: "Aquest codi de descompte ja s'ha esgotat." };
    }
  }

  const value = Number(row.value);
  const raw = row.kind === "percent" ? subtotal * value / 100 : value;
  const amount = Math.round(Math.min(subtotal, Math.max(0, raw)) * 100) / 100;
  return { ok: true, code, kind: row.kind, value, amount };
}

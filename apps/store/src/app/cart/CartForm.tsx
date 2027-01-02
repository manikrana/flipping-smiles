"use client";

import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { loadStripe, type StripeAddressElementChangeEvent, type StripeAddressElementOptions } from "@stripe/stripe-js";
import {
  AddressElement,
  Elements,
  LinkAuthenticationElement,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import {
  applyCartPromo,
  removeFromCart,
  getCartShippingOptions,
  createCartPaymentIntent,
  confirmDummyCartPayment,
} from "./actions";
import { FRONT_COVER_IMAGE_CLASSES } from "@/lib/coverCrop";
import { FrontCoverOverlay } from "@/components/FrontCoverOverlay";
import { ShippingNote } from "@/components/ShippingNote";
import type { CoverLayout } from "@/lib/supabase/types";
import { formatUsd, priceCart, usdToCents, MIN_PAYMENT_CENTS } from "@/lib/cartPricing";
import type { Appearance } from "@stripe/stripe-js";
import type { PromoCode } from "@/lib/promoCodes";
import type { ShippingOption } from "@/lib/gelatoShipping";
import { DEDICATION_PRICE_CENTS, type ShippingService } from "@kitabee/core";
import { DedicationCard, type CartDedication } from "./DedicationCard";

const STRIPE_ENABLED = !!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = STRIPE_ENABLED ? loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!) : null;

export type CartItem = {
  id: string;
  heroName: string;
  storyTitle: string;
  coverUrl: string | null;
  coverLayout: CoverLayout;
  /** Includes the dedication, when there is one. */
  amountUsd: number;
  dedication: CartDedication | null;
};

function CartCoverThumb({ item, companyName, className }: { item: CartItem; companyName: string | null; className: string }) {
  if (!item.coverUrl) return null;
  return (
    <div className={`relative shrink-0 rounded-xl overflow-hidden ${className}`} style={{ containerType: "size" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={item.coverUrl} alt="" className={`w-full h-full ${FRONT_COVER_IMAGE_CLASSES}`} />
      <FrontCoverOverlay
        title={item.storyTitle}
        subtitle={item.coverLayout.subtitle.replace(/{{hero_name}}/g, item.heroName)}
        companyName={companyName}
        titlePosition={item.coverLayout.titlePosition}
        titleColor={item.coverLayout.titleColor}
        subtitleColor={item.coverLayout.subtitleColor}
        titleSize={item.coverLayout.titleSize}
        subtitleSize={item.coverLayout.subtitleSize}
        overlayOpacity={item.coverLayout.overlayOpacity}
        fontFamily={item.coverLayout.fontFamily}
      />
    </div>
  );
}

function CartBookPrice({ originalCents, priceCents, className }: { originalCents: number; priceCents: number; className: string }) {
  const discounted = priceCents < originalCents;
  return (
    <p className={`flex shrink-0 flex-col items-end text-ink ${className}`}>
      {discounted && (
        <span className="text-xs font-medium text-ink/70">
          <span className="sr-only">Original price </span>
          <s>{formatUsd(originalCents)}</s>
        </span>
      )}
      <span>
        {discounted && <span className="sr-only">Discounted price </span>}
        {formatUsd(priceCents)}
      </span>
      <ShippingNote />
    </p>
  );
}

const SHIPPING_LABELS = { standard: "Standard", express: "Express" };
const ADDRESS_OPTIONS: StripeAddressElementOptions = {
  mode: "shipping",
  allowedCountries: ["US"],
  defaultValues: { address: { country: "US" } },
  autocomplete: { mode: "automatic" },
  fields: { phone: "always" },
  validation: { phone: { required: "never" } },
};

function deliveryEstimate(option: ShippingOption) {
  return `${option.minDays === option.maxDays ? option.minDays : `${option.minDays}–${option.maxDays}`} days from print approval`;
}

type CartFormProps = {
  appearance?: Appearance;
  items: CartItem[]; companyName: string | null; shippingEnabled: boolean;
};

export function CartForm(props: CartFormProps) {
  const [initialAmount] = useState(() => Math.max(50, props.items.reduce((sum, item) => sum + usdToCents(item.amountUsd), 0)));
  return (
    <Elements stripe={stripePromise} options={{
      mode: "payment", currency: "usd", amount: initialAmount, appearance: props.appearance,
    }}>
      <Checkout {...props} />
    </Elements>
  );
}

function shippingAddressKey(data: FormData) {
  return JSON.stringify(["address", "address2", "city", "state", "zip"].map(
    (field) => String(data.get(field) ?? "").trim().toUpperCase(),
  ));
}

function Checkout({ items, companyName, shippingEnabled }: CartFormProps) {
  const router = useRouter();
  const stripe = useStripe();
  const elements = useElements();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [manualAddress, setManualAddress] = useState(!STRIPE_ENABLED);
  const [paymentReady, setPaymentReady] = useState(false);
  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>([]);
  const [shippingService, setShippingService] = useState<ShippingService | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<PromoCode | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const stripeAddress = useRef<StripeAddressElementChangeEvent | null>(null);
  const stripeEmail = useRef("");
  const quotedAddress = useRef<string | null>(null);
  const addressVersion = useRef(0);
  const checkoutInProgress = useRef(false);
  const unsavedDedications = useRef(new Set<string>());
  const onUnsavedDedication = useCallback((id: string, unsaved: boolean) => {
    if (unsaved) unsavedDedications.current.add(id);
    else unsavedDedications.current.delete(id);
  }, []);
  const dedicationCount = items.filter((item) => item.dedication?.saved).length;
  const itemAmounts = items.map((item) => usdToCents(item.amountUsd));
  const dedicationCents = items.map((item) => (item.dedication?.saved ? DEDICATION_PRICE_CENTS : 0));
  const quote = priceCart(itemAmounts, promo);
  // The book on its own; its dedication has its own line in the summary.
  const bookPrice = (index: number) => ({
    originalCents: itemAmounts[index] - dedicationCents[index],
    priceCents: Math.max(0, quote.linePayments[index] - dedicationCents[index]),
  });
  const shipping = shippingOptions.find((option) => option.service === shippingService);
  const totalCents = promo?.coversShipping ? MIN_PAYMENT_CENTS : quote.totalCents + (shipping?.cents ?? 0);
  const needsShippingQuote = shippingEnabled && !shipping;

  useEffect(() => { elements?.update({ amount: Math.max(totalCents, MIN_PAYMENT_CENTS) }); }, [elements, totalCents]);

  function clearShippingOptions() {
    addressVersion.current++;
    quotedAddress.current = null;
    setShippingOptions([]);
    setShippingService(null);
  }

  function useAddressMode(manual: boolean) {
    setManualAddress(manual);
    stripeAddress.current = null;
    stripeEmail.current = "";
    setError(null);
    clearShippingOptions();
  }

  function onStripeAddressChange(event: StripeAddressElementChangeEvent) {
    const previous = stripeAddress.current;
    stripeAddress.current = event;
    if (previous?.complete !== event.complete ||
      JSON.stringify(previous?.value.address) !== JSON.stringify(event.value.address)) {
      clearShippingOptions();
    } else if (previous.value.name !== event.value.name || previous.value.phone !== event.value.phone) {
      addressVersion.current++;
    }
  }

  function collectDetails(form: HTMLFormElement) {
    const details = new FormData(form);
    if (manualAddress) return details;
    const saved = stripeAddress.current;
    if (!saved?.complete || !stripeEmail.current) return null;
    const { address, name, phone } = saved.value;
    details.set("email", stripeEmail.current);
    details.set("name", name);
    details.set("phone", phone ?? "");
    details.set("address", address.line1);
    details.set("address2", address.line2 ?? "");
    details.set("city", address.city);
    details.set("state", address.state);
    details.set("zip", address.postal_code);
    return details;
  }

  function handleApplyPromo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPromoError(null);
    startTransition(async () => {
      try {
        const result = await applyCartPromo(promoInput);
        if ("error" in result) {
          setPromoError(result.error ?? "Couldn't apply that code. Try again.");
        } else {
          setPromo(result);
          setPromoInput(result.code);
        }
      } catch {
        setPromoError("Couldn't apply that code. Try again.");
      }
    });
  }

  function handleRemove(orderId: string) {
    setRemovingId(orderId);
    setError(null);
    startTransition(async () => {
      try {
        const result = await removeFromCart(orderId);
        if (result.error) setError(result.error);
        else {
          clearShippingOptions();
          router.refresh();
        }
      } catch {
        setError("Couldn't remove that book. Try again.");
      } finally {
        setRemovingId(null);
      }
    });
  }

  function handleCheckout(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (checkoutInProgress.current || isPending) return;
    setError(null);
    let requestingRates = needsShippingQuote;
    if (!requestingRates && promoInput.trim() && !promo) {
      setPromoError("Apply the promo code or clear it before paying.");
      setError("Apply or clear the promo code before paying.");
      return;
    }
    if (!requestingRates && unsavedDedications.current.size) {
      setError("Add your dedication to the book, or cancel it, before paying.");
      return;
    }
    const formData = collectDetails(e.currentTarget);
    if (!formData) {
      setError("Enter your email and a complete U.S. shipping address.");
      return;
    }
    const addressKey = shippingAddressKey(formData);
    if (shippingEnabled && quotedAddress.current !== addressKey) {
      clearShippingOptions();
      requestingRates = true;
    }
    const version = addressVersion.current;
    checkoutInProgress.current = true;
    startTransition(async () => {
      try {
        if (requestingRates) {
          const result = await getCartShippingOptions(formData);
          if (version !== addressVersion.current) return;
          const options = result.options ?? [];
          quotedAddress.current = options.length ? addressKey : null;
          setShippingOptions(options);
          setShippingService(options[0]?.service ?? null);
          if (!options.length) setError(result.error ?? "No shipping options are available for this address.");
          return;
        }
        if (STRIPE_ENABLED) {
          if (!stripe || !elements || !paymentReady) {
            setError("Payment is still loading. Try again in a moment.");
            return;
          }
          const { error: submitError } = await elements.submit();
          if (submitError) {
            setError(submitError.message ?? "Check your payment details and try again.");
            return;
          }
          if (version !== addressVersion.current) {
            setError("Your address changed. Review the shipping options before paying.");
            return;
          }
          const result = await createCartPaymentIntent(formData, promo?.code ?? "", totalCents, shipping?.service ?? null);
          if (version !== addressVersion.current) {
            setError("Your address changed. Review the shipping options before paying.");
            return;
          }
          if (result.error) {
            setError(result.error);
            if (result.options) {
              setShippingOptions(result.options);
              setShippingService(result.options.find((option) => option.service === shippingService)?.service ??
                result.options[0]?.service ?? null);
              router.refresh();
            }
            return;
          }
          if (!result.clientSecret) return;
          const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
            elements,
            clientSecret: result.clientSecret,
            confirmParams: { return_url: `${window.location.origin}/cart/confirmed` },
            redirect: "if_required",
          });
          if (confirmError) setError(confirmError.message ?? "Payment failed. Please try again.");
          else if (paymentIntent && ["succeeded", "processing"].includes(paymentIntent.status)) {
            router.push("/cart/confirmed");
          }
        } else {
          // Test-mode bypass — no Stripe keys configured for this environment.
          await confirmDummyCartPayment();
          router.push("/cart/confirmed");
        }
      } catch (err) {
        setError((err as Error).message);
      } finally {
        checkoutInProgress.current = false;
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Item summary — compact single-item card, or a full list once there's more than one */}
      {items.length === 1 ? (
        <div className="glass rounded-3xl p-5 flex items-center gap-4">
          <CartCoverThumb item={items[0]} companyName={companyName} className="w-14 h-14" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-ink truncate">{items[0].heroName}&apos;s Book</p>
            <p className="text-xs text-ink/40 mt-0.5">{items[0].storyTitle} · Hardcover, printed &amp; shipped</p>
          </div>
          <CartBookPrice {...bookPrice(0)} className="text-xl font-bold" />
          <button
            type="button"
            onClick={() => handleRemove(items[0].id)}
            disabled={isPending}
            className="text-xs text-ink/30 hover:text-accent-500 transition-colors shrink-0 disabled:opacity-40"
          >
            {removingId === items[0].id ? "Removing…" : "Remove"}
          </button>
        </div>
      ) : (
        <div className="glass rounded-3xl p-5 space-y-3">
          {items.map((item, index) => (
            <div key={item.id} className="flex items-center gap-4">
              <CartCoverThumb item={item} companyName={companyName} className="w-12 h-12" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-ink text-sm truncate">{item.heroName}&apos;s Book</p>
                <p className="text-xs text-ink/40 truncate">{item.storyTitle}</p>
              </div>
              <CartBookPrice {...bookPrice(index)} className="font-semibold" />
              <button
                type="button"
                onClick={() => handleRemove(item.id)}
                disabled={isPending}
                className="text-xs text-ink/30 hover:text-accent-500 transition-colors shrink-0 disabled:opacity-40"
              >
                {removingId === item.id ? "Removing…" : "Remove"}
              </button>
            </div>
          ))}
        </div>
      )}

      {items.map((item) => item.dedication && (
        <DedicationCard key={item.id} orderId={item.id} heroName={item.heroName} title={item.storyTitle}
          fontFamily={item.coverLayout.fontFamily} dedication={item.dedication} disabled={isPending}
          onUnsaved={onUnsavedDedication} />
      ))}

      <Link href="/books" className="inline-block text-sm text-brand-600 hover:text-brand-700 transition-colors">
        + Add another book
      </Link>

      <form onSubmit={handleApplyPromo} className="glass rounded-3xl p-5 space-y-2">
        <label htmlFor="cart-promo" className="block text-sm font-semibold text-ink">Promo code</label>
        <div className="flex flex-wrap items-center gap-2">
          <input id="cart-promo" name="promoCode" value={promoInput} autoComplete="off"
            maxLength={64} spellCheck={false} disabled={isPending} aria-invalid={!!promoError}
            aria-describedby={promoError ? "cart-promo-error" : undefined}
            onChange={(event) => { setPromoInput(event.target.value); setPromo(null); setPromoError(null); }}
            className="min-w-0 flex-1 border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400" />
          {promo ? (
            <button type="button" disabled={isPending}
              onClick={() => { setPromo(null); setPromoInput(""); setPromoError(null); }}
              className="px-3 py-2 text-sm text-ink/70 underline">Remove code</button>
          ) : (
            <button type="submit" disabled={isPending || !promoInput.trim()}
              className="rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">Apply</button>
          )}
        </div>
        {promoError && <p id="cart-promo-error" role="alert" className="text-sm text-red-700">{promoError}</p>}
        <div role="status" className="!mt-0">
          {promo && (
            <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
              Promo code applied. You save {formatUsd(quote.discountCents)}.
            </p>
          )}
        </div>
      </form>

      <form onSubmit={handleCheckout} className="space-y-5">
        {!STRIPE_ENABLED && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-2xl text-xs font-medium">
            {shippingEnabled ? "Stripe test keys are required to test payment with live shipping." :
              "Test mode — Stripe isn't configured, payment will be simulated."}
          </div>
        )}

        <fieldset disabled={isPending} inert={isPending} className="space-y-5">
          {manualAddress ? (
            <div onChange={clearShippingOptions} className="space-y-5">
              <ManualDeliveryFields />
            </div>
          ) : (
            <>
              <div className="glass rounded-3xl p-5 space-y-3">
                <p className="font-semibold text-ink">Contact</p>
                <LinkAuthenticationElement onChange={(event) => {
                  const email = event.complete ? event.value.email : "";
                  if (stripeEmail.current !== email) addressVersion.current++;
                  stripeEmail.current = email;
                }} onLoadError={() => useAddressMode(true)} />
              </div>
              <div className="glass rounded-3xl p-5 space-y-3">
                <p className="font-semibold text-ink">Shipping address</p>
                <p className="text-xs text-ink/60">Use a saved Link address or start typing a new one.</p>
                <AddressElement options={ADDRESS_OPTIONS} onChange={onStripeAddressChange}
                  onLoadError={() => useAddressMode(true)} />
              </div>
            </>
          )}
          {STRIPE_ENABLED && (
            <button type="button" onClick={() => useAddressMode(!manualAddress)}
              className="text-sm text-brand-600 hover:text-brand-700 underline">
              {manualAddress ? "Use a saved address or search with Stripe" : "Enter address manually or use browser autofill"}
            </button>
          )}
        </fieldset>

        {shippingOptions.length > 0 && (
          <fieldset disabled={isPending} className="glass rounded-3xl p-5 space-y-3">
            <legend className="px-1 text-sm font-semibold text-ink">Shipping method</legend>
            {shippingOptions.map((option) => (
              <label key={option.service} className="flex cursor-pointer items-center gap-3 rounded-xl border border-ink/10 bg-white/70 px-4 py-3 text-sm">
                <input type="radio" name="shippingService" value={option.service}
                  checked={shippingService === option.service} onChange={() => { setShippingService(option.service); setError(null); }}
                  className="accent-brand-600" />
                <span className="flex-1">
                  <span className="block font-semibold">{SHIPPING_LABELS[option.service]}</span>
                  <span className="text-xs text-ink/60">Estimated {deliveryEstimate(option)}</span>
                </span>
                <span className="font-semibold">{formatUsd(option.cents)}</span>
              </label>
            ))}
            {items.length > 1 && <p className="text-xs text-ink/60">Books may arrive separately. The shipping price covers all books.</p>}
          </fieldset>
        )}

        <dl aria-live="polite" className="glass rounded-3xl p-5 space-y-2 text-sm text-ink">
          {(promo || shippingEnabled || dedicationCount > 0) && (
            <>
              {items.map((item, index) => (
                <Fragment key={item.id}>
                  <div className="flex justify-between gap-3">
                    <dt>{item.heroName}&apos;s Book</dt>
                    <dd>{formatUsd(bookPrice(index).originalCents)}</dd>
                  </div>
                  {dedicationCents[index] > 0 && <div className="flex justify-between gap-3">
                    <dt>{items.length === 1 ? "Your dedication" : `Your dedication to ${item.heroName}`}</dt>
                    <dd>{formatUsd(dedicationCents[index])}</dd>
                  </div>}
                </Fragment>
              ))}
              {promo && <div className="flex justify-between gap-3">
                <dt>Promo code {promo.code}</dt><dd>−{formatUsd(quote.discountCents)}</dd>
              </div>}
            </>
          )}
          {shippingEnabled && <div className="flex justify-between gap-3">
            <dt>{shipping ? `${SHIPPING_LABELS[shipping.service]} shipping` : "Shipping"}</dt>
            <dd>{shipping ? formatUsd(shipping.cents) : "Enter delivery address"}</dd>
          </div>}
          {promo?.coversShipping && <>
            {shipping && <div className="flex justify-between gap-3">
              <dt>Shipping covered by promo code</dt><dd>−{formatUsd(shipping.cents)}</dd>
            </div>}
            <div className="flex justify-between gap-3">
              <dt>Smallest card payment</dt><dd>{formatUsd(MIN_PAYMENT_CENTS)}</dd>
            </div>
          </>}
          <div className="flex items-center justify-between gap-3 font-bold">
            <dt>Total</dt>
            <dd className="flex items-baseline gap-1.5 text-xl">
              {formatUsd(totalCents)}
              {needsShippingQuote && <ShippingNote />}
            </dd>
          </div>
        </dl>

        {STRIPE_ENABLED && (
          <div hidden={needsShippingQuote} className="glass rounded-3xl p-5 space-y-4">
            <p className="font-semibold text-ink">Payment</p>
            {!paymentReady && <p role="status" className="text-sm text-ink/60">Loading payment options…</p>}
            <PaymentElement onReady={() => setPaymentReady(true)}
              onLoadError={() => setError("We couldn't load the payment form. Refresh checkout and try again.")} />
          </div>
        )}

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-2xl text-sm">{error}</div>
        )}

        <button
          type="submit"
          disabled={isPending || (!needsShippingQuote && (STRIPE_ENABLED ? !paymentReady : shippingEnabled))}
          className="w-full bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white font-bold py-4 rounded-2xl text-base transition-all hover:scale-[1.02] shadow-warm"
        >
          {isPending ? "Please wait…" :
            needsShippingQuote ? "See shipping options" : STRIPE_ENABLED
              ? `Pay now · ${formatUsd(totalCents)}` : `Simulate payment · ${formatUsd(totalCents)}`}
        </button>
      </form>
    </div>
  );
}

function ManualDeliveryFields() {
  return (
    <>
      <div className="glass rounded-3xl p-5 space-y-4">
        <p className="font-semibold text-ink">Contact</p>
        <div className="space-y-3">
          <div>
            <label htmlFor="checkout-name" className="block text-xs font-semibold text-ink/50 mb-1">Full name *</label>
            <input id="checkout-name" name="name" autoComplete="shipping name" required placeholder="Jane Smith"
              className="w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/25" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="checkout-email" className="block text-xs font-semibold text-ink/50 mb-1">Email *</label>
              <input id="checkout-email" name="email" type="email" autoComplete="email" required placeholder="you@email.com"
                className="w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/25" />
            </div>
            <div>
              <label htmlFor="checkout-phone" className="block text-xs font-semibold text-ink/50 mb-1">Phone</label>
              <input id="checkout-phone" name="phone" type="tel" autoComplete="shipping tel" placeholder="(555) 000-0000"
                className="w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/25" />
            </div>
          </div>
        </div>
      </div>

      <div className="glass rounded-3xl p-5 space-y-4">
        <p className="font-semibold text-ink">Shipping address</p>
        <div className="space-y-3">
          <div>
            <label htmlFor="checkout-address" className="block text-xs font-semibold text-ink/50 mb-1">Street address *</label>
            <input id="checkout-address" name="address" autoComplete="shipping address-line1" required placeholder="123 Main St"
              className="w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/25" />
          </div>
          <label className="block text-xs font-semibold text-ink/50">
            Apartment or unit
            <input name="address2" autoComplete="shipping address-line2" maxLength={35}
              className="mt-1 block w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm text-ink bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="checkout-city" className="block text-xs font-semibold text-ink/50 mb-1">City *</label>
              <input id="checkout-city" name="city" autoComplete="shipping address-level2" required placeholder="San Francisco"
                className="w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/25" />
            </div>
            <div>
              <label htmlFor="checkout-state" className="block text-xs font-semibold text-ink/50 mb-1">State *</label>
              <input id="checkout-state" name="state" autoComplete="shipping address-level1" required placeholder="CA" maxLength={2}
                className="w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/25" />
            </div>
          </div>
          <div>
            <label htmlFor="checkout-zip" className="block text-xs font-semibold text-ink/50 mb-1">ZIP code *</label>
            <input id="checkout-zip" name="zip" autoComplete="shipping postal-code" required placeholder="94103" maxLength={10}
              className="w-full border border-ink/10 rounded-xl px-4 py-2.5 text-sm bg-white/70 focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/25" />
          </div>
          <p className="text-xs text-ink/60">United States delivery</p>
        </div>
      </div>
    </>
  );
}

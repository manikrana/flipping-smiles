"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatedSection } from "@/components/AnimatedSection";
import { parseOrderId } from "@kitabee/core";

export default function TrackOrderPage() {
  const [orderId, setOrderId] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const input = orderId.trim();
    const link = /^https:\/\/(?:www\.)?flippingsmiles\.com\/(?:track|orders)\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(input);
    const id = parseOrderId(link?.[1] ?? input);
    if (!id) {
      setError(/^[0-9a-f]{8}$/i.test(input)
        ? "That’s the short reference from an older email. Open its Track your order link or paste the full order ID."
        : "Enter the full order ID or paste the order link from your email.");
      return;
    }
    router.push(`/track/${id}`);
  }

  return (
    <div className="pt-16 min-h-screen bg-cream">
      <div className="max-w-lg mx-auto px-6 py-32">
        <AnimatedSection className="text-center mb-10">
          <div className="text-5xl mb-5">📦</div>
          <h1 className="font-display text-4xl font-bold text-ink mb-3">Track your order</h1>
          <p className="text-ink/60">Enter the full order ID or paste the link from your order email.</p>
        </AnimatedSection>

        <AnimatedSection delay={0.1}>
          <form onSubmit={handleSubmit} className="bg-white rounded-3xl p-8 shadow-card border border-ink/5 space-y-4">
            <div>
              <label htmlFor="order-id" className="block text-sm font-semibold text-ink mb-2">Order ID or link</label>
              <input
                id="order-id"
                type="text"
                value={orderId}
                onChange={(e) => { setOrderId(e.target.value); setError(""); }}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={!!error}
                aria-describedby={error ? "order-id-error" : undefined}
                className="w-full border border-ink/10 rounded-2xl px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-cream placeholder:text-ink/30"
              />
              {error && <p id="order-id-error" role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
            </div>
            <button
              type="submit"
              disabled={!orderId.trim()}
              className="w-full bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white font-semibold py-3.5 rounded-2xl text-sm transition-colors"
            >
              Track Order →
            </button>
          </form>
        </AnimatedSection>
      </div>
    </div>
  );
}

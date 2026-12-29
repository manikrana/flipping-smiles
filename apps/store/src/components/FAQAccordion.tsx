"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const FAQS = [
  {
    q: "Can I see the book before I pay?",
    a: "Yes. You can preview up to three personalized scenes for free without a credit card. The full personalized story comes in the hardcover.",
  },
  {
    q: "When will my book arrive?",
    a: "Enter your shipping address and choose See shipping options at checkout to see estimated delivery dates before you pay.",
  },
  {
    q: "Is my child's photo kept private?",
    a: (
      <>
        Our AI provider uses your photo to create the illustrated character. You can also pick a ready-made character without uploading a photo. See our{" "}
        <Link href="/privacy" className="underline">Privacy Policy</Link> for details.
      </>
    ),
  },
  {
    q: "What ages are the books for?",
    a: "Our stories are designed for children aged 2–10. Each book lists its specific recommended age range on the book page.",
  },
  {
    q: "What languages are available?",
    a: "We currently offer books in English, Hindi, and Telugu. More languages are coming soon — let us know what you'd love to see!",
  },
  {
    q: "What's the print quality like?",
    a: "Premium hardcover binding, thick pages, and vibrant full-bleed printing. These are built to be read a hundred times and still look beautiful.",
  },
  {
    q: "How do I track my order?",
    a: "Use the tracking link in your order email to see your book’s status. You can also paste that link or enter your full order ID on the Track Order page.",
  },
];

export function FAQAccordion() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="divide-y divide-ink/8">
      {FAQS.map((faq, i) => (
        <div key={i} className="py-5">
          <button
            onClick={() => setOpen(open === i ? null : i)}
            className="w-full flex items-center justify-between gap-4 text-left"
          >
            <span className="font-semibold text-ink text-base">{faq.q}</span>
            <motion.span
              animate={{ rotate: open === i ? 45 : 0 }}
              transition={{ duration: 0.2 }}
              className="shrink-0 text-brand-500 text-2xl font-light leading-none"
            >
              +
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.div
                key="content"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <p className="pt-3 text-ink/60 text-sm leading-relaxed">{faq.a}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}

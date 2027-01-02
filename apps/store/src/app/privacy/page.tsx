import type { ReactNode } from "react";
import { CookieSettingsButton } from "@/components/CookieBox";

export const metadata = {
  title: "Privacy Policy — Flipping Smiles",
};

const EMAIL = "hello@flippingsmiles.com";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32 space-y-3">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

const List = ({ children }: { children: ReactNode }) => <ul className="list-disc pl-5 space-y-1.5">{children}</ul>;
const Mail = () => <a href={`mailto:${EMAIL}`} className="text-brand-600 underline">{EMAIL}</a>;

// Keep this page true. If a change adds a company, a cookie or something we
// store, or alters how long we keep it, change this page in the same commit.
// Section 7 is carried out by apps/studio/src/lib/previewCleanup.ts.
export default function PrivacyPage() {
  return (
    <div className="pt-16 min-h-screen bg-white">
      <div className="max-w-2xl mx-auto px-6 py-20">
        <h1 className="font-display text-4xl font-bold text-ink mb-2">Privacy Policy</h1>
        <p className="text-ink/60 text-sm mb-10">In effect from January 1, 2027</p>

        <div className="space-y-10 text-ink/80 text-sm leading-relaxed">
          <section className="rounded-2xl border border-ink/15 p-5">
            <h2 className="font-display text-xl font-semibold text-ink mb-3">The short version</h2>
            <List>
              <li>We use your child&apos;s photo once, to draw their character. We don&apos;t save it.</li>
              <li>We don&apos;t sell your information or use your child&apos;s pictures in ads.</li>
              <li>This site is for parents and other adults, not for children to use.</li>
              <li>You can ask us to delete everything at any time: <Mail />.</li>
            </List>
          </section>

          <Section id="collect" title="1. What we collect">
            <p>In this policy, &ldquo;we&rdquo; means Flipping Smiles. We collect:</p>
            <List>
              <li><strong>About the child:</strong> the photo you upload, their first name, gender and age.</li>
              <li><strong>What we make from it:</strong> the illustrated character and the book pages.</li>
              <li><strong>About you:</strong> your email address if you give it to us. If you order, also your name, delivery address and phone number, any dedication you write, and any review you send us.</li>
              <li><strong>Payment:</strong> A payment company handles your card. We never see or store the full card number.</li>
              <li><strong>How you use the site:</strong> pages you visit, the site you came from, and basic device details. See <a href="#cookies" className="underline">Cookies and analytics</a>.</li>
              <li><strong>Your IP address,</strong> to load the site and to limit how many photos one connection can upload.</li>
            </List>
            <p>You can also choose a ready-made character and not upload a photo at all.</p>
          </Section>

          <Section id="photo" title="2. Your child's photo">
            <p>
              We send the photo to an outside AI image service, which turns it into an illustrated character. We
              don&apos;t save the photo ourselves. From then on we work from the illustration.
            </p>
            <p>
              Under that service&apos;s terms, photos we send aren&apos;t used to improve its products. It may keep a copy
              for a limited time to detect misuse and meet legal requirements.
            </p>
            <p>
              We don&apos;t use facial recognition to find out who anyone is, and we don&apos;t keep a face scan. We don&apos;t use
              your child&apos;s photo, character or book in our marketing unless you give us separate written permission.
            </p>
          </Section>

          <Section id="permission" title="3. Permission">
            <p>
              Before uploading a photo, you confirm that you are the child&apos;s parent or legal guardian, or that you
              have their permission, and that you agree to the photo being used as described here. Please don&apos;t
              upload a photo without that permission.
            </p>
          </Section>

          <Section id="reviews" title="4. Book reviews">
            <p>
              After your book arrives, we may email you a private link to review it. Reviews are optional. You choose
              separately whether to share photos or video, and whether your family may appear in them. We only publish
              what you gave us permission to publish. You can stop these emails from the link in the invitation, and ask
              us to take a review down at any time.
            </p>
          </Section>

          <Section id="use" title="5. How we use information">
            <List>
              <li>To make your preview and your book, print it and deliver it</li>
              <li>To email you about your preview or order, and to answer your questions</li>
              <li>To send you a reminder or news, if you gave us your email. Every one of these has a way to unsubscribe</li>
              <li>To fix problems, prevent misuse and improve the site</li>
              <li>To meet tax and other legal requirements</li>
            </List>
          </Section>

          <Section id="share" title="6. Who we share it with">
            <p>We don&apos;t sell personal information, and we don&apos;t share it for targeted advertising. These companies handle some of it to provide their service to us:</p>
            <List>
              <li><strong>An AI image service,</strong> which draws the pictures</li>
              <li><strong>Hosting and storage companies,</strong> which run the site and store our data</li>
              <li><strong>A payment company,</strong> which takes payment and holds your order&apos;s contact and delivery details</li>
              <li><strong>A printing and shipping company,</strong> which gets the finished book and your delivery details, never the photo</li>
              <li><strong>An email company,</strong> which sends our emails</li>
              <li><strong>Website tools,</strong> such as Google Analytics, which measures visits</li>
            </List>
            <p>
              We may also share information if the law requires it, or with a new owner if the business is ever sold or
              reorganized. The promises in this policy would still apply to it. These companies may handle information in
              the United States and other countries.
            </p>
          </Section>

          <Section id="keep" title="7. How long we keep it">
            <List>
              <li><strong>The photo:</strong> we don&apos;t save it.</li>
              <li><strong>Previews you don&apos;t order:</strong> we keep the pages, the child&apos;s details and the character only as long as we need them to show you the preview and let you come back to order. You can ask us to delete them sooner.</li>
              <li><strong>Books you order:</strong> we keep the book and character so we can help with problems or a reprint, until you ask us to delete them.</li>
              <li><strong>Order and payment records:</strong> as long as tax and other laws require.</li>
              <li><strong>Your email address:</strong> until you unsubscribe or ask us to delete it, unless we need it for an order.</li>
            </List>
            <p>Backup copies can take a little longer to clear.</p>
          </Section>

          <Section id="cookies" title="8. Cookies and analytics">
            <p><strong>Needed for the site to work.</strong> These remember your cart for 30 days and your cookie choice for 6 months. If you choose to save your child&apos;s character, one remembers it on this browser for 30 days. Our payment company also uses cookies at checkout to prevent fraud.</p>
            <p>
              <strong>Analytics, which you can turn off.</strong> We count visits and clicks ourselves, using a random number
              that disappears when you close the tab. We also use Google Analytics, which sets cookies that can last up to 2
              years. Google Analytics is never on the pages where you upload a photo, see your preview, track an order or write a review.
            </p>
            <p>
              We don&apos;t use advertising cookies. If your browser sends a Global Privacy Control or Do Not Track signal, we
              turn analytics off for you. You can change your mind here at any time:
            </p>
            <CookieSettingsButton className="rounded-xl border-2 border-brand-500 px-4 py-2 text-sm font-semibold text-ink" />
          </Section>

          <Section id="rights" title="9. Your choices">
            <p>
              You can ask to see, correct or delete the information we have about you or your child, wherever you live.
              Email <Mail /> from the address you used with us, or include your order link, so we know the request is
              yours. We&apos;ll reply within 30 days, and we won&apos;t treat you differently for asking.
            </p>
            <p>If you saved your child&apos;s character on this browser, you can remove it from the Saved character menu at the top of the site.</p>
          </Section>

          <Section id="children" title="10. Children">
            <p>
              Our books are for children, but this site is for adults. You must be 18 or older to use it, and we don&apos;t
              knowingly collect information from children. What we know about a child comes from the adult making the book.
              If you think a child has given us information directly, email us and we&apos;ll delete it.
            </p>
          </Section>

          <Section id="security" title="11. Security">
            <p>
              Pictures and order details are in private storage, and connections to the site are encrypted. No system is
              perfectly secure. Anyone who has your order link can open it, so share it only with people you trust.
            </p>
          </Section>

          <Section id="changes" title="12. Changes to this policy">
            <p>
              We&apos;ll post any change here with a new date. If a change affects how we use information we already have about
              you or your child, we&apos;ll email you first if we have your address.
            </p>
          </Section>

          <Section id="contact" title="13. Contact us">
            <p>Questions or requests: <Mail /></p>
          </Section>
        </div>
      </div>
    </div>
  );
}

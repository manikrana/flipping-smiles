# The owner's free-order code moves out of the repo

**Why.** The repo is public, so anyone could find MR100 and order printed books for the price of shipping.

**What.** MR100 is gone. The owner's code is read from `OWNER_PROMO_CODE` in the Store's settings (at least 12 characters, otherwise ignored). It covers the book, the dedication and shipping. $0.50 is still charged: it is Stripe's minimum, and printing and order emails read the delivery address from that payment. Stripe and the order record `OWNER`, never the code.

**No migration. Undo.** Remove `OWNER_PROMO_CODE` to switch the code off.

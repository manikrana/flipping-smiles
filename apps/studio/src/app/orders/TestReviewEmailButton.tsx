"use client";

import { useFormStatus } from "react-dom";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40">
      {pending ? "Sending…" : "Test Email"}
    </button>
  );
}

export function TestReviewEmailButton({ action, testInboxLabel }: {
  action: (form: FormData) => Promise<void>;
  testInboxLabel?: string;
}) {
  const warning = testInboxLabel
    ? `This will send a production review email to ${testInboxLabel} instead of the order’s checkout address.`
    : "This will send a production email to the actual owner of this order at their checkout address.";
  return (
    <form action={action} onSubmit={(event) => {
      if (!window.confirm(`${warning}\n\nThis uses the checkout’s one review invitation. Send now?`)) event.preventDefault();
    }}>
      <SubmitButton />
    </form>
  );
}

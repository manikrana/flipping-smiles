import { createServerClient } from "@/lib/supabase/server";
import { createReadingPdf } from "@/lib/readingPdf";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) {
    return new Response("Download unavailable", { status: 404, headers });
  }

  const supabase = createServerClient();
  const { data: path, error } = await supabase.rpc("get_order_pdf_download", { p_token: token });
  if (error) return new Response("Download temporarily unavailable", { status: 503, headers });
  if (!path) return new Response("Download unavailable or expired", { status: 404, headers });

  try {
    const { data, error: downloadError } = await supabase.storage.from("assets").download(path);
    if (downloadError || !data) throw new Error("Book PDF unavailable");

    const pdf = await createReadingPdf(await data.arrayBuffer());
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="Flipping-Smiles-book.pdf"',
      },
    });
  } catch {
    return new Response("Download temporarily unavailable", { status: 503, headers });
  }
}

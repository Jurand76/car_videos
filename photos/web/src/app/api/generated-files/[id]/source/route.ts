import { auth } from "@/auth";
import { api } from "@/lib/api";
import { proxyImageResponse } from "@/lib/proxy-image-response";

// Errors must not be kept: only a successful photo is cached.
const NO_STORE = { "Cache-Control": "no-store" };

type Params = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, { params }: Params) {
  const session = await auth();
  if (!session?.accessToken) {
    return new Response("Unauthorized", { status: 401, headers: NO_STORE });
  }

  const { id } = await params;
  const thumb = new URL(request.url).searchParams.has("thumb");
  const response = await fetch(api.generatedFileSourceUrl(id, thumb), {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (!response.ok) {
    return new Response("Not found", { status: response.status, headers: NO_STORE });
  }

  // An archived photo never changes and its address carries a version (?t=…).
  return proxyImageResponse(response, "private, max-age=31536000, immutable");
}

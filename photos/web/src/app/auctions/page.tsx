import { redirect } from "next/navigation";

import { auth } from "@/auth";

import { AuctionsClient } from "./auctions-client";

export default async function AuctionsPage() {
  const session = await auth();
  if (!session?.accessToken) {
    redirect("/login?callbackUrl=/auctions");
  }

  return <AuctionsClient token={session.accessToken} />;
}

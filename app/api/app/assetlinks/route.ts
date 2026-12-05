import { NextResponse } from "next/server";
import { assetLinks } from "@/lib/app-nas-lojas";

// Servido em /.well-known/assetlinks.json (o rewrite fica em next.config.ts).
// O que ele diz e de onde vem: lib/app-nas-lojas.ts.
export function GET() {
  return NextResponse.json(assetLinks(process.env.ANDROID_APP_PACKAGE, process.env.ANDROID_APP_SHA256), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}

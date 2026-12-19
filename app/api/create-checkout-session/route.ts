import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { stripe } from "@/libs/stripe";
import { getURL } from "@/libs/helpers";
import { createOrRetrieveCustomer } from "@/libs/supabaseAdmin";

export async function POST(request: Request) {
  try {
    const supabase = createRouteHandlerClient({
      cookies,
    });
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.id || !user.email) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    let body: { price?: { id?: unknown }; quantity?: unknown };
    try {
      body = await request.json();
    } catch {
      return new NextResponse("Invalid JSON body", { status: 400 });
    }

    const priceId = typeof body?.price?.id === "string" ? body.price.id : "";
    const quantity =
      typeof body?.quantity === "number" && Number.isInteger(body.quantity)
        ? body.quantity
        : 1;

    if (!priceId || quantity < 1 || quantity > 10) {
      return new NextResponse("Invalid price or quantity", { status: 400 });
    }

    const { data: activePrice } = await supabase
      .from("prices")
      .select("id")
      .eq("id", priceId)
      .eq("active", true)
      .maybeSingle();

    if (!activePrice) {
      return new NextResponse("Price not found", { status: 404 });
    }

    const customer = await createOrRetrieveCustomer({
      uuid: user.id,
      email: user.email,
    });

    const baseUrl = getURL();
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      billing_address_collection: "required",
      customer,
      line_items: [
        {
          price: activePrice.id,
          quantity,
        },
      ],
      mode: "subscription",
      allow_promotion_codes: true,
      subscription_data: {
        trial_from_plan: true,
      },
      success_url: `${baseUrl}account`,
      cancel_url: baseUrl,
    });

    return NextResponse.json({ sessionId: session.id });
  } catch (err: any) {
    console.error(err);
    return new NextResponse("Internal Error", { status: 500 });
  }
}

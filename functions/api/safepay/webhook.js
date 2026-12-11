
export async function onRequestGet() {
  return new Response(
    "BAAM 360 Safepay webhook endpoint is active",
    { status: 200 }
  );
}

export async function onRequestPost({ request, env }) {
  try {
    const webhookSecret = env.SAFEPAY_WEBHOOK_SECRET;
    const supabaseUrl = env.SUPABASE_URL;
    const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY;

    if (!webhookSecret || !supabaseUrl || !supabaseKey) {
      return new Response("Server configuration missing", {
        status: 500
      });
    }

    const signature = request.headers.get("X-SFPY-SIGNATURE");

    if (!signature) {
      return new Response("Missing signature", {
        status: 400
      });
    }

    // Read original body for signature verification
    const rawBody = await request.arrayBuffer();

    const encoder = new TextEncoder();

    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(webhookSecret),
      { name: "HMAC", hash: "SHA-512" },
      false,
      ["sign"]
    );

    const calculated = await crypto.subtle.sign(
      "HMAC",
      key,
      rawBody
    );

    const expectedSignature = Array.from(
      new Uint8Array(calculated)
    )
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("");

    const received = signature.trim().toLowerCase();

    if (
      received.length !== expectedSignature.length ||
      !/^[0-9a-f]+$/.test(received)
    ) {
      return new Response("Invalid signature", {
        status: 400
      });
    }

    let difference = 0;

    for (let i = 0; i < received.length; i++) {
      difference |=
        received.charCodeAt(i) ^
        expectedSignature.charCodeAt(i);
    }

    if (difference !== 0) {
      return new Response("Invalid signature", {
        status: 400
      });
    }

    // Parse verified event
    const event = JSON.parse(
      new TextDecoder().decode(rawBody)
    );

    if (
      !["payment.succeeded", "payment.failed"].includes(event.type) ||
      !event.token ||
      !event.data
    ) {
      return new Response("Unsupported or incomplete event", {
        status: 400
      });
    }

    const metadata = event.data.metadata || {};

    const paymentRecord = {
      event_token: event.token,
      event_type: event.type,
      amount_minor: Number.isFinite(event.data.amount)
        ? event.data.amount
        : null,
      currency: event.data.currency || null,
      payment_state: event.data.state || null,
      order_id: metadata.order_id || null,
      tracker: event.data.tracker || null
    };

    // Save verified event in Supabase.
    // Ignore duplicate event tokens safely.
    const dbUrl =
      `${supabaseUrl.replace(/\/+$/, "")}` +
      "/rest/v1/safepay_payments?on_conflict=event_token";

    const dbResponse = await fetch(dbUrl, {
      method: "POST",
      headers: {
        "apikey": supabaseKey,
        "Content-Type": "application/json",
        "Prefer": "resolution=ignore-duplicates,return=minimal"
      },
      body: JSON.stringify(paymentRecord)
    });

    if (!dbResponse.ok) {
      console.error(
        "Supabase insert failed:",
        dbResponse.status
      );

      return new Response("Database save failed", {
        status: 500
      });
    }

    return Response.json({
      received: true,
      saved: true
    }, {
      status: 200
    });

  } catch (error) {
    console.error("Webhook processing failed");

    return new Response("Webhook processing failed", {
      status: 500
    });
  }
}

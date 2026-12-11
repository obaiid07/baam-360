
export async function onRequestGet() {
  return new Response(
    "BAAM 360 Safepay webhook endpoint is active",
    {
      status: 200,
      headers: {
        "Content-Type": "text/plain"
      }
    }
  );
}

export async function onRequestPost({ request, env }) {
  try {
    const secret = env.SAFEPAY_WEBHOOK_SECRET;

    if (!secret) {
      return new Response("Webhook secret not configured", {
        status: 500
      });
    }

    const signature = request.headers.get("X-SFPY-SIGNATURE");

    if (!signature) {
      return new Response("Missing signature", {
        status: 400
      });
    }

    // Read original request body
    const rawBody = await request.arrayBuffer();

    // Generate HMAC-SHA512 signature
    const encoder = new TextEncoder();

    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      {
        name: "HMAC",
        hash: "SHA-512"
      },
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

    // Constant-time comparison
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

    switch (event.type) {
      case "payment.succeeded":
        console.log("Verified successful payment event");
        break;

      case "payment.failed":
        console.log("Verified failed payment event");
        break;

      default:
        console.log("Verified event:", event.type);
    }

    return Response.json({
      received: true
    }, {
      status: 200
    });

  } catch (error) {
    console.error("Safepay webhook processing error");

    return new Response("Webhook processing failed", {
      status: 400
    });
  }
}

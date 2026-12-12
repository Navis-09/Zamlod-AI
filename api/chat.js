export default async function handler(req, res) {
  // Allow your Zamlod WebView / mobile app to call the proxy
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.ZAMLOD_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Missing ZAMLOD_API_KEY in Vercel Environment Variables." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const system = body.system || "You are Zamlod, a helpful, concise AI coding assistant.";
    const model = body.model || process.env.ZAMLOD_MODEL || "claude-sonnet-4-5";

    const upstreamUrl = process.env.ZAMLOD_UPSTREAM_URL || "https://api.anthropic.com/v1/messages";
    const authMode = (process.env.ZAMLOD_AUTH_MODE || "x-api-key").toLowerCase();

    let upstreamRes;

    if (authMode === "bearer") {
      // OpenAI-compatible / Bearer endpoint
      upstreamRes = await fetch(upstreamUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: system }, ...messages]
        })
      });
    } else {
      // Anthropic Messages API format
      upstreamRes = await fetch(upstreamUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          system,
          messages
        })
      });
    }

    const data = await upstreamRes.json().catch(() => ({}));
    if (!upstreamRes.ok) {
      return res.status(upstreamRes.status).json({
        error: data.error?.message || data.error || `Upstream HTTP ${upstreamRes.status}`
      });
    }

    const reply =
      (Array.isArray(data.content) && data.content.map((b) => b.text || "").join("\n")) ||
      data.choices?.[0]?.message?.content ||
      data.reply ||
      "";

    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Proxy request failed." });
  }
}

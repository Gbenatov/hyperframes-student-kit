// Minimal end-to-end OpenRouter request using the official SDK.
// Usage:
//   OPENROUTER_API_KEY=sk-or-... node scripts/openrouter-hello.mjs ["your prompt"]
//   OPENROUTER_MODEL=openai/gpt-5 node scripts/openrouter-hello.mjs   # override model
// Models: https://openrouter.ai/models (pick by slug)

import { OpenRouter } from "@openrouter/sdk";
import {
  OpenRouterError,
  HTTPClientError,
  UnauthorizedResponseError,
  PaymentRequiredResponseError,
  TooManyRequestsResponseError,
} from "@openrouter/sdk/models/errors";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error(
    "OPENROUTER_API_KEY is not set.\n" +
      "Create a key at https://openrouter.ai/keys, then run:\n" +
      "  export OPENROUTER_API_KEY=sk-or-...\n" +
      "(or put it in a .env file, which is gitignored)"
  );
  process.exit(1);
}

const model = process.env.OPENROUTER_MODEL ?? "anthropic/claude-opus-5.5";
const prompt =
  process.argv.slice(2).join(" ") ||
  "In one sentence, what makes a good motion-graphics transition?";

const client = new OpenRouter({
  apiKey,
  appTitle: "hyperframes-student-kit", // optional: shows in OpenRouter dashboards
  timeoutMs: 60_000,
  // SDK default retries for up to 1 hour; cap it so failures surface quickly.
  retryConfig: {
    strategy: "backoff",
    backoff: { initialInterval: 500, maxInterval: 5_000, exponent: 1.5, maxElapsedTime: 30_000 },
    retryConnectionErrors: true,
  },
});

try {
  const result = await client.chat.send({
    chatRequest: {
      model,
      messages: [{ role: "user", content: prompt }],
      // Without a cap, OpenRouter reserves credits for the model's max output (65k+).
      maxTokens: Number(process.env.OPENROUTER_MAX_TOKENS ?? 512),
      stream: false,
    },
  });

  const choice = result.choices?.[0];
  const content = choice?.message?.content;
  if (!content) {
    console.error("Empty response:", JSON.stringify(result, null, 2));
    process.exit(2);
  }
  console.log(typeof content === "string" ? content : JSON.stringify(content));
  console.error(
    `\n[model=${result.model} finish=${choice.finishReason} ` +
      `tokens in/out=${result.usage?.promptTokens ?? "?"}/${result.usage?.completionTokens ?? "?"}]`
  );
} catch (err) {
  if (err instanceof UnauthorizedResponseError) {
    console.error("401: API key rejected. Check OPENROUTER_API_KEY.");
  } else if (err instanceof PaymentRequiredResponseError) {
    console.error(`402: insufficient credits for this request. ${err.body}\nTop up at https://openrouter.ai/settings/credits or try a cheaper/free model via OPENROUTER_MODEL.`);
  } else if (err instanceof TooManyRequestsResponseError) {
    console.error("429: rate limited. Wait and retry.");
  } else if (err instanceof OpenRouterError) {
    console.error(`OpenRouter API error ${err.statusCode}: ${err.body}`);
  } else if (err instanceof HTTPClientError) {
    console.error(`Network error (${err.name}): ${err.message}`);
  } else {
    console.error("Unexpected error:", err);
  }
  process.exit(1);
}

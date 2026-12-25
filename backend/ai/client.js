const config = require("../config");

let client = null;

const isEnabled = () => Boolean(config.openaiKey);

// Created on first use, so the server also starts without a key.
function getClient() {
  if (!client) {
    const OpenAI = require("openai");
    client = new OpenAI({ apiKey: config.openaiKey, timeout: 20000, maxRetries: 1 });
  }
  return client;
}

async function complete({ system, user, schema, maxTokens = 700 }) {
  const completion = await getClient().chat.completions.create({
    model: config.openaiModel,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_completion_tokens: maxTokens,
    ...(schema && {
      response_format: { type: "json_schema", json_schema: { name: "result", strict: true, schema } },
    }),
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("The AI service returned an empty answer.");
  return content.trim();
}

module.exports = { isEnabled, complete };

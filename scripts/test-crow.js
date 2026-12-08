require("dotenv").config();

async function main() {
  if (!process.env.CROW_API_KEY || !process.env.CROW_MODEL) {
    throw new Error("Set CROW_API_KEY and CROW_MODEL in .env");
  }

  const response = await fetch("https://crowllm.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.CROW_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.CROW_MODEL,
      messages: [
        { role: "user", content: "Reply with one short greeting." }
      ],
      stream: false
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || `HTTP ${response.status}`);
  }

  console.log(data.choices?.[0]?.message?.content);
}

main().catch((error) => {
  console.error("CrowLLM request failed:", error.message);
  process.exitCode = 1;
});
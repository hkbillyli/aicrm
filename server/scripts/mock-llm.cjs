/* Mock OpenAI-compatible chat/completions endpoint for testing the OCR pipeline.
 * Returns a fixed "extracted" business card JSON regardless of the image. */
const http = require("http");

const EXTRACTED = {
  name: "Michael Chen",
  title: "Product Manager",
  company: "Nexus Technology",
  email: "michael.chen@nexustech.com",
  phone: "+1 415-555-0132",
  mobile: "+1 415-555-9876",
  address: "500 Market Street, San Francisco, CA 94105",
  website: "www.nexustech.com",
  notes: "",
};

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    console.log(`[mock-llm] ${req.method} ${req.url} (${body.length} bytes)`);
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        id: "chatcmpl-mock",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: JSON.stringify(EXTRACTED) },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      })
    );
  });
});

server.listen(3002, () => console.log("Mock LLM listening on http://localhost:3002"));
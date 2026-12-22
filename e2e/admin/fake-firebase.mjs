// A stand-in for Firebase Cloud Messaging in the admin tests (playwright.config.ts,
// FCM_TEST_SERVER): answers like Google and lists what it was sent at /sent.
import { createServer } from "node:http";

const sent = [];

createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    response.setHeader("Content-Type", "application/json");
    if (request.url?.endsWith("messages:send")) sent.push(JSON.parse(body).message);
    const answers = {
      "/sent": sent,
      "/token": { access_token: "e2e-access-token", expires_in: 3600 },
    };
    response.end(JSON.stringify(answers[request.url] ?? { name: "ok" }));
  });
}).listen(4790, "127.0.0.1");

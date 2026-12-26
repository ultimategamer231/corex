// A stand-in for the email service in the tests of Corex Tools (playwright.config.ts,
// EMAIL_TEST_SERVER): keeps what it was sent and gives one address its emails back at
// /sent?to=. An address that starts with "bounce" cannot get mail.
import { createServer } from "node:http";

const sent = [];

createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    response.setHeader("Content-Type", "application/json");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "POST") {
      const mail = JSON.parse(body);
      if (mail.to[0].startsWith("bounce")) response.statusCode = 422;
      else sent.push(mail);
      response.end(JSON.stringify({ id: "test" }));
      return;
    }
    response.end(JSON.stringify(sent.filter((mail) => mail.to[0] === url.searchParams.get("to"))));
  });
}).listen(4792, "127.0.0.1");

// Answers for Corex Admin in e2e/clinic-ended: system ...1 ended 5 days ago and can still be
// looked at; system ...2 ended 40 days ago and is closed.
import { createServer } from "node:http";

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const ENDED = { 1: 5, 2: 40 };

createServer((request, response) => {
  const ago = ENDED[request.url?.at(-1) ?? ""];
  response.setHeader("Content-Type", "application/json");
  response.statusCode = ago || request.url === "/" ? 200 : 404;
  response.end(
    JSON.stringify(
      ago
        ? {
            today: day(0),
            open_until: day(-ago),
            view_until: day(30 - ago),
            unpaid: true,
            stopping: false,
          }
        : {},
    ),
  );
}).listen(4791, "127.0.0.1");

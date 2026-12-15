
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" }
  });
}

function makeCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (url.pathname === "/rooms" && request.method === "POST") {
      const body = await request.json();
      if (!body.offer) return json({ error: "Missing offer" }, 400);

      for (let i = 0; i < 10; i++) {
        const code = makeCode();
        const room = env.ROOMS.get(env.ROOMS.idFromName(code));

        const result = await room.fetch("https://room/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ offer: body.offer })
        });

        if (result.status === 201) return json({ code }, 201);
      }

      return json({ error: "Try again" }, 503);
    }

    const match = url.pathname.match(/^\/rooms\/(\d{6})\/(offer|answer)$/);
    if (!match) return json({ error: "Not found" }, 404);

    const room = env.ROOMS.get(env.ROOMS.idFromName(match[1]));

    return room.fetch(`https://room/${match[2]}`, {
      method: request.method,
      headers: request.headers,
      body: request.method === "POST" ? request.body : undefined
    });
  }
};

export class ChatRoom {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const room = await this.ctx.storage.get("room");

    if (url.pathname === "/init" && request.method === "POST") {
      if (room && room.expiresAt > Date.now()) {
        return json({ error: "Exists" }, 409);
      }

      const body = await request.json();

      await this.ctx.storage.put("room", {
        offer: body.offer,
        answer: null,
        expiresAt: Date.now() + 600000
      });

      await this.ctx.storage.setAlarm(Date.now() + 600000);
      return json({ ok: true }, 201);
    }

    if (!room || room.expiresAt <= Date.now()) {
      return json({ error: "Expired" }, 404);
    }

    if (url.pathname === "/offer" && request.method === "GET") {
      return json({ offer: room.offer });
    }

    if (url.pathname === "/answer" && request.method === "POST") {
      const body = await request.json();
      if (!body.answer) return json({ error: "Missing answer" }, 400);

      await this.ctx.storage.put("room", {
        ...room,
        answer: body.answer
      });

      return json({ ok: true });
    }

    if (url.pathname === "/answer" && request.method === "GET") {
      return json({ answer: room.answer });
    }

    return json({ error: "Not found" }, 404);
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

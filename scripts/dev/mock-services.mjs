#!/usr/bin/env node
// Stand-ins for Midtrans and Dodo (payments), Resend (email), YouTube and the footage libraries, so that buying, signing up and
// uploading can be tried on this computer. Open http://127.0.0.1:4030 to read the emails and to pay or expire an order.
//
//   PORT=4030 WEBHOOK_URL=http://127.0.0.1:8080/api/v1/webhooks/midtrans node scripts/dev/mock-services.mjs
import { createHmac, createHash, randomUUID } from "node:crypto";
import http from "node:http";
import { answerFootage } from "./lib/mock-footage.mjs";

const port = Number(process.env.PORT ?? 4030);
const serverKey = process.env.MIDTRANS_SERVER_KEY ?? "SB-Mid-server-mock";
const webhook = process.env.WEBHOOK_URL;
const orders = new Map();
const emails = [];
const seen = new Set();
let emailFailures = 0;

// YouTube: connected accounts by code and refresh token, uploads by session.
const grants = new Map();
const uploads = new Map();
const google = { drops: 0, revoked: new Set(), person: "rani@example.com" };

// The operators' Telegram bot. `/_telegram/start/<code>` presses Start, `/_telegram` lists what it said.
const telegram = { heard: [], said: [] };

/** Answers Telegram's part. Returns false for anything else. */
function answerTelegram(res, url, body) {
  const answer = (result) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(result));
  const [, first, method, code] = url.pathname.split("/");
  if (first === "_telegram") {
    if (method === "start") telegram.heard.push(`/start ${code}`);
    answer(telegram.said);
  } else if (!first?.startsWith("bot")) {
    return false;
  } else if (!first.endsWith("-good")) {
    answer({ ok: false, error_code: 401, description: "Unauthorized" });
  } else if (method === "getMe") {
    answer({ ok: true, result: { id: 1, is_bot: true, username: "motivebox_ops_bot" } });
  } else if (method === "getUpdates") {
    const chat = { id: 77, type: "private", first_name: "Rani" };
    answer({ ok: true, result: telegram.heard.map((text, i) => ({ update_id: i, message: { chat, text } })) });
  } else {
    telegram.said.push(JSON.parse(body.toString()));
    answer({ ok: true, result: {} });
  }
  return true;
}

/** Answers Google's part. Returns false for anything else. */
function answerGoogle(req, res, url, body) {
  const json = (status, value, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(value));
  const bearer = grants.get(req.headers.authorization?.slice(7));
  if (url.pathname === "/o/oauth2/v2/auth") {
    const code = randomUUID();
    const asked = Object.fromEntries(url.searchParams);
    const signingIn = asked.scope.includes("openid");
    // Whoever Motivebox expects, or the person a test chose with `/_google/<email>`.
    const email = asked.login_hint ?? google.person;
    grants.set(code, { challenge: asked.code_challenge, id: signingIn && { aud: asked.client_id, nonce: asked.nonce, email } });
    const back = (answer) => {
      const to = new URL(url.searchParams.get("redirect_uri"));
      for (const [key, value] of Object.entries({ ...answer, state: url.searchParams.get("state") })) to.searchParams.set(key, value);
      return escape(to);
    };
    res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>Google stand-in</title><style>body{font:18px system-ui;margin:48px}a{margin-right:24px}</style>
      <h1>${signingIn ? `Sign in as ${escape(email)}?` : "Allow uploads to YouTube?"}</h1><a id="allow" href="${back({ code })}">Allow</a><a id="cancel" href="${back({ error: "access_denied" })}">Cancel</a>`);
  } else if (url.pathname === "/token") {
    const form = new URLSearchParams(body.toString());
    if (form.get("client_secret") === "GOCSPX-wrong-secret") return json(401, { error: "invalid_client" });
    const grant = grants.get(form.get("code") ?? form.get("refresh_token"));
    const proven = form.get("grant_type") === "refresh_token" || (grant?.challenge && grant.challenge === createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url"));
    if (!grant || !proven || google.revoked.has(form.get("refresh_token"))) return json(400, { error: "invalid_grant" });
    const [access_token, refresh_token] = [`access-${randomUUID()}`, form.get("refresh_token") ?? `refresh-${randomUUID()}`];
    grants.set(access_token, {});
    grants.set(refresh_token, {});
    const { email, ...claims } = grant.id || {};
    const person = { ...claims, iss: "https://accounts.google.com", exp: Math.floor(Date.now() / 1000) + 3600, sub: `google-${email}`, email, email_verified: true, name: "Rani Putri" };
    const id_token = email && `e30.${Buffer.from(JSON.stringify(person)).toString("base64url")}.x`;
    if (form.has("code")) grants.delete(form.get("code"));
    json(200, { access_token, refresh_token, id_token, expires_in: 3599 });
  } else if (url.pathname === "/revoke") {
    google.revoked.add(new URLSearchParams(body.toString()).get("token"));
    json(200, {});
  } else if (url.pathname === "/youtube/v3/channels") {
    if (!bearer) return json(401, {});
    json(200, { items: [{ id: "UC-motivebox", snippet: { title: "Motion Lab", thumbnails: {} } }] });
  } else if (url.pathname === "/upload/youtube/v3/videos" && req.method === "POST") {
    if (!bearer) return json(401, {});
    const session = randomUUID();
    uploads.set(session, { ...JSON.parse(body), bytes: 0, hash: createHash("sha256"), total: Number(req.headers["x-upload-content-length"]) });
    json(200, {}, { location: `http://127.0.0.1:${port}/upload/youtube/v3/videos?upload_id=${session}` });
  } else if (url.pathname === "/upload/youtube/v3/videos") {
    const upload = uploads.get(url.searchParams.get("upload_id"));
    if (!upload) return json(404, {});
    const from = Number(/bytes (\d+)-/.exec(req.headers["content-range"])?.[1] ?? upload.bytes);
    if (body.length > 0 && from === upload.bytes) {
      // Google keeps 256 KiB blocks. A dropped connection can leave part of a piece behind.
      const kept = google.drops > 0 ? body.subarray(0, Math.floor(body.length / 2 / 262144) * 262144) : body;
      upload.bytes += kept.length;
      upload.hash.update(kept);
      if (google.drops > 0) {
        google.drops -= 1;
        return json(503, {});
      }
    }
    if (upload.bytes < upload.total) return res.writeHead(308, upload.bytes ? { range: `bytes=0-${upload.bytes - 1}` } : {}).end();
    upload.sha256 ??= upload.hash.digest("hex");
    upload.id ??= randomUUID().slice(0, 11);
    json(200, { id: upload.id, snippet: upload.snippet, status: upload.status });
  } else if (url.pathname === "/upload/youtube/v3/thumbnails/set") {
    if (!bearer) return json(401, {});
    const upload = [...uploads.values()].find(({ id }) => id === url.searchParams.get("videoId"));
    if (!upload) return json(404, {});
    upload.thumbnail = { type: req.headers["content-type"], sha256: createHash("sha256").update(body).digest("hex") };
    json(200, { items: [] });
  } else {
    return false;
  }
  return true;
}

// Dodo Payments: a checkout page that takes any card.
const checkouts = new Map();
const cards = new Map();
const dodoSecret = Buffer.from("the signing key of the stand-in");

function dodoPayment(id) {
  const session = cards.get(id);
  return {
    payment_id: id,
    checkout_session_id: session.id,
    status: session.status,
    total_amount: session.amount + session.tax,
    tax: session.tax,
    currency: "USD",
    metadata: session.metadata,
    refund_status: session.refunded ? "full" : null,
    disputes: [],
  };
}

async function tellDodoNews(session, type) {
  if (!webhook) return null;
  const body = JSON.stringify({ business_id: "bus_mock", type, timestamp: new Date().toISOString(), data: { payload_type: "Payment", payment_id: session.payment_id } });
  const [id, at] = [`msg_${randomUUID()}`, String(Math.floor(Date.now() / 1000))];
  const signature = createHmac("sha256", dodoSecret).update(`${id}.${at}.${body}`).digest("base64");
  const headers = { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": at, "webhook-signature": `v1,${signature}` };
  return (await fetch(webhook.replace("midtrans", "dodo"), { method: "POST", headers, body })).status;
}

async function answerDodo(req, res, url, body) {
  const json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  const [, first, id, action] = url.pathname.split("/");
  if (first === "products") {
    if (/wrong/.test(req.headers.authorization)) return json(401, { message: "unauthorized" });
    if (!/^(pdt_)?mock/.test(id)) return json(404, {});
    return json(200, { product_id: id, price: { type: "one_time_price", price: 100, currency: "USD", pay_what_you_want: !id.includes("fixed") } });
  }
  if (first === "checkouts" && req.method === "POST") {
    const order = JSON.parse(body);
    const session = { id: `cks_${randomUUID()}`, amount: order.product_cart[0].amount, tax: 0, metadata: order.metadata, email: order.customer?.email, return_url: order.return_url, status: null };
    checkouts.set(session.id, session);
    return json(200, { session_id: session.id, checkout_url: `http://127.0.0.1:${port}/pay/${session.id}` });
  }
  const session = checkouts.get(id) ?? [...checkouts.values()].find((s) => s.metadata.order_id === id);
  if (first === "checkouts") return session ? json(200, { id, payment_id: session.payment_id ?? null, payment_status: session.status }) : json(404, {});
  if (first === "payments") return cards.has(id) ? json(200, dodoPayment(id)) : json(404, {});
  if (first !== "pay" || !session) return false;
  if (req.method === "GET") {
    const button = (to, text) => `<form method="post" action="/pay/${session.id}/${to}"><button>${text}</button></form>`;
    return res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>Card stand-in</title><style>body{font:18px system-ui;margin:48px}form{display:inline;margin-right:16px}button{font:inherit;padding:10px 20px}</style>
      <h1>$${(session.amount / 100).toFixed(2)}</h1><p>${escape(session.email)}</p>${button("succeeded", "Pay")}${button("failed", "Card declined")}<a href="${escape(session.return_url)}">Back</a>`);
  }
  if (action === "refunded") session.refunded = true;
  else {
    session.status = action;
    session.tax = Number(url.searchParams.get("tax") ?? 0);
    if (url.searchParams.has("amount")) session.amount = Number(url.searchParams.get("amount"));
    session.payment_id ??= `pay_${randomUUID().replaceAll("-", "")}`;
    cards.set(session.payment_id, session);
  }
  const answered = url.searchParams.has("silent") ? null : await tellDodoNews(session, action === "refunded" ? "refund.succeeded" : `payment.${action}`);
  if (req.headers.accept?.includes("text/html")) return res.writeHead(303, { location: action === "failed" ? `/pay/${session.id}` : session.return_url }).end();
  return json(200, { answered });
}

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function news(order, statusCode) {
  const gross_amount = `${order.paid_amount ?? order.amount}.00`;
  return {
    status_code: statusCode,
    status_message: "midtrans payment notification",
    transaction_id: order.transaction_id,
    order_id: order.id,
    gross_amount,
    currency: "IDR",
    payment_type: order.type,
    transaction_status: order.status,
    fraud_status: "accept",
    signature_key: createHash("sha512").update(order.id + statusCode + gross_amount + serverKey).digest("hex"),
  };
}

const codes = { settlement: "200", expire: "202", deny: "202", pending: "201", refund: "200" };

async function change(order, status, notify) {
  order.status = status;
  if (!notify || !webhook) return null;
  const resp = await fetch(webhook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(news(order, codes[status])),
  });
  return resp.status;
}

function charge(body) {
  const { order_id, gross_amount } = body.transaction_details;
  if (orders.has(order_id)) return { status_code: "406", status_message: "The request could not be completed due to a conflict" };
  const order = { id: order_id, amount: gross_amount, transaction_id: randomUUID(), status: "pending", type: body.payment_type };
  orders.set(order_id, order);
  const answer = { ...news(order, "201"), status_message: "transaction is created" };
  delete answer.signature_key;
  if (body.payment_type === "qris") {
    answer.actions = [{ name: "generate-qr-code", method: "GET", url: `http://127.0.0.1:${port}/v2/qris/${order.transaction_id}/qr-code` }];
    // Only some accounts get the text of the code as well.
    if (gross_amount !== 50000) answer.qr_string = `00020101021226620014COM.MOTIVEBOX.MOCK0215${order.transaction_id}5303360540${gross_amount}5802ID6304ABCD`;
  } else if (body.bank_transfer.bank === "permata") {
    answer.permata_va_number = "850003072869607";
  } else {
    answer.va_numbers = [{ bank: body.bank_transfer.bank, va_number: "812785002530231" }];
  }
  return answer;
}

function page() {
  const rows = [...orders.values()].reverse().map(
    (o) => `<tr><td>${escape(o.id)}<td>Rp ${o.amount}<td>${o.type}<td>${o.status}<td>${
      o.status === "pending"
        ? ["settlement", "expire"].map((to) => `<form method="post" action="/_orders/${o.id}/${to}"><button>${to === "expire" ? "Expire" : "Pay"}</button></form>`).join("")
        : ""
    }`
  );
  const mail = [...emails].reverse().map((m) => `<h3>${escape(m.subject)}</h3><p>To ${escape(m.to)}</p><iframe srcdoc="${escape(m.html)}"></iframe>`);
  return `<!doctype html><title>Payments and email stand-in</title><style>body{font:15px system-ui;margin:32px}td{padding:4px 12px}form{display:inline}iframe{width:560px;height:420px;border:1px solid #ccc}</style>
    <h2>Payments</h2><table>${rows.join("")}</table><h2>Emails</h2>${mail.join("")}`;
}

http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, "http://mock");
    if (answerTelegram(res, url, body)) return;
    if (answerGoogle(req, res, url, body) !== false) return;
    if ((await answerDodo(req, res, url, body)) !== false) return;
    if ((await answerFootage(req, res, url)) !== false) return;
    const raw = body.toString("utf8");
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const [, first, second, third] = url.pathname.split("/");

    if (first === "") return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page());
    if (first === "_google") return json(200, (google.person = decodeURIComponent(second)));
    if (first === "_youtube" && second === "drop") return json(200, (google.drops = Number(third)));
    if (first === "_youtube" && second === "revoke") return json(200, [...grants.keys()].filter((k) => k.startsWith("refresh-")).map((k) => google.revoked.add(k)).length);
    if (first === "_youtube") return json(200, [...uploads.values()].map(({ hash, ...rest }) => rest));
    if (first === "_emails") return json(200, emails);
    if (first === "_fail_emails") return json(200, (emailFailures = Number(second)));
    if (first === "_orders") {
      const order = orders.get(second);
      if (!order) return json(404, {});
      order.paid_amount = url.searchParams.has("amount") ? Number(url.searchParams.get("amount")) : undefined;
      const answered = await change(order, third, !url.searchParams.has("silent"));
      if (req.headers.accept?.includes("text/html")) return res.writeHead(303, { location: "/" }).end();
      return json(200, { answered, news: news(order, codes[third]) });
    }
    if (first === "domains") {
      if (/wrong/.test(req.headers.authorization)) return json(401, { name: "validation_error", message: "API key is invalid" });
      if (/sending/.test(req.headers.authorization)) return json(401, { name: "restricted_api_key", message: "This API key is restricted to only send emails" });
      return json(200, { data: [{ name: "example.com", status: "verified" }, { name: "new.example.com", status: "pending" }] });
    }
    if (first === "emails") {
      if (!req.headers.authorization?.startsWith("Bearer ")) return json(401, { message: "Missing API key" });
      if (emailFailures > 0) {
        emailFailures -= 1;
        return json(500, { message: "try again" });
      }
      const key = req.headers["idempotency-key"];
      if (!seen.has(key)) emails.push({ ...JSON.parse(raw), to: JSON.parse(raw).to[0] });
      seen.add(key);
      return json(200, { id: randomUUID() });
    }
    if (first === "v2" && third && url.pathname.endsWith("/qr-code")) return res.writeHead(200, { "content-type": "image/png" }).end(PIXEL);
    if (first === "v2") {
      if (req.headers.authorization !== `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`) return json(401, { status_code: "401", status_message: "Unknown Merchant server_key/id" });
      if (second === "charge") return json(200, charge(JSON.parse(raw)));
      const order = orders.get(second);
      if (third === "status") return order ? json(200, news(order, codes[order.status])) : json(200, { status_code: "404", status_message: "Transaction doesn't exist." });
    }
    json(404, {});
  })
  .listen(port, "127.0.0.1", () => console.log(`stand-in for Midtrans, Resend and YouTube on http://127.0.0.1:${port}`));

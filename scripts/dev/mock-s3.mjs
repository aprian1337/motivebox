#!/usr/bin/env node
// Stand-in for Cloudflare R2, for running cloud mode on this computer. It keeps objects in
// memory, or also in the folder S3_DIR, and does not check signatures. GET /_objects lists what is stored.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const port = Number(process.env.PORT ?? 4020);
const dir = process.env.S3_DIR;
const objects = new Map();
// Large files arrive in parts, by upload id.
const uploads = new Map();
const remember = (key, body) =>
  objects.set(key, { body, etag: `"${createHash("md5").update(body).digest("hex")}"`, modified: new Date().toUTCString() });
const file = (key) => path.join(dir, encodeURIComponent(key));
if (dir) {
  mkdirSync(dir, { recursive: true });
  for (const name of readdirSync(dir)) remember(decodeURIComponent(name), readFileSync(path.join(dir, name)));
}

http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, "http://mock");
    if (url.pathname === "/_objects") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify([...objects.keys()].sort()));
    }
    const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/"));
    if (!req.headers.authorization?.startsWith("AWS4-HMAC-SHA256")) return res.writeHead(403).end();
    const uploadId = url.searchParams.get("uploadId");
    if (req.method === "POST" && url.searchParams.has("uploads")) {
      const id = randomUUID();
      uploads.set(id, []);
      return res.end(`<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`);
    }
    if (uploadId && !uploads.has(uploadId)) return res.writeHead(404).end("<Error><Code>NoSuchUpload</Code></Error>");
    if (uploadId && req.method === "PUT") {
      const body = Buffer.concat(chunks);
      uploads.get(uploadId)[Number(url.searchParams.get("partNumber")) - 1] = body;
      return res.writeHead(200, { etag: `"${createHash("md5").update(body).digest("hex")}"` }).end();
    }
    if (uploadId && req.method === "DELETE") {
      uploads.delete(uploadId);
      return res.writeHead(204).end();
    }
    if (uploadId && req.method === "POST") {
      const parts = uploads.get(uploadId);
      // R2 wants parts of one size, apart from the last one.
      if (new Set(parts.slice(0, -1).map((p) => p.length)).size > 1) return res.writeHead(400).end("<Error><Code>InvalidPart</Code></Error>");
      const body = Buffer.concat(parts);
      uploads.delete(uploadId);
      remember(key, body);
      if (dir) writeFileSync(file(key), body);
      return res.end(`<CompleteMultipartUploadResult><ETag>${objects.get(key).etag}</ETag></CompleteMultipartUploadResult>`);
    }
    if (req.method === "PUT") {
      const body = Buffer.concat(chunks);
      remember(key, body);
      if (dir) writeFileSync(file(key), body);
      return res.writeHead(200, { etag: objects.get(key).etag }).end();
    }
    if (req.method === "DELETE") {
      objects.delete(key);
      if (dir && existsSync(file(key))) rmSync(file(key));
      return res.writeHead(204).end();
    }
    if (url.searchParams.get("list-type") === "2") {
      const files = [...objects].filter(([name]) => name.startsWith(url.searchParams.get("prefix") ?? ""));
      const rows = files.map(([name, o]) => `<Contents><Key>${name}</Key><LastModified>${new Date(o.modified).toISOString()}</LastModified><ETag>${o.etag.replaceAll('"', "&quot;")}</ETag><Size>${o.body.length}</Size></Contents>`);
      res.writeHead(200, { "content-type": "application/xml" });
      return res.end(`<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated><KeyCount>${rows.length}</KeyCount>${rows.join("")}</ListBucketResult>`);
    }
    const found = objects.get(key);
    if (!found) {
      res.writeHead(404, { "content-type": "application/xml" });
      return res.end("<Error><Code>NoSuchKey</Code></Error>");
    }
    const headers = { etag: found.etag, "last-modified": found.modified };
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
    const total = found.body.length;
    const [from, to] = range ? [Number(range[1]), Math.min(Number(range[2]), total - 1)] : [0, total - 1];
    if (range) headers["content-range"] = `bytes ${from}-${to}/${total}`;
    const body = found.body.subarray(from, to + 1);
    res.writeHead(range ? 206 : 200, { ...headers, "content-length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
  })
  .listen(port, "127.0.0.1", () => console.log(`mock R2 on http://127.0.0.1:${port}`));

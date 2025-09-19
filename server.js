import express from "express";
import fetch from "node-fetch";
import cheerio from "cheerio";
import nodemailer from "nodemailer";
import fs from "fs";
import path from "path";
import cors from "cors";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ENV laden
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  const env = Object.fromEntries(
    fs.readFileSync(envPath, "utf8").split(/\r?\n/).filter(Boolean).map(l => l.split("=")).map(([k, ...v]) => [k, v.join("=")])
  );
  for (const [k, v] of Object.entries(env)) process.env[k] ||= v;
}

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// Mini-DB
const dataFile = path.join(__dirname, "data.json");
let DB = { searches: [], seen: {} };
try { DB = JSON.parse(fs.readFileSync(dataFile, "utf8")); } catch {}
function persist(){ fs.writeFileSync(dataFile, JSON.stringify(DB, null, 2)); }

// Mailer (optional)
let transporter = null;
try {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: false,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
  });
} catch {}

// Utils
async function fetchHTML(url){
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 BerlinWatcher/2.0" }});
  if(!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}
function absolutize(base, href){
  if(!href) return null;
  try { return href.startsWith("http") ? href : new URL(href, base).toString(); } catch { return null; }
}
function parseNumbers(text){
  const t = (text||"").replace(/\s+/g," ");
  const price = (t.match(/(\d{2,5})\s*€/)||[])[1] || null;
  const rooms = (t.match(/(\d+(?:[.,]\d)?)\s*(?:Zi|Zimmer)/i)||[])[1] || null;
  const size = (t.match(/(\d{2,4})\s*(?:m²|qm|m2)/i)||[])[1] || null;
  return { price: price ? Number(price.replace(".","")) : null,
           rooms: rooms ? Number(rooms.replace(",",".")) : null,
           size: size ? Number(size) : null };
}
function matchesDistrict(text, wanted){
  if(!wanted || !wanted.length) return true;
  const hay = (text||"").toLowerCase();
  return wanted.some(b => hay.includes(b.toLowerCase()));
}

// Provider: generisch (Selektoren ggf. anpassen)
async function providerVonovia(q){
  const url = "https://www.vonovia.de/immobiliensuche";
  const html = await fetchHTML(url);
  const $ = cheerio.load(html);
  const items = [];
  $("a[href]").each((_, el)=>{
    const a = $(el);
    const href = a.attr("href")||"";
    if(!/immobilie|mieten|wohnung/i.test(href)) return;
    const abs = absolutize(url, href);
    const title = a.text().trim() || "Angebot";
    const text = a.closest("article,li,div").text();
    const {price, rooms, size} = parseNumbers(text);
    const row = { id: abs, url: abs, title, provider: "Vonovia", price, rooms, size, location: (text.match(/Berlin[^,]*/)||["Berlin"])[0] };
    if(matchesDistrict(text, q.bezirke)) items.push(row);
  });
  return items;
}
async function providerGewobag(q){
  const url = "https://www.gewobag.de/wohnungen/angebote/";
  const html = await fetchHTML(url);
  const $ = cheerio.load(html);
  const items = [];
  $("a[href]").each((_, el)=>{
    const a = $(el);
    const href = a.attr("href")||"";
    if(!/angebot|wohnung|miete/i.test(href)) return;
    const abs = absolutize(url, href);
    const block = a.closest("article,li,div");
    const text = block.text();
    const title = a.text().trim() || "Angebot";
    const {price, rooms, size} = parseNumbers(text);
    const row = { id: abs, url: abs, title, provider: "Gewobag", price, rooms, size, location: (text.match(/Berlin[^,]*/)||["Berlin"])[0] };
    if(matchesDistrict(text, q.bezirke)) items.push(row);
  });
  return items;
}
async function providerDegewo(q){
  const url = "https://www.degewo.de/wohnungen/wohnungsangebote/";
  const html = await fetchHTML(url);
  const $ = cheerio.load(html);
  const items = [];
  $("a[href]").each((_, el)=>{
    const a = $(el);
    const href = a.attr("href")||"";
    if(!/angebot|wohnung|miete/i.test(href)) return;
    const abs = absolutize(url, href);
    const text = a.closest("article,li,div").text();
    const title = a.text().trim() || "Angebot";
    const {price, rooms, size} = parseNumbers(text);
    const row = { id: abs, url: abs, title, provider: "DEGEWO", price, rooms, size, location: (text.match(/Berlin[^,]*/)||["Berlin"])[0] };
    if(matchesDistrict(text, q.bezirke)) items.push(row);
  });
  return items;
}
async function providerDeutscheWohnen(q){
  const url = "https://www.deutsche-wohnen.com/mieten/wohnungsangebote/";
  const html = await fetchHTML(url);
  const $ = cheerio.load(html);
  const items = [];
  $("a[href]").each((_, el)=>{
    const a = $(el);
    const href = a.attr("href")||"";
    if(!/angebot|wohnung|miete/i.test(href)) return;
    const abs = absolutize(url, href);
    const text = a.closest("article,li,div").text();
    const title = a.text().trim() || "Angebot";
    const {price, rooms, size} = parseNumbers(text);
    const row = { id: abs, url: abs, title, provider: "Deutsche Wohnen", price, rooms, size, location: (text.match(/Berlin[^,]*/)||["Berlin"])[0] };
    if(matchesDistrict(text, q.bezirke)) items.push(row);
  });
  return items;
}
async function providerStadtUndLand(q){
  const url = "https://www.stadtundland.de/wohnungen/wohnungsangebote";
  const html = await fetchHTML(url);
  const $ = cheerio.load(html);
  const items = [];
  $("a[href]").each((_, el)=>{
    const a = $(el);
    const href = a.attr("href")||"";
    if(!/wohnung|angebot|miete/i.test(href)) return;
    const abs = absolutize(url, href);
    const text = a.closest("article,li,div").text();
    const title = a.text().trim() || "Angebot";
    const {price, rooms, size} = parseNumbers(text);
    const row = { id: abs, url: abs, title, provider: "STADT UND LAND", price, rooms, size, location: (text.match(/Berlin[^,]*/)||["Berlin"])[0] };
    if(matchesDistrict(text, q.bezirke)) items.push(row);
  });
  return items;
}
async function providerBerlinovo(q){
  const url = "https://www.berlinovo.de/de/wohnraum";
  const html = await fetchHTML(url);
  const $ = cheerio.load(html);
  const items = [];
  $("a[href]").each((_, el)=>{
    const a = $(el);
    const href = a.attr("href")||"";
    if(!/wohn|apartment|miete|angebot/i.test(href)) return;
    const abs = absolutize(url, href);
    const text = a.closest("article,li,div").text();
    const title = a.text().trim() || "Angebot";
    const {price, rooms, size} = parseNumbers(text);
    const row = { id: abs, url: abs, title, provider: "Berlinovo", price, rooms, size, location: (text.match(/Berlin[^,]*/)||["Berlin"])[0] };
    if(matchesDistrict(text, q.bezirke)) items.push(row);
  });
  return items;
}

const PROVIDERS = {
  vonovia: { name: "Vonovia", fn: providerVonovia, enabled: true },
  gewobag: { name: "Gewobag", fn: providerGewobag, enabled: true },
  degewo: { name: "DEGEWO", fn: providerDegewo, enabled: true },
  dw: { name: "Deutsche Wohnen", fn: providerDeutscheWohnen, enabled: true },
  stadtundland: { name: "STADT UND LAND", fn: providerStadtUndLand, enabled: true },
  berlinovo: { name: "Berlinovo", fn: providerBerlinovo, enabled: true }
};

// Suche anlegen
function newSearch(input){
  const id = String(Date.now()) + Math.random().toString(36).slice(2,8);
  const s = { id, email: input.email || "", criteria: input.criteria || {}, providers: input.providers || Object.keys(PROVIDERS), active: true, createdAt: Date.now() };
  DB.searches.push(s); persist();
  return s;
}

async function runOnce(search){
  let results = [];
  for(const pid of search.providers){
    const prov = PROVIDERS[pid]; if(!prov || !prov.enabled) continue;
    try{
      const items = await prov.fn(search.criteria);
      items.forEach(it => it.providerId = pid);
      results = results.concat(items);
    }catch(e){
      console.error("Provider error", pid, e.message);
    }
  }
  // Filter einfache Kriterien
  const c = search.criteria || {};
  results = results.filter(r => {
    if(c.zimmerMin && r.rooms && r.rooms < Number(c.zimmerMin)) return false;
    if(c.zimmerMax && r.rooms && r.rooms > Number(c.zimmerMax)) return false;
    if(c.flaecheMin && r.size && r.size < Number(c.flaecheMin)) return false;
    if(c.preisMax && r.price && r.price > Number(c.preisMax)) return false;
    return true;
  });

  const seen = DB.seen[search.id] ||= {};
  const fresh = [];
  for(const r of results){
    if(!seen[r.id]){ fresh.push(r); seen[r.id] = { ts: Date.now(), url: r.url }; }
  }
  if(fresh.length){ persist(); if(search.email && transporter){ await sendEmail(search.email, fresh, search); } }
  return { all: results, new: fresh };
}

async function sendEmail(to, items, search){
  if(!transporter) return;
  const html = `
  <h3>Neue Angebote (${items.length})</h3>
  <table border="1" cellpadding="6" cellspacing="0">
    <tr><th>Titel</th><th>Anbieter</th><th>Ort</th><th>Preis</th><th>Zimmer</th><th>m²</th><th>Link</th></tr>
    ${items.map(i => `<tr>
      <td>${i.title || ""}</td><td>${i.provider}</td><td>${i.location||""}</td>
      <td>${i.price||""}</td><td>${i.rooms||""}</td><td>${i.size||""}</td>
      <td><a href="${i.url}">Öffnen</a></td>
    </tr>`).join("")}
  </table>`;
  const text = items.map(i => `${i.title||""} | ${i.provider} | ${i.location||""} | ${i.price||""} € | ${i.rooms||""} Zi | ${i.size||""} m² | ${i.url}`).join("\n");
  await transporter.sendMail({
    from: process.env.FROM_EMAIL || "wohnung-bot@example.com",
    to, subject: `Neue Wohnungsangebote (${items.length})`, text, html
  });
}

// Server
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/providers", (req,res)=>{
  res.json(Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, enabled: !!p.enabled })));
});
app.post("/api/searches", (req,res)=>{
  const { email, criteria, providers } = req.body || {};
  const s = newSearch({ email, criteria, providers });
  res.json(s);
});
app.get("/api/searches", (req,res)=> res.json(DB.searches));
app.post("/api/searches/:id/toggle", (req,res)=>{
  const s = DB.searches.find(x => x.id === req.params.id);
  if(!s) return res.status(404).json({ error: "not found" });
  s.active = !s.active; persist(); res.json(s);
});
app.get("/api/searches/:id/results", async (req,res)=>{
  const s = DB.searches.find(x => x.id === req.params.id);
  if(!s) return res.status(404).json({ error: "not found" });
  const out = await runOnce(s);
  res.json(out);
});

// Polling
setInterval(async ()=>{
  for(const s of DB.searches.filter(s => s.active)){
    try{ await runOnce(s); }catch(e){ console.error("runOnce error", e); }
  }
}, 30 * 1000);

app.listen(PORT, ()=>{
  console.log("Server on", BASE_URL);
});
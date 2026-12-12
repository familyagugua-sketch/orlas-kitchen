import { createServer } from "node:http";
import { createClient } from "@supabase/supabase-js";

const PORT = Number(process.env.PORT || 10000);
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY environment variable.");
  process.exit(1);
}

const publicSupabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function send(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error("Request body is too large.");
  }
  if (!raw) return {};
  try { return JSON.parse(raw); }
  catch { throw new Error("Request body must be valid JSON."); }
}

async function userClient(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return { error: "Sign in is required.", status: 401 };

  const { data, error } = await publicSupabase.auth.getUser(token);
  if (error || !data.user) return { error: "Your session is invalid or expired. Please sign in again.", status: 401 };

  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  return { client, user: data.user };
}

function handleDbError(res, error) {
  console.error("Database request failed:", error.message);
  const status = error.code === "42501" ? 403 : 400;
  send(res, status, { error: status === 403 ? "You do not have permission to do that." : "The request could not be completed." });
}

const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  try {
    if (req.method === "GET" && (path === "/" || path === "/health")) {
      return send(res, 200, { ok: true, service: "Orla's Kitchen API", status: "running" });
    }

    if (req.method === "GET" && path === "/api/status") {
      return send(res, 200, {
        name: "Orla's Kitchen",
        api: "available",
        integrations: { supabaseConfigured: true }
      });
    }

    if (req.method === "GET" && path === "/api/products") {
      const { data, error } = await publicSupabase
        .from("products")
        .select("*, categories(name)")
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      if (error) return handleDbError(res, error);
      return send(res, 200, { products: data || [] });
    }

    if (req.method === "GET" && path === "/api/categories") {
      const { data, error } = await publicSupabase
        .from("categories")
        .select("*")
        .order("sort_order");
      if (error) return handleDbError(res, error);
      return send(res, 200, { categories: data || [] });
    }

    if (req.method === "GET" && path === "/api/me") {
      const auth = await userClient(req);
      if (auth.error) return send(res, auth.status, { error: auth.error });
      const { data, error } = await auth.client
        .from("profiles").select("id, full_name, phone, role, created_at").eq("id", auth.user.id).maybeSingle();
      if (error) return handleDbError(res, error);
      return send(res, 200, { user: { id: auth.user.id, email: auth.user.email }, profile: data });
    }

    if (req.method === "POST" && path === "/api/inquiries") {
      const auth = await userClient(req);
      if (auth.error) return send(res, auth.status, { error: auth.error });
      const body = await readBody(req);
      const quantity = Number(body.quantity);
      const country = String(body.destination_country || "").trim().toUpperCase();
      if (!body.product_id || !Number.isFinite(quantity) || quantity <= 0 || country.length < 2 || country.length > 80) {
        return send(res, 400, { error: "Provide a product, a quantity greater than zero, and a valid destination country." });
      }
      const { data, error } = await auth.client.from("product_inquiries").insert({
        customer_id: auth.user.id,
        product_id: body.product_id,
        quantity,
        destination_country: country,
        message: String(body.message || "").trim().slice(0, 5000)
      }).select().single();
      if (error) return handleDbError(res, error);
      return send(res, 201, { inquiry: data });
    }

    if (req.method === "GET" && path === "/api/inquiries") {
      const auth = await userClient(req);
      if (auth.error) return send(res, auth.status, { error: auth.error });
      const { data, error } = await auth.client
        .from("product_inquiries")
        .select("*, products(name)")
        .order("created_at", { ascending: false });
      if (error) return handleDbError(res, error);
      return send(res, 200, { inquiries: data || [] });
    }

    if (req.method === "POST" && path === "/api/conversations") {
      const auth = await userClient(req);
      if (auth.error) return send(res, auth.status, { error: auth.error });
      const body = await readBody(req);
      const subject = String(body.subject || "General enquiry").trim().slice(0, 120) || "General enquiry";
      const { data, error } = await auth.client.from("conversations")
        .insert({ customer_id: auth.user.id, subject }).select().single();
      if (error) return handleDbError(res, error);
      return send(res, 201, { conversation: data });
    }

    if (req.method === "GET" && path === "/api/conversations") {
      const auth = await userClient(req);
      if (auth.error) return send(res, auth.status, { error: auth.error });
      const { data, error } = await auth.client.from("conversations")
        .select("*").order("created_at", { ascending: false });
      if (error) return handleDbError(res, error);
      return send(res, 200, { conversations: data || [] });
    }

    if (req.method === "POST" && path === "/api/messages") {
      const auth = await userClient(req);
      if (auth.error) return send(res, auth.status, { error: auth.error });
      const body = await readBody(req);
      const message = String(body.body || "").trim();
      if (!body.conversation_id || !message || message.length > 10000) {
        return send(res, 400, { error: "A conversation and a message (up to 10,000 characters) are required." });
      }
      const { data, error } = await auth.client.from("messages").insert({
        conversation_id: body.conversation_id,
        sender_id: auth.user.id,
        body: message,
        original_language: String(body.original_language || "en").slice(0, 12)
      }).select().single();
      if (error) return handleDbError(res, error);
      return send(res, 201, { message: data });
    }

    return send(res, 404, { error: "Route not found." });
  } catch (error) {
    console.error("Request failed:", error.message);
    return send(res, 400, { error: error.message || "Invalid request." });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Orla's Kitchen API listening on port ${PORT}`);
});

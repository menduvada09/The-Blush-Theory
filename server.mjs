import { receiptHtml, receiptPdf } from "./receipt.mjs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomInt,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const env = process.env;
const demo = env.DEMO === "1";
const storage = resolve(env.DATA_DIR || root + "/data");
mkdirSync(storage + "/uploads", { recursive: true });
const db = new DatabaseSync(storage + "/store.sqlite");
db.exec(`
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS records (kind TEXT, id TEXT, body TEXT, PRIMARY KEY(kind,id));
`);
const read = (kind, id) =>
  JSON.parse(
    db.prepare("SELECT body FROM records WHERE kind=? AND id=?").get(kind, id)
      ?.body || "null"
  );
const list = (kind) =>
  db
    .prepare("SELECT body FROM records WHERE kind=? ORDER BY rowid DESC")
    .all(kind)
    .map((row) => JSON.parse(row.body));
function save(kind, id, body) {
  db.prepare(
    "INSERT INTO records VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body"
  ).run(kind, id, JSON.stringify(body));
  return body;
}
const token = () => randomBytes(24).toString("hex");
const secret = env.APP_SECRET || token();
const sign = (value) =>
  createHmac("sha256", secret).update(value).digest("hex");
function equal(a, b) {
  const left = Buffer.from(String(a)),
    right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}
function requireCondition(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
const categories = [
  "Earrings",
  "Necklaces",
  "Rings",
  "Bracelets",
  "Hand Chains",
  "Anklets",
];
const clientPreview = env.CLIENT_PREVIEW === "1";
const presentationCheckout = demo && env.PRESENTATION_CHECKOUT === "1";
const demoDeliveryLive =
  presentationCheckout && env.PRESENTATION_SEND_RECEIPTS === "1";
const deliveryLive = !demo || demoDeliveryLive;
const collection = [
  [
    "Solstice Hoops",
    149900,
    "A pair of polished gold-tone hoops with a slender profile for everyday styling.",
  ],
  [
    "Luna Pearl Necklace",
    219900,
    "A delicate gold-tone chain with a single ivory pearl pendant.",
  ],
  [
    "Garnet Muse Ring",
    179900,
    "A slim gold-tone band with a deep wine-red oval centre stone.",
  ],
  [
    "Serein Bracelet",
    159900,
    "A slim gold-tone bracelet with a trio of ivory pearl accents.",
  ],
  [
    "Aura Hand Chain",
    189900,
    "A fine gold-tone chain linking a bracelet and finger ring.",
  ],
  [
    "Noor Anklet",
    129900,
    "A fine gold-tone anklet with three small drop charms.",
  ],
];
if (!read("settings", "seed")) {
  categories.forEach((name, i) =>
    save("category", String(i + 1), { id: String(i + 1), name })
  );
  if (demo || clientPreview || env.CATALOG_STARTER === "1")
    collection.forEach(([name, price, description], i) => {
      const id = String(i + 1);
      save("product", id, {
        id,
        name,
        category: id,
        price,
        stock: 12,
        active: true,
        description,
        images: [`/catalog/piece-${id}.jpg`],
        model: `/catalog/piece-${id}.glb`,
      });
    });
  save("settings", "seed", true);
}
for (const [i, [name, , description]] of collection.entries()) {
  const id = String(i + 1),
    p = read("product", id);
  if (
    p?.name === name &&
    p.description?.startsWith("Sample piece from the first ")
  ) {
    save("product", id, {
      ...p,
      description,
      images: p.images?.length ? p.images : [`/catalog/piece-${id}.jpg`],
      model:
        p.model && p.model !== "/sample-hoops.glb"
          ? p.model
          : `/catalog/piece-${id}.glb`,
    });
  }
}
const merchant = !demo && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET;
const cod = demo || env.ENABLE_COD === "1";
const meta =
  deliveryLive && env.WA_TOKEN && env.WA_PHONE_ID && env.WA_GRAPH_VERSION;
const smsMode = env.OTP_CHANNEL === "sms";
const demoOtp =
  demo && !(presentationCheckout && smsMode && env.PRESENTATION_SMS === "1");
const twilioAccount = env.TWILIO_ACCOUNT_SID;
const twilioKey = env.TWILIO_API_KEY_SID;
const twilioSecret = env.TWILIO_API_KEY_SECRET;
const twilioConfigured =
  (!demo || !demoOtp) && twilioAccount && twilioKey && twilioSecret;
const smsVerify = twilioConfigured && env.TWILIO_VERIFY_SERVICE_SID;
const smsOrders = !demo && twilioConfigured && env.TWILIO_MESSAGING_SERVICE_SID;
function twilioForm(url, params) {
  const auth =
    "Basic " + Buffer.from(twilioKey + ":" + twilioSecret).toString("base64");
  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: auth,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(10000),
  });
}
function twilioVerify(action, params) {
  return twilioForm(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(
      smsVerify
    )}/${action}`,
    params
  );
}
async function sendOrderSms(order) {
  const body =
    "The Blush Theory: " +
    order.id +
    " - " +
    order.status +
    ". Total " +
    rupees(order.total) +
    ". Track: " +
    publicOrigin +
    trackPath(order.id);
  const response = await twilioForm(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      twilioAccount
    )}/Messages.json`,
    { To: "+" + order.phone, MessagingServiceSid: smsOrders, Body: body }
  );
  if (!response.ok)
    throw Object.assign(new Error("SMS provider rejected the request."), {
      providerStatus: response.status,
    });
}
async function provider(url, auth, body, headers = {}) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: auth,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw Object.assign(
      new Error(
        "The payment or messaging provider could not complete the request."
      ),
      { status: 502, providerStatus: response.status }
    );
  return response.json();
}
const razor = (path, body) =>
  provider(
    "https://api.razorpay.com/v1/" + path,
    "Basic " +
      Buffer.from(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET).toString(
        "base64"
      ),
    body
  );
function whatsapp(phone, name, components) {
  return provider(
    `https://graph.facebook.com/${env.WA_GRAPH_VERSION}/${env.WA_PHONE_ID}/messages`,
    "Bearer " + env.WA_TOKEN,
    {
      messaging_product: "whatsapp",
      to: phone,
      type: "template",
      template: {
        name,
        language: { code: env.WA_LANGUAGE || "en_US" },
        components,
      },
    }
  );
}
const param = (text) => ({ type: "text", text: String(text) });
const emailReady = deliveryLive && env.RESEND_API_KEY && env.EMAIL_FROM;
const documentTemplate = env.WA_ORDER_DOCUMENT_TEMPLATE;
const whatsappOrders = meta && (documentTemplate || env.WA_ORDER_LINK_TEMPLATE);
async function uploadReceipt(order) {
  const markup = receiptHtml(
    order,
    orderDetails(order),
    localReceiptImage,
    publicOrigin + trackPath(order.id)
  );
  const pdf = await receiptPdf(markup, env.CHROMIUM_BIN || "chromium");
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set(
    "file",
    new Blob([pdf], { type: "application/pdf" }),
    order.id + ".pdf"
  );
  const result = await fetch(
    `https://graph.facebook.com/${env.WA_GRAPH_VERSION}/${env.WA_PHONE_ID}/media`,
    {
      method: "POST",
      headers: { Authorization: "Bearer " + env.WA_TOKEN },
      body: form,
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!result.ok)
    throw Object.assign(new Error("WhatsApp rejected the receipt upload."), {
      providerStatus: result.status,
    });
  const { id } = await result.json();
  if (!id) throw new Error("WhatsApp did not return a receipt media ID.");
  return {
    type: "header",
    parameters: [
      { type: "document", document: { id, filename: order.id + ".pdf" } },
    ],
  };
}
const publicOrigin = env.PUBLIC_ORIGIN || "";
const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const rupees = (paise) => "INR " + (paise / 100).toFixed(2);
const trackPath = (id) => "/track?order=" + encodeURIComponent(id);
function orderDetails(order) {
  const tracking = order.tracking;
  return [
    ...(order.status === "Order received"
      ? [
          "Your order has been booked.",
          "We’ll review it and contact you for confirmation.",
          "",
        ]
      : []),
    "Order: " + order.id,
    "Status: " + order.status,
    "Placed: " + order.created.slice(0, 10),
    "",
    ...order.lines.map(
      (line) =>
        line.name +
        " × " +
        line.qty +
        " — " +
        rupees(line.price * line.qty) +
        (line.description ? " · " + line.description : "")
    ),
    "Payment: " + (order.paymentStatus || order.method),
    "Shipping: " + rupees(order.shipping),
    "Total: " + rupees(order.total),
    "",
    "Ship from: " + (order.shipFrom || "Contact The Blush Theory"),
    "Ship to: " +
      order.name +
      ", " +
      order.address +
      (order.city ? ", " + order.city : "") +
      " · " +
      order.pin,
    ...(tracking?.number
      ? [
          "Courier: " + tracking.carrier,
          "Tracking number: " + tracking.number,
          ...(tracking.url ? ["Courier tracking: " + tracking.url] : []),
        ]
      : []),
    "",
    "Track your order or print your receipt: " +
      publicOrigin +
      trackPath(order.id),
    "Verify your checkout mobile number to open the order.",
  ].join("\n");
}
function queueNotifications(order) {
  const channels = [];
  if (order.email) channels.push("email");
  if (order.optIn) channels.push(order.notificationChannel || "whatsapp");
  if (!demo && order.status === "Order received" && env.OWNER_ORDER_EMAIL)
    channels.push("owner-email");
  for (const channel of channels) {
    const id = [order.id, order.status, channel].join("/");
    const kind = deliveryLive ? "notification" : "demo-message";
    if (!read(kind, id))
      save(kind, id, {
        id,
        channel,
        order,
        state: deliveryLive ? "pending" : "simulated",
        attempts: 0,
        nextAt: 0,
      });
  }
}
let sendingNotifications = false;
let notificationsRequested = false;
export async function deliverNotifications() {
  if (!deliveryLive || !publicOrigin) return;
  if (sendingNotifications) {
    notificationsRequested = true;
    return;
  }
  sendingNotifications = true;
  try {
    for (const job of list("notification")
      .filter(
        (job) =>
          job.state === "pending" &&
          job.nextAt <= Date.now() &&
          (job.channel === "whatsapp"
            ? whatsappOrders
            : job.channel === "sms"
            ? smsOrders
            : emailReady)
      )
      .slice(0, 20)) {
      const { order, channel, id } = job;
      const attempted = { ...job, attempts: job.attempts + 1 };
      // Meta does not provide an idempotency key for this send; a process interruption can leave an ambiguous result.
      let submitted = false;
      try {
        if (channel === "sms") {
          save("notification", id, { ...attempted, state: "check provider" });
          submitted = true;
          await sendOrderSms(order);
        } else if (channel !== "whatsapp") {
          await provider(
            "https://api.resend.com/emails",
            "Bearer " + env.RESEND_API_KEY,
            {
              from: env.EMAIL_FROM,
              to: [
                channel === "owner-email" ? env.OWNER_ORDER_EMAIL : order.email,
              ],
              subject:
                channel === "owner-email"
                  ? "New order received · " + order.id
                  : order.status === "Order received"
                  ? "Your order has been booked · " + order.id
                  : "The Blush Theory " + order.id + " · " + order.status,
              text:
                channel === "owner-email"
                  ? "New order received. Review it in Owner Studio: " +
                    publicOrigin +
                    "/admin"
                  : orderDetails(order),
              ...(channel === "email"
                ? {
                    html: receiptHtml(
                      order,
                      orderDetails(order),
                      publicReceiptImage,
                      publicOrigin + trackPath(order.id)
                    ),
                  }
                : {}),
            },
            { "Idempotency-Key": id }
          );
        } else {
          const receiptHeader = documentTemplate
            ? await uploadReceipt(order)
            : null;
          save("notification", id, { ...attempted, state: "check provider" });
          submitted = true;
          await whatsapp(
            order.phone,
            documentTemplate || env.WA_ORDER_LINK_TEMPLATE,
            [
              ...(receiptHeader ? [receiptHeader] : []),
              {
                type: "body",
                parameters: [
                  param(order.id),
                  param(order.status),
                  param(rupees(order.total)),
                ],
              },
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [param(encodeURIComponent(order.id))],
              },
            ]
          );
        }
        save("notification", id, { ...attempted, state: "accepted" });
      } catch (error) {
        const retry =
          attempted.attempts < 4 &&
          (error.providerStatus === 429 ||
            (!submitted &&
              (!error.providerStatus || error.providerStatus >= 500)));
        save("notification", id, {
          ...attempted,
          state: retry
            ? "pending"
            : submitted && !error.providerStatus
            ? "check provider"
            : "failed",
          nextAt: Date.now() + 30000 * attempted.attempts,
        });
      }
    }
  } finally {
    sendingNotifications = false;
    if (notificationsRequested) {
      notificationsRequested = false;
      kickNotifications();
    }
  }
}
function advanceOrder(order, status) {
  return {
    ...order,
    status,
    history: [
      ...(order.history || [
        { status: order.status || "Order placed", at: order.created },
      ]),
      { status, at: new Date().toISOString() },
    ],
  };
}
function persistOrder(order, status) {
  const updated = save("order", order.id, advanceOrder(order, status));
  queueNotifications(updated);
  return updated;
}
function salesSummary(orders, now = Date.now()) {
  const istOffset = 330 * 60000;
  const day = 86400000;
  const localNow = new Date(now + istOffset);
  const today =
    Date.UTC(
      localNow.getUTCFullYear(),
      localNow.getUTCMonth(),
      localNow.getUTCDate()
    ) - istOffset;
  const week = today - ((localNow.getUTCDay() + 6) % 7) * day;
  const month =
    Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), 1) - istOffset;
  const periods = { today, week, month, all: 0 };
  const result = Object.fromEntries(
    Object.keys(periods).map((key) => [
      key,
      { orders: 0, items: 0, total: 0, shipping: 0 },
    ])
  );
  for (const order of orders) {
    if (order.status === "Cancelled") continue;
    const paid =
      order.paymentStatus === "Paid" ||
      (order.method === "qr" &&
        ["Paid", "Shipped", "Out for delivery", "Delivered"].includes(
          order.status
        ));
    if (!paid && !(order.method === "cod" && order.status === "Delivered"))
      continue;
    const statuses = paid ? ["Paid", "Order received"] : ["Delivered"];
    const at = Date.parse(
      order.history?.find((step) => statuses.includes(step.status))?.at ||
        order.created
    );
    if (!Number.isFinite(at) || at > now) continue;
    for (const [key, start] of Object.entries(periods)) {
      if (at < start) continue;
      result[key].orders++;
      result[key].items += order.lines.reduce((sum, line) => sum + line.qty, 0);
      result[key].total += order.total;
      result[key].shipping += order.shipping || 0;
    }
  }
  return result;
}
function reserved(id) {
  return list("order")
    .filter((o) => o.status === "Awaiting payment")
    .reduce(
      (sum, o) => sum + (o.lines.find((line) => line.id === id)?.qty || 0),
      0
    );
}
function finalize(order, status) {
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const line of order.lines) {
      const p = read("product", line.id);
      save("product", p.id, { ...p, stock: p.stock - line.qty });
    }
    const updated = persistOrder(order, status);
    db.exec("COMMIT");
    return updated;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
async function reconcile(order) {
  if (order.status !== "Awaiting payment" || !order.qrId) return order;
  const qr = await razor("payments/qr_codes/" + encodeURIComponent(order.qrId));
  const current = read("order", order.id);
  if (current.status !== "Awaiting payment") return current;
  if (
    qr.payments_amount_received === current.total &&
    qr.payments_count_received === 1
  ) {
    const updated = finalize(
      { ...current, paymentStatus: "Paid" },
      "Order received"
    );
    kickNotifications();
    return updated;
  }
  if (qr.status === "closed")
    return save("order", order.id, { ...current, status: "Payment expired" });
  return current;
}
function kickNotifications() {
  void deliverNotifications().catch((error) =>
    console.error("Notification queue failed:", error.message)
  );
}
if (deliveryLive) setInterval(kickNotifications, 30000).unref();
if (merchant) {
  let sweeping = false;
  setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      for (const order of list("order").filter(
        (o) => o.status === "Awaiting payment"
      )) {
        try {
          if (order.qrId) await reconcile(order);
          else if (Date.now() - Date.parse(order.created) > 16 * 60000) {
            save("order", order.id, {
              ...order,
              status: "Payment setup failed",
            });
          }
        } catch (error) {
          console.error("Payment check failed for", order.id, error.message);
        }
      }
    } finally {
      sweeping = false;
    }
  }, 30000).unref();
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".glb": "model/gltf-binary",
  ".svg": "image/svg+xml",
};
const limits = new Map();
function throttle(key, limit, seconds) {
  const now = Date.now();
  if (limits.size > 10000)
    for (const [id, row] of limits) if (row.until < now) limits.delete(id);
  const row = limits.get(key);
  if (!row || row.until < now) {
    limits.set(key, { count: 1, until: now + 1000 * seconds });
    return;
  }
  requireCondition(
    row.count < limit,
    "Too many attempts. Try again later.",
    429
  );
  row.count++;
}
async function bytes(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    requireCondition(size <= limit, "File or request is too large.", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const clean = (value, max) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const phoneOf = (value) =>
  clean(value, 32)
    .replace(/[\s()-]/g, "")
    .replace(/^\+/, "")
    .replace(/^(\d{10})$/, "91$1");
const number = (value, max) =>
  typeof value === "number" &&
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value <= max;
function own(req, name) {
  const value = (req.headers.cookie || "")
    .split("; ")
    .find((part) => part.startsWith(name + "="))
    ?.slice(name.length + 1);
  if (!value) return "";
  const [key, expiry, sig] = value.split(".");
  return Number(expiry) > Date.now() && equal(sign(key + "." + expiry), sig)
    ? key
    : "";
}
function cookie(res, name, key, seconds) {
  const value = key + "." + (Date.now() + seconds * 1000);
  res.setHeader(
    "Set-Cookie",
    `${name}=${value}.${sign(
      value
    )}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Strict${
      env.SECURE_COOKIES === "1" ||
      (!demoDeliveryLive && publicOrigin.startsWith("https://"))
        ? "; Secure"
        : ""
    }`
  );
}
function fileType(b) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpg";
  if (b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return "png";
  if (
    b.toString("ascii", 0, 4) === "RIFF" &&
    b.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp";
  if (
    b.length >= 20 &&
    b.toString("ascii", 0, 4) === "glTF" &&
    b.readUInt32LE(4) === 2 &&
    b.readUInt32LE(8) === b.length
  )
    return "glb";
  return "";
}
const mediaPath =
  /^\/(?:uploads\/[a-f0-9]{48}\.(?:jpg|png|webp)|catalog\/piece-[1-6]\.jpg)$/;
const effectivePrice = (p) => p.salePrice ?? p.price;
function localReceiptImage(path) {
  if (path !== "/blush-theory.svg" && !mediaPath.test(path || "")) return "";
  const filename =
    (path.startsWith("/uploads/") ? storage : root + "/static") + path;
  try {
    return (
      "data:" +
      types[extname(path)] +
      ";base64," +
      readFileSync(filename).toString("base64")
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return "";
  }
}
function publicReceiptImage(path) {
  return path === "/blush-theory.svg" || mediaPath.test(path || "")
    ? publicOrigin + path
    : "";
}
function visibleProduct(p) {
  return {
    ...p,
    effectivePrice: effectivePrice(p),
    images: p.images.filter((file) => mediaPath.test(file)),
  };
}
function storeContent() {
  const content = read("settings", "content") || {};
  return {
    ...content,
    hero: mediaPath.test(content.hero || "") ? content.hero : "",
  };
}
const modelPath =
  /^\/(?:uploads\/[a-f0-9]{48}|catalog\/piece-[1-6]|sample-hoops)\.glb$/;

export const server = createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  const path = new URL(req.url, "http://localhost").pathname;
  const method = req.method;
  const ip = req.socket.remoteAddress;
  const parts = path.split("/");
  const json = (data, status = 200) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  const body = async () => {
    requireCondition(
      req.headers["content-type"] === "application/json",
      "JSON required.",
      415
    );
    try {
      return JSON.parse(await bytes(req, 128000));
    } catch (e) {
      if (e.status) throw e;
      requireCondition(false, "Invalid JSON.");
    }
  };
  try {
    if (method === "POST") {
      const origin = req.headers.origin;
      requireCondition(
        !origin ||
          origin === env.PUBLIC_ORIGIN ||
          ((!env.PUBLIC_ORIGIN || demoDeliveryLive) &&
            origin === "http://127.0.0.1:" + (env.PORT || "3000")) ||
          (!env.PUBLIC_ORIGIN && origin === "http://" + req.headers.host),
        "Invalid request origin.",
        403
      );
    }
    if (method === "GET" && path === "/api/store") {
      const { shipFrom, ...content } = storeContent();
      return json({
        categories: list("category").reverse(),
        products: list("product")
          .reverse()
          .filter((p) => p.active)
          .map((p) => ({
            ...visibleProduct(p),
            stock: p.soldOut ? 0 : p.stock - reserved(p.id),
          })),
        demo: demo && (!clientPreview || presentationCheckout),
        clientPreview,
        presentationCheckout,
        demoOtp,
        cod: cod && !clientPreview && !presentationCheckout,
        shipping: Number(env.SHIPPING_PAISE || 0),
        qr: Boolean(merchant),
        content,
        support: env.WA_SUPPORT || "",
        whatsappOrders: Boolean(publicOrigin && whatsappOrders),
        emailOrders: Boolean(publicOrigin && emailReady),
        otpChannel: smsMode ? "sms" : "whatsapp",
        smsOrders: Boolean(publicOrigin && smsOrders),
      });
    }
    if (path === "/api/admin/login" && method === "POST") {
      throttle("admin:" + ip, 10, 900);
      const { password } = await body();
      requireCondition(
        (env.ADMIN_PASSWORD && equal(password, env.ADMIN_PASSWORD)) ||
          (demo && !env.ADMIN_PASSWORD && equal(password, "VelmiraDemo2026!")),
        "Invalid owner password.",
        401
      );
      cookie(res, "owner", "owner", 28800);
      return json({ ok: true });
    }
    if (path.startsWith("/api/admin/")) {
      requireCondition(
        own(req, "owner") === "owner",
        "Owner login required.",
        401
      );
      if (path === "/api/admin/inbox" && method === "GET")
        return json({
          received: list("order").filter((o) => o.status === "Order received")
            .length,
        });
      if (path === "/api/admin/sales" && method === "GET")
        return json(salesSummary(list("order")));
      if (path === "/api/admin/data" && method === "GET")
        return json({
          categories: list("category"),
          products: list("product").map(visibleProduct),
          orders: list("order"),
          sales: salesSummary(list("order")),
          content: storeContent(),
          delivery: list("notification").map(
            ({ id, state, order, channel }) => ({
              id,
              state,
              orderId: order.id,
              status: order.status,
              channel,
            })
          ),
          demoDelivery:
            demo && (!clientPreview || presentationCheckout)
              ? {
                  otpCount: read("settings", "demo-otp-count") || 0,
                  messages: list("demo-message")
                    .slice(0, 30)
                    .map(({ id, channel, order }) => ({
                      id,
                      channel,
                      orderId: order.id,
                      status: order.status,
                      preview: orderDetails(order),
                    })),
                }
              : null,
          deliveryReady: {
            sms: Boolean(publicOrigin && smsOrders),
            channel: smsMode ? "sms" : "whatsapp",
            email: Boolean(publicOrigin && emailReady),
            whatsapp: Boolean(publicOrigin && whatsappOrders),
            otp: Boolean(smsMode ? smsVerify : meta && env.WA_OTP_TEMPLATE),
          },
        });
      if (path === "/api/admin/logout" && method === "POST") {
        cookie(res, "owner", "", 0);
        return json({ ok: true });
      }
      if (path === "/api/admin/content" && method === "POST") {
        const {
          hero,
          story,
          shipping,
          returns,
          privacy,
          phone,
          email,
          shipFrom,
        } = await body();
        const old = read("settings", "content") || {};
        const contactPhone =
          phone === undefined ? old.phone || "" : clean(phone, 24);
        const contactEmail =
          email === undefined ? old.email || "" : clean(email, 120);
        requireCondition(
          !contactPhone ||
            (/^\+?[0-9][0-9 ()-]{7,22}$/.test(contactPhone) &&
              contactPhone.replace(/\D/g, "").length >= 10 &&
              contactPhone.replace(/\D/g, "").length <= 15),
          "Enter a valid phone number."
        );
        requireCondition(
          !contactEmail ||
            /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(
              contactEmail
            ),
          "Enter a valid email address."
        );
        requireCondition(
          !hero || mediaPath.test(hero),
          "Upload a JPG, PNG or WebP cover."
        );
        return json(
          save("settings", "content", {
            hero: hero || "",
            story: clean(story, 2000),
            shipping: clean(shipping, 3000),
            returns: clean(returns, 3000),
            privacy: clean(privacy, 3000),
            phone: contactPhone,
            email: contactEmail,
            shipFrom:
              shipFrom === undefined
                ? old.shipFrom || ""
                : clean(shipFrom, 400),
          })
        );
      }
      if (path === "/api/admin/upload" && method === "POST") {
        const b = await bytes(req, 15 * 1024 * 1024);
        const type = fileType(b);
        requireCondition(type, "Use JPG, PNG, WebP or GLB.");
        const file = token() + "." + type;
        writeFileSync(storage + "/uploads/" + file, b, { flag: "wx" });
        return json({ url: "/uploads/" + file });
      }
      if (path === "/api/admin/category" && method === "POST") {
        const input = await body();
        const name = clean(input.name, 60),
          id = input.id || token();
        requireCondition(
          name && (!input.id || read("category", id)),
          "Enter a valid category name."
        );
        requireCondition(
          !list("category").some(
            (c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase()
          ),
          "Category already exists."
        );
        return json(save("category", id, { id, name }));
      }
      if (path === "/api/admin/product" && method === "POST") {
        const p = await body();
        const id = p.id || token();
        requireCondition(!p.id || read("product", id), "Unknown product.");
        const name = clean(p.name, 100),
          description = clean(p.description, 2000);
        requireCondition(
          name && read("category", p.category),
          "Product name and category are required."
        );
        requireCondition(
          number(p.price, 100000000) &&
            p.price > 0 &&
            number(p.stock, 100000) &&
            p.stock >= reserved(id),
          "Check price and stock. Stock must cover existing reservations."
        );
        const salePrice = p.salePrice ?? null;
        requireCondition(
          salePrice === null ||
            (number(salePrice, 100000000) &&
              salePrice > 0 &&
              salePrice < p.price),
          "Sale price must be greater than zero and below the regular price."
        );
        requireCondition(
          Array.isArray(p.images) &&
            p.images.length <= 5 &&
            p.images.every((img) => mediaPath.test(img)),
          "Use up to five product photos."
        );
        requireCondition(
          !p.model || modelPath.test(p.model),
          "Upload a GLB model."
        );
        return json(
          save("product", id, {
            id,
            name,
            description,
            category: p.category,
            price: p.price,
            salePrice,
            stock: p.stock,
            soldOut:
              p.soldOut === undefined
                ? Boolean(read("product", id)?.soldOut)
                : p.soldOut === true,
            images: p.images,
            model: p.model || "",
            active: p.active === true,
          })
        );
      }
      if (path === "/api/admin/order" && method === "POST") {
        const { id, status, carrier, trackingNumber, trackingUrl } =
          await body();
        const order = read("order", id);
        const next = {
          "Order received":
            order?.method === "cod"
              ? ["Awaiting customer confirmation", "Cancelled"]
              : ["Awaiting customer confirmation"],
          "In process": ["Shipped"],
          Confirmed: ["Shipped", "Cancelled"],
          Paid: ["Shipped"],
          Shipped: ["Out for delivery", "Delivered"],
          "Out for delivery": ["Delivered"],
        };
        requireCondition(
          order && next[order.status]?.includes(status),
          "This status transition is unavailable."
        );
        const tracking =
          status === "Shipped"
            ? {
                carrier: clean(carrier, 80),
                number: clean(trackingNumber, 100),
                url: clean(trackingUrl, 500),
              }
            : order.tracking;
        if (status === "Shipped") {
          requireCondition(
            tracking.carrier && tracking.number,
            "Enter the courier and tracking number."
          );
          if (tracking.url) {
            let url;
            try {
              url = new URL(tracking.url);
            } catch {}
            requireCondition(
              url?.protocol === "https:" && !url.username && !url.password,
              "Use an HTTPS courier tracking URL."
            );
          }
        }
        db.exec("BEGIN IMMEDIATE");
        let updated;
        try {
          if (status === "Cancelled")
            for (const line of order.lines) {
              const p = read("product", line.id);
              save("product", p.id, { ...p, stock: p.stock + line.qty });
            }
          updated = persistOrder({ ...order, tracking }, status);
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        kickNotifications();
        return json(updated);
      }
    }
    if (path === "/api/otp/send" && method === "POST") {
      requireCondition(
        !clientPreview || presentationCheckout,
        "Ordering opens when the store launches.",
        403
      );
      const phone = phoneOf((await body()).phone);
      requireCondition(
        /^91[6-9]\d{9}$/.test(phone),
        "Enter a valid Indian mobile number."
      );
      if (!demoOtp) {
        throttle("sendip:" + ip, 15, 3600);
        throttle("sendphone:" + phone, 3, 600);
      }
      requireCondition(
        demoOtp || (smsMode ? smsVerify : meta && env.WA_OTP_TEMPLATE),
        "Phone verification is awaiting setup.",
        503
      );
      const id = token();
      const code =
        demoOtp || !smsMode ? String(randomInt(100000, 1000000)) : "";
      let row = { phone, attempts: 0, expires: Date.now() + 300000 };
      if (!demoOtp && smsMode) {
        const response = await twilioVerify("Verifications", {
          To: "+" + phone,
          Channel: "sms",
        });
        requireCondition(
          response.ok,
          "SMS could not send a code. Check the number or contact The Blush Theory.",
          502
        );
        const { sid } = await response.json();
        requireCondition(
          /^VE[a-f0-9]{32}$/i.test(sid),
          "SMS provider did not return a verification reference.",
          502
        );
        row = { ...row, verificationSid: sid };
      } else {
        row = { ...row, digest: sign(id + code) };
        if (!demoOtp) {
          try {
            await whatsapp(phone, env.WA_OTP_TEMPLATE, [
              { type: "body", parameters: [param(code)] },
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [param(code)],
              },
            ]);
          } catch (error) {
            console.error(
              "WhatsApp OTP provider rejected send:",
              error.providerStatus || error.name
            );
            requireCondition(
              false,
              "WhatsApp could not send a code. Check the number or contact The Blush Theory.",
              502
            );
          }
        }
      }
      save("otp", id, row);
      db.prepare(
        "DELETE FROM records WHERE kind='otp' AND json_extract(body,'$.expires') < ?"
      ).run(Date.now());
      if (demoOtp)
        save(
          "settings",
          "demo-otp-count",
          (read("settings", "demo-otp-count") || 0) + 1
        );
      return json({ id, ...(demoOtp ? { demoCode: code } : {}) });
    }
    if (path === "/api/otp/verify" && method === "POST") {
      const { id, code } = await body();
      if (!demoOtp) throttle("verify:" + ip, 30, 600);
      const row = read("otp", id);
      requireCondition(
        row && row.expires > Date.now() && (demoOtp || row.attempts < 5),
        "Request a new code."
      );
      save("otp", id, { ...row, attempts: row.attempts + 1 });
      const entered = String(code).trim();
      requireCondition(/^\d{6}$/.test(entered), "Enter the six-digit code.");
      if (row.verificationSid) {
        requireCondition(smsVerify, "SMS verification is awaiting setup.", 503);
        const response = await twilioVerify("VerificationCheck", {
          VerificationSid: row.verificationSid,
          Code: entered,
        });
        requireCondition(
          response.ok || response.status === 404,
          "SMS verification is temporarily unavailable.",
          502
        );
        requireCondition(
          response.ok && (await response.json()).status === "approved",
          "Incorrect or expired code."
        );
        requireCondition(
          read("otp", id)?.expires > Date.now(),
          "Request a new code."
        );
      } else
        requireCondition(
          equal(row.digest, sign(id + entered)),
          "Incorrect code."
        );
      db.prepare("DELETE FROM records WHERE kind='otp' AND id=?").run(id);
      cookie(res, "customer", row.phone, 86400);
      return json({ phone: row.phone });
    }
    if (path === "/api/orders" && method === "GET") {
      const phone = own(req, "customer");
      requireCondition(phone, "Verify your mobile number to view orders.", 401);
      return json(list("order").filter((o) => o.phone === phone));
    }
    if (method === "GET" && /^\/api\/orders\/VLM-[A-F0-9]{14}$/.test(path)) {
      const phone = own(req, "customer");
      requireCondition(
        phone,
        "Verify your mobile number to view this order.",
        401
      );
      const order = read("order", parts[3]);
      requireCondition(
        order && order.phone === phone,
        "Order unavailable for this mobile number.",
        404
      );
      return json(order);
    }
    if (path === "/api/orders" && method === "POST") {
      requireCondition(
        !clientPreview || presentationCheckout,
        "Ordering opens when the store launches.",
        403
      );
      const phone = own(req, "customer");
      requireCondition(
        phone,
        "Verify your mobile number before ordering.",
        401
      );
      const input = await body();
      const requestId = clean(input.requestId, 64);
      requireCondition(
        /^[a-f0-9-]{36}$/.test(requestId),
        "Invalid checkout request."
      );
      const previous = list("order").find(
        (o) => o.phone === phone && o.requestId === requestId
      );
      if (previous && previous.status !== "Payment setup failed")
        return json(previous);
      const method = input.method;
      requireCondition(
        presentationCheckout
          ? method === "demo-qr"
          : (method === "cod" && cod) || (method === "qr" && merchant),
        "Payment option is unavailable."
      );
      throttle("checkout:" + phone, 8, 600);
      const name = clean(input.name, 100),
        address = clean(input.address, 400),
        city = clean(input.city, 100),
        pin = clean(input.pin, 6);
      const email = clean(input.email, 254),
        shipFrom =
          storeContent().shipFrom ||
          (demo ? "The Blush Theory demo dispatch" : env.SHIP_FROM || "");
      requireCondition(
        emailPattern.test(email),
        "Enter your email for the order receipt."
      );
      requireCondition(
        shipFrom,
        "Shipping origin is awaiting store setup.",
        503
      );
      requireCondition(
        name &&
          address.length >= 8 &&
          (!presentationCheckout || city) &&
          /^[1-9]\d{5}$/.test(pin),
        "Check shipping name, address and PIN code."
      );
      requireCondition(
        Array.isArray(input.items) &&
          input.items.length > 0 &&
          input.items.length <= 30,
        "Your bag is empty or too large."
      );
      requireCondition(
        new Set(input.items.map((i) => i.id)).size === input.items.length,
        "Duplicate item."
      );
      const lines = input.items.map(({ id, qty }) => {
        const p = read("product", id);
        requireCondition(
          p?.active &&
            !p.soldOut &&
            Number.isInteger(qty) &&
            qty >= 1 &&
            qty <= 10 &&
            p.stock - reserved(id) >= qty,
          "An item exceeds available stock."
        );
        return {
          id,
          name: p.name,
          price: effectivePrice(p),
          qty,
          description: p.description || "",
          image: p.images?.find((image) => mediaPath.test(image)) || "",
        };
      });
      const subtotal = lines.reduce(
        (total, line) => total + line.price * line.qty,
        0
      );
      const shipping = Number(env.SHIPPING_PAISE || 0);
      const order = {
        id: "VLM-" + randomBytes(7).toString("hex").toUpperCase(),
        requestId,
        phone,
        name,
        email,
        address,
        city,
        pin,
        shipFrom,
        lines,
        subtotal,
        shipping,
        total: subtotal + shipping,
        method,
        optIn: input.optIn === true,
        notificationChannel:
          presentationCheckout || (publicOrigin && whatsappOrders)
            ? "whatsapp"
            : smsMode
            ? "sms"
            : "whatsapp",
        created: new Date().toISOString(),
        history: [],
      };
      if (method === "demo-qr") {
        const updated = finalize(
          { ...order, paymentStatus: "Demo payment · No money charged" },
          "Order received"
        );
        if (demoDeliveryLive) kickNotifications();
        return json(updated, 201);
      }
      if (method === "cod") {
        const updated = finalize(
          { ...order, paymentStatus: "Cash on delivery" },
          "Order received"
        );
        kickNotifications();
        return json(updated, 201);
      }
      save("order", order.id, { ...order, status: "Awaiting payment" });
      try {
        const qr = await razor("payments/qr_codes", {
          type: "upi_qr",
          name: order.id,
          usage: "single_use",
          fixed_amount: true,
          payment_amount: order.total,
          close_by: Math.floor(Date.now() / 1000) + 900,
        });
        return json(
          save("order", order.id, {
            ...order,
            status: "Awaiting payment",
            qrId: qr.id,
            qrImage: qr.image_url,
            qrExpiry: qr.close_by,
          }),
          201
        );
      } catch (error) {
        save("order", order.id, { ...order, status: "Payment setup failed" });
        throw error;
      }
    }
    if (
      method === "POST" &&
      /^\/api\/orders\/VLM-[A-F0-9]{14}\/confirm$/.test(path)
    ) {
      const phone = own(req, "customer");
      requireCondition(phone, "Verify your mobile number to confirm.", 401);
      const order = read("order", parts[3]);
      requireCondition(
        order && order.phone === phone,
        "Order unavailable.",
        404
      );
      if (order.status === "In process") return json(order);
      requireCondition(
        order.status === "Awaiting customer confirmation",
        "This order is not awaiting your confirmation.",
        409
      );
      db.exec("BEGIN IMMEDIATE");
      let updated;
      try {
        updated = persistOrder(order, "In process");
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      kickNotifications();
      return json(updated);
    }
    if (
      parts[1] === "api" &&
      parts[2] === "orders" &&
      parts[4] === "payment" &&
      method === "POST"
    ) {
      const order = read("order", parts[3]);
      requireCondition(
        order && order.phone === own(req, "customer"),
        "Order unavailable.",
        404
      );
      requireCondition(order.qrId, "Payment QR is unavailable.");
      throttle("qr:" + order.id, 45, 60);
      return json(await reconcile(order));
    }
    if (
      method === "GET" &&
      /^\/(?:|admin|app\.js|style\.css|wishlist|track|blush-theory\.svg|presentation-qr\.svg|runway-rose\.png|catalog\/(?:piece-[1-6]\.(?:jpg|glb)|footer-charm\.png)|sample-hoops\.glb|uploads\/[a-f0-9]{48}\.(?:jpg|png|webp|glb))$/.test(
        path
      )
    ) {
      const panel =
        path === "/" ||
        path === "/admin" ||
        path === "/wishlist" ||
        path === "/track";
      const filename = panel
        ? root + "/static/index.html"
        : path.startsWith("/uploads/")
        ? storage + path
        : root + "/static" + path;
      try {
        const contents = readFileSync(filename);
        res.writeHead(200, {
          "Content-Type": types[extname(filename)],
          "Cache-Control": panel ? "no-store" : "public, max-age=3600",
        });
        return res.end(contents);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    json({ error: "Page not found." }, 404);
  } catch (error) {
    if (!error.status) console.error(error.message);
    if (!res.headersSent)
      json(
        {
          error: error.status
            ? error.message
            : "Something went wrong. Please try again.",
        },
        error.status || 500
      );
    else res.end();
  }
});
if (publicOrigin && !/^https:\/\/[^/?#]+$/.test(publicOrigin)) {
  throw new Error(
    "PUBLIC_ORIGIN must be an HTTPS origin without a trailing slash."
  );
}
if (
  demoDeliveryLive &&
  (!publicOrigin ||
    !emailReady ||
    !smsMode ||
    !smsVerify ||
    demoOtp ||
    (env.HOST && env.HOST !== "127.0.0.1"))
) {
  throw new Error(
    "Email receipts require a public HTTPS URL, Resend sender, and Twilio SMS verification."
  );
}
if (!demo && (!env.APP_SECRET || !env.ADMIN_PASSWORD)) {
  throw new Error(
    "Set APP_SECRET and ADMIN_PASSWORD, or use DEMO=1 for a local preview."
  );
}
if (!number(Number(env.SHIPPING_PAISE || 0), 10000000))
  throw new Error("SHIPPING_PAISE must be an integer amount in paise.");
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  server.listen(Number(env.PORT || 3000), env.HOST || "127.0.0.1", () =>
    console.log("The Blush Theory is ready.")
  );
}

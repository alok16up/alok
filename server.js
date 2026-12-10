const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { createHmac, randomUUID, timingSafeEqual } = require("node:crypto");

const rootDirectory = __dirname;
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const productPricePaise = 28400;
const productSku = "vitamin-c-10-face-serum";
const currency = "INR";
const maxRequestBodyBytes = 8192;
const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
]);

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new ApiError(
      503,
      "Razorpay is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the server environment."
    );
  }
  return { keyId, keySecret };
}

function readJsonBody(request) {
  const contentType = request.headers["content-type"]
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return Promise.reject(
      new ApiError(415, "Checkout requests must use JSON.")
    );
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    request.on("data", (chunk) => {
      if (tooLarge) {
        return;
      }
      size += chunk.length;
      if (size > maxRequestBodyBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(new ApiError(413, "Checkout request is too large."));
        return;
      }
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          throw new ApiError(400, "Checkout request must be a JSON object.");
        }
        resolve(body);
      } catch (error) {
        reject(
          error instanceof ApiError
            ? error
            : new ApiError(400, "Checkout request contains invalid JSON.")
        );
      }
    });
    request.on("error", reject);
  });
}

async function callRazorpay(credentials, method, endpoint, payload) {
  const authorization = Buffer.from(
    `${credentials.keyId}:${credentials.keySecret}`
  ).toString("base64");
  const headers = {
    Accept: "application/json",
    Authorization: `Basic ${authorization}`,
  };
  const options = {
    method,
    headers,
    signal: AbortSignal.timeout(10000),
  };
  if (payload !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(payload);
  }

  const response = await fetch(`https://api.razorpay.com/v1${endpoint}`, options);
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`Razorpay returned invalid JSON (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    const description = result?.error?.description;
    throw new Error(
      description
        ? `Razorpay rejected the request: ${description}`
        : `Razorpay returned HTTP ${response.status}.`
    );
  }
  return result;
}

function validateCustomerDetails(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "Delivery details are required.");
  }

  const customer = {
    name: typeof value.name === "string" ? value.name.trim() : "",
    phone: typeof value.phone === "string" ? value.phone.trim() : "",
    email: typeof value.email === "string" ? value.email.trim() : "",
    alternatePhone:
      typeof value.alternatePhone === "string"
        ? value.alternatePhone.trim()
        : "",
    pincode: typeof value.pincode === "string" ? value.pincode.trim() : "",
    address: typeof value.address === "string" ? value.address.trim() : "",
  };
  const mobilePattern = /^[6-9][0-9]{9}$/;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (
    !customer.name ||
    customer.name.length > 100 ||
    !mobilePattern.test(customer.phone) ||
    !emailPattern.test(customer.email) ||
    customer.email.length > 254 ||
    (customer.alternatePhone &&
      !mobilePattern.test(customer.alternatePhone)) ||
    !/^[0-9]{6}$/.test(customer.pincode) ||
    !customer.address ||
    customer.address.length > 256
  ) {
    throw new ApiError(400, "Please provide valid delivery details.");
  }
  return customer;
}

async function createCheckoutOrder(request, response) {
  const credentials = getRazorpayCredentials();
  const body = await readJsonBody(request);
  const quantity = body.quantity;
  if (
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    !Number.isSafeInteger(quantity * productPricePaise)
  ) {
    throw new ApiError(400, "Cart quantity is invalid.");
  }
  const customer = validateCustomerDetails(body.customer);

  const amount = quantity * productPricePaise;
  const order = await callRazorpay(credentials, "POST", "/orders", {
    amount,
    currency,
    receipt: `serum-${randomUUID().replace(/-/g, "")}`,
    notes: {
      product: productSku,
      quantity: String(quantity),
      customer_name: customer.name,
      customer_phone: customer.phone,
      ...(customer.alternatePhone
        ? { customer_alternate_phone: customer.alternatePhone }
        : {}),
      customer_email: customer.email,
      delivery_pincode: customer.pincode,
      delivery_address: customer.address,
    },
  });

  if (
    typeof order.id !== "string" ||
    order.amount !== amount ||
    order.currency !== currency
  ) {
    throw new Error("Razorpay returned order details that did not match.");
  }

  sendJson(response, 201, {
    keyId: credentials.keyId,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
  });
}

async function verifyCheckoutPayment(request, response) {
  const credentials = getRazorpayCredentials();
  const body = await readJsonBody(request);
  const { orderId, paymentId, signature } = body;
  if (
    typeof orderId !== "string" ||
    !/^order_[A-Za-z0-9]+$/.test(orderId) ||
    typeof paymentId !== "string" ||
    !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
    typeof signature !== "string" ||
    !/^[a-fA-F0-9]{64}$/.test(signature)
  ) {
    throw new ApiError(400, "Payment verification details are invalid.");
  }

  const expectedSignature = createHmac("sha256", credentials.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest();
  const suppliedSignature = Buffer.from(signature, "hex");
  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    throw new ApiError(400, "Razorpay payment signature is invalid.");
  }

  const [order, initialPayment] = await Promise.all([
    callRazorpay(
      credentials,
      "GET",
      `/orders/${encodeURIComponent(orderId)}`
    ),
    callRazorpay(
      credentials,
      "GET",
      `/payments/${encodeURIComponent(paymentId)}`
    ),
  ]);
  const quantity = Number(order.notes?.quantity);
  if (
    order.id !== orderId ||
    order.currency !== currency ||
    order.notes?.product !== productSku ||
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    order.amount !== quantity * productPricePaise ||
    initialPayment.id !== paymentId ||
    initialPayment.order_id !== orderId ||
    initialPayment.amount !== order.amount ||
    initialPayment.currency !== currency
  ) {
    throw new ApiError(400, "Payment details do not match this order.");
  }

  let payment = initialPayment;
  if (payment.status === "authorized") {
    payment = await callRazorpay(
      credentials,
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/capture`,
      { amount: order.amount, currency }
    );
  }
  if (payment.status !== "captured") {
    throw new ApiError(
      409,
      "Payment has not been captured. If funds were deducted, do not retry; contact support."
    );
  }

  sendJson(response, 200, {
    status: "captured",
    orderId,
    paymentId,
    amount: order.amount,
    currency,
  });
}

async function handleApiRequest(request, response, pathname) {
  if (
    pathname !== "/api/checkout/orders" &&
    pathname !== "/api/checkout/verify"
  ) {
    sendJson(response, 404, { error: "API route not found." });
    return;
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  try {
    if (pathname === "/api/checkout/orders") {
      await createCheckoutOrder(request, response);
    } else {
      await verifyCheckoutPayment(request, response);
    }
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Razorpay checkout request failed:", error.message);
    sendJson(response, 502, {
      error: "Razorpay checkout could not be completed. Please try again.",
    });
  }
}

async function serveStaticFile(request, response, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(response, 400, { error: "Invalid URL path." });
    return;
  }

  const relativePath = decodedPath.replace(/^\/+/, "") || "index.html";
  const filePath = path.resolve(rootDirectory, relativePath);
  const pathFromRoot = path.relative(rootDirectory, filePath);
  if (
    pathFromRoot === ".." ||
    pathFromRoot.startsWith(`..${path.sep}`) ||
    path.isAbsolute(pathFromRoot)
  ) {
    sendJson(response, 403, { error: "Forbidden." });
    return;
  }

  if (pathFromRoot.split(path.sep).some((segment) => segment.startsWith("."))) {
    sendJson(response, 404, { error: "File not found." });
    return;
  }

  let fileInfo;
  try {
    fileInfo = await fs.promises.stat(filePath);
  } catch {
    sendJson(response, 404, { error: "File not found." });
    return;
  }

  if (!fileInfo.isFile()) {
    sendJson(response, 404, { error: "File not found." });
    return;
  }

  response.writeHead(200, {
    "Cache-Control": "no-cache",
    "Content-Length": fileInfo.size,
    "Content-Type":
      contentTypes.get(path.extname(filePath).toLowerCase()) ||
      "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
  });

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  const fileStream = fs.createReadStream(filePath);
  fileStream.on("error", (error) => {
    console.error("Static file read failed:", error.message);
    if (!response.headersSent) {
      sendJson(response, 500, { error: "Could not read the requested file." });
    } else {
      response.destroy(error);
    }
  });
  fileStream.pipe(response);
}

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = new URL(request.url, "http://localhost").pathname;
  } catch {
    sendJson(response, 400, { error: "Invalid request URL." });
    return;
  }

  if (pathname.startsWith("/api/")) {
    void handleApiRequest(request, response, pathname);
    return;
  }

  void serveStaticFile(request, response, pathname);
});

server.listen(port, host, () => {
  console.log(`Website server listening at http://${host}:${port}`);
});

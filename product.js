const quantityOutput = document.querySelector(".quantity-value");
const cartCount = document.querySelector(".cart-count");
const cartDialog = document.querySelector(".cart-dialog");
const cartLine = document.querySelector(".cart-line");
const cartEmpty = document.querySelector(".cart-empty");
const cartCustomerForm = document.querySelector(".cart-customer-form");
const cartLineCount = document.querySelector(".cart-line-count");
const cartLineTotal = document.querySelector(".cart-line-total");
const cartSubtotal = document.querySelector(".cart-subtotal strong");
const checkoutButton = document.querySelector(".checkout-button");
const checkoutFeedback = document.querySelector(".checkout-feedback");
const cartFeedback = document.querySelector(".cart-feedback");
const cartToggle = document.querySelector(".cart-toggle");
const addToCartButton = document.querySelector(".add-to-cart");
const deliveryForm = document.querySelector(".delivery-check");
const deliveryInput = document.querySelector("#delivery-pin");
const deliveryFeedback = document.querySelector(".delivery-feedback");
const deliveryButton = deliveryForm.querySelector('button[type="submit"]');
const mainProductImage = document.querySelector(".product-main-image");
const bottleCutoutImage = new Image();
bottleCutoutImage.src = new URL("./product-bottle-cutout.png", document.baseURI).href;
const productPhoto = document.querySelector(".product-photo");
const magnifierLens = document.querySelector(".magnifier-lens");
const productThumbnails = Array.from(document.querySelectorAll(".product-thumbnail"));
let selectedImageIndex = 0;
let selectedQuantity = 1;
let cartQuantity = 0;
let checkoutInProgress = false;
let checkoutNeedsAttention = false;
let razorpayScriptPromise;
const magnification = 1.7;

function formatPrice(amount) {
  return `₹${amount}`;
}

function setSelectedQuantity(quantity) {
  selectedQuantity = Math.max(1, quantity);
  quantityOutput.value = String(selectedQuantity);
  quantityOutput.textContent = String(selectedQuantity);
}

function renderCart() {
  const subtotal = cartQuantity * 284;
  cartCount.textContent = String(cartQuantity);
  cartLineCount.textContent = String(cartQuantity);
  cartLineTotal.textContent = formatPrice(subtotal);
  cartSubtotal.textContent = formatPrice(subtotal);
  cartLine.hidden = cartQuantity === 0;
  cartEmpty.hidden = cartQuantity !== 0;
  cartCustomerForm.hidden = cartQuantity === 0;
  checkoutButton.disabled =
    cartQuantity === 0 || checkoutInProgress || checkoutNeedsAttention;
}

async function checkoutApiRequest(endpoint, payload) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The checkout service returned an invalid response.");
  }
  if (!result || typeof result !== "object") {
    throw new Error("The checkout service returned an invalid response.");
  }
  if (!response.ok) {
    throw new Error(
      typeof result.error === "string"
        ? result.error
        : "Checkout could not be completed. Please try again."
    );
  }
  return result;
}

function loadRazorpayCheckout() {
  if (typeof window.Razorpay === "function") {
    return Promise.resolve();
  }
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => {
        if (typeof window.Razorpay === "function") {
          resolve();
        } else {
          reject(new Error("Razorpay Checkout could not be initialized."));
        }
      };
      script.onerror = () => {
        reject(
          new Error("Could not load Razorpay Checkout. Check your connection.")
        );
      };
      document.head.append(script);
    }).catch((error) => {
      razorpayScriptPromise = undefined;
      throw error;
    });
  }
  return razorpayScriptPromise;
}

async function navigateToLocalServer(resumeCart) {
  await fetch("http://127.0.0.1:3000/", {
    mode: "no-cors",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  const serverUrl = new URL("http://127.0.0.1:3000/");
  if (resumeCart) {
    serverUrl.searchParams.set("resume-checkout", String(cartQuantity));
  }
  serverUrl.hash = window.location.hash;
  window.location.replace(serverUrl.href);
}

async function openCheckoutThroughLocalServer() {
  checkoutInProgress = true;
  renderCart();
  checkoutFeedback.textContent = "Opening secure checkout through the Node server…";

  try {
    await navigateToLocalServer(true);
  } catch (error) {
    console.error("Could not reach the local checkout server:", error);
    checkoutInProgress = false;
    renderCart();
    checkoutFeedback.textContent =
      "Could not reach the Node server at http://127.0.0.1:3000. Start it with npm start and retry.";
  }
}

async function startCheckout() {
  if (checkoutInProgress || checkoutNeedsAttention || cartQuantity === 0) {
    return;
  }
  if (window.location.protocol === "file:") {
    await openCheckoutThroughLocalServer();
    return;
  }
  if (!cartCustomerForm.reportValidity()) {
    return;
  }

  checkoutInProgress = true;
  const quantity = cartQuantity;
  const formData = new FormData(cartCustomerForm);
  const customer = {
    name: String(formData.get("name") || "").trim(),
    phone: String(formData.get("phone") || "").trim(),
    email: String(formData.get("email") || "").trim(),
    alternatePhone: String(formData.get("alternatePhone") || "").trim(),
    pincode: String(formData.get("pincode") || "").trim(),
    address: String(formData.get("address") || "").trim(),
  };
  renderCart();
  checkoutFeedback.textContent = "Preparing secure checkout…";

  try {
    const order = await checkoutApiRequest("/api/checkout/orders", {
      quantity,
      customer,
    });
    await loadRazorpayCheckout();

    let paymentVerificationStarted = false;
    const checkout = new window.Razorpay({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      name: "Minimalist",
      description: `${quantity} x Vitamin C 10% Face Serum`,
      image: new URL("./Logo.png?v=refined", document.baseURI).href,
      order_id: order.orderId,
      prefill: {
        name: customer.name,
        email: customer.email,
        contact: `+91${customer.phone}`,
      },
      theme: { color: "#f26522" },
      modal: {
        ondismiss: () => {
          if (!checkoutInProgress || paymentVerificationStarted) {
            return;
          }
          checkoutInProgress = false;
          checkoutNeedsAttention = false;
          renderCart();
          checkoutFeedback.textContent =
            "Checkout closed. Your cart is unchanged.";
        },
      },
      handler: async (paymentResponse) => {
        paymentVerificationStarted = true;
        checkoutFeedback.textContent = "Verifying your payment…";
        try {
          const verification = await checkoutApiRequest(
            "/api/checkout/verify",
            {
              orderId: paymentResponse.razorpay_order_id,
              paymentId: paymentResponse.razorpay_payment_id,
              signature: paymentResponse.razorpay_signature,
            }
          );
          if (
            verification.status !== "captured" ||
            verification.orderId !== paymentResponse.razorpay_order_id ||
            verification.paymentId !== paymentResponse.razorpay_payment_id
          ) {
            throw new Error("The payment could not be confirmed.");
          }

          cartQuantity = Math.max(0, cartQuantity - quantity);
          checkoutNeedsAttention = false;
          checkoutFeedback.textContent =
            `Payment verified. Payment ID: ${verification.paymentId}`;
        } catch (error) {
          console.error("Razorpay payment verification failed:", error);
          checkoutNeedsAttention = true;
          checkoutFeedback.textContent =
            `We couldn't confirm the payment. Don't retry yet. Save payment ID ${paymentResponse.razorpay_payment_id} and contact support.`;
        } finally {
          checkoutInProgress = false;
          renderCart();
        }
      },
    });

    checkout.on("payment.failed", (paymentEvent) => {
      if (!checkoutInProgress) {
        return;
      }
      checkoutInProgress = false;
      checkoutNeedsAttention = false;
      renderCart();
      const description = paymentEvent?.error?.description;
      checkoutFeedback.textContent = description
        ? `Payment failed: ${description}. Your cart is unchanged.`
        : "Payment failed. Your cart is unchanged.";
    });
    checkout.open();
  } catch (error) {
    console.error("Razorpay checkout could not be started:", error);
    checkoutInProgress = false;
    checkoutNeedsAttention = false;
    renderCart();
    checkoutFeedback.textContent =
      error instanceof Error
        ? error.message
        : "Razorpay checkout could not be started. Please try again.";
  }
}

async function animateProductToCart(onArrival) {
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const usesBottleCutout = selectedImageIndex === 0;
  const flightImageSource = usesBottleCutout
    ? bottleCutoutImage.src
    : mainProductImage.currentSrc || mainProductImage.src;

  if (
    reducedMotion ||
    typeof mainProductImage.animate !== "function" ||
    !mainProductImage.complete ||
    !mainProductImage.naturalWidth
  ) {
    onArrival();
    return;
  }

  if (usesBottleCutout) {
    try {
      await bottleCutoutImage.decode();
    } catch (error) {
      console.error(
        "Could not load the bottle cutout for the cart animation:",
        error
      );
      onArrival();
      return;
    }
  }

  const source = mainProductImage.getBoundingClientRect();
  const target = cartToggle.getBoundingClientRect();
  if (!source.width || !source.height || !target.width || !target.height) {
    onArrival();
    return;
  }

  const flightImage = document.createElement("img");
  flightImage.className = "cart-flight-image";
  flightImage.src = flightImageSource;
  flightImage.alt = "";
  flightImage.setAttribute("aria-hidden", "true");
  flightImage.draggable = false;
  Object.assign(flightImage.style, {
    top: `${source.top}px`,
    left: `${source.left}px`,
    width: `${source.width}px`,
    height: `${source.height}px`,
  });
  document.body.append(flightImage);

  const deltaX = target.left + target.width / 2 - (source.left + source.width / 2);
  const deltaY = target.top + target.height / 2 - (source.top + source.height / 2);
  const targetScale = Math.max(
    0.1,
    Math.min(
      0.23,
      (target.width * 0.48) / source.width,
      (target.height * 0.65) / source.height
    )
  );
  const animation = flightImage.animate(
    [
      { transform: "translate3d(0, 0, 0) scale(0.5)", opacity: 0, offset: 0 },
      { transform: "translate3d(0, 0, 0) scale(1.04)", opacity: 1, offset: 0.14 },
      {
        transform: `translate3d(${deltaX}px, ${deltaY}px, 0) scale(${targetScale})`,
        opacity: 1,
        offset: 0.86,
      },
      {
        transform: `translate3d(${deltaX}px, ${deltaY}px, 0) scale(${targetScale * 0.82})`,
        opacity: 0,
        offset: 1,
      },
    ],
    {
      duration: 1450,
      easing: "cubic-bezier(0.45, 0, 0.55, 1)",
      fill: "forwards",
    }
  );

  let completed = false;
  const finish = () => {
    if (completed) {
      return;
    }
    completed = true;
    flightImage.remove();
    onArrival();
  };
  animation.addEventListener("finish", finish, { once: true });
  animation.addEventListener("cancel", finish, { once: true });
}

function initializeAccordion(details) {
  const summary = details.querySelector(":scope > summary");
  const content = document.createElement("div");
  content.className = "accordion-content";

  Array.from(details.children).forEach((child) => {
    if (child !== summary) {
      content.append(child);
    }
  });
  details.append(content);

  content.style.height = details.open ? "auto" : "0px";
  content.style.opacity = details.open ? "1" : "0";
  content.addEventListener("transitionend", (event) => {
    if (event.target !== content || event.propertyName !== "height") {
      return;
    }

    if (details.classList.contains("is-closing")) {
      details.open = false;
      details.classList.remove("is-closing");
      content.style.height = "0px";
    } else if (details.open) {
      content.style.height = "auto";
    }
  });

  summary.addEventListener("click", (event) => {
    event.preventDefault();

    if (details.classList.contains("is-closing")) {
      details.classList.remove("is-closing");
      content.style.height = `${content.scrollHeight}px`;
      content.style.opacity = "1";
      return;
    }

    if (details.open) {
      content.style.height = `${content.scrollHeight}px`;
      content.getBoundingClientRect();
      details.classList.add("is-closing");
      content.style.height = "0px";
      content.style.opacity = "0";
      return;
    }

    details.open = true;
    content.getBoundingClientRect();
    content.style.height = `${content.scrollHeight}px`;
    content.style.opacity = "1";
  });
}

function hideMagnifier() {
  magnifierLens.classList.remove("is-visible");
}

function updateMagnifier(event) {
  if (
    event.pointerType === "touch" ||
    (event.target instanceof Element && event.target.closest(".gallery-arrow"))
  ) {
    hideMagnifier();
    return;
  }

  const bounds = productPhoto.getBoundingClientRect();
  const naturalWidth = mainProductImage.naturalWidth;
  const naturalHeight = mainProductImage.naturalHeight;
  if (!naturalWidth || !naturalHeight) {
    hideMagnifier();
    return;
  }

  const fitScale = Math.min(
    bounds.width / naturalWidth,
    bounds.height / naturalHeight
  );
  const imageWidth = naturalWidth * fitScale;
  const imageHeight = naturalHeight * fitScale;
  const imageOffsetX = (bounds.width - imageWidth) / 2;
  const imageOffsetY = (bounds.height - imageHeight) / 2;
  const pointerX = event.clientX - bounds.left - imageOffsetX;
  const pointerY = event.clientY - bounds.top - imageOffsetY;

  if (
    pointerX < 0 ||
    pointerY < 0 ||
    pointerX > imageWidth ||
    pointerY > imageHeight
  ) {
    hideMagnifier();
    return;
  }

  const lensSize = magnifierLens.offsetWidth;
  const localX = event.clientX - bounds.left;
  const localY = event.clientY - bounds.top;
  const lensLeft = Math.min(
    Math.max(localX - lensSize / 2, 0),
    bounds.width - lensSize
  );
  const lensTop = Math.min(
    Math.max(localY - lensSize / 2, 0),
    bounds.height - lensSize
  );

  magnifierLens.style.left = `${lensLeft}px`;
  magnifierLens.style.top = `${lensTop}px`;
  magnifierLens.style.backgroundImage = `url("${mainProductImage.currentSrc || mainProductImage.src}")`;
  magnifierLens.style.backgroundSize = `${imageWidth * magnification}px ${imageHeight * magnification}px`;
  magnifierLens.style.backgroundPosition = `${lensSize / 2 - pointerX * magnification}px ${lensSize / 2 - pointerY * magnification}px`;
  magnifierLens.classList.add("is-visible");
}

function showProductImage(index) {
  selectedImageIndex = (index + productThumbnails.length) % productThumbnails.length;
  const selectedThumbnail = productThumbnails[selectedImageIndex];

  hideMagnifier();
  mainProductImage.src = selectedThumbnail.dataset.image;
  mainProductImage.alt = selectedThumbnail.dataset.alt;
  productThumbnails.forEach((thumbnail, thumbnailIndex) => {
    const isSelected = thumbnailIndex === selectedImageIndex;
    thumbnail.classList.toggle("is-selected", isSelected);
    thumbnail.setAttribute("aria-pressed", String(isSelected));
  });
}

document.querySelector(".quantity-decrease").addEventListener("click", () => {
  setSelectedQuantity(selectedQuantity - 1);
});

document.querySelector(".quantity-increase").addEventListener("click", () => {
  setSelectedQuantity(selectedQuantity + 1);
});

addToCartButton.addEventListener("click", () => {
  cartQuantity += selectedQuantity;
  renderCart();
  cartFeedback.textContent = `Added ${selectedQuantity} to your cart.`;
  addToCartButton.disabled = true;
  animateProductToCart(() => {
    addToCartButton.disabled = false;
    if (!cartDialog.open) {
      cartDialog.showModal();
    }
  });
});

cartToggle.addEventListener("click", () => {
  cartDialog.showModal();
});

document.querySelector(".cart-close").addEventListener("click", () => {
  cartDialog.close();
});

document.querySelector(".cart-decrease").addEventListener("click", () => {
  cartQuantity = Math.max(0, cartQuantity - 1);
  renderCart();
});

document.querySelector(".cart-increase").addEventListener("click", () => {
  cartQuantity += 1;
  renderCart();
});

document.querySelector(".cart-remove").addEventListener("click", () => {
  cartQuantity = 0;
  renderCart();
});

checkoutButton.addEventListener("click", startCheckout);

productThumbnails.forEach((thumbnail, index) => {
  thumbnail.addEventListener("click", () => showProductImage(index));
});

document.querySelector(".gallery-arrow--previous").addEventListener("click", () => {
  showProductImage(selectedImageIndex - 1);
});

document.querySelector(".gallery-arrow--next").addEventListener("click", () => {
  showProductImage(selectedImageIndex + 1);
});

productPhoto.addEventListener("pointermove", updateMagnifier);
productPhoto.addEventListener("pointerleave", hideMagnifier);
mainProductImage.addEventListener("load", hideMagnifier);

let deliveryCheckInProgress = false;
deliveryForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (deliveryCheckInProgress) {
    return;
  }

  deliveryCheckInProgress = true;
  deliveryButton.disabled = true;
  deliveryFeedback.textContent = "Checking PIN code…";

  try {
    const response = await fetch(
      `https://api.postalpincode.in/pincode/${encodeURIComponent(
        deliveryInput.value.trim()
      )}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!response.ok) {
      throw new Error("The PIN lookup service is temporarily unavailable.");
    }

    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("The PIN lookup returned an invalid response.");
    }

    const lookup = Array.isArray(result) ? result[0] : null;
    if (
      !lookup ||
      typeof lookup !== "object" ||
      (lookup.Status !== "Success" && lookup.Status !== "Error") ||
      (lookup.Status === "Success" && !Array.isArray(lookup.PostOffice)) ||
      (lookup.Status === "Error" &&
        lookup.PostOffice !== null &&
        !Array.isArray(lookup.PostOffice))
    ) {
      throw new Error("The PIN lookup returned an unexpected response.");
    }

    const valid =
      lookup.Status === "Success" && lookup.PostOffice.length > 0;
    deliveryFeedback.textContent = valid
      ? "PIN code is valid. Courier delivery availability is not checked."
      : "PIN code was not found.";
  } catch (error) {
    console.error("PIN validation failed:", error);
    deliveryFeedback.textContent =
      error instanceof TypeError
        ? "Could not reach the PIN lookup service. Check your internet connection and try again."
        : error instanceof Error
          ? error.message
          : "Could not validate the PIN code. Please try again.";
  } finally {
    deliveryCheckInProgress = false;
    deliveryButton.disabled = false;
  }
});

document
  .querySelectorAll(".product-accordions details, .faq-section details")
  .forEach(initializeAccordion);

function restoreCheckoutCart() {
  const pageUrl = new URL(window.location.href);
  const requestedQuantity = pageUrl.searchParams.get("resume-checkout");
  if (requestedQuantity === null) {
    return;
  }

  pageUrl.searchParams.delete("resume-checkout");
  window.history.replaceState(null, "", pageUrl);

  const quantity = Number(requestedQuantity);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    return;
  }
  cartQuantity = quantity;
  renderCart();
  cartDialog.showModal();
}

function redirectFilePageToServer() {
  if (window.location.protocol !== "file:") {
    return;
  }
  navigateToLocalServer(false).catch((error) => {
    console.error("Could not reach the local checkout server:", error);
    checkoutFeedback.textContent =
      "Razorpay checkout requires the Node server. Start it with npm start to continue.";
  });
}

renderCart();
restoreCheckoutCart();
redirectFilePageToServer();

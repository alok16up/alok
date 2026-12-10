const frameCount = 300;
const canvas = document.getElementById("frameCanvas");
const context = canvas.getContext("2d", { alpha: false });
const section = document.querySelector(".frame-section");
const ingredientsSection = document.querySelector(".ingredients-section");
const shopSection = document.querySelector(".shop-section");
const reviewsSection = document.querySelector(".customer-reviews-section");
const nav = document.querySelector(".nav");
const introTitle = document.querySelector(".intro-title");
const introFadeInFrame = 10;
const introFadeOutFrame = 72;
const images = new Array(frameCount);
let targetFrame = 0;
let currentFrame = 0;
let lastDrawnFrame = -1;
let ticking = false;

function padFrame(number) {
  return String(number).padStart(3, "0");
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  lastDrawnFrame = -1;
  drawFrame(currentFrame);
}

function drawFrame(index) {
  const image = images[index];
  if (!image || !image.complete) return;

  const displayWidth = canvas.clientWidth;
  const displayHeight = canvas.clientHeight;
  const imageRatio = image.naturalWidth / image.naturalHeight;
  const canvasRatio = displayWidth / displayHeight;

  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  let sourceX = 0;
  let sourceY = 0;

  if (canvasRatio > imageRatio) {
    sourceHeight = image.naturalWidth / canvasRatio;
    sourceY = (image.naturalHeight - sourceHeight) / 2;
  } else {
    sourceWidth = image.naturalHeight * canvasRatio;
    sourceX = (image.naturalWidth - sourceWidth) / 2;
  }

  context.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    displayWidth,
    displayHeight
  );
  lastDrawnFrame = index;
}

function updateScroll() {
  const rect = section.getBoundingClientRect();
  const scrollableDistance = section.offsetHeight - window.innerHeight;
  const progress = Math.min(1, Math.max(0, -rect.top / scrollableDistance));

  targetFrame = Math.min(frameCount - 1, Math.round(progress * (frameCount - 1)));

  ticking = false;
}

function render() {
  const difference = targetFrame - currentFrame;

  if (Math.abs(difference) > 0.08) {
    currentFrame += difference * 0.18;
  } else {
    currentFrame = targetFrame;
  }

  const frameIndex = Math.max(0, Math.min(frameCount - 1, Math.round(currentFrame)));
  if (frameIndex !== lastDrawnFrame) {
    drawFrame(frameIndex);
  }

  const displayedFrame = lastDrawnFrame + 1;
  const introIsVisible =
    displayedFrame >= introFadeInFrame && displayedFrame <= introFadeOutFrame;
  introTitle.classList.toggle("is-visible", introIsVisible);

  requestAnimationFrame(render);
}

function requestScrollUpdate() {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(updateScroll);
  }
}

function handleResize() {
  resizeCanvas();
  requestScrollUpdate();
}

function preloadFrames() {
  let loaded = 0;

  function markLoaded() {
    loaded += 1;
    if (loaded === frameCount) {
      updateScroll();
      drawFrame(0);
    }
  }

  for (let batch = 0; batch < frameCount; batch += 12) {
    for (let offset = 0; offset < 12; offset += 1) {
      const frameNumber = batch + offset + 1;
      if (frameNumber > frameCount) break;

      const image = new Image();
      image.onload = markLoaded;
      image.onerror = markLoaded;
      image.decoding = "async";
      image.src = `./Animated frames/ezgif-frame-${padFrame(frameNumber)}.jpg`;
      images[frameNumber - 1] = image;
    }
  }
}

window.addEventListener("resize", handleResize);
window.addEventListener("scroll", requestScrollUpdate, { passive: true });

resizeCanvas();
preloadFrames();
requestAnimationFrame(render);

let ingredientsInView = false;
let shopInView = false;
let reviewsInView = false;
const pageSectionObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.target === ingredientsSection) {
        ingredientsSection.classList.toggle("is-visible", entry.isIntersecting);
        ingredientsInView = entry.isIntersecting;
      }
      if (entry.target === shopSection) {
        shopInView = entry.isIntersecting;
      }
      if (entry.target === reviewsSection) {
        reviewsInView = entry.isIntersecting;
      }
    });
    nav.classList.toggle(
      "nav--on-ingredients",
      ingredientsInView || shopInView || reviewsInView
    );
  },
  { threshold: 0.12 }
);
ingredientsSection.classList.add("is-observed");
pageSectionObserver.observe(ingredientsSection);
pageSectionObserver.observe(shopSection);
pageSectionObserver.observe(reviewsSection);

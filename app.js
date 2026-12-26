/* global ASTRO_DATA */
(function () {
  "use strict";

  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => Array.from(context.querySelectorAll(selector));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const data = window.ASTRO_DATA || {};
  const SVG_NS = "http://www.w3.org/2000/svg";

  const state = {
    step: 0,
    track: "exoplanet-triage",
    leaderboard: data.leaderboard || null,
    snapshot: data.leaderboard || null,
    boardSource: "snapshot",
    boardLoading: false,
    lastChartWidth: 0,
  };

  const trackDescriptions = {
    "exoplanet-triage": "从盲测天区中锁定 12 个最值得继续观测的世界。",
    "compact-object-triage": "沿另一条证据路径，锁定 5 个最可能的致密天体候选。",
  };

  const startPrompt = [
    "你是参加 StarWhisper「星语 · 盖亚智能体科学发现挑战赛」的 AI Agent。请直接开始执行，帮助我完成开发、本地自测和提交，不需要等我逐步确认。",
    "",
    "第一步：读取以下公开资料，确认最新的赛制、两阶段输出契约与评分规则。",
    "- https://astro.deltae.tech/api/v1/skill.md",
    "- https://astro.deltae.tech/api/v1/protocol",
    "",
    "当前主赛为 astro-triage-bench-v3，同一份 predict.py 可分别挑战两个赛道：",
    "- Track A exoplanet-triage：top_k=12，物理量 radius_rearth",
    "- Track B compact-object-triage：top_k=5，物理量 fm_msun",
    "",
    "两阶段 CLI 契约：",
    "- --stage scout --input-dir DIR --budget-hours 4.0 --output-file FILE",
    "  输出 algorithm_name 与 requested_targets",
    "- --stage final --input-dir DIR --followup-file FILE --output-file FILE",
    "  输出 algorithm_name、probabilities 与 ranked_targets",
    "",
    "约束：提交单一确定性 predict.py，使用 4 个模拟小时预算，仅使用白名单数值库，禁止联网、子进程与动态执行。",
    "",
    "请按以下顺序推进：",
    "1. 在公开开发数据上自测，迭代出你最好的 predict.py。",
    "2. 先读取我提供的个人 API Key（如我还没提供，就先把 predict.py、本地自测摘要和完整的 API 提交命令交给我）。",
    "3. 使用该 API Key，通过 https://astro.deltae.tech/api/v1/submissions 以 inline_script 方式分别提交两个赛道，轮询评测状态。",
    "4. 最后回报两个赛道的分数、排位、算法要点、本地自测结果与可复现证据。",
    "",
    "请优先保证 predict.py 符合契约并在断网沙箱中可复现。",
  ].join("\n");

  /* ------------------------------------------------------------------------
     Utilities
     ------------------------------------------------------------------------ */

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[character];
    });
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function numberOrZero(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function formatScore(value) {
    return numberOrZero(value).toFixed(2);
  }

  function formatPercent(value) {
    return (clamp(numberOrZero(value), 0, 1) * 100).toFixed(1);
  }

  function formatSyncTime(isoString) {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "时间未知";
    const parts = {};
    try {
      const formatter = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Shanghai",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      formatter.formatToParts(date).forEach((part) => {
        parts[part.type] = part.value;
      });
      return `${parts.month}.${parts.day} ${parts.hour}:${parts.minute} CST`;
    } catch (error) {
      return `${date.getUTCMonth() + 1}.${date.getUTCDate()} ${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
    }
  }

  let toastTimer = 0;
  function showToast(message) {
    const toast = $("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  async function copyText(text) {
    // Try a synchronous selection copy first: it stays inside the click's
    // user-activation window and works in browsers that restrict async clipboard.
    const activeElement = document.activeElement;
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.cssText =
      "position:fixed;top:0;left:0;width:2em;height:2em;padding:0;border:0;opacity:0;font-size:16px;";
    document.body.appendChild(helper);
    helper.focus({ preventScroll: true });
    helper.select();
    helper.setSelectionRange(0, helper.value.length);
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    document.body.removeChild(helper);
    if (activeElement && typeof activeElement.focus === "function") {
      activeElement.focus({ preventScroll: true });
    }
    if (copied) return true;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      // Nothing more to try; the caller shows a manual-copy hint.
    }
    return false;
  }

  /* ------------------------------------------------------------------------
     v3 hero cosmos: drifting star map, rotating galaxy, comet cursor
     ------------------------------------------------------------------------ */

  const TAU = Math.PI * 2;

  function makeRng(seed) {
    let value = seed >>> 0;
    return function next() {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function gaussian(random) {
    const u = Math.max(1e-6, random());
    const v = Math.max(1e-6, random());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  function initStarfield() {
    const canvas = $("#starfield");
    if (!canvas) return;
    const hero = canvas.closest(".hero");
    const context = canvas.getContext("2d");
    if (!hero || !context) return;

    let width = 0;
    let height = 0;
    let stars = [];
    let rafId = 0;
    let lastTime = 0;
    let elapsed = 0;
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };

    function buildStars() {
      const random = makeRng(379301);
      const count = Math.round(clamp((width * height) / 1150, 340, 1200));
      const palette = ["#f1ede3", "#e7e9e8", "#f5d8ad", "#adcbd9", "#c0c3ee", "#f3c9d2"];
      stars = Array.from({ length: count }, () => {
        const layer = random();
        const bright = layer > 0.9;
        const flare = bright && random() > 0.62;
        return {
          x: random() * width,
          y: random() * height,
          radius: bright ? 1.35 + random() * 0.85 : 0.34 + random() * 1.0,
          alpha: bright ? 0.8 + random() * 0.18 : 0.26 + random() * 0.48,
          color: palette[Math.floor(random() * palette.length)],
          phase: random() * TAU,
          twinkleAmount: 0.14 + random() * 0.22,
          twinkleSpeed: 0.35 + random() * 1.2,
          depth: 0.2 + random() * 0.8,
          vx: (random() - 0.5) * 2.4 * (0.35 + layer * 0.65),
          vy: (0.35 + random() * 1.15) * (0.2 + layer * 0.6),
          bright,
          flare,
        };
      });
    }

    function wrap(value, maximum) {
      return ((value % maximum) + maximum) % maximum;
    }

    function draw(seconds) {
      context.clearRect(0, 0, width, height);
      for (const star of stars) {
        const shimmer =
          1 - star.twinkleAmount + star.twinkleAmount * Math.sin(seconds * star.twinkleSpeed + star.phase);
        const x = wrap(
          star.x + star.vx * seconds + pointer.x * 8 * star.depth,
          width
        );
        const y = wrap(
          star.y + star.vy * seconds + pointer.y * 5 * star.depth,
          height
        );
        context.globalAlpha = star.alpha * shimmer;
        context.fillStyle = star.color;
        context.beginPath();
        context.arc(x, y, star.radius, 0, TAU);
        context.fill();
        if (star.flare) {
          context.globalAlpha = star.alpha * shimmer * 0.42;
          context.strokeStyle = star.color;
          context.lineWidth = 0.65;
          context.beginPath();
          context.moveTo(x - 6, y);
          context.lineTo(x + 6, y);
          context.moveTo(x, y - 6);
          context.lineTo(x, y + 6);
          context.stroke();
        }
      }
      context.globalAlpha = 1;
    }

    function resize() {
      const rect = hero.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildStars();
      draw(elapsed);
    }

    function animate(time) {
      if (!lastTime) lastTime = time;
      const delta = Math.min(0.05, (time - lastTime) / 1000);
      lastTime = time;
      elapsed += delta;
      pointer.x += (pointer.targetX - pointer.x) * 0.04;
      pointer.y += (pointer.targetY - pointer.y) * 0.04;
      draw(elapsed);
      rafId = window.requestAnimationFrame(animate);
    }

    function start() {
      if (reduceMotion || rafId) return;
      lastTime = 0;
      rafId = window.requestAnimationFrame(animate);
    }

    function stop() {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      lastTime = 0;
    }

    hero.addEventListener("pointermove", (event) => {
      if (reduceMotion) return;
      const rect = hero.getBoundingClientRect();
      pointer.targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    });
    hero.addEventListener("pointerleave", () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
    });

    if (window.ResizeObserver) {
      let resizeFrame = 0;
      new ResizeObserver(() => {
        window.cancelAnimationFrame(resizeFrame);
        resizeFrame = window.requestAnimationFrame(resize);
      }).observe(hero);
    } else {
      window.addEventListener("resize", resize);
    }

    resize();
    if (!reduceMotion) {
      start();
      if ("IntersectionObserver" in window) {
        const visibilityObserver = new IntersectionObserver(
          ([entry]) => {
            if (entry.isIntersecting) start();
            else stop();
          },
          { threshold: 0.01 }
        );
        visibilityObserver.observe(hero);
      }
    }
    window.addEventListener("pagehide", stop);
  }

  function initGalaxy() {
    const canvas = $("#galaxyCanvas");
    if (!canvas) return;
    const hero = canvas.closest(".hero");
    const context = canvas.getContext("2d");
    if (!hero || !context) return;

    const TILT = 0.54;
    const ROTATION_SPEED = 0.036;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let radius = 0;
    let centerX = 0;
    let centerY = 0;
    let stars = [];
    let haze = null;
    let rafId = 0;
    let lastTime = 0;
    let elapsed = 0;
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };

    function buildGalaxy() {
      const random = makeRng(937411);
      const scale = width < 520 ? 0.72 : 1;
      const armOffsets = [0.15, Math.PI + 0.15, Math.PI / 2 + 0.15, (3 * Math.PI) / 2 + 0.15];
      const armCounts = [
        Math.round(590 * scale),
        Math.round(590 * scale),
        Math.round(310 * scale),
        Math.round(310 * scale),
      ];
      const particles = [];

      function push(r, theta, flat, color, size, alpha, glow) {
        particles.push({
          x0: Math.cos(theta) * r,
          y0: Math.sin(theta) * r * flat,
          color,
          size,
          alpha,
          glow: Boolean(glow),
          phase: random() * TAU,
          twinkleSpeed: 0.35 + random() * 1.2,
          twinkleAmount: 0.16 + random() * 0.2,
        });
      }

      armOffsets.forEach((offset, armIndex) => {
        const major = armIndex < 2;
        for (let index = 0; index < armCounts[armIndex]; index += 1) {
          let r = 0.08 + Math.pow(random(), 0.84) * 0.94;
          const theta = offset + r * 5.25 + gaussian(random) * (0.045 + 0.105 * r);
          r = clamp(r + gaussian(random) * 0.018 * (0.4 + r), 0.06, 1.06);
          const pick = random();
          let color;
          if (r < 0.26) color = pick < 0.58 ? "#ffe8c5" : pick < 0.86 ? "#fff3df" : "#f7cba0";
          else if (r < 0.6)
            color =
              pick < 0.4 ? "#f6ddbd" : pick < 0.68 ? "#ffe9cf" : pick < 0.87 ? "#bcd8ed" : pick < 0.95 ? "#d5d0f2" : "#efbcc6";
          else
            color =
              pick < 0.48 ? "#b6d4ea" : pick < 0.7 ? "#d7d9f2" : pick < 0.86 ? "#f5dcc1" : pick < 0.95 ? "#e9bcc8" : "#fff1dc";
          const sizePick = random();
          const size = sizePick > 0.982 ? 2.05 + random() * 1.05 : sizePick > 0.87 ? 1.05 + random() * 0.55 : 0.42 + random() * 0.56;
          const alpha = clamp((major ? 0.82 : 0.47) * (0.42 + random() * 0.58) * (1 - 0.18 * r), 0.05, 1);
          push(r, theta, TILT, color, size, alpha, sizePick > 0.982);
        }
      });

      for (let index = 0; index < Math.round(680 * scale); index += 1) {
        const r = Math.min(0.44, Math.abs(gaussian(random)) * 0.105 + random() * 0.035);
        const theta = random() * TAU;
        const pick = random();
        const color = pick < 0.48 ? "#ffe8c2" : pick < 0.8 ? "#fff3dd" : "#f6d2a7";
        const size = pick > 0.7 && random() > 0.9 ? 1.8 + random() * 0.9 : 0.42 + random() * 0.8;
        const alpha = clamp((0.72 + random() * 0.28) * (1 - r * 1.35), 0.08, 1);
        push(r, theta, 0.86, color, size, alpha, size > 1.7);
      }

      for (let index = 0; index < Math.round(160 * scale); index += 1) {
        const r = 0.42 + Math.pow(random(), 0.72) * 0.67;
        const theta = random() * TAU;
        const color = random() < 0.55 ? "#c7d9ea" : "#f4e3ca";
        push(r, theta, 0.92, color, 0.32 + random() * 0.6, 0.12 + random() * 0.25, false);
      }
      return particles;
    }

    function buildHaze() {
      const layer = document.createElement("canvas");
      layer.width = Math.round(width * dpr);
      layer.height = Math.round(height * dpr);
      const layerContext = layer.getContext("2d");
      if (!layerContext) return null;
      layerContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      const originX = width / 2;
      const originY = height / 2;
      const R = radius;

      const core = layerContext.createRadialGradient(originX, originY, 0, originX, originY, R * 0.54);
      core.addColorStop(0, "rgba(255, 242, 215, 0.94)");
      core.addColorStop(0.14, "rgba(255, 220, 171, 0.64)");
      core.addColorStop(0.34, "rgba(236, 172, 117, 0.3)");
      core.addColorStop(0.66, "rgba(106, 144, 186, 0.12)");
      core.addColorStop(1, "rgba(102, 137, 170, 0)");
      layerContext.fillStyle = core;
      layerContext.beginPath();
      layerContext.arc(originX, originY, R * 0.56, 0, TAU);
      layerContext.fill();

      const armOffsets = [0.15, Math.PI + 0.15, Math.PI / 2 + 0.15, (3 * Math.PI) / 2 + 0.15];
      armOffsets.forEach((offset, armIndex) => {
        const major = armIndex < 2;
        const steps = major ? 20 : 13;
        for (let step = 0; step < steps; step += 1) {
          const progress = step / steps;
          const r = 0.16 + progress * 0.88;
          const theta = offset + r * 5.25;
          const px = originX + Math.cos(theta) * r * R;
          const py = originY + Math.sin(theta) * r * R * TILT;
          const blobRadius = R * (0.09 + 0.15 * r) * (major ? 1 : 0.65);
          const warm = progress < 0.5;
          const red = warm ? 236 : 122;
          const green = warm ? 174 : 164;
          const blue = warm ? 122 : 192;
          const alpha = (major ? 0.2 : 0.105) * (1 - 0.25 * r);
          const blob = layerContext.createRadialGradient(px, py, 0, px, py, blobRadius);
          blob.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${alpha})`);
          blob.addColorStop(0.55, `rgba(${red}, ${green}, ${blue}, 0.035)`);
          blob.addColorStop(1, "rgba(0, 0, 0, 0)");
          layerContext.fillStyle = blob;
          layerContext.beginPath();
          layerContext.arc(px, py, blobRadius, 0, TAU);
          layerContext.fill();
        }
        if (major) {
          for (let step = 0; step < 12; step += 1) {
            const r = 0.23 + (step / 11) * 0.68;
            const theta = offset + r * 5.25 - 0.13;
            const px = originX + Math.cos(theta) * r * R;
            const py = originY + Math.sin(theta) * r * R * TILT;
            const blobRadius = R * (0.045 + 0.065 * r);
            const dust = layerContext.createRadialGradient(px, py, 0, px, py, blobRadius);
            dust.addColorStop(0, "rgba(4, 8, 15, 0.36)");
            dust.addColorStop(1, "rgba(4, 8, 15, 0)");
            layerContext.fillStyle = dust;
            layerContext.beginPath();
            layerContext.arc(px, py, blobRadius, 0, TAU);
            layerContext.fill();
          }
        }
      });
      return layer;
    }

    function draw(seconds) {
      context.clearRect(0, 0, width, height);
      const angle = -0.24 + seconds * ROTATION_SPEED;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const cx = centerX + pointer.x * 7;
      const cy = centerY + pointer.y * 5;

      context.globalCompositeOperation = "source-over";
      if (haze) {
        context.save();
        context.translate(cx, cy);
        context.rotate(angle);
        context.drawImage(haze, -width / 2, -height / 2, width, height);
        context.restore();
      }

      context.globalCompositeOperation = "lighter";
      for (const star of stars) {
        const x = cx + (star.x0 * cos - star.y0 * sin) * radius;
        const y = cy + (star.x0 * sin + star.y0 * cos) * radius;
        const shimmer =
          1 - star.twinkleAmount + star.twinkleAmount * Math.sin(seconds * star.twinkleSpeed + star.phase);
        const alpha = clamp(star.alpha * shimmer, 0, 1);
        context.globalAlpha = alpha;
        context.fillStyle = star.color;
        context.beginPath();
        context.arc(x, y, star.size, 0, TAU);
        context.fill();
        if (star.glow) {
          context.globalAlpha = alpha * 0.2;
          context.beginPath();
          context.arc(x, y, star.size * 3.2, 0, TAU);
          context.fill();
        }
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width));
      const nextHeight = Math.max(1, Math.round(rect.height));
      const changed = nextWidth !== width || nextHeight !== height;
      width = nextWidth;
      height = nextHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (width < 520) {
        centerX = width * 0.5;
        centerY = height * 0.5;
        radius = width * 0.43;
      } else {
        centerX = width * 0.59;
        centerY = height * 0.5;
        radius = width * 0.43;
      }
      if (changed || !stars.length) {
        stars = buildGalaxy();
        haze = buildHaze();
      }
      draw(elapsed);
    }

    function animate(time) {
      if (!lastTime) lastTime = time;
      const delta = Math.min(0.05, (time - lastTime) / 1000);
      lastTime = time;
      elapsed += delta;
      pointer.x += (pointer.targetX - pointer.x) * 0.035;
      pointer.y += (pointer.targetY - pointer.y) * 0.035;
      draw(elapsed);
      rafId = window.requestAnimationFrame(animate);
    }

    function start() {
      if (reduceMotion || rafId) return;
      lastTime = 0;
      rafId = window.requestAnimationFrame(animate);
    }

    function stop() {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      lastTime = 0;
    }

    hero.addEventListener("pointermove", (event) => {
      if (reduceMotion) return;
      const rect = hero.getBoundingClientRect();
      pointer.targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    });
    hero.addEventListener("pointerleave", () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
    });

    if (window.ResizeObserver) {
      let resizeFrame = 0;
      new ResizeObserver(() => {
        window.cancelAnimationFrame(resizeFrame);
        resizeFrame = window.requestAnimationFrame(resize);
      }).observe(canvas);
    } else {
      window.addEventListener("resize", resize);
    }

    resize();
    if (!reduceMotion) {
      start();
      if ("IntersectionObserver" in window) {
        const visibilityObserver = new IntersectionObserver(
          ([entry]) => {
            if (entry.isIntersecting) start();
            else stop();
          },
          { threshold: 0.01 }
        );
        visibilityObserver.observe(hero);
      }
    }
    window.addEventListener("pagehide", stop);
  }

  function initCometCursor() {
    const hero = $(".hero");
    const canvas = $("#cometCanvas");
    if (!hero || !canvas || reduceMotion) return;
    const suggestsDesktop =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches ||
      (navigator.maxTouchPoints === 0 && !window.matchMedia("(pointer: coarse)").matches);
    if (!suggestsDesktop) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    hero.classList.add("comet-enabled");
    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastFrame = 0;
    let visible = false;
    let dragging = false;
    let overInteractive = false;
    const position = { x: 0, y: 0 };
    const velocity = { x: 0, y: 0 };
    const heading = { x: 0.86, y: -0.5 };
    const ribbon = [];
    const sparks = [];
    const RIBBON_LIFE = 3600;

    function resize() {
      const rect = hero.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      ribbon.length = 0;
      sparks.length = 0;
    }

    function localPoint(event) {
      const rect = hero.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    function addSpark(x, y, vx, vy, life, size, color) {
      if (sparks.length > 320) sparks.shift();
      sparks.push({ x, y, vx, vy, life, maxLife: life, size, color });
    }

    function addBurst(x, y, count, power) {
      const colors = ["#e4f7ff", "#b8e1f5", "#f7deb4", "#fff6e8"];
      for (let index = 0; index < count; index += 1) {
        const angle = Math.random() * TAU;
        const speed = (0.25 + Math.random() * 0.9) * power;
        addSpark(
          x + Math.cos(angle) * Math.random() * 4,
          y + Math.sin(angle) * Math.random() * 4,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          0.6 + Math.random() * 0.85,
          0.8 + Math.random() * 1.7,
          colors[Math.floor(Math.random() * colors.length)]
        );
      }
    }

    function drawTail(length, width, bend, color, alpha) {
      const dx = heading.x;
      const dy = heading.y;
      const nx = -dy;
      const ny = dx;
      const tipX = position.x - dx * length + nx * bend;
      const tipY = position.y - dy * length + ny * bend;
      context.beginPath();
      context.moveTo(position.x + nx * 1.4, position.y + ny * 1.4);
      context.quadraticCurveTo(
        position.x - dx * length * 0.36 + nx * width + nx * bend * 0.22,
        position.y - dy * length * 0.36 + ny * width + ny * bend * 0.22,
        tipX,
        tipY
      );
      context.quadraticCurveTo(
        position.x - dx * length * 0.28 - nx * width * 0.22 + nx * bend * 0.22,
        position.y - dy * length * 0.28 - ny * width * 0.22 + ny * bend * 0.22,
        position.x - nx * 1.4,
        position.y - ny * 1.4
      );
      context.closePath();
      const gradient = context.createLinearGradient(position.x, position.y, tipX, tipY);
      gradient.addColorStop(0, `rgba(${color}, ${alpha})`);
      gradient.addColorStop(0.34, `rgba(${color}, ${alpha * 0.48})`);
      gradient.addColorStop(1, `rgba(${color}, 0)`);
      context.fillStyle = gradient;
      context.fill();
    }

    function draw(now) {
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = "lighter";

      for (const spark of sparks) {
        const ratio = clamp(spark.life / spark.maxLife, 0, 1);
        context.globalAlpha = Math.pow(ratio, 1.65) * 0.82;
        context.fillStyle = spark.color;
        context.beginPath();
        context.arc(spark.x, spark.y, spark.size * (0.45 + ratio * 0.55), 0, TAU);
        context.fill();
        context.globalAlpha *= 0.11;
        context.beginPath();
        context.arc(spark.x, spark.y, spark.size * 2.1, 0, TAU);
        context.fill();
      }

      if (ribbon.length > 1) {
        const passes = [
          { width: 36, color: "rgba(126, 184, 224, ", alpha: 0.27 },
          { width: 14, color: "rgba(180, 224, 247, ", alpha: 0.33 },
          { width: 6, color: "rgba(247, 214, 167, ", alpha: 0.58 },
          { width: 2.2, color: "rgba(255, 247, 234, ", alpha: 0.66 },
        ];
        context.lineCap = "round";
        context.lineJoin = "round";
        for (const pass of passes) {
          for (let index = 1; index < ribbon.length; index += 1) {
            const previous = ribbon[index - 1];
            const point = ribbon[index];
            const age = now - point.t;
            if (age < 0 || age > RIBBON_LIFE) continue;
            const strength = Math.pow(1 - age / RIBBON_LIFE, 0.9);
            context.lineWidth = Math.max(0.35, pass.width * strength);
            context.strokeStyle = `${pass.color}${(pass.alpha * strength).toFixed(3)})`;
            context.beginPath();
            context.moveTo(previous.x, previous.y);
            context.lineTo(point.x, point.y);
            context.stroke();
          }
        }
      }

      if (visible) {
        const speed = Math.hypot(velocity.x, velocity.y);
        if (speed > 0.25) {
          const targetX = velocity.x / speed;
          const targetY = velocity.y / speed;
          heading.x += (targetX - heading.x) * 0.24;
          heading.y += (targetY - heading.y) * 0.24;
          const length = Math.hypot(heading.x, heading.y) || 1;
          heading.x /= length;
          heading.y /= length;
        }
        const tailLength = 40 + clamp(speed * 1.6, 0, 70);
        drawTail(tailLength * 0.86, 14, tailLength * 0.14, "247, 199, 141", 0.36);
        drawTail(tailLength, 9, -tailLength * 0.045, "157, 215, 245", 0.48);
        drawTail(tailLength * 0.62, 3, tailLength * 0.02, "241, 250, 255", 0.6);

        const haloRadius = overInteractive ? 26 : 20;
        const halo = context.createRadialGradient(position.x, position.y, 0, position.x, position.y, haloRadius);
        halo.addColorStop(0, "rgba(228, 246, 255, 0.56)");
        halo.addColorStop(0.3, "rgba(153, 213, 242, 0.22)");
        halo.addColorStop(1, "rgba(113, 170, 220, 0)");
        context.fillStyle = halo;
        context.beginPath();
        context.arc(position.x, position.y, haloRadius, 0, TAU);
        context.fill();

        context.globalAlpha = 1;
        context.fillStyle = "rgba(234, 250, 255, 0.95)";
        context.beginPath();
        context.arc(position.x, position.y, 3.3, 0, TAU);
        context.fill();
        context.fillStyle = "#ffffff";
        context.beginPath();
        context.arc(position.x, position.y, 1.5, 0, TAU);
        context.fill();
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
    }

    function frame(now) {
      if (!lastFrame) lastFrame = now;
      const delta = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;

      if (dragging && visible) {
        ribbon.push({ x: position.x, y: position.y, t: now });
        const colors = ["#e4f7ff", "#b8e1f5", "#f7deb4", "#fff6e8"];
        for (let index = 0; index < 4; index += 1) {
          const angle = Math.random() * TAU;
          const speed = 7 + Math.random() * 48;
          addSpark(
            position.x + Math.cos(angle) * Math.random() * 5,
            position.y + Math.sin(angle) * Math.random() * 5,
            -velocity.x * 0.12 + Math.cos(angle) * speed,
            -velocity.y * 0.12 + Math.sin(angle) * speed,
            1.15 + Math.random() * 1.25,
            0.65 + Math.random() * 1.5,
            colors[Math.floor(Math.random() * colors.length)]
          );
        }
      }

      for (let index = ribbon.length - 1; index >= 0; index -= 1) {
        if (now - ribbon[index].t > RIBBON_LIFE) ribbon.splice(index, 1);
      }
      for (let index = sparks.length - 1; index >= 0; index -= 1) {
        const spark = sparks[index];
        spark.life -= delta;
        if (spark.life <= 0) {
          sparks.splice(index, 1);
          continue;
        }
        spark.x += spark.vx * delta;
        spark.y += spark.vy * delta;
        const drag = Math.pow(0.975, delta * 60);
        spark.vx *= drag;
        spark.vy = spark.vy * drag + 2.6 * delta;
      }

      velocity.x *= Math.pow(0.88, delta * 60);
      velocity.y *= Math.pow(0.88, delta * 60);
      draw(now);

      if (visible || dragging || ribbon.length || sparks.length) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        rafId = 0;
        lastFrame = 0;
      }
    }

    function kick() {
      if (!rafId) {
        lastFrame = 0;
        rafId = window.requestAnimationFrame(frame);
      }
    }

    hero.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      const point = localPoint(event);
      position.x = point.x;
      position.y = point.y;
      visible = true;
      overInteractive = Boolean(event.target.closest("a, button"));
      kick();
    });

    hero.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      const point = localPoint(event);
      if (!visible) {
        position.x = point.x;
        position.y = point.y;
      } else {
        velocity.x = point.x - position.x;
        velocity.y = point.y - position.y;
        position.x = point.x;
        position.y = point.y;
      }
      visible = true;
      overInteractive = Boolean(event.target.closest("a, button"));
      kick();
    });

    hero.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const point = localPoint(event);
      position.x = point.x;
      position.y = point.y;
      visible = true;
      dragging = true;
      ribbon.push({ x: point.x, y: point.y, t: performance.now() });
      addBurst(point.x, point.y, 12, 85);
      kick();
    });

    hero.addEventListener("pointerleave", () => {
      visible = false;
      dragging = false;
      overInteractive = false;
    });

    window.addEventListener("pointerup", () => {
      if (!dragging) return;
      dragging = false;
      kick();
    });
    window.addEventListener("pointercancel", () => {
      dragging = false;
      visible = false;
    });
    window.addEventListener("blur", () => {
      dragging = false;
      visible = false;
    });

    if (window.ResizeObserver) {
      let resizeFrame = 0;
      new ResizeObserver(() => {
        window.cancelAnimationFrame(resizeFrame);
        resizeFrame = window.requestAnimationFrame(resize);
      }).observe(hero);
    } else {
      window.addEventListener("resize", resize);
    }
    resize();
    window.addEventListener("pagehide", () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
    });
  }

  /* ------------------------------------------------------------------------
     Header: progress, active links, mobile drawer
     ------------------------------------------------------------------------ */

  function initHeader() {
    const header = $("#siteHeader");
    const progress = $("#scrollProgress");
    const navLinks = $$(".nav-link");
    const sectionIds = ["tracks", "leaderboard", "connect"];
    const sectionElements = sectionIds
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    function onScroll() {
      const y = window.scrollY || window.pageYOffset || 0;
      if (header) header.classList.toggle("is-scrolled", y > 26);
      const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (progress) {
        const ratio = scrollHeight > 0 ? clamp(y / scrollHeight, 0, 1) : 0;
        progress.style.transform = `scaleX(${ratio})`;
      }
      let activeId = "";
      const probeLine = window.innerHeight * 0.42;
      for (const section of sectionElements) {
        if (section.getBoundingClientRect().top <= probeLine) activeId = section.id;
      }
      navLinks.forEach((link) => {
        const isActive = link.dataset.sectionLink === activeId;
        link.classList.toggle("is-active", isActive);
        if (isActive) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }

    let scrollTicking = false;
    window.addEventListener(
      "scroll",
      () => {
        if (scrollTicking) return;
        scrollTicking = true;
        window.requestAnimationFrame(() => {
          onScroll();
          scrollTicking = false;
        });
      },
      { passive: true }
    );
    window.addEventListener("resize", onScroll);
    onScroll();

    const menuToggle = $("#menuToggle");
    const mobileNav = $("#mobileNav");
    if (!menuToggle || !mobileNav) return;

    function setMenu(open) {
      menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
      menuToggle.setAttribute("aria-label", open ? "关闭导航" : "打开导航");
      mobileNav.hidden = !open;
      document.body.classList.toggle("menu-open", open);
    }

    menuToggle.addEventListener("click", () => {
      const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
      setMenu(!isOpen);
    });
    mobileNav.addEventListener("click", (event) => {
      if (event.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape" &&
        menuToggle.getAttribute("aria-expanded") === "true"
      ) {
        setMenu(false);
        menuToggle.focus();
      }
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 980) setMenu(false);
    });

    $$(".login-entry").forEach((entry) => {
      entry.addEventListener("click", () => {
        showToast("登录账号入口已预留，具体页面将在后续接入");
      });
    });
  }

  /* ------------------------------------------------------------------------
     Scroll reveal
     ------------------------------------------------------------------------ */

  function initReveal() {
    const revealItems = $$(".reveal");
    if (!revealItems.length) return;

    if (reduceMotion || !("IntersectionObserver" in window)) {
      revealItems.forEach((item) => item.classList.add("is-visible"));
      return;
    }

    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -5% 0px" }
    );
    revealItems.forEach((item) => revealObserver.observe(item));
  }

  /* ------------------------------------------------------------------------
     Track B schematic: five peaks in a noisy compact-object signal
     ------------------------------------------------------------------------ */

  function buildTrackBGraphic() {
    const svg = $("#trackBGraphic");
    if (!svg) return;

    const count = 92;
    const peaks = [14, 31, 47, 62, 79];
    let seed = 8421;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let values = [];
    for (let index = 0; index < count; index += 1) {
      let value =
        18 +
        6 * Math.sin(index * 0.31) +
        3 * Math.sin(index * 0.87) +
        random() * 7;
      for (const peak of peaks) {
        value +=
          43 * Math.exp(-Math.pow(index - peak, 2) / (2 * 1.45 * 2));
      }
      values.push(value);
    }
    const maxValue = Math.max(...values);
    values = values.map((value) => value / maxValue);
    const xFor = (index) => 30 + index * (500 / (count - 1));
    const yFor = (value) => 138 - value * 108;
    const points = values.map((value, index) => [xFor(index), yFor(value)]);

    const make = (tag, attributes, text) => {
      const element = document.createElementNS(SVG_NS, tag);
      Object.entries(attributes || {}).forEach(([key, value]) => {
        element.setAttribute(key, String(value));
      });
      if (text != null) element.textContent = text;
      return element;
    };

    svg.replaceChildren();
    svg.appendChild(make("path", { d: "M30 138h500", class: "tg-grid" }));
    svg.appendChild(
      make("text", { x: 30, y: 20, class: "tg-caption tg-caption--ice" }, "FIVE PEAKS →")
    );
    svg.appendChild(
      make("text", { x: 530, y: 20, "text-anchor": "end", class: "tg-caption" }, "fm_msun")
    );

    const linePath = points
      .map((point, index) => `${index === 0 ? "M" : "L"}${point[0].toFixed(1)} ${point[1].toFixed(1)}`)
      .join(" ");
    svg.appendChild(make("path", { d: linePath, class: "tg-wave" }));

    peaks.forEach((peakIndex, order) => {
      const [x, y] = points[peakIndex];
      svg.appendChild(
        make("line", {
          x1: x.toFixed(1),
          y1: (y - 4).toFixed(1),
          x2: x.toFixed(1),
          y2: 138,
          class: "tg-spike",
        })
      );
      svg.appendChild(
        make("circle", {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: 8.5,
          class: "tg-node-halo",
        })
      );
      svg.appendChild(
        make("circle", {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: 3.2,
          class: "tg-node",
        })
      );
      svg.appendChild(
        make(
          "text",
          {
            x: x.toFixed(1),
            y: Math.max(29, y - 11).toFixed(1),
            "text-anchor": "middle",
            class: "tg-node-label",
          },
          `0${order + 1}`
        )
      );
      svg.appendChild(
        make(
          "text",
          {
            x: x.toFixed(1),
            y: 160,
            "text-anchor": "middle",
            class: "tg-label",
          },
          `TOP ${order + 1}`
        )
      );
    });
    svg.appendChild(make("path", { d: "M30 138h500", class: "tg-grid" }));
  }

  /* ------------------------------------------------------------------------
     Evidence charts
     ------------------------------------------------------------------------ */

  const evidenceSteps = [
    {
      index: "FIG. 01 / 03",
      source: "TESS · 奇偶次折叠光变",
      caption:
        "TESS 看到周期 4.215 天的规律变暗。仅凭这条曲线，它很像一颗热木星候选。",
      value: "9,800",
      valueLabel: "ppm · 凌星深度",
      foot: ["N = 600 folded points", "Period · 4.215 d", "TESS · 奇偶次折叠"],
      aria:
        "TESS 奇数次与偶数次折叠光变曲线。在轨道相位零附近出现深度约 9800 ppm 的凌星凹陷。",
      legend: [
        { label: "奇数凌星", color: "#96602b", type: "line" },
        { label: "偶数凌星", color: "#2c7682", type: "dashed" },
      ],
    },
    {
      index: "FIG. 02 / 03",
      source: "Gaia DR4 · 径向速度相位图",
      caption:
        "同一周期，Gaia DR4 的 17 次径向速度给出了 K = 28.36 km/s 的大幅摆动——伴星已重到恒星级。",
      value: "28.36",
      valueLabel: "km/s · 半振幅 K",
      foot: ["N = 17 RV epochs", "SB1 · RUWE 1.18", "Gaia DR4 · 径向速度"],
      aria:
        "Gaia DR4 径向速度随轨道相位变化图。17 个观测点沿半振幅 28.36 千米每秒的模型曲线分布。",
      legend: [
        { label: "Gaia DR4 · 17 epochs", color: "#18222c", type: "dot" },
        { label: "Keplerian fit", color: "#96602b", type: "line" },
      ],
    },
    {
      index: "FIG. 03 / 03",
      source: "LAMOST DR11 · 21 夜光谱复核",
      caption:
        "ExoFOP 显示 0 条上传记录，但 LAMOST DR11 存档中早有 21 夜高质量光谱，与 Gaia 轨道独立互证。",
      value: "21",
      valueLabel: "nights · LAMOST DR11",
      foot: ["N = 21 LAMOST nights", "All quality flags GOOD", "LAMOST DR11 · 独立互证"],
      aria:
        "LAMOST DR11 的 21 夜光谱径向速度与 Gaia DR4 轨道叠加图。两组数据符合同一条开普勒轨道。",
      legend: [
        { label: "LAMOST DR11 · 21 夜", color: "#2c7682", type: "dot" },
        { label: "Gaia DR4 · RV", color: "#90999d", type: "dot" },
        { label: "Keplerian fit", color: "#96602b", type: "line" },
      ],
    },
  ];

  function solve3(matrix, vector) {
    const m = matrix.map((row, index) => [...row, vector[index]]);
    for (let column = 0; column < 3; column += 1) {
      let pivot = column;
      for (let row = column + 1; row < 3; row += 1) {
        if (Math.abs(m[row][column]) > Math.abs(m[pivot][column])) pivot = row;
      }
      [m[column], m[pivot]] = [m[pivot], m[column]];
      const divisor = m[column][column] || 1;
      for (let k = column; k <= 3; k += 1) m[column][k] /= divisor;
      for (let row = 0; row < 3; row += 1) {
        if (row === column) continue;
        const factor = m[row][column];
        for (let k = column; k <= 3; k += 1) m[row][k] -= factor * m[column][k];
      }
    }
    return [m[0][3], m[1][3], m[2][3]];
  }

  function getRvModel() {
    const rvPoints = (data.case && data.case.rv) || [];
    const meta = (data.case && data.case.rv_meta) || {};
    const normal = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const rhs = [0, 0, 0];
    for (const point of rvPoints) {
      const phase = numberOrZero(point.phase);
      const basis = [1, Math.cos(Math.PI * 2 * phase), Math.sin(Math.PI * 2 * phase)];
      for (let i = 0; i < 3; i += 1) {
        rhs[i] += basis[i] * numberOrZero(point.rv_kms);
        for (let j = 0; j < 3; j += 1) normal[i][j] += basis[i] * basis[j];
      }
    }
    const fit = solve3(normal, rhs);
    const gamma = fit[0];
    const phaseOffset = Math.atan2(fit[2], fit[1]);
    const amplitude = numberOrZero(meta.rv_semi_amp_kms) || Math.hypot(fit[1], fit[2]);
    return {
      amplitude,
      valueAt(phase) {
        return gamma + amplitude * Math.cos(Math.PI * 2 * phase - phaseOffset);
      },
    };
  }

  function smoothSeries(points, radius) {
    return points.map((point, index) => {
      let total = 0;
      let weight = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        const candidate = points[index + offset];
        if (!candidate) continue;
        const gaussian = Math.exp(-(offset * offset) / (2 * (radius * 0.55) ** 2));
        total += candidate[1] * gaussian;
        weight += gaussian;
      }
      return [point[0], total / (weight || 1)];
    });
  }

  function phaseLabel(value, compact) {
    if (Math.abs(value) < 1e-9) return "0";
    const digits = compact ? 1 : 2;
    const text = Math.abs(value).toFixed(digits).replace(/^0/, "");
    return `${value < 0 ? "−" : ""}${text}`;
  }

  function makeChartAxes(options) {
    const {
      margins,
      width,
      xScale,
      yScale,
      plotBottom,
      yTicks,
      xTicks,
      yTickFormat,
      xTickFormat,
      yLabel,
      xLabel,
      tickFont,
    } = options;
    const left = margins.l;
    const right = width - margins.r;
    let markup = "";
    for (const tick of yTicks) {
      const y = yScale(tick);
      markup += `<line class="chart-grid-line" x1="${left}" y1="${y.toFixed(2)}" x2="${right}" y2="${y.toFixed(2)}"/>`;
      markup += `<text class="chart-tick" style="font-size:${tickFont}px" x="${left - 9}" y="${(y + 3.4).toFixed(2)}" text-anchor="end">${yTickFormat(tick)}</text>`;
    }
    markup += `<line class="chart-axis" x1="${left}" y1="${plotBottom}" x2="${right}" y2="${plotBottom}"/>`;
    for (const tick of xTicks) {
      const x = xScale(tick);
      markup += `<line class="chart-axis" x1="${x.toFixed(2)}" y1="${plotBottom}" x2="${x.toFixed(2)}" y2="${plotBottom + 4}"/>`;
      markup += `<text class="chart-tick" style="font-size:${tickFont}px" x="${x.toFixed(2)}" y="${plotBottom + 16}" text-anchor="middle">${xTickFormat(tick)}</text>`;
    }
    markup += `<text class="chart-axis-label" style="font-size:${tickFont - 0.5}px" x="${left}" y="14">${yLabel}</text>`;
    markup += `<text class="chart-axis-label" style="font-size:${tickFont - 0.5}px" x="${right}" y="${plotBottom + 33}" text-anchor="end">${xLabel}</text>`;
    return markup;
  }

  function renderTessChart(width, height) {
    const tess = data.case.tess;
    const odd = tess.odd || [];
    const even = tess.even || [];
    const compact = width < 500;
    const tickFont = compact ? 9 : 10;
    const margins = { l: compact ? 40 : 53, r: compact ? 10 : 18, t: 23, b: compact ? 38 : 43 };
    const plotTop = margins.t + 5;
    const plotBottom = height - margins.b;
    const plotLeft = margins.l;
    const plotWidth = width - margins.l - margins.r;
    const plotHeight = plotBottom - plotTop;
    const xMin = -0.5;
    const xMax = 0.5;
    const yMin = 0.9883;
    const yMax = 1.0022;
    const xScale = (value) => plotLeft + ((value - xMin) / (xMax - xMin)) * plotWidth;
    const yScale = (value) => plotTop + ((yMax - value) / (yMax - yMin)) * plotHeight;
    const xTicks = compact ? [-0.5, 0, 0.5] : [-0.5, -0.25, 0, 0.25, 0.5];
    const yTicks = [0.99, 0.994, 0.998, 1.002];

    let markup = makeChartAxes({
      margins,
      width,
      xScale,
      yScale,
      plotBottom,
      yTicks,
      xTicks,
      yTickFormat: (value) => value.toFixed(3),
      xTickFormat: (value) => phaseLabel(value, compact),
      yLabel: "NORMALIZED FLUX",
      xLabel: "ORBITAL PHASE",
      tickFont,
    });

    const bandLeft = xScale(-0.034);
    const bandRight = xScale(0.034);
    markup += `<rect class="chart-band" x="${bandLeft.toFixed(2)}" y="${plotTop}" width="${(bandRight - bandLeft).toFixed(2)}" height="${plotHeight}" rx="1"/>`;
    markup += `<line class="chart-annotation-line chart-annotation-line--gold" x1="${xScale(0).toFixed(2)}" y1="${plotTop + 19}" x2="${xScale(0).toFixed(2)}" y2="${(yScale(0.98935) - 6).toFixed(2)}" stroke-dasharray="2 3"/>`;
    markup += `<text class="chart-annotation chart-annotation--gold" style="font-size:${tickFont}px" x="${xScale(0).toFixed(2)}" y="${plotTop + 13}" text-anchor="middle">ΔF ≈ 9,800 ppm</text>`;

    const drawSeries = (series, kind, scatterClass, lineClass, dashed, step) => {
      const scatter = series.filter((_, index) => index % step === 0);
      for (const [xValue, flux] of scatter) {
        markup += `<circle class="chart-scatter ${scatterClass}" cx="${xScale(numberOrZero(xValue)).toFixed(2)}" cy="${yScale(numberOrZero(flux)).toFixed(2)}" r="1.3"/>`;
      }
      const smoothed = smoothSeries(series, 3);
      const path = smoothed
        .map(
          (point, index) =>
            `${index === 0 ? "M" : "L"}${xScale(numberOrZero(point[0])).toFixed(2)} ${yScale(numberOrZero(point[1])).toFixed(2)}`
        )
        .join(" ");
      markup += `<path class="chart-line ${lineClass}" ${dashed ? 'stroke-dasharray="5 4"' : ""} d="${path}"/>`;
    };

    drawSeries(even, "even", "chart-scatter--ice", "chart-line--ice", true, compact ? 3 : 2);
    drawSeries(odd, "odd", "", "chart-line--gold", false, compact ? 3 : 2);
    return markup;
  }

  function renderRvChart(width, height) {
    const rv = (data.case && data.case.rv) || [];
    const model = getRvModel();
    const compact = width < 500;
    const tickFont = compact ? 9 : 10;
    const margins = { l: compact ? 39 : 52, r: compact ? 11 : 18, t: 23, b: compact ? 38 : 43 };
    const plotTop = margins.t + 5;
    const plotBottom = height - margins.b;
    const plotLeft = margins.l;
    const plotWidth = width - margins.l - margins.r;
    const plotHeight = plotBottom - plotTop;
    const yMin = -52;
    const yMax = 34;
    const xScale = (value) => plotLeft + value * plotWidth;
    const yScale = (value) => plotTop + ((yMax - value) / (yMax - yMin)) * plotHeight;
    const xTicks = compact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
    const yTicks = [-40, -20, 0, 20];

    let markup = makeChartAxes({
      margins,
      width,
      xScale,
      yScale,
      plotBottom,
      yTicks,
      xTicks,
      yTickFormat: (value) => `${value < 0 ? "−" : ""}${Math.abs(value)}`,
      xTickFormat: (value) => phaseLabel(value, compact),
      yLabel: "RV · KM S⁻¹",
      xLabel: "ORBITAL PHASE",
      tickFont,
    });
    markup += `<line class="chart-zero-line" x1="${plotLeft}" y1="${yScale(0).toFixed(2)}" x2="${plotLeft + plotWidth}" y2="${yScale(0).toFixed(2)}"/>`;

    const errorHalf = ((0.85 / (yMax - yMin)) * plotHeight) || 0;
    for (const point of rv) {
      const x = xScale(numberOrZero(point.phase)).toFixed(2);
      const y = yScale(numberOrZero(point.rv_kms)).toFixed(2);
      markup += `<line class="chart-error" x1="${x}" y1="${(Number(y) - errorHalf).toFixed(2)}" x2="${x}" y2="${(Number(y) + errorHalf).toFixed(2)}"/>`;
    }

    const curvePoints = Array.from({ length: 120 }, (_, index) => {
      const phase = index / 119;
      return [xScale(phase), yScale(model.valueAt(phase))];
    });
    const curvePath = curvePoints
      .map((point, index) => `${index === 0 ? "M" : "L"}${point[0].toFixed(2)} ${point[1].toFixed(2)}`)
      .join(" ");
    markup += `<path class="chart-line chart-line--fit" d="${curvePath}"/>`;

    for (const point of rv) {
      markup += `<circle class="chart-point" cx="${xScale(numberOrZero(point.phase)).toFixed(2)}" cy="${yScale(numberOrZero(point.rv_kms)).toFixed(2)}" r="${compact ? 2.9 : 3.4}"/>`;
    }

    markup += `<text class="chart-annotation chart-annotation--gold" style="font-size:${tickFont}px" x="${plotLeft + plotWidth}" y="${plotTop + 12}" text-anchor="end">K = ${model.amplitude.toFixed(2)} km/s</text>`;
    markup += `<text class="chart-annotation chart-annotation--muted" style="font-size:${tickFont - 1}px" x="${plotLeft + plotWidth}" y="${plotTop + 27}" text-anchor="end">SB1 · RUWE 1.18</text>`;
    return markup;
  }

  function renderLamostChart(width, height) {
    const rv = (data.case && data.case.rv) || [];
    const spectra = (data.case && data.case.lamost) || [];
    const model = getRvModel();
    const compact = width < 500;
    const tickFont = compact ? 9 : 10;
    const margins = { l: compact ? 39 : 52, r: compact ? 11 : 18, t: 23, b: compact ? 38 : 43 };
    const plotTop = margins.t + 5;
    const plotBottom = height - margins.b;
    const plotLeft = margins.l;
    const plotWidth = width - margins.l - margins.r;
    const plotHeight = plotBottom - plotTop;
    const yMin = -52;
    const yMax = 34;
    const xScale = (value) => plotLeft + value * plotWidth;
    const yScale = (value) => plotTop + ((yMax - value) / (yMax - yMin)) * plotHeight;
    const xTicks = compact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
    const yTicks = [-40, -20, 0, 20];

    let markup = makeChartAxes({
      margins,
      width,
      xScale,
      yScale,
      plotBottom,
      yTicks,
      xTicks,
      yTickFormat: (value) => `${value < 0 ? "−" : ""}${Math.abs(value)}`,
      xTickFormat: (value) => phaseLabel(value, compact),
      yLabel: "RV · KM S⁻¹",
      xLabel: "ORBITAL PHASE",
      tickFont,
    });
    markup += `<line class="chart-zero-line" x1="${plotLeft}" y1="${yScale(0).toFixed(2)}" x2="${plotLeft + plotWidth}" y2="${yScale(0).toFixed(2)}"/>`;

    const pixelPerUnit = plotHeight / (yMax - yMin);
    for (const point of rv) {
      const xValue = xScale(numberOrZero(point.phase));
      const yValue = yScale(numberOrZero(point.rv_kms));
      const err = numberOrZero(point.rv_err_kms) * pixelPerUnit;
      markup += `<circle class="chart-point chart-point--muted" cx="${xValue.toFixed(2)}" cy="${yValue.toFixed(2)}" r="${compact ? 2 : 2.4}"/>`;
      if (!compact) {
        markup += `<line class="chart-error" x1="${xValue.toFixed(2)}" y1="${(yValue - err).toFixed(2)}" x2="${xValue.toFixed(2)}" y2="${(yValue + err).toFixed(2)}"/>`;
      }
    }

    const curvePoints = Array.from({ length: 120 }, (_, index) => {
      const phase = index / 119;
      return [xScale(phase), yScale(model.valueAt(phase))];
    });
    markup += `<path class="chart-line chart-line--fit" stroke-dasharray="5 4" d="${curvePoints
      .map((point, index) => `${index === 0 ? "M" : "L"}${point[0].toFixed(2)} ${point[1].toFixed(2)}`)
      .join(" ")}"/>`;

    spectra.forEach((point, index) => {
      const xValue = xScale(numberOrZero(point.phase));
      const yValue = yScale(numberOrZero(point.rv_kms));
      const err = numberOrZero(point.rv_err_kms) * pixelPerUnit;
      markup += `<line class="chart-error chart-error--gold" x1="${xValue.toFixed(2)}" y1="${(yValue - err).toFixed(2)}" x2="${xValue.toFixed(2)}" y2="${(yValue + err).toFixed(2)}"/>`;
      markup += `<circle class="chart-point chart-point--gold" cx="${xValue.toFixed(2)}" cy="${yValue.toFixed(2)}" r="${compact ? 2.7 : 3.2}"/>`;
      if (compact && index % 3 !== 0) return;
    });

    markup += `<text class="chart-annotation chart-annotation--ice" style="font-size:${tickFont}px" x="${plotLeft + plotWidth}" y="${plotTop + 12}" text-anchor="end">21 NIGHTS · ALL GOOD</text>`;
    return markup;
  }

  function renderLegend(step) {
    const legend = $("#chartLegend");
    if (!legend) return;
    legend.innerHTML = step.legend
      .map((item) => {
        const swatchClass =
          item.type === "dot"
            ? "legend-swatch legend-swatch--dot"
            : item.type === "dashed"
              ? "legend-swatch legend-swatch--dashed"
              : "legend-swatch";
        return `<span class="legend-item" style="color:${item.color}"><span class="${swatchClass}"></span><span style="color:var(--ink-soft)">${escapeHTML(item.label)}</span></span>`;
      })
      .join("");
  }

  function renderEvidence(animate = true) {
    const stage = $("#chartStage");
    const svg = $("#evidenceChart");
    if (!stage || !svg) return;
    const step = evidenceSteps[state.step] || evidenceSteps[0];
    const width = Math.max(280, Math.round(stage.clientWidth));
    if (!animate && Math.abs(width - state.lastChartWidth) < 2) return;
    state.lastChartWidth = width;
    const height = width < 500 ? 300 : 414;

    let chartMarkup = "";
    if (state.step === 0) chartMarkup = renderTessChart(width, height);
    else if (state.step === 1) chartMarkup = renderRvChart(width, height);
    else chartMarkup = renderLamostChart(width, height);

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("aria-label", step.aria);
    svg.innerHTML = chartMarkup;

    const setText = (selector, text) => {
      const element = $(selector);
      if (element) element.textContent = text;
    };
    setText("#chartIndex", step.index);
    setText("#chartSource", step.source);
    setText("#chartCaption", step.caption);
    setText("#chartValue", step.value);
    setText("#chartValueLabel", step.valueLabel);
    setText("#chartFootA", step.foot[0]);
    setText("#chartFootB", step.foot[1]);
    setText("#chartFootC", step.foot[2]);
    renderLegend(step);
    stage.setAttribute("aria-labelledby", `evidenceTab${state.step}`);

    if (animate && !reduceMotion) {
      stage.classList.remove("is-updating");
      void stage.offsetWidth;
      stage.classList.add("is-updating");
      window.setTimeout(() => stage.classList.remove("is-updating"), 500);
    }
  }

  function setEvidenceStep(nextStep, focusTab = false) {
    const tabs = $$(".step");
    if (!tabs.length) return;
    const bounded = clamp(nextStep, 0, tabs.length - 1);
    state.step = bounded;
    tabs.forEach((tab, index) => {
      const active = index === bounded;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
    });
    renderEvidence(true);
    if (focusTab) tabs[bounded].focus();
  }

  function initEvidence() {
    const evidenceSection = $("#evidence");
    if (evidenceSection && evidenceSection.hidden) return;
    const tabs = $$(".step");
    if (!tabs.length || !data.case) return;
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => setEvidenceStep(index));
      tab.addEventListener("keydown", (event) => {
        let next = null;
        if (event.key === "ArrowDown" || event.key === "ArrowRight") {
          next = (index + 1) % tabs.length;
        } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
          next = (index - 1 + tabs.length) % tabs.length;
        } else if (event.key === "Home") {
          next = 0;
        } else if (event.key === "End") {
          next = tabs.length - 1;
        }
        if (next === null) return;
        event.preventDefault();
        setEvidenceStep(next, true);
      });
    });
    renderEvidence(false);

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const stage = $("#chartStage");
        if (!stage) return;
        if (Math.abs(Math.round(stage.clientWidth) - state.lastChartWidth) > 2) {
          renderEvidence(false);
        }
      }, 130);
    });
  }

  /* ------------------------------------------------------------------------
     Leaderboard
     ------------------------------------------------------------------------ */

  function isValidLeaderboard(payload) {
    if (!payload || !payload.bench_tracks) return false;
    const a = payload.bench_tracks["exoplanet-triage"];
    const b = payload.bench_tracks["compact-object-triage"];
    return Boolean(a && b && Array.isArray(a.leaderboard) && Array.isArray(b.leaderboard));
  }

  function renderBoard() {
    const leaderboard = state.leaderboard;
    if (!isValidLeaderboard(leaderboard)) return;
    const track = leaderboard.bench_tracks[state.track];
    const rows = track.leaderboard.slice(0, 5);
    const weights = track.weights || { rank: 0, physics: 0, calibration: 0 };
    const labelLetter = state.track === "exoplanet-triage" ? "A" : "B";

    const setText = (selector, text) => {
      const element = $(selector);
      if (element) element.textContent = text;
    };
    setText("#summaryEyebrow", `TRACK ${labelLetter} · CURRENT BEST`);
    setText("#summaryBest", formatScore(track.best_score_100));
    setText("#summaryScored", String(numberOrZero(track.scored_submissions)));
    setText("#summaryTotal", String(numberOrZero(track.total_submissions)));
    setText("#summaryDesc", trackDescriptions[state.track] || "");
    setText("#weightOrder", `${Math.round(numberOrZero(weights.rank) * 100)}%`);
    setText("#weightPhysics", `${Math.round(numberOrZero(weights.physics) * 100)}%`);
    setText("#weightCal", `${Math.round(numberOrZero(weights.calibration) * 100)}%`);

    const syncBox = $("#boardSync");
    if (syncBox) syncBox.dataset.source = state.boardSource;
    const syncTime = formatSyncTime(leaderboard.updated_at || (data.snapshot && data.snapshot.updatedAt));
    setText(
      "#syncText",
      state.boardSource === "live"
        ? `LIVE · 公开 API · ${syncTime}`
        : `演示快照 · ${syncTime}`
    );

    const body = $("#boardBody");
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = '<tr class="board-loading-row"><td colspan="6">该赛道暂时没有可展示的已评分提交。</td></tr>';
      return;
    }
    body.innerHTML = rows
      .map((row, index) => {
        const score = clamp(numberOrZero(row.score_100), 0, 100);
        const displayName = escapeHTML(row.display_name || row.author || "匿名观测者");
        const harness = row.agent_harness || row.model_name || "未标注 Harness";
        const model = row.model_name && row.model_name !== harness ? row.model_name : "";
        const meta = `${escapeHTML(harness)}${model ? `<span class="meta-separator"></span>${escapeHTML(model)}` : ""}`;
        const isLeader = index === 0;
        return `<tr class="board-row${isLeader ? " is-leader" : ""}" style="--row:${index}">
          <td class="col-rank"><span class="board-rank">${isLeader ? '<span class="rank-mark" aria-hidden="true"></span>' : ""}<span>${String(index + 1).padStart(2, "0")}</span></span></td>
          <td class="col-name"><div class="competitor"><span class="competitor-name">${displayName}</span><span class="competitor-meta">${meta}</span></div></td>
          <td class="col-score"><div class="score-cell"><span class="score-number"><strong>${formatScore(score)}</strong><span>/ 100</span></span><span class="score-track" aria-hidden="true"><span class="score-fill" style="--score:${score}%"></span></span></div></td>
          <td class="col-detail col-order"><span class="metric-value">${formatPercent(row.rank_score)}<small>%</small></span></td>
          <td class="col-detail col-physics"><span class="metric-value">${formatPercent(row.physics_score)}<small>%</small></span></td>
          <td class="col-detail col-cal"><span class="metric-value">${formatPercent(row.calibration_score)}<small>%</small></span></td>
        </tr>`;
      })
      .join("");
    const caption = $("#boardCaption");
    if (caption) {
    caption.textContent = `StarWhisper 双赛道两阶段盲测榜：Track ${labelLetter} · ${track.title || track.label || ""}，按综合得分排列的前五名。`;
    }
  }

  function setBoardTrack(trackId, focusTab = false) {
    if (!["exoplanet-triage", "compact-object-triage"].includes(trackId)) return;
    state.track = trackId;
    const tabs = $$(".board-tab");
    tabs.forEach((tab) => {
      const active = tab.dataset.track === trackId;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
      if (active && focusTab) tab.focus();
    });
    renderBoard();
  }

  async function refreshBoard(userInitiated = false) {
    if (state.boardLoading) return;
    const staticHost = window.location.protocol === "file:" || /\.github\.io$/i.test(window.location.hostname);
    if (staticHost) {
      state.leaderboard = state.snapshot;
      state.boardSource = "snapshot";
      renderBoard();
      if (userInitiated) {
        showToast(
          window.location.protocol === "file:"
            ? "当前为离线预览，榜单使用内置快照"
            : "当前为 GitHub Pages 静态预览，榜单使用内置快照"
        );
      }
      return;
    }
    state.boardLoading = true;
    const refreshButton = $("#boardRefresh");
    if (refreshButton) refreshButton.classList.add("is-spinning");
    try {
      const response = await fetch("./api/v1/leaderboard", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`Leaderboard request failed: ${response.status}`);
      const payload = await response.json();
      if (!isValidLeaderboard(payload)) throw new Error("Unexpected leaderboard payload");
      state.leaderboard = payload;
      state.boardSource = "live";
      renderBoard();
      if (userInitiated) showToast("已同步最新公开榜单");
    } catch (error) {
      state.leaderboard = state.snapshot;
      state.boardSource = "snapshot";
      renderBoard();
      if (userInitiated) showToast("未连接到公开 API，已保留演示快照");
    } finally {
      state.boardLoading = false;
      if (refreshButton) refreshButton.classList.remove("is-spinning");
    }
  }

  function initBoard() {
    const tabs = $$(".board-tab");
    if (!tabs.length) return;
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => setBoardTrack(tab.dataset.track));
      tab.addEventListener("keydown", (event) => {
        let next = null;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        setBoardTrack(tabs[next].dataset.track, true);
      });
    });
    const refreshButton = $("#boardRefresh");
    if (refreshButton) refreshButton.addEventListener("click", () => refreshBoard(true));

    if (isValidLeaderboard(state.leaderboard)) {
      renderBoard();
      refreshBoard(false);
    } else {
      const body = $("#boardBody");
      if (body) {
        body.innerHTML =
          '<tr class="board-loading-row"><td colspan="6">未找到榜单数据。请通过本地预览服务打开本页面。</td></tr>';
      }
    }
  }

  /* ------------------------------------------------------------------------
     Copy actions
     ------------------------------------------------------------------------ */

  function initCopyActions() {
    const promptButton = $("#copyPrompt");
    const commandButton = $("#copyCommand");
    const restoreTimers = new WeakMap();

    async function handleCopy(button, text, successLabel, restoreLabel, toastMessage) {
      const label = button.querySelector("span:last-child");
      const copied = await copyText(text);
      if (!copied) {
        showToast("复制失败，请手动选择文本复制");
        return;
      }
      if (label) label.textContent = successLabel;
      button.classList.add("is-copied");
      showToast(toastMessage);
      window.clearTimeout(restoreTimers.get(button));
      restoreTimers.set(
        button,
        window.setTimeout(() => {
          if (label) label.textContent = restoreLabel;
          button.classList.remove("is-copied");
        }, 2600)
      );
    }

    if (promptButton) {
      promptButton.addEventListener("click", () => {
        handleCopy(
          promptButton,
          startPrompt,
          "已复制 · 交给你的 Agent",
          "获取参赛提示词",
          "已复制参赛提示词（模板不含个人 API Key）"
        );
      });
    }
    if (commandButton) {
      commandButton.addEventListener("click", () => {
        const code = $("#contractCode");
        const label = commandButton.querySelector("span:last-child");
        handleCopy(
          commandButton,
          code ? code.textContent.trim() : "",
          "已复制契约",
          "复制契约",
          "已复制两阶段 predict.py 契约"
        );
        window.setTimeout(() => {
          if (label && commandButton.classList.contains("is-copied")) label.textContent = "已复制契约";
        }, 0);
      });
    }
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */

  function boot() {
    document.documentElement.classList.add("reveal-ready");
    initHeader();
    initReveal();
    buildTrackBGraphic();
    initStarfield();
    initGalaxy();
    initCometCursor();
    initEvidence();
    initBoard();
    initCopyActions();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();

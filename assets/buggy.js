// The home page stage explorer, the reading progress buggy under the header,
// the buggy that crosses the footer, the back-to-top button, and the small-screen
// helpers: the menu button, the chapter strip and the stacked tables.
(() => {
  const script = document.currentScript;
  const ICON = new URL("runtime-conditions-icon.svg", script ? script.src : location.href).href;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");

  const buggy = (className, width) => {
    const img = document.createElement("img");
    img.src = ICON;
    img.alt = "";
    img.width = width;
    img.height = Math.round((width * 434) / 583);
    img.className = className;
    img.decoding = "async";
    return img;
  };

  // Home page: four stages on a road. Picking one drives the buggy there and shows what happens at it.
  const stages = () => {
    const tabs = [...document.querySelectorAll(".stage-stop")];
    if (!tabs.length) return;
    const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));
    const road = document.querySelector(".stage-road");
    const car = road.querySelector(".road-buggy");
    const prev = document.querySelector(".stage-prev");
    const next = document.querySelector(".stage-next");
    const nextLabel = next.querySelector(".stage-next-label");
    const play = document.querySelector(".stage-play");
    const playLabel = play.lastElementChild;
    const last = tabs.length - 1;
    let current = 0;
    let frame = 0;
    let timer = 0;
    let entrance = 0;
    let arrived = false;

    // The buggy parks just before the sign of the stage it is at.
    const parkAt = (index) => {
      const roadBox = road.getBoundingClientRect();
      const tabBox = tabs[index].getBoundingClientRect();
      return tabBox.left + tabBox.width / 2 - roadBox.left - 16 - car.offsetWidth;
    };

    const place = (x) => {
      car.style.translate = `${x}px 0`;
    };

    const dust = (dir) => {
      const box = car.getBoundingClientRect();
      const roadBox = road.getBoundingClientRect();
      const puff = document.createElement("span");
      puff.className = "dust";
      const rear = dir > 0 ? box.left + box.width * 0.12 : box.right - box.width * 0.12;
      puff.style.left = `${rear - roadBox.left - 8}px`;
      puff.style.bottom = `${6 + Math.random() * 10}px`;
      puff.style.setProperty("--dir", String(dir));
      puff.addEventListener("animationend", () => puff.remove());
      road.appendChild(puff);
    };

    const drive = (target, slow = false) => {
      arrived = true;
      const from = parseFloat(getComputedStyle(car).translate) || 0;
      car.getAnimations().forEach((animation) => animation.cancel());
      cancelAnimationFrame(frame);
      place(target);
      const distance = target - from;
      if (still.matches || Math.abs(distance) < 2) {
        car.classList.remove("is-moving", "is-reversed");
        return;
      }
      const dir = Math.sign(distance);
      const duration = Math.min(2000, 450 + Math.abs(distance) * (slow ? 1.5 : 1.1));
      car.classList.toggle("is-reversed", dir < 0);
      car.classList.add("is-moving");
      const move = car.animate(
        [{ translate: `${from}px 0` }, { translate: `${target}px 0` }],
        { duration, easing: "cubic-bezier(0.45, 0.05, 0.3, 1)" },
      );
      // Nose up as it pulls away, nose down as it brakes, then a little rock as it settles.
      car.animate(
        [
          { rotate: "0deg" },
          { rotate: `${-5 * dir}deg`, offset: 0.12 },
          { rotate: "0deg", offset: 0.5 },
          { rotate: `${4 * dir}deg`, offset: 0.86 },
          { rotate: `${-1.5 * dir}deg`, offset: 0.94 },
          { rotate: "0deg" },
        ],
        { duration },
      );
      let lastPuff = 0;
      const tick = (time) => {
        if (time - lastPuff > 60) {
          lastPuff = time;
          dust(dir);
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      move.addEventListener("finish", () => {
        cancelAnimationFrame(frame);
        car.classList.remove("is-moving", "is-reversed");
      });
    };

    const stopPlay = () => {
      clearTimeout(timer);
      timer = 0;
      play.setAttribute("aria-pressed", "false");
      play.setAttribute("aria-label", "Play through the stages");
      playLabel.textContent = "Play";
    };

    const select = (index, { focus = false, byUser = true } = {}) => {
      if (byUser) stopPlay();
      clearTimeout(entrance);
      current = index;
      tabs.forEach((tab, n) => {
        tab.setAttribute("aria-selected", String(n === index));
        tab.tabIndex = n === index ? 0 : -1;
        tab.classList.toggle("is-visited", n < index);
      });
      panels.forEach((panel, n) => {
        panel.hidden = n !== index;
        panel.classList.remove("is-active");
      });
      // Restart the panel's animations so each visit plays them again.
      void panels[index].offsetWidth;
      panels[index].classList.add("is-active");
      prev.disabled = index === 0;
      nextLabel.textContent = index === last ? "Start over" : "Next stage";
      if (focus) tabs[index].focus();
      drive(parkAt(index));
    };

    tabs.forEach((tab, n) => tab.addEventListener("click", () => select(n)));
    tabs[0].parentElement.addEventListener("keydown", (event) => {
      const keys = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: last };
      if (!(event.key in keys)) return;
      event.preventDefault();
      select((keys[event.key] + tabs.length) % tabs.length, { focus: true });
    });
    prev.addEventListener("click", () => select(Math.max(0, current - 1)));
    next.addEventListener("click", () => select(current === last ? 0 : current + 1));

    const step = () => {
      if (current >= last) {
        stopPlay();
        return;
      }
      select(current + 1, { byUser: false });
      timer = setTimeout(step, 3800);
    };
    play.addEventListener("click", () => {
      if (timer) {
        stopPlay();
        return;
      }
      play.setAttribute("aria-pressed", "true");
      play.setAttribute("aria-label", "Pause");
      playLabel.textContent = "Pause";
      select(0, { byUser: false });
      timer = setTimeout(step, 3800);
    });

    // Keep the buggy at its stop when the page changes size, once it has arrived.
    new ResizeObserver(() => {
      if (arrived && !car.classList.contains("is-moving")) place(parkAt(current));
    }).observe(road);

    // Arrive at the first stage once the road scrolls into view.
    place(-car.offsetWidth - 40);
    if (still.matches || !("IntersectionObserver" in window)) {
      arrived = true;
      place(parkAt(0));
      return;
    }
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      entrance = setTimeout(() => drive(parkAt(current), true), 250);
    }, { threshold: 0.6 });
    watch.observe(road);
  };

  // Every page: the buggy drives along the bottom of the header to show how far the reader has got.
  const progress = () => {
    const header = document.querySelector(".site-header");
    if (!header) return;
    const bar = document.createElement("div");
    bar.className = "drive-progress";
    bar.setAttribute("aria-hidden", "true");
    const fill = document.createElement("span");
    fill.className = "drive-progress-fill";
    const car = buggy("drive-progress-car", 26);
    bar.append(fill, car);
    header.appendChild(bar);

    let last = window.scrollY;
    let idle = 0;
    let queued = false;
    const update = () => {
      queued = false;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      const y = window.scrollY;
      const value = room > 0 ? Math.min(1, Math.max(0, y / room)) : 0;
      bar.style.setProperty("--progress", value.toFixed(4));
      bar.classList.toggle("is-on", room > 40 && y > 4);
      if (y !== last) {
        car.classList.toggle("is-reversing", y < last);
        bar.classList.add("is-moving");
        clearTimeout(idle);
        idle = setTimeout(() => bar.classList.remove("is-moving"), 160);
      }
      last = y;
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    update();
  };

  // Every page: the buggy drives across the top of the footer the first time the reader reaches it.
  const footer = () => {
    const foot = document.querySelector(".footer");
    if (!foot || still.matches || !("IntersectionObserver" in window)) return;
    const car = buggy("footer-buggy", 54);
    car.setAttribute("aria-hidden", "true");
    foot.prepend(car);
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      car.classList.add("is-driving");
      car.addEventListener("animationend", () => car.remove(), { once: true });
    }, { threshold: 0.35 });
    watch.observe(foot);
  };

  // Every page: a back-to-top button.
  const backToTop = () => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "back-to-top";
    button.setAttribute("aria-label", "Back to top");
    button.title = "Back to top";
    button.innerHTML = '<span class="arrow arrow-up" aria-hidden="true"></span>';
    document.body.appendChild(button);

    let queued = false;
    const update = () => {
      queued = false;
      button.classList.toggle("is-shown", window.scrollY > 700);
    };
    window.addEventListener("scroll", () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }, { passive: true });
    update();

    button.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: still.matches ? "auto" : "smooth" });
    });
  };

  // Every page: on small screens the top links fold into a menu button.
  const menu = () => {
    const header = document.querySelector(".site-header");
    const toggle = header && header.querySelector(".nav-toggle");
    const nav = toggle && document.getElementById(toggle.getAttribute("aria-controls"));
    if (!nav) return;
    const wide = window.matchMedia("(min-width: 961px)");

    const set = (open) => {
      toggle.setAttribute("aria-expanded", String(open));
      header.classList.toggle("nav-open", open);
    };

    toggle.addEventListener("click", () => set(toggle.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !header.classList.contains("nav-open")) return;
      set(false);
      toggle.focus();
    });
    document.addEventListener("click", (event) => {
      if (header.classList.contains("nav-open") && !header.contains(event.target)) set(false);
    });
    // A link to a spot on the same page leaves the page loaded, so close the menu ourselves.
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) set(false);
    });
    wide.addEventListener("change", () => set(false));
  };

  // Guide pages: on small screens the chapter list is a strip that scrolls sideways,
  // so start it at the chapter being read.
  const chapters = () => {
    const list = document.querySelector(".chapter-list");
    const current = list && list.querySelector('[aria-current="page"]');
    if (!current || list.scrollWidth <= list.clientWidth) return;
    const box = list.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    list.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
  };

  // Every table: on small screens each row becomes a card, and each cell after
  // the first is labelled with its column heading.
  const tables = () => {
    for (const table of document.querySelectorAll(".table-wrap table")) {
      const rows = [...table.rows];
      const head = table.tHead ? table.tHead.rows[0] : rows[0];
      if (!head || ![...head.cells].every((cell) => cell.tagName === "TH")) continue;
      head.classList.add("table-head-row");
      const labels = [...head.cells].map((cell) => cell.textContent.trim());
      for (const row of rows) {
        if (row === head || row.parentElement === table.tHead) continue;
        [...row.cells].forEach((cell, index) => {
          if (index > 0 && labels[index]) cell.dataset.label = labels[index];
        });
      }
      table.closest(".table-wrap").classList.add("is-stackable");
    }
  };

  const init = () => {
    menu();
    chapters();
    tables();
    stages();
    progress();
    footer();
    backToTop();
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

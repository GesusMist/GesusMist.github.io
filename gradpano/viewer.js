(() => {
  "use strict";
  const get = (selector) => document.querySelector(selector);
  const stage = get("#viewer");
  const canvas = stage.querySelector("canvas");
  const image = get(".flat");
  const scenes = Array.from(document.querySelectorAll(".scenes a"));
  const hint = get(".hint");
  const notice = get(".notice");
  const modes = get(".modes");
  const fullscreen = get("#fullscreen");
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const radians = Math.PI / 180;

  // A ray through each screen pixel gives a longitude and latitude on the source panorama.
  function sphereRenderer() {
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return null;
    const program = gl.createProgram();
    function attach(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    attach(
      gl.VERTEX_SHADER,
      `
      attribute vec2 position;
      varying vec2 screen;
      void main() {
        screen = position;
        gl_Position = vec4(position, 0.0, 1.0);
      }`
    );
    attach(
      gl.FRAGMENT_SHADER,
      `
      precision highp float;
      const float pi = 3.14159265359;
      uniform sampler2D panorama;
      uniform vec2 halfSize;
      uniform vec2 angle;
      varying vec2 screen;
      void main() {
        vec3 ray = normalize(vec3(screen * halfSize, 1.0));
        float s = sin(angle.y), c = cos(angle.y);
        ray.yz = mat2(c, -s, s, c) * ray.yz;
        float lon = atan(ray.x, ray.z) + angle.x;
        float lat = asin(clamp(ray.y, -1.0, 1.0));
        gl_FragColor = texture2D(panorama, vec2(.5 + lon / (2.0 * pi), .5 - lat / pi));
      }`
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const halfSize = gl.getUniformLocation(program, "halfSize");
    const angle = gl.getUniformLocation(program, "angle");
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return {
      load() {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      },
      draw(yaw, pitch, zoom) {
        const scale = Math.min(window.devicePixelRatio || 1, 2, 3000 / canvas.clientWidth);
        const w = Math.round(canvas.clientWidth * scale);
        const h = Math.round(canvas.clientHeight * scale);
        if (!w || !h) return;
        if (w !== canvas.width || h !== canvas.height) {
          canvas.width = w;
          canvas.height = h;
        }
        const halfHeight = Math.min(0.87, (1.55 * h) / w) / zoom;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(halfSize, (halfHeight * w) / h, halfHeight);
        gl.uniform2f(angle, yaw * radians, pitch * radians);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  let renderer;
  let spherical = true;
  let yaw,
    pitch,
    zoom,
    requested = 0;
  let explored = false;
  let scene = scenes[0];
  let frame = 0;

  function render() {
    if (frame || canvas.hidden) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (canvas.hidden) return;
      renderer.draw(yaw, pitch, zoom);
      get("#zoom-in").disabled = zoom >= 3;
      get("#zoom-out").disabled = zoom <= 0.72;
    });
  }

  function projection(enabled) {
    spherical = enabled && Boolean(renderer);
    canvas.hidden = !spherical;
    image.hidden = spherical;
    modes.hidden = !renderer;
    hint.hidden = explored || !spherical;
    get("#sphere").setAttribute("aria-pressed", spherical);
    get("#flat").setAttribute("aria-pressed", !spherical);
    stage.querySelectorAll(".perspective").forEach((button) => (button.hidden = !spherical));
    render();
  }

  function reset() {
    yaw = Number(scene.dataset.yaw);
    pitch = Number(scene.dataset.pitch);
    zoom = 1;
    render();
  }

  function showImage() {
    notice.hidden = true;
    if (renderer === undefined) {
      try {
        renderer = sphereRenderer();
      } catch (error) {
        renderer = null;
      }
    }
    if (renderer) {
      try {
        renderer.load();
      } catch (error) {
        renderer = null;
      }
    }
    reset();
    projection(spherical);
  }

  function message(text) {
    notice.textContent = text;
    notice.hidden = false;
  }

  image.onload = showImage;
  image.onerror = () => message("This panorama could not load. Select another scene.");
  if (image.complete && image.naturalWidth) showImage();

  scenes.forEach((link, index) => {
    link.addEventListener("click", async (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const token = ++requested;
      const next = new Image();
      next.src = link.href;
      const timer = setTimeout(() => {
        if (token === requested) message("Loading panorama…");
      }, 180);
      try {
        await next.decode();
        if (token !== requested) return;
        scene.removeAttribute("aria-current");
        scene = link;
        scene.setAttribute("aria-current", "true");
        get(".count").textContent = [index + 1, scenes.length].map((v) => String(v).padStart(2, "0")).join(" / ");
        get("#scene-name").textContent = link.textContent.trim();
        image.alt = scene.dataset.alt;
        canvas.setAttribute("aria-label", link.textContent.trim() + ". " + image.alt);
        if (image.src === next.src) reset();
        else image.src = next.src;
        notice.hidden = true;
      } catch (error) {
        if (token === requested) message("This panorama could not load. Please try again.");
      } finally {
        clearTimeout(timer);
      }
    });
  });

  function move(dx, dy) {
    explored = true;
    hint.hidden = true;
    yaw = (yaw + dx) % 360;
    pitch = clamp(pitch + dy, -90, 90);
    render();
  }

  function magnify(factor) {
    zoom = clamp(zoom * factor, 0.72, 3);
    render();
  }

  let drag;
  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const sensitivity = 100 / (zoom * Math.max(canvas.clientHeight, canvas.clientWidth * 0.56));
    move((drag.x - event.clientX) * sensitivity, (event.clientY - drag.y) * sensitivity);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener("lostpointercapture", () => {
    drag = null;
  });
  canvas.addEventListener("keydown", (event) => {
    const step = 6 / zoom;
    const actions = {
      ArrowLeft: () => move(-step, 0),
      ArrowRight: () => move(step, 0),
      ArrowUp: () => move(0, step),
      ArrowDown: () => move(0, -step),
      Home: reset,
      "+": () => magnify(1.25),
      "=": () => magnify(1.25),
      "-": () => magnify(0.8),
    };
    if (Object.hasOwn(actions, event.key)) {
      event.preventDefault();
      actions[event.key]();
    }
  });
  get("#zoom-in").onclick = () => magnify(1.25);
  get("#zoom-out").onclick = () => magnify(0.8);
  get("#reset").onclick = reset;
  get("#flat").onclick = () => projection(false);
  get("#sphere").onclick = () => projection(true);
  get(".tools").hidden = false;
  canvas.setAttribute("aria-label", scene.textContent.trim() + ". " + image.alt);
  new ResizeObserver(render).observe(stage);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    renderer = null;
    projection(false);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    renderer = undefined;
    spherical = true;
    showImage();
  });

  function setFullscreenIcon() {
    const active = document.fullscreenElement === stage || stage.classList.contains("expanded");
    fullscreen.title = active ? "Exit fullscreen" : "Enter fullscreen";
    fullscreen.setAttribute("aria-label", fullscreen.title);
    fullscreen.querySelector("path").setAttribute("d", active ? "M10 4v6H4m10-6v6h6m-6 10v-6h6M4 14h6v6" : "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6");
  }
  document.addEventListener("fullscreenchange", setFullscreenIcon);
  fullscreen.onclick = async () => {
    if (document.fullscreenElement === stage) return document.exitFullscreen();
    if (document.fullscreenEnabled && !stage.classList.contains("expanded")) {
      try {
        await stage.requestFullscreen();
        return;
      } catch (error) {
        /* Fall back to the viewport. */
      }
    }
    stage.classList.toggle("expanded");
    setFullscreenIcon();
  };
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && stage.classList.contains("expanded")) fullscreen.click();
  });

  function studyImage(name) {
    return "./media/" + name + ".webp";
  }

  function setupStudy(section) {
    const find = (selector) => section.querySelector(selector);
    const split = find(".split");
    const slider = find("input");
    const left = find(".left");
    const right = find(".right");
    const variant = find(".variant");
    const reference = find(".reference");
    const mode = find(".side-by-side");
    const caption = find("figcaption");
    let request = 0;

    function moveDivider() {
      const cut = Number(slider.value);
      split.style.setProperty("--cut", cut + "%");
      slider.setAttribute("aria-valuetext", cut + "% " + left.textContent + ", " + (100 - cut) + "% " + right.textContent);
      left.hidden = variant.hidden || (!slider.hidden && cut < 10);
      right.hidden = !slider.hidden && cut > 90;
    }

    function describe() {
      const scene = find('.pair-select [aria-pressed="true"]').textContent.trim();
      slider.setAttribute("aria-label", scene + " comparison divider");
      if (variant.hidden) {
        caption.textContent = scene + " · Reference at " + right.textContent + ". Select another color weight to compare.";
        return;
      }
      caption.textContent =
        scene +
        " · " +
        (slider.hidden ? left.textContent + " and " + right.textContent : "Drag the divider or use the arrow keys to compare the panoramas.");
    }

    function updateMode() {
      mode.disabled = variant.hidden;
      const paired = !variant.hidden && mode.getAttribute("aria-pressed") === "true";
      split.toggleAttribute("data-paired", paired);
      slider.hidden = paired || variant.hidden;
      find(".divider").hidden = slider.hidden;
      moveDivider();
      if (!split.matches("[aria-busy], [data-error]")) describe();
    }

    function select(button) {
      button.parentElement.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", item === button));
    }

    async function compare() {
      const study = find('.study-select [aria-pressed="true"]').dataset.study;
      section.querySelectorAll("[data-for]").forEach((item) => {
        item.hidden = !item.dataset.for.split(" ").includes(study);
      });
      const scene = find('.pair-select [aria-pressed="true"]:not([hidden])') || find(".pair-select button:not([hidden])");
      select(scene);
      const setting = find('.values:not([hidden]) [aria-pressed="true"]');
      const value = setting ? setting.textContent.trim() : "";
      const referenceOnly = study === "lambda" && value === "1.5";
      const labels = {
        independent: ["Independent noise", "Full method"],
        "no-residual": ["No correction", "Full method"],
        rgb: ["RGB averaging", "Screened Poisson"],
        views: [value + " views", "89 views"],
        rings: ["Latitude rings", "Fibonacci lattice"],
        lambda: ["λ = " + value, "λ = 1.5"],
      };
      const name = scene.dataset.scene;
      section.querySelectorAll("[data-example]").forEach((example) => {
        example.hidden = example.dataset.example !== name;
      });
      const prefix = study === "rgb" ? "" : "ablations/";
      const file = prefix + name + "-" + study + (value ? "-" + Number(value) : "");

      // A later selection may finish first. Only display a complete, matching pair.
      const id = ++request;
      split.setAttribute("aria-busy", "true");
      split.removeAttribute("data-error");
      caption.textContent = "Loading comparison…";
      variant.loading = reference.loading = "eager";
      if (!referenceOnly) variant.src = studyImage(file);
      reference.src = studyImage(name);
      try {
        await Promise.all(referenceOnly ? [reference.decode()] : [variant.decode(), reference.decode()]);
      } catch (error) {
        if (id === request) {
          split.removeAttribute("aria-busy");
          split.setAttribute("data-error", "");
          caption.textContent = "Could not load the comparison. Select a scene to retry.";
        }
        return;
      }
      if (id !== request) return;
      variant.hidden = referenceOnly;
      left.textContent = labels[study][0];
      right.textContent = labels[study][1];
      variant.alt = scene.textContent.trim() + " · " + left.textContent;
      reference.alt = scene.textContent.trim() + " · " + right.textContent;
      split.removeAttribute("aria-busy");
      updateMode();
    }

    slider.oninput = moveDivider;
    mode.onclick = () => {
      mode.setAttribute("aria-pressed", !slider.hidden);
      updateMode();
    };
    section.querySelectorAll('[role="group"] button').forEach((button) => {
      button.onclick = () => {
        select(button);
        compare();
      };
    });
    find(".study-select").hidden = false;
    find(".study-controls").hidden = false;
    updateMode();
  }

  document.querySelectorAll(".study").forEach(setupStudy);
})();

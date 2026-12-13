/*!
 * 613 Webring — embeddable widget
 * -------------------------------------------------------------------------
 * Drop this on your site to join the loop:
 *
 *   <div id="webring-613"></div>
 *   <script src="https://www.613webring.ca/widget.js" defer></script>
 *
 * The widget figures out which ring it belongs to from its own <script src>,
 * so it always points back to the right place. It renders inside a Shadow DOM
 * so it can't clash with — or be clobbered by — your site's styles.
 *
 * Optional <script> attributes:
 *   data-target="#some-element"   where to mount (default: #webring-613, else <body>)
 *   data-theme="light" | "dark" | "auto"   (default: auto)
 *   data-label="613 Webring"      visible center text; the accessible name includes it
 *   data-size="large"              opt-in 44px targets (default stays the compact pill)
 */
(function () {
  "use strict";

  var me =
    document.currentScript ||
    (function () {
      var s = document.getElementsByTagName("script");
      for (var i = s.length - 1; i >= 0; i--) {
        if (s[i].src && /(?:^|\/)widget(?:\/v\d+)?\.js(\?|#|$)/.test(s[i].src)) return s[i];
      }
      return null;
    })();

  var base = "";
  try {
    base = new URL(me.src, location.href).origin;
  } catch (e) {
    base = "";
  }

  var origin = location.origin;
  var theme = (me && me.getAttribute("data-theme")) || "auto";
  var label = (me && me.getAttribute("data-label")) || "613 Webring";
  var targetSel = me && me.getAttribute("data-target");
  var large = me && me.getAttribute("data-size") === "large";

  function hop(dir) {
    return base + "/nav?dir=" + dir + "&site=" + encodeURIComponent(origin);
  }

  // Constructable stylesheets are not blocked by a strict style-src.
  // The style element is the fallback, mainly for Safari before 16.4.
  function applyStyles(root, css) {
    if (root.adoptedStyleSheets && typeof CSSStyleSheet === "function") {
      try {
        var sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        root.adoptedStyleSheets = [sheet];
        return;
      } catch (e) {
        // fall through to <style>
      }
    }
    var style = document.createElement("style");
    style.textContent = css;
    if (me && me.nonce) style.nonce = me.nonce;
    if (root.firstChild) root.insertBefore(style, root.firstChild);
    else root.appendChild(style);
  }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] != null) {
          node.setAttribute(key, attrs[key]);
        }
      }
    }
    if (text != null) node.appendChild(document.createTextNode(text));
    return node;
  }

  function mount() {
    var host = document.createElement("div");
    host.className = "webring-613-host";

    var target =
      (targetSel && document.querySelector(targetSel)) ||
      document.getElementById("webring-613");
    if (target) {
      target.appendChild(host);
    } else {
      document.body.appendChild(host);
    }

    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;

    var dark =
      theme === "dark" ||
      (theme === "auto" &&
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);

    var bg = dark ? "#111111" : "#ffffff";
    var fg = dark ? "#f0f0f0" : "#080808";
    var muted = dark ? "#bebebe" : "#4a4a4a";
    var border = dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.1)";
    var hoverBg = dark ? "#1a1a1a" : "#f0f0f0";
    var shadow = dark
      ? "0 4px 20px rgba(0,0,0,0.45)"
      : "0 4px 16px rgba(0,0,0,0.08)";

    var css =
      ".wr{box-sizing:border-box;display:inline-flex;align-items:center;gap:.15rem;" +
      "font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;" +
      "background:" +
      bg +
      ";color:" +
      fg +
      ";border:1px solid " +
      border +
      ";border-radius:999px;padding:.28rem .35rem;box-shadow:" +
      shadow +
      ";font-size:13px;line-height:1;max-width:100%}" +
      ".wr a{display:inline-flex;align-items:center;gap:.35rem;text-decoration:none;color:inherit;" +
      "padding:.38rem .55rem;border-radius:999px;transition:background .15s ease,color .15s ease}" +
      ".wr a:hover{background:" +
      hoverBg +
      ";color:" +
      fg +
      "}" +
      ".wr a:focus-visible{outline:2px solid " +
      fg +
      ";outline-offset:2px}" +
      "@media (prefers-reduced-motion:reduce){.wr a{transition:none}}" +
      ".wr.lg{padding:1px;white-space:nowrap}" +
      ".wr.lg a{box-sizing:border-box;justify-content:center;min-width:44px;min-height:44px}" +
      ".wr.lg a:focus-visible{outline-offset:-2px}" +
      // Member sites do not load this font. ui-monospace paints first on
      // Apple. A local JetBrains Mono still wins where that generic is missing.
      ".wr .arrow{font-family:ui-monospace,'JetBrains Mono',monospace;font-size:12px;font-weight:600;letter-spacing:.02em;color:" +
      muted +
      "}" +
      ".wr .arrow:hover{color:" +
      fg +
      "}" +
      ".wr .mid{font-weight:600;letter-spacing:-.01em;padding-inline:.15rem .25rem;min-width:0}" +
      ".wr .mid span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}" +
      // Same as .arrow: ui-monospace paints first on Apple, and a local
      // JetBrains Mono still wins where that generic is missing.
      ".wr .mid b{font-family:ui-monospace,'JetBrains Mono',monospace;font-weight:700}" +
      ".wr .dice{font-family:ui-monospace,monospace;font-size:13px;color:" +
      muted +
      "}" +
      ".wr .dice:hover{color:" +
      fg +
      "}" +
      ".wr .mark{display:block;flex-shrink:0;width:22px;height:22px;object-fit:contain}";

    var ringName = label;
    var nav = el("nav", {
      class: large ? "wr lg" : "wr",
      "aria-label": ringName
    });

    var prevName = "Previous site: " + ringName;
    var prev = el("a", {
      class: "arrow",
      href: hop("prev"),
      title: prevName,
      "aria-label": prevName,
      rel: "noopener"
    });
    prev.appendChild(el("span", { "aria-hidden": "true" }, "\u2190"));

    var homeName = ringName + " home (opens in a new tab)";
    var mid = el("a", {
      class: "mid",
      href: base || "/",
      title: homeName,
      "aria-label": homeName,
      rel: "noopener",
      target: "_blank"
    });
    mid.appendChild(
      el("img", {
        class: "mark",
        src: base + "/bco-logo.png",
        width: "22",
        height: "22",
        alt: "",
        decoding: "async"
      })
    );
    var caption = document.createElement("span");
    if (ringName === "613" || ringName.indexOf("613 ") === 0) {
      caption.appendChild(el("b", null, "613"));
      caption.appendChild(document.createTextNode(ringName.substring(3)));
    } else {
      caption.appendChild(document.createTextNode(ringName));
    }
    mid.appendChild(caption);

    var randomName = "Random site: " + ringName;
    var random = el("a", {
      class: "dice",
      href: hop("random"),
      title: randomName,
      "aria-label": randomName,
      rel: "noopener"
    });
    random.appendChild(el("span", { "aria-hidden": "true" }, "\u23ce"));

    var nextName = "Next site: " + ringName;
    var next = el("a", {
      class: "arrow",
      href: hop("next"),
      title: nextName,
      "aria-label": nextName,
      rel: "noopener"
    });
    next.appendChild(el("span", { "aria-hidden": "true" }, "\u2192"));

    nav.appendChild(prev);
    nav.appendChild(mid);
    nav.appendChild(random);
    nav.appendChild(next);

    root.appendChild(nav);
    applyStyles(root, css);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();

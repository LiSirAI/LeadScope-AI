/* LeadScope AI website tracker.
 * No cookies or storage are accessed until explicit consent is granted.
 * The host website must dispatch: window.dispatchEvent(new CustomEvent("leadscope:consent", { detail: { granted: true } }))
 */
(() => {
  const script = document.currentScript;
  const siteKey = script?.getAttribute("data-site-key");
  if (!siteKey) return;

  let started = false;
  const endpoint = new URL("/api/track", script.src).toString();

  const readOrCreate = (key, make) => {
    let value = sessionStorage.getItem(key);
    if (!value) {
      value = make();
      sessionStorage.setItem(key, value);
    }
    return value;
  };

  const send = async (eventType) => {
    if (!started) return;
    try {
      const anonymousId = readOrCreate("leadscope_visitor", () =>
        "ls-" + crypto.randomUUID()
      );
      const sessionId = readOrCreate("leadscope_session", () => crypto.randomUUID());
      const params = new URLSearchParams(location.search);
      const payload = {
        siteKey,
        anonymousId,
        sessionId,
        eventType,
        pagePath: location.pathname,
        source: params.get("utm_source"),
        medium: params.get("utm_medium"),
        campaign: params.get("utm_campaign"),
        consentGranted: true
      };
      await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true
      });
    } catch {
      // Analytics failures must never interrupt the host website.
    }
  };

  window.addEventListener("leadscope:consent", (event) => {
    if (event.detail?.granted === true && !started) {
      started = true;
      send("page_view");
    }
    if (event.detail?.granted === false) {
      started = false;
      try {
        sessionStorage.removeItem("leadscope_visitor");
        sessionStorage.removeItem("leadscope_session");
      } catch {
        // Storage may be unavailable in strict privacy modes.
      }
    }
  });

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (started && target instanceof Element && target.closest("[data-leadscope-track]")) {
      send("click");
    }
  });
})();

/* LeadScope AI website tracker.
 * Storage and tracking start only after explicit visitor consent.
 * The host website must dispatch leadscope:consent with { granted: true|false }.
 */
(() => {
  const script = document.currentScript;
  const siteKey = script?.getAttribute("data-site-key");
  if (!siteKey) return;

  let started = false;
  let lastPath = location.pathname + location.search;
  let activeSince = 0;
  let accumulatedMs = 0;
  let heartbeatTimer = null;

  const endpoint = new URL("/api/track", script.src).toString();
  const withdrawalEndpoint = new URL("/api/track/withdraw", script.src).toString();
  const visitorStorageKey = "leadscope_visitor";
  const sessionStorageKey = "leadscope_session";

  const createId = () => {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 3 | 8)).toString(16);
    });
  };

  const readOrCreate = (storage, key, make) => {
    let value = storage.getItem(key);
    if (!value) {
      value = make();
      storage.setItem(key, value);
    }
    return value;
  };

  const attribution = () => {
    const params = new URLSearchParams(location.search);
    const utmSource = params.get("utm_source");
    const utmMedium = params.get("utm_medium");
    const utmCampaign = params.get("utm_campaign");
    let source = utmSource;
    let medium = utmMedium;

    if (!source && document.referrer) {
      try {
        const referrer = new URL(document.referrer);
        if (referrer.hostname && referrer.hostname !== location.hostname) {
          source = referrer.hostname;
          medium = medium || "referral";
        }
      } catch {
        // Ignore malformed referrer values.
      }
    }

    return { source, medium, campaign: utmCampaign };
  };

  const send = async (eventType, pagePath = location.pathname, activeSeconds = 0) => {
    if (!started) return;
    try {
      const anonymousId = readOrCreate(window.localStorage, visitorStorageKey, createId);
      const sessionId = readOrCreate(window.sessionStorage, sessionStorageKey, createId);
      const tags = attribution();
      await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteKey,
          anonymousId,
          sessionId,
          eventType,
          pagePath: pagePath.slice(0, 500),
          source: tags.source,
          medium: tags.medium,
          campaign: tags.campaign,
          consentGranted: true,
          activeSeconds
        }),
        keepalive: true
      });
    } catch {
      // Tracking failures must never interrupt the host website.
    }
  };

  const flushActiveTime = () => {
    if (!started) return;
    if (activeSince) {
      accumulatedMs += Math.max(0, performance.now() - activeSince);
      activeSince = performance.now();
    }
    const seconds = Math.min(30, Math.floor(accumulatedMs / 1000));
    if (seconds > 0) {
      accumulatedMs -= seconds * 1000;
      send("heartbeat", location.pathname, seconds);
    }
  };

  const startActiveClock = () => {
    if (!started || document.visibilityState !== "visible" || activeSince) return;
    activeSince = performance.now();
    if (heartbeatTimer === null) {
      heartbeatTimer = window.setInterval(flushActiveTime, 30000);
    }
  };

  const stopActiveClock = (flush = true) => {
    if (activeSince) {
      accumulatedMs += Math.max(0, performance.now() - activeSince);
      activeSince = 0;
    }
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (flush && started) {
      const seconds = Math.min(30, Math.floor(accumulatedMs / 1000));
      if (seconds > 0) {
        accumulatedMs -= seconds * 1000;
        send("heartbeat", location.pathname, seconds);
      }
    } else {
      accumulatedMs = 0;
    }
  };

  const trackCurrentPage = () => {
    const currentPath = location.pathname + location.search;
    if (currentPath === lastPath) return;
    flushActiveTime();
    lastPath = currentPath;
    send("page_view", location.pathname);
  };

  window.addEventListener("leadscope:consent", (event) => {
    if (event.detail?.granted === true && !started) {
      try {
        const anonymousId = readOrCreate(window.localStorage, visitorStorageKey, createId);
        const sessionId = readOrCreate(window.sessionStorage, sessionStorageKey, createId);
        started = true;
        window.LeadScopeAI = {
          getContext: () => started ? { visitorId: anonymousId, sessionId } : null,
          track: () => { if (started) send("click", location.pathname); }
        };
        lastPath = location.pathname + location.search;
        send("page_view", location.pathname);
        startActiveClock();
      } catch {
        // Storage can be blocked by browser privacy settings; never disrupt the host site.
        started = false;
        stopActiveClock(false);
        window.LeadScopeAI = undefined;
      }
    }

    if (event.detail?.granted === false) {
      // Capture the current identifiers only to erase this visitor's stored analytics history.
      let anonymousId = null;
      let sessionId = null;
      try {
        anonymousId = window.localStorage.getItem(visitorStorageKey);
        sessionId = window.sessionStorage.getItem(sessionStorageKey);
      } catch {
        // Storage may be unavailable in strict privacy modes.
      }

      // Stop all tracking before sending the separate deletion request.
      started = false;
      stopActiveClock(false);
      window.LeadScopeAI = undefined;

      if (anonymousId && sessionId) {
        try {
          fetch(withdrawalEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ siteKey, anonymousId, sessionId }),
            keepalive: true
          }).catch(() => {
            // The configured retention period remains a fallback if the browser is offline.
          });
        } catch {
          // A privacy request must never interrupt the host website.
        }
      }

      try {
        window.localStorage.removeItem(visitorStorageKey);
        window.sessionStorage.removeItem(sessionStorageKey);
      } catch {
        // Storage may be unavailable in strict privacy modes.
      }
    }
  });

  // A consent withdrawal in another tab clears the shared visitor ID in localStorage.
  // Stop this tab immediately as well, so it cannot recreate the visitor record.
  window.addEventListener("storage", (event) => {
    if (event.key === visitorStorageKey && event.newValue === null && started) {
      started = false;
      stopActiveClock(false);
      window.LeadScopeAI = undefined;
      try {
        window.sessionStorage.removeItem(sessionStorageKey);
      } catch {
        // Storage may be unavailable in strict privacy modes.
      }
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") stopActiveClock();
    else startActiveClock();
  });
  window.addEventListener("pagehide", () => stopActiveClock());
  window.addEventListener("pageshow", () => startActiveClock());

  window.addEventListener("popstate", trackCurrentPage);
  window.addEventListener("hashchange", trackCurrentPage);

  const originalPushState = history.pushState;
  history.pushState = function (...args) {
    const result = originalPushState.apply(this, args);
    trackCurrentPage();
    return result;
  };

  const originalReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const result = originalReplaceState.apply(this, args);
    trackCurrentPage();
    return result;
  };

  document.addEventListener("click", (event) => {
    if (!started || !event.isTrusted || !(event.target instanceof Element)) return;
    const target = event.target;
    const explicitlyTracked = target.closest("[data-leadscope-track]");
    const link = target.closest("a[href]");
    let externalLink = false;
    if (link) {
      try {
        const destination = new URL(link.href, location.href);
        externalLink = (destination.protocol === "https:" || destination.protocol === "http:") && destination.origin !== location.origin;
      } catch {
        externalLink = false;
      }
    }
    if (explicitlyTracked || externalLink) send("click", location.pathname);
  });

  // Record form intent only. Never inspect or transmit form values or field names.
  document.addEventListener("submit", (event) => {
    if (started && event.isTrusted) send("click", location.pathname);
  }, true);
})();

document.querySelector("[data-event]")?.addEventListener("click", ({ currentTarget }) => {
  window.posthog?.capture?.("event_opened", { event_id: currentTarget.dataset.event });
});
// CloudFront forwards query parameters but strips the browser's privacy headers.
const calendar = document.querySelector("[data-calendar]");
if (calendar && (navigator.doNotTrack === "1" || navigator.globalPrivacyControl)) calendar.href += "&dnt=1";

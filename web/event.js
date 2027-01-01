document.querySelector("[data-event]")?.addEventListener("click", ({ currentTarget }) => {
  window.posthog?.capture?.("event_opened", { event_id: currentTarget.dataset.event });
});

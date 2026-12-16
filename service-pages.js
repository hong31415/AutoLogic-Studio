// Keep the report workspace mounted so that switching pages does not interrupt a run.
function createServicePages() {
  const pages = document.getElementById("servicePages");
  const shell = document.querySelector(".app-shell");
  const apiPage = document.getElementById("apiSettingsPage");
  const homeTitle = document.title;
  let route = "";
  let origin = null;
  let apiLoad = null;
  let apiOrigin = "";
  let scrollPosition = 0;

  function navigate(path) {
    if (IS_GITHUB_PAGES || route === path) return;
    const depth = route ? history.state?.serviceDepth : 0;
    history.pushState({ serviceDepth: depth == null ? null : depth + 1, parent: route }, "", "#/" + path);
    render();
  }

  function backToSources(target) {
    const parent = history.state?.parent;
    const fallback = /^evidence\/(new|edit)/.test(route) ? "evidence/supplemental" : "evidence/builtin";
    const path = typeof target === "string" ? target :
      ["evidence","evidence/builtin","evidence/supplemental"].includes(parent) ? parent : fallback;
    if (parent === path) history.back();
    else navigate(path);
  }

  function close() {
    const depth = history.state?.serviceDepth;
    if (depth) history.go(-depth);
    else {
      history.replaceState(null, "", location.pathname + location.search);
      render();
    }
  }

  function discardApiForm() {
    apiEditor.discard();
    els.apiSettingsForm.reset();
    els.apiSettingsForm.querySelectorAll('input[type="password"]').forEach((input) => { input.value = ""; });
    apiLoad = null;
  }

  function render() {
    const match = location.hash.match(/^#\/(api(?:\/embedding|\/evidence(?:\/[\w-]+)?)?|evidence(?:\/[\w-]+){0,2})$/);
    const next = match?.[1] || "";
    if (next === route) return;
    const previous = route;
    route = next;
    const listing = path => ["evidence","evidence/builtin","evidence/supplemental"].includes(path);
    if (listing(previous)) scrollPosition = listing(next) ? 0 : pages.scrollTop;
    if (previous.startsWith("evidence")) evidenceSources.leave();
    if (!route) {
      pages.hidden = true;
      shell.inert = false;
      document.title = homeTitle;
      discardApiForm();
      origin?.focus({ preventScroll: true });
      origin = null;
      scrollPosition = 0;
      return;
    }
    if (!previous) {
      origin = document.activeElement;
      document.getElementById("landingCover").hidden = true;
      document.body.classList.remove("landing-active");
      shell.inert = true;
      pages.hidden = false;
    }
    const [section, action, id] = route.split("/");
    const isApi = section === "api";
    pages.querySelectorAll("[data-section]").forEach((link) => {
      if (link.dataset.section === section) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    apiPage.hidden = !isApi;
    els.externalEvidence.hidden = isApi;
    pages.scrollTop = 0;
    if (isApi) {
      if (!previous.startsWith("api")) apiOrigin = previous;
      apiEditor.show(action || "generation", id);
      apiLoad ||= loadApiSettings();
    } else {
      evidenceSources.show(action, id, listing(previous)).then(() => {
        if (route === next && listing(next) && previous && !pages.scrollTop) pages.scrollTop = scrollPosition;
      });
    }
    const heading = document.getElementById(isApi ? "apiPageTitle" : "externalEvidenceTitle");
    document.title = heading.textContent + " · " + homeTitle;
    if (isApi || !["new", "edit"].includes(action)) heading.focus({ preventScroll: true });
  }

  function bind() {
    if (IS_GITHUB_PAGES) return;
    document.getElementById("backToStudio").addEventListener("click", close);
    document.getElementById("retryApiSettings").addEventListener("click", () => {
      apiLoad = loadApiSettings();
    });
    els.cancelApiSettings.addEventListener("click", () => {
      discardApiForm();
      if (apiOrigin.startsWith("evidence")) navigate(apiOrigin);
      else close();
    });
    pages.addEventListener("click", (event) => {
      const link = event.target.closest('a[href^="#/"]');
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(link.hash.slice(2));
    });
    window.addEventListener("hashchange", render);
    render();
  }

  function localize() {
    if (!route) return;
    const heading = document.getElementById(route.startsWith("api") ? "apiPageTitle" : "externalEvidenceTitle");
    document.title = heading.textContent + " · " + homeTitle;
  }
  return { bind, navigate, close, backToSources, localize };
}

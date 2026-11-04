/* Small capability fallbacks; application state still lives in the shared modules. */
(function () {
  if (!Element.prototype.replaceChildren) {
    Element.prototype.replaceChildren = function () {
      // Keep node references so existing children can be moved after clearing.
      var nodes = Array.prototype.slice.call(arguments);
      while (this.firstChild) this.removeChild(this.firstChild);
      for (var i = 0; i < nodes.length; i++) {
        this.appendChild(typeof nodes[i] === "string" ? document.createTextNode(nodes[i]) : nodes[i]);
      }
    };
  }
  if (!document.addEventListener) return;
  document.addEventListener("keydown", function (event) {
    if (event.key === "Tab") document.documentElement.classList.add("keyboard-focus");
  });
  function pointerFocus() { document.documentElement.classList.remove("keyboard-focus"); }
  document.addEventListener("mousedown", pointerFocus);
  document.addEventListener("touchstart", pointerFocus, { passive: true });
  document.addEventListener("DOMContentLoaded", function () {
    var flex = document.createElement("div");
    flex.style.cssText = "position:absolute;visibility:hidden;display:flex;flex-direction:column;row-gap:1px;";
    flex.appendChild(document.createElement("div")).style.height = "1px";
    flex.appendChild(document.createElement("div")).style.height = "1px";
    document.body.appendChild(flex);
    document.documentElement.classList.toggle("no-flex-gap", flex.scrollHeight !== 3);
    document.body.removeChild(flex);
    if (window.CSS && CSS.supports("aspect-ratio", "1")) return;
    document.documentElement.classList.add("legacy-sizing");
    var halo = document.querySelector(".record-halo");
    if (!halo) return;
    function sizeRecord() {
      var bounds = halo.getBoundingClientRect();
      if (bounds.width && bounds.height) halo.style.setProperty("--vinyl-size", Math.floor(Math.min(bounds.width * .9, bounds.height, 370)) + "px");
    }
    if (window.ResizeObserver) new ResizeObserver(sizeRecord).observe(halo);
    window.addEventListener("resize", sizeRecord);
    sizeRecord();
  });
})();

(function () {
	"use strict";

	const hoverCapable = window.matchMedia("(hover: hover) and (pointer: fine)");
	let tip = null;
	let hideTimer = null;

	const style = document.createElement("style");

	style.textContent = [
		".fn-tooltip {",
		"	position: absolute;",
		"	z-index: 2000;",
		"	max-width: min(26rem, calc(100vw - 16px));",
		"	padding: 0.6rem 0.85rem;",
		"	border: 1px solid rgba(255, 255, 255, 0.2);",
		"	border-radius: 0.5rem;",
		"	background: rgba(12, 12, 14, 0.96);",
		"	box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5);",
		"	color: #fff;",
		"	font-size: 0.9rem;",
		"	line-height: 1.5;",
		"	text-align: left;",
		"}",
		".fn-tooltip[hidden] { display: none; }",
		".fn-tooltip p { margin: 0; }",
		".fn-tooltip p + p { margin-top: 0.5rem; }",
		".fn-tooltip a { color: var(--california-gold, #fdb515); }"
	].join("\n");
	document.head.appendChild(style);

	function ensureTip() {
		if (tip) {
			return tip;
		}

		tip = document.createElement("div");
		tip.className = "fn-tooltip";
		tip.setAttribute("role", "tooltip");
		tip.hidden = true;
		tip.addEventListener("mouseenter", cancelHide);
		tip.addEventListener("mouseleave", scheduleHide);
		document.body.appendChild(tip);

		return tip;
	}

	function cancelHide() {
		clearTimeout(hideTimer);
	}

	function hide() {
		cancelHide();

		if (tip) {
			tip.hidden = true;
		}
	}

	function scheduleHide() {
		cancelHide();
		hideTimer = setTimeout(hide, 150);
	}

	function show(ref, container) {
		const target = container.querySelector("#" + CSS.escape(decodeURIComponent(ref.getAttribute("href").slice(1))));

		if (!target) {
			return;
		}

		const content = target.cloneNode(true);

		content.querySelectorAll("[data-footnote-backref]").forEach(function (backref) {
			backref.remove();
		});
		content.querySelectorAll("[id]").forEach(function (node) {
			node.removeAttribute("id");
		});

		const box = ensureTip();

		cancelHide();
		box.replaceChildren(...content.childNodes);
		box.hidden = false;
		box.style.left = "0px";
		box.style.top = "0px";

		const rect = ref.getBoundingClientRect();
		const width = box.offsetWidth;
		const height = box.offsetHeight;
		const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
		let top = rect.top - height - 8;

		if (top < 8) {
			top = rect.bottom + 8;
		}

		box.style.left = (left + window.scrollX) + "px";
		box.style.top = (top + window.scrollY) + "px";
	}

	window.footnoteTooltips = function (container) {
		hide();

		container.querySelectorAll("a[data-footnote-ref]").forEach(function (ref) {
			ref.addEventListener("mouseenter", function () {
				if (hoverCapable.matches) {
					show(ref, container);
				}
			});
			ref.addEventListener("focus", function () {
				show(ref, container);
			});
			ref.addEventListener("mouseleave", scheduleHide);
			ref.addEventListener("blur", scheduleHide);
		});
	};

	document.addEventListener("keydown", function (event) {
		if (event.key === "Escape") {
			hide();
		}
	});
}());

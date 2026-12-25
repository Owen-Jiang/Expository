(function () {
	"use strict";

	const body = document.body;
	const mount = document.getElementById("gitbook");

	if (!mount) {
		return;
	}

	const course = {
		code: body.dataset.course || "Notes",
		name: body.dataset.name || "",
		term: body.dataset.term || "",
		school: body.dataset.school || ""
	};
	const base = new URL("./", location.href);
	const cache = new Map();
	let pages = [];
	let items = [];
	let activePath = null;
	let renderToken = 0;

	/* ---------- helpers ---------- */

	function el(tag, className, text) {
		const node = document.createElement(tag);

		if (className) {
			node.className = className;
		}

		if (text !== undefined) {
			node.textContent = text;
		}

		return node;
	}

	function escapeHtml(text) {
		return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	}

	function slugify(text) {
		return text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-");
	}

	function isExternal(href) {
		return /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
	}

	function routeFromHash() {
		const hash = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
		return hash || (pages.length ? pages[0].path : null);
	}

	function pageUrl(path) {
		return new URL(path, base);
	}

	/* ---------- TOC.md ---------- */

	function parseSummary(text) {
		const parsed = [];
		let stack = [];

		text.split("\n").forEach(function (line) {
			let match = /^##\s+(.+?)\s*$/.exec(line);

			if (match) {
				parsed.push({ type: "group", title: match[1] });
				stack = [];
				return;
			}

			match = /^(\s*)[*+-]\s+\[([^\]]+)\]\(([^)\s]+)\)/.exec(line);

			if (match) {
				const indent = match[1].replace(/\t/g, "    ").length;

				while (stack.length && stack[stack.length - 1] >= indent) {
					stack.pop();
				}

				parsed.push({ type: "page", title: match[2], path: match[3], depth: Math.min(stack.length, 2) });
				stack.push(indent);
			}
		});

		return parsed;
	}

	/* ---------- markdown ---------- */

	function fetchPage(path) {
		if (!cache.has(path)) {
			cache.set(path, fetch(pageUrl(path), { cache: "no-cache" }).then(function (response) {
				if (!response.ok) {
					throw new Error(response.status);
				}

				return response.text();
			}));
		}

		return cache.get(path);
	}

	// Math is swapped for placeholders so marked can't mangle _, *, \ inside it.
	function renderMarkdown(markdown) {
		if (!renderMarkdown.ready) {
			marked.use(markedFootnote());
			renderMarkdown.ready = true;
		}

		const math = [];
		const protectedText = markdown.replace(
			/(```[\s\S]*?```|`[^`\n]*`)|(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$)/g,
			function (whole, code, formula) {
				if (code) {
					return code;
				}

				math.push(formula);
				return "@@MATH" + (math.length - 1) + "@@";
			}
		).replace(
			/\{%\s*hint\s+style="(\w+)"\s*%\}([\s\S]*?)\{%\s*endhint\s*%\}/g,
			function (whole, style, inner) {
				return "\n<div class=\"gb-hint gb-hint-" + style + "\">\n\n" + inner.trim() + "\n\n</div>\n";
			}
		);

		return marked.parse(protectedText).replace(/@@MATH(\d+)@@/g, function (whole, index) {
			return escapeHtml(math[Number(index)]);
		});
	}

	function postProcess(article, path) {
		const url = pageUrl(path);
		const seen = new Map();

		article.querySelectorAll("h1, h2, h3, h4").forEach(function (heading) {
			if (heading.id) {
				return;
			}

			let id = slugify(heading.textContent);
			const count = seen.get(id) || 0;

			seen.set(id, count + 1);
			heading.id = count ? id + "-" + count : id;
		});

		article.querySelectorAll("a[href]").forEach(function (link) {
			const href = link.getAttribute("href");

			if (href.startsWith("#")) {
				link.addEventListener("click", function (event) {
					const target = document.getElementById(decodeURIComponent(href.slice(1)));

					if (target) {
						event.preventDefault();
						target.scrollIntoView({ behavior: "smooth" });
					}
				});
				return;
			}

			if (isExternal(href)) {
				link.target = "_blank";
				link.rel = "noopener noreferrer";
				return;
			}

			const resolved = new URL(href, url);

			if (resolved.pathname.endsWith(".md") && resolved.pathname.startsWith(base.pathname)) {
				link.setAttribute("href", "#/" + decodeURIComponent(resolved.pathname.slice(base.pathname.length)));
			} else {
				link.setAttribute("href", resolved.href);
			}
		});

		article.querySelectorAll("img[src], video[src], source[src]").forEach(function (media) {
			const src = media.getAttribute("src");

			if (!isExternal(src)) {
				media.setAttribute("src", new URL(src, url).href);
			}
		});

		if (window.renderMathInElement) {
			renderMathInElement(article, {
				delimiters: [
					{ left: "$$", right: "$$", display: true },
					{ left: "\\[", right: "\\]", display: true },
					{ left: "\\(", right: "\\)", display: false },
					{ left: "$", right: "$", display: false }
				],
				throwOnError: false
			});
		}

		if (window.footnoteTooltips) {
			footnoteTooltips(article);
		}
	}

	/* ---------- layout ---------- */

	const layout = el("div", "gb gb-layout");
	const sidebar = el("aside", "gb-panel gb-sidebar");
	const main = el("main", "gb-panel gb-main");
	const toc = el("aside", "gb-panel gb-toc");
	const toggle = el("button", "btn btn-outline-light btn-sm gb-toggle", "☰ Contents");
	const crumbs = el("div", "gb-crumbs");
	const article = el("article", "gb-article");
	const pager = el("nav", "gb-pager");
	const nav = el("nav");
	const search = el("input", "gb-search");
	const results = el("div");

	toggle.type = "button";
	search.type = "search";
	search.placeholder = "Search…   ( / )";
	search.setAttribute("aria-label", "Search these notes");
	pager.setAttribute("aria-label", "Page navigation");

	const back = el("a", "gb-back", "← notes");
	back.href = "../";

	const badges = el("div", "gb-badges");

	[course.school, course.term].forEach(function (label, index) {
		if (label) {
			badges.appendChild(el("span", "gb-badge" + (index === 0 ? " gb-badge-school" : ""), label));
		}
	});

	sidebar.append(back, el("h1", "gb-course-code", course.code), el("p", "gb-course-name", course.name), badges, search, nav, results);
	main.append(toggle, crumbs, article, pager);
	layout.append(sidebar, main, toc);
	mount.appendChild(layout);
	results.hidden = true;

	toggle.addEventListener("click", function () {
		sidebar.classList.toggle("open");
	});

	/* ---------- watermark title ---------- */

	const title = document.getElementById("title");

	if (title) {
		title.textContent = course.code + "  ";
		title.style.setProperty("--title-gradient", "var(--title-gradient-caltech)");
		title.style.setProperty("--title-animation", "gradient-right 6s linear infinite");
		title.style.setProperty("--title-shadow", "0 2px 8px rgba(0, 0, 0, 0.5)");
	}

	/* ---------- sidebar ---------- */

	function buildNav() {
		nav.textContent = "";

		items.forEach(function (item) {
			if (item.type === "group") {
				nav.appendChild(el("div", "gb-group", item.title));
				return;
			}

			const link = el("a", "gb-link", item.title);

			link.href = "#/" + item.path;
			link.dataset.depth = item.depth;
			link.dataset.path = item.path;
			nav.appendChild(link);
		});
	}

	function markActive(path) {
		nav.querySelectorAll(".gb-link").forEach(function (link) {
			const isActive = link.dataset.path === path;

			link.classList.toggle("active", isActive);

			if (isActive) {
				link.setAttribute("aria-current", "page");
				link.scrollIntoView({ block: "nearest" });
			} else {
				link.removeAttribute("aria-current");
			}
		});
	}

	/* ---------- table of contents ---------- */

	function buildToc() {
		toc.textContent = "";

		const headings = Array.from(article.querySelectorAll("h2, h3"));

		if (!headings.length) {
			toc.hidden = true;
			return;
		}

		toc.hidden = false;
		toc.appendChild(el("div", "gb-toc-title", "On this page"));

		headings.forEach(function (heading) {
			const link = el("a", "", heading.textContent);

			link.href = "#" + heading.id;
			link.dataset.level = heading.tagName.slice(1);
			link.addEventListener("click", function (event) {
				event.preventDefault();
				heading.scrollIntoView({ behavior: "smooth" });
			});
			toc.appendChild(link);
		});
	}

	function updateTocHighlight() {
		const links = Array.from(toc.querySelectorAll("a"));
		let current = null;

		links.forEach(function (link) {
			const heading = document.getElementById(link.getAttribute("href").slice(1));

			if (heading && heading.getBoundingClientRect().top < window.innerHeight * 0.3) {
				current = link;
			}
		});

		links.forEach(function (link) {
			link.classList.toggle("active", link === current);
		});
	}

	window.addEventListener("scroll", updateTocHighlight, { passive: true });

	/* ---------- pager ---------- */

	function buildPager(path) {
		pager.textContent = "";

		const index = pages.findIndex(function (page) {
			return page.path === path;
		});

		function pagerLink(page, className, label) {
			const link = el("a", className);

			link.href = "#/" + page.path;
			link.append(el("small", "", label), document.createTextNode(page.title));
			pager.appendChild(link);
		}

		if (index > 0) {
			pagerLink(pages[index - 1], "prev", "← Previous");
		}

		if (index > -1 && index < pages.length - 1) {
			pagerLink(pages[index + 1], "next", "Next →");
		}
	}

	/* ---------- routing ---------- */

	async function showPage(path) {
		const token = ++renderToken;

		activePath = path;
		markActive(path);
		sidebar.classList.remove("open");

		const entry = pages.find(function (page) {
			return page.path === path;
		});
		let markdown;

		try {
			markdown = await fetchPage(path);
		} catch (error) {
			if (token !== renderToken) {
				return;
			}

			cache.delete(path);
			article.innerHTML = "<h1>Couldn't load <code>" + escapeHtml(path) + "</code>.</h1>";
			pager.textContent = "";
			toc.hidden = true;
			return;
		}

		if (token !== renderToken) {
			return;
		}

		article.innerHTML = renderMarkdown(markdown);
		postProcess(article, path);

		crumbs.textContent = "";

		const notesLink = el("a", "", "Notes");

		notesLink.href = "../";
		crumbs.append(notesLink, " / " + course.code + (entry ? " / " + entry.title : ""));

				buildToc();
		buildPager(path);
		window.scrollTo(0, 0);
		updateTocHighlight();
	}

	function route() {
		const path = routeFromHash();

		if (path && path !== activePath) {
			showPage(path);
		}
	}

	window.addEventListener("hashchange", route);

	/* ---------- search ---------- */

	function snippet(text, query) {
		const index = text.toLowerCase().indexOf(query);
		const start = Math.max(0, index - 40);
		const clean = text.slice(start, index + query.length + 80).replace(/\s+/g, " ");

		return (start > 0 ? "…" : "") + clean + "…";
	}

	async function runSearch() {
		const query = search.value.trim().toLowerCase();

		if (!query) {
			nav.hidden = true;
			nav.hidden = false;
			results.hidden = true;
			return;
		}

		nav.hidden = true;
		results.hidden = false;

		const texts = await Promise.all(pages.map(function (page) {
			return fetchPage(page.path).catch(function () {
				return "";
			});
		}));

		if (search.value.trim().toLowerCase() !== query) {
			return;
		}

		results.textContent = "";

		let found = 0;

		pages.forEach(function (page, index) {
			const inTitle = page.title.toLowerCase().includes(query);
			const inBody = texts[index].toLowerCase().includes(query);

			if (!inTitle && !inBody) {
				return;
			}

			const link = el("a", "gb-link", page.title);

			link.href = "#/" + page.path;

			if (inBody) {
				link.appendChild(el("span", "gb-result-snippet", snippet(texts[index], query)));
			}

			results.appendChild(link);
			found += 1;
		});

		if (!found) {
			results.appendChild(el("div", "gb-empty", "No results for “" + search.value.trim() + "”."));
		}
	}

	search.addEventListener("input", runSearch);
	results.addEventListener("click", function () {
		search.value = "";
		runSearch();
	});

	document.addEventListener("keydown", function (event) {
		const tag = (event.target.tagName || "").toLowerCase();

		if (event.key === "/" && tag !== "input" && tag !== "textarea") {
			event.preventDefault();
			sidebar.classList.add("open");
			search.focus();
		} else if (event.key === "Escape" && document.activeElement === search) {
			search.value = "";
			search.blur();
			runSearch();
		}
	});

	/* ---------- boot ---------- */

	fetchPage("TOC.md").then(function (text) {
		items = parseSummary(text);
		pages = items.filter(function (item) {
			return item.type === "page";
		});
		buildNav();
		route();
	}).catch(function () {
		cache.delete("TOC.md");
		article.innerHTML = "<h1>Unable to load class table of contents.</h1>";
	});
}());

#!/usr/bin/env python3
"""Render the checked-in GitHub Pages site from its content and templates."""

import json
import re
from html import escape
from hashlib import sha256
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "site"
OUTPUT = ROOT / "docs"
CONTENT = json.loads((SOURCE / "content.json").read_text(encoding="utf-8"))
ANALYTICS_ID = CONTENT.get("google_analytics_id", "").strip()
if ANALYTICS_ID and not re.fullmatch(r"G-[A-Z0-9]+", ANALYTICS_ID):
    raise ValueError("google_analytics_id must be a GA4 Measurement ID beginning with G-.")
PROFILE = CONTENT["profile"]
PAGES = CONTENT["pages"]
LAYOUT = Template((SOURCE / "layout.html").read_text(encoding="utf-8"))
HOME = Template((SOURCE / "home.html").read_text(encoding="utf-8"))
SIMULATION = (SOURCE / "simulation.html").read_text(encoding="utf-8").rstrip()
NAV_ICONS = {
    "experience": "generator",
    "education": "solar",
    "publications": "nuclear",
    "projects": "tower",
    "honors": "wind",
    "cv": "hydro",
    "contact": "battery",
}


def navigation(base, active):
    current = ' aria-current="page"' if not active else ""
    items = [f'<li><a href="{base}" target="_self"{current}><svg class="nav-icon" aria-hidden="true"><use href="{base}assets/grid-nav.svg#home"></use></svg><span>Home</span></a></li>']
    for page in PAGES:
        slug = page["slug"]
        label = page["nav"]
        current = ' aria-current="page"' if slug == active else ""
        icon = f'<svg class="nav-icon" aria-hidden="true"><use href="{base}assets/grid-nav.svg#{NAV_ICONS[slug]}"></use></svg>'
        items.append(f'<li><a href="{base}{slug}/" target="_self"{current}>{icon}<span>{escape(label)}</span></a></li>')
    return "<ul>" + "".join(items) + "</ul>"


def versioned_asset(base, name):
    revision = sha256((OUTPUT / "assets" / name).read_bytes()).hexdigest()[:12]
    return f"{base}assets/{name}?v={revision}"


def render_document(main, *, page=None):
    is_home = page is None
    base = "./" if is_home else "../"
    active = "" if is_home else page["slug"]
    name = PROFILE["name"]
    title = f'{name} · {PROFILE["role"]}' if is_home else f'{page["title"]} · {name}'
    description = PROFILE["intro"] if is_home else page["intro"]
    html = LAYOUT.substitute(
        main=main,
        title=escape(title),
        description=escape(description),
        base=base,
        name=escape(name),
        role=escape(PROFILE["role"]),
        location=escape(PROFILE["location"]),
        nav=navigation(base, active),
        home_current=' aria-current="page"' if is_home else "",
        page_class="home-page" if is_home else "interior-page",
        analytics_attr=f' data-ga-measurement-id="{ANALYTICS_ID}"' if ANALYTICS_ID else "",
        site_css=versioned_asset(base, "site.css"),
        site_js=versioned_asset(base, "site.js"),
        page_assets=(
            f'<link rel="stylesheet" href="{versioned_asset(base, "grid-simulation.css")}">\n'
            f'  <script src="{versioned_asset(base, "grid-simulation.js")}" defer></script>'
            if is_home else ""
        ),
    )
    directory = OUTPUT / active
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "index.html").write_text(html, encoding="utf-8")


def render_home():
    social_links = [
        f'<li><a href="{escape(social["url"])}">'
        f'<img src="./assets/social/{escape(social["icon"])}.png" alt="" width="21" height="21">'
        f'{escape(social["label"])}</a></li>'
        for social in PROFILE["socials"]
    ]
    background, work, research, outside = PROFILE["bio"]
    background = escape(background)
    links = (
        ("I am Satyaki Banik, a passionate power systems engineer based in Troy, New York.", "experience/#nyiso", ""),
        ("North Carolina State University, Raleigh, NC, USA (Go Pack!)", "education/#nc-state", "wolfpack"),
        ("Graduate Research Assistant at the FREEDM Systems Center", "experience/#freedm", "freedm"),
        ("Bangladesh University of Engineering and Technology (BUET)", "education/#buet", "buet"),
        ("Adjunct Lecturer at the Department of EEE, BUET (alma mater)", "experience/#buet-lecturer", ""),
    )
    for phrase, href, color in links:
        label = escape(phrase)
        background = background.replace(label, f'<a class="bio-link {color}" href="./{href}">{label}</a>', 1)
    return HOME.substitute(
        role=escape(PROFILE["role"]),
        name=escape(PROFILE["name"]),
        location=escape(PROFILE["location"]),
        simulation=SIMULATION,
        socials="\n        ".join(social_links),
        bio_background=background,
        personal_url=escape(PROFILE["personal_url"]),
        bio_work=escape(work),
        bio_research=escape(research),
        bio_outside=escape(outside),
    )


def entry_links(entry, additional_action=""):
    email = entry.get("email_base64")
    if email:
        return (
            '<div class="entry-links">'
            f'<button type="button" class="email-reveal text-link" data-email-base64="{escape(email)}" hidden>'
            'Show email address</button>'
            '<noscript><p>Use LinkedIn below to get in touch.</p></noscript></div>'
        )
    links = [entry[key] for key in ("link", "secondary_link") if key in entry]
    if not links and not additional_action:
        return ""
    anchors = [
        f'<a class="text-link" href="{escape(link["url"])}">{escape(link["label"])} '
        '<span aria-hidden="true">↗</span></a>'
        for link in links
    ]
    return '<div class="entry-links">' + additional_action + "".join(anchors) + "</div>"


def render_abstract(entry, panel_id):
    abstract = entry.get("abstract", "").strip()
    excerpt = entry.get("abstract_excerpt", "").strip()
    heading = "Abstract"
    if abstract:
        content = "".join(f"<p>{escape(paragraph)}</p>" for paragraph in re.split(r"\n\s*\n", abstract))
    elif excerpt:
        heading = "Abstract excerpt"
        content = f'<blockquote class="abstract-excerpt">{escape(excerpt)}</blockquote>'
    else:
        content = "<p>The official abstract is currently unavailable.</p>"

    toggle = (
        f'<button type="button" class="abstract-toggle text-link" '
        f'aria-expanded="false" aria-controls="{panel_id}" hidden>Show abstract</button>'
    )
    panel = f'''
        <section id="{panel_id}" class="abstract-panel" aria-labelledby="{panel_id}-heading" hidden>
          <div class="abstract-panel-header">
            <h3 id="{panel_id}-heading">{heading}</h3>
            <button type="button" class="abstract-close" aria-label="Close abstract">×</button>
          </div>
          {content}
        </section>'''
    return toggle, panel


def render_entry_details(entry):
    groups = []
    for group in entry.get("detail_groups", []):
        items = "".join(f"<li>{escape(item)}</li>" for item in group["items"])
        groups.append(f'<div class="entry-detail"><h3>{escape(group["heading"])}</h3><ul>{items}</ul></div>')

    skills = entry.get("skills")
    if skills:
        items = "".join(f"<li>{escape(skill)}</li>" for skill in skills)
        groups.append(f'<div class="entry-skills"><h3>Skills</h3><ul role="list">{items}</ul></div>')
    return "".join(groups)


def render_entry(entry, abstract_id=None):
    subtitle = entry.get("subtitle")
    description = entry.get("description")
    subtitle_html = f'<p class="entry-subtitle">{escape(subtitle)}</p>' if subtitle else ""
    description_html = "".join(
        f'<p class="entry-description">{escape(paragraph)}</p>'
        for paragraph in re.split(r"\n\s*\n", description)
    ) if description else ""
    location = entry.get("location")
    location_html = f'<span class="entry-location">{escape(location)}</span>' if location else ""
    anchor = f' id="{escape(entry["id"])}"' if "id" in entry else ""
    abstract_button, abstract_panel = render_abstract(entry, abstract_id) if abstract_id else ("", "")
    actions = entry_links(entry, abstract_button)
    details = render_entry_details(entry)
    entry_meta = actions + details if abstract_id else details + actions
    walkthrough = entry.get("walkthrough")
    walkthrough_html = ""
    if walkthrough:
        walkthrough_html = f'''
        <details class="project-walkthrough">
          <summary>{escape(walkthrough["label"])}</summary>
          <img src="{escape(walkthrough["src"])}" alt="{escape(walkthrough["alt"])}"
               width="{walkthrough["width"]}" height="{walkthrough["height"]}" loading="lazy" decoding="async">
        </details>'''
    return f'''<li class="entry"{anchor}>
      <p class="entry-date">{escape(entry["date"])}{location_html}</p>
      <div><h2>{escape(entry["title"])}</h2>{subtitle_html}{description_html}{entry_meta}{walkthrough_html}{abstract_panel}</div>
    </li>'''


def render_page(page):
    items = page["entries"]
    if page["slug"] == "contact":
        items = items + [
            {"date": social["label"], "title": social["label"], "link": {"label": "Satyaki Banik", "url": social["url"]}}
            for social in PROFILE["socials"] if social["icon"] in {"github", "google-scholar"}
        ]
    is_publications = page["slug"] == "publications"
    entries = "\n    ".join(
        render_entry(entry, f"paper-abstract-{index}" if is_publications else None)
        for index, entry in enumerate(items, start=1)
    )
    preview = page.get("preview_url")
    embed = f'<iframe class="cv-preview" src="{escape(preview)}" title="Satyaki Banik’s curriculum vitae" loading="lazy"></iframe>' if preview else ""
    is_timeline = page.get("timeline", False)
    list_tag = "ol" if is_timeline else "ul"
    list_class = "entries timeline" if is_timeline else "entries"
    if is_publications:
        list_class += " publication-list"
    return f'''<main id="main" class="frame content-page">
  <div class="page-intro">
    <h1>{escape(page["title"])}<span class="period">.</span></h1>
  </div>
  <div class="page-body">
    <{list_tag} class="{list_class}">
    {entries}
    </{list_tag}>
    {embed}
  </div>
</main>'''


def main():
    render_document(render_home())
    for page in PAGES:
        render_document(render_page(page), page=page)


if __name__ == "__main__":
    main()

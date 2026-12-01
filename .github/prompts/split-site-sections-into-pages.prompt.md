---
name: Split Site Sections Into Pages
description: Convert a static website's major content sections into linked standalone pages while preserving its existing design and behavior.
argument-hint: Optional page/section list or grouping preferences
agent: agent
---
Refactor the existing static website so each major site destination has its own standalone page, following the pattern of an existing page such as Courses. Keep related content blocks together on their parent page instead of creating a separate page for every small section.

Use `$ARGUMENTS` for requested page names or other constraints. If no arguments are provided, inspect the site's main navigation and create one page for each major destination. For this site, that means Home, About Vihar, Our History, Teachings, Courses, Programs, In Pictures, and Contact; keep Courses as its existing standalone page. Place related details such as the president, mission, vision, and values with About Vihar, and place the Dalai Lama inauguration story with Our History. Keep the site's identity and main entry point on Home; utility bars, shared headers, navigation, and footers are shared site chrome, not separate pages.

Before editing, inspect the existing HTML, CSS, JavaScript, assets, and any project instructions. Then:
- Reuse the current HTML/CSS/JavaScript approach; do not introduce a framework or build system.
- Preserve the site's existing copy, visual identity, responsive styling, accessibility, and working interactions, including language switching or filters where present.
- Keep shared branding and navigation consistent across pages, and add links between pages so visitors can move between all sections and return home.
- Update existing links that point to in-page anchors so they lead to the corresponding page and, where useful, a section anchor on that page.
- Use correct relative paths for pages, stylesheets, scripts, and media. Avoid duplicating shared content unnecessarily; keep shared assets and behavior working across pages.
- Preserve meaningful page titles, descriptions, heading hierarchy, landmarks, image alternatives, and current-language behavior.
- Do not invent content or silently discard any existing section. If the requested page split conflicts with an existing standalone page, integrate it into the navigation without duplicating its content.

After editing, verify that every generated page is reachable through the site navigation, every internal link and asset path resolves, and the existing interactions still work. Run the cheapest available checks for the project, and report the pages created, important links updated, and any checks that could not be performed.

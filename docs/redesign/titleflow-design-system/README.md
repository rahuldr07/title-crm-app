# Titleflow design system (portable)

Design tokens and UI components from the Titleflow app (the client/vendor portal look), packaged to reuse in another application. No app pages are included.

## Files

| File | Use it for |
|---|---|
| `tokens.css` | All tokens as CSS custom properties. Light by default; dark with `class="dark"` or `data-theme="dark"` on `<html>`. |
| `tokens.json` | The same tokens in W3C design-token format (Figma Tokens Studio, Style Dictionary, native apps). `light` and `dark` sets. |
| `components.css` | Framework-free component classes (`tf-*`) built only on the tokens. Works with plain HTML, React, Vue, anything. |
| `tailwind-shadcn-theme.css` | Drop-in global stylesheet for a Tailwind v4 + shadcn/ui app: maps every token to Tailwind (`bg-primary`, `text-muted-foreground`, `rounded-xl`, `shadow-lg`…). |
| `index.html` | Visual reference of every token and component, with a light/dark switch. Open it in a browser. |

## Quick start (any app)

```html
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@500;600;700;800&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="components.css">
<body class="tf-root">
  <button class="tf-btn">Save</button>
  <span class="tf-badge tf-badge--success"><i class="tf-badge__dot"></i>Complete</span>
</body>
```

## Quick start (Tailwind v4 + shadcn/ui)

Copy `tokens.css` and `tailwind-shadcn-theme.css` into your app and import the theme file as your global CSS. shadcn components pick up the colours, radius and shadows automatically. Load Manrope, DM Sans and IBM Plex Mono.

## Foundations at a glance

- **Colour:** teal brand `#117a76` (dark `#2fb3ac`), near-white background `#fafcfb`, ink `#173240`, forest sidebar `#103a38`. Status: success `#128052`, warning `#b45309`, info `#2563eb`, danger `#c0271b`, each with `-strong` text, `tone-*-soft` tint and `tone-*-fill` background.
- **Type:** Manrope for UI and headings (500–800), DM Sans for toasts, IBM Plex Mono for IDs. Body 14px; page title 22px/800; display 33px/800, -0.04em; metric 30px/800 tabular; eyebrow 12px/800, 0.16em caps.
- **Spacing:** 4px grid (`--space-*`).
- **Radius:** base 12px. Inputs and buttons 12px, cards and menus 16.8px, dialogs 21.6px, badges and avatars round.
- **Elevation:** hairline ring on cards; xs for panels and inputs; lg for menus; xl for dialogs and toasts.
- **Controls:** 24 / 32 / 36 (default) / 40px tall; 44px minimum touch target on touch screens.
- **Focus:** 3px solid ring colour, 2px offset (inputs use a soft 3px ring instead).
- **Motion:** ease `cubic-bezier(0.2, 0.7, 0.2, 1)`; 100–260ms; 40ms list stagger; all motion off under `prefers-reduced-motion`.

## Components

| Component | Classes |
|---|---|
| Button | `tf-btn` + `--secondary` `--outline` `--ghost` `--ghost-inverse` `--destructive` `--destructive-solid` `--link` `--on-hero`; sizes `--xs` `--sm` `--lg` `--icon` `--block`; `disabled`, `aria-busy`, `tf-spinner` |
| Badge | `tf-badge` + `--secondary` `--outline` `--success` `--warning` `--info` `--danger`, `--solid`, `--sm`; `tf-badge__dot`; `tf-count` |
| Text input | `tf-input` (`--sm`), `tf-textarea`, `tf-select` (`--sm`), `tf-input-group` + `tf-input-group__addon`; errors via `aria-invalid="true"` |
| Field | `tf-field` (`--row`, `data-invalid`), `tf-label`, `tf-label__req`, `tf-help`, `tf-error`, `tf-fieldset`, `tf-legend`, `tf-form-grid` |
| Choices | `tf-check`, `tf-radio`, `tf-choice`, `tf-choice-card`, `tf-switch` (`--sm`), `tf-toggle` (`--outline`), `tf-toggle-group`, `tf-range` |
| Card & panel | `tf-card` (`--sm`) + `__header` `__title` `__description` `__action` `__content` `__footer`; `tf-panel` + `__head` `__body`; `tf-kv`; `tf-separator` |
| Dashboard | `tf-metric` (`--alert`) + `__label` `__icon` `__value` `__hint`; `tf-hero` (`--calm`) + `__eyebrow` `__title` `__text` |
| Tabs | `tf-tabs` + `tf-tab` (default); `tf-segmented` (counts in `<b>`, `data-tone`); `tf-pill-tabs`; `tf-underline-tabs`; selected via `aria-selected="true"` |
| Alert | `tf-alert` + `--success` `--warning` `--info` `--danger`, `__title`, `__description` |
| Overlays | `tf-overlay`, `tf-dialog` + `__title` `__description` `__close` `__footer`; `tf-sheet` + `__header` `__body` `__footer`; `tf-menu` + `__label` `__item` (`--danger`) `__shortcut` `__sep`; `tf-popover`; `tf-tooltip` |
| Toast | `tf-toast` + `--success` `--warning` `--info` `--danger`, `__title` `__text` `__actions` `__close` |
| Data | `tf-table-wrap` + `tf-table` (`tf-cell-num`, `tf-cell-sub`, `aria-selected` rows); `tf-pager` + `__range` `__controls`; `tf-list` + `tf-item` + `__media` `__content` `__title` `__description` |
| Display | `tf-avatar` (`--sm` `--lg` `--brand`, `__status`), `tf-avatar-group`; `tf-progress` (`--lg`, `__bar` with `--value`); `tf-stack-bar`; `tf-skeleton`; `tf-empty` + `__icon` `__title` `__text`; `tf-stars`; `tf-steps` + `tf-step` (`data-state="done|current"`) |
| Disclosure | `tf-accordion` on `<details>` + `__title` `__chevron` `__body`; `tf-savebar` |
| Navigation | `tf-breadcrumb`; `tf-sidebar` + `__brand` `__logo` `__group` `__cta`; `tf-nav-item` (`aria-current="page"`) + `__badge` (`data-tone="warning"`); `tf-topbar`; `tf-pagination` |
| Type helpers | `tf-display` `tf-page-title` `tf-h2` `tf-h3` `tf-body` `tf-muted` `tf-caption` `tf-eyebrow` `tf-overline` `tf-mono` `tf-num` `tf-link` `tf-kbd` `tf-sr-only` |

The CSS covers styling and states only. Behaviour (opening dialogs, keyboard handling in menus, focus trapping) belongs to your app or a headless library such as Radix.

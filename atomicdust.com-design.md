---
version: alpha
name: Atomicdust
description: A restrained editorial system with high-contrast monochrome foundations and a single crisp blue accent.
colors:
  primary: "#0E0E0E"
  primary-contrast: "#FFFFFF"
  secondary: "#505050"
  tertiary: "#1A6FD4"
  neutral: "#F5F5F5"
  surface: "#FFFFFF"
  on-surface: "#0E0E0E"
  border: "#E5E7EB"
  muted-border: "#0E0E0E33"
  accent: "#1A6FD4"
  background: "#FFFFFF"
  text: "#505050"
  error: "#B42318"
typography:
  headline-display:
    fontFamily: Sohne
    fontSize: 72px
    fontWeight: 300
    lineHeight: 1
    letterSpacing: -0.04em
  headline-xl:
    fontFamily: Sohne
    fontSize: 44px
    fontWeight: 700
    lineHeight: 53px
    letterSpacing: 0px
  headline-lg:
    fontFamily: Sohne
    fontSize: 34px
    fontWeight: 300
    lineHeight: 53px
    letterSpacing: -0.44px
  headline-md:
    fontFamily: Sohne
    fontSize: 27px
    fontWeight: 300
    lineHeight: 28px
    letterSpacing: -0.2px
  headline-sm:
    fontFamily: Sohne
    fontSize: 21px
    fontWeight: 300
    lineHeight: 25px
    letterSpacing: 0px
  body-lg:
    fontFamily: Sohne
    fontSize: 18px
    fontWeight: 300
    lineHeight: 1.5
    letterSpacing: 0px
  body-md:
    fontFamily: Sohne
    fontSize: 16px
    fontWeight: 300
    lineHeight: 25.6px
    letterSpacing: 0px
  body-sm:
    fontFamily: Sohne
    fontSize: 14px
    fontWeight: 300
    lineHeight: 1.5
    letterSpacing: 0px
  label-lg:
    fontFamily: Sohne
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0px
  label-md:
    fontFamily: Sohne
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0px
  label-sm:
    fontFamily: Sohne
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: 0.02em
  nav-link:
    fontFamily: Sohne
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: 0px
rounded:
  none: 0px
  sm: 4px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
spacing:
  xs: 6px
  sm: 14px
  md: 24px
  lg: 36px
  xl: 52px
  gutter: 32px
  margin: 24px
components:
  button-primary:
    backgroundColor: "transparent"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.sm}"
    padding: "16px 32px"
    height: "53px"
  button-primary-hover:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-contrast}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.sm}"
    padding: "16px 32px"
    height: "53px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.sm}"
    padding: "16px 32px"
    height: "53px"
  button-tertiary:
    backgroundColor: "transparent"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.none}"
    padding: "0px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: "16px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: "14px 16px"
  chip:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    padding: "6px 12px"
  nav-link:
    backgroundColor: "transparent"
    textColor: "{colors.on-surface}"
    typography: "{typography.nav-link}"
    rounded: "{rounded.none}"
    padding: "0px"
---

# Atomicdust

## Overview
Atomicdust feels editorial, confident, and minimal, with a strong agency polish rather than a playful product tone. The screenshot uses a dark stage, oversized typography, and a centered hero image to create drama and focus, while the navigation and cookie bar remain utilitarian. The system should feel spacious, modern, and precise, with very little ornament beyond typography and image framing.

## Colors
- **Primary (#0E0E0E):** Near-black used for the dominant backdrop, main text, and strong interactive contrast. It creates the cinematic mood seen in the hero.
- **Primary contrast (#FFFFFF):** Pure white used for the oversized wordmark, navigation, and high-contrast UI on the dark canvas.
- **Secondary (#505050):** A warm mid-gray for body copy and supporting text, keeping prose legible without competing with headlines.
- **Tertiary / Accent (#1A6FD4):** A crisp blue accent reserved for links, emphasis, and occasional interactive cues. It should feel selective, not decorative.
- **Neutral (#F5F5F5):** A soft off-white for subtle surfaces, used sparingly so the site retains its stark, premium feel.
- **Surface (#FFFFFF):** Clean white for cards, controls, and utility panels such as the cookie banner.
- **Border (#E5E7EB):** Light neutral border color for cards and form elements where structure is needed without heaviness.
- **Muted border (#0E0E0E33):** Translucent dark border for outline buttons and fine separators, matching the understated UI language.
- **Error (#B42318):** Reserved for validation and destructive states; it should remain secondary to the brand’s monochrome hierarchy.

## Typography
Sohne is the defining voice of the system: modern, geometric, and restrained, with a strong editorial character. Headline styles range from large, prominent display treatments to lighter-weight section headings, often with subtle negative tracking and tight line heights. Body copy stays light and compact, using 16px with a comfortable 25.6px line height for readability. Navigation and labels are understated and typically avoid uppercase treatment; the brand relies more on scale and weight than on lettercase for emphasis.

## Layout
The layout is spacious and centered, with a clear hero composition that leaves generous negative space around the oversized logotype and the primary image. Content tends to be aligned on a simple horizontal axis rather than a dense grid, giving the page a gallery-like feel. Spacing should follow the observed rhythm of 6px, 14px, 24px, 36px, and 52px, with 24px and 36px acting as the primary sectional gaps. Use generous margins and gutters so the UI breathes, and keep dense clusters to utility areas only, such as nav and cookie controls.

## Elevation & Depth
Depth is mostly flat and achieved through contrast, spacing, and thin borders rather than heavy shadows. The design uses a subtle inset or outline treatment for utility controls and cards, with occasional soft shadowing only when necessary to separate large image blocks from the background. This keeps the interface editorial and calm, while still preserving clarity for interactive elements.

## Shapes
The shape language is disciplined and minimal. Small 4px radii are used for primary controls, with 8px reserved for cards and light containers. The overall feeling is architectural sharpness with just enough softness to keep interface elements approachable. Full pill shapes should be limited to tags or chips when needed.

## Components
Buttons are modest and outlined by default, with the primary and secondary variants visually similar in this system: transparent backgrounds, 1px borders, and rounded 4px corners. Use `button-primary` and `button-secondary` for standard CTAs with 16px by 32px padding and a 53px height; on hover, `button-primary-hover` should invert to a filled dark surface with white text. `button-tertiary` is reserved for link-like actions and should appear text-only with no box framing.

Cards should use `card` with a white surface, light gray border, 8px radius, and 16px padding. Keep card shadows off unless a component truly needs separation, since the visual system depends more on tonal contrast than depth effects.

Inputs should be clean and quiet, matching the outline button style: white background, subtle border, 4px radius, and comfortable internal padding. Focus states should prioritize clarity through border or outline color rather than decorative glow.

Chips should be compact and rounded, with pill-shaped geometry and light neutral fills. Use them for filters, metadata, or small status markers, keeping typography small and calm.

Navigation links should use the `nav-link` style: plain, weight-400 text with no border or filled background. The site’s primary navigation works best when it remains understated, allowing the hero content to dominate.

## Do's and Don'ts
- Do keep the interface spacious and editorial, with generous breathing room around major content.
- Do use high-contrast black, white, and near-gray as the core of the system.
- Do reserve the blue accent for genuine emphasis, links, and selective interaction cues.
- Do maintain the lightweight, outlined button treatment for most CTAs.
- Don't introduce heavy shadows, glossy effects, or complex gradients.
- Don't overuse bright colors or multiple accent hues.
- Don't make typography overly bold or condensed; the system depends on light, elegant headlines.
- Don't crowd the layout with dense components or tight spacing.
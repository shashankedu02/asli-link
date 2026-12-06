# Accessibility

Checked without a browser by `tests/test_accessibility.py`:
- **Colour:** 15 text pairs meet WCAG AA (4.5:1). The **focus ring failed** non-text contrast (amber on the page, 1.8:1; WCAG 1.4.11 asks for 3:1). It is now the navy brand colour (10.4:1). The test found this.
- **Structure:** one `h1`, a `main` landmark, a skip link, every field labelled, every button named, a polite live region for results, `lang="en"`, viewport set.
- **Plain language:** no user-facing sentence in the 924 checked messages is over 30 words.

Checked in a browser (`tests/browser/`): keyboard-only use of the extension popup; the site in Chromium, and in Firefox and WebKit in CI.

**Not checked:** a real screen reader (NVDA, VoiceOver, TalkBack), zoom to 400%, Windows high-contrast mode, text spacing overrides, or reading level beyond sentence length. English only.

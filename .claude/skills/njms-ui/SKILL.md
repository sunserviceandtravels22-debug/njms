---
name: njms-ui
description: NJMS mobile-first UI rules and reusable components. Use when building or changing a page or component.
---
# UI

Reuse before writing:
- `src/components/ui`: Button, Field, Toast, PinDialog, DraftBanner, SaveIndicator, PurityCombobox, JewelleryComboBox
- `src/components/common`: PhoneInput, PhotoUploader, PhotoPreviewModal, ResponsiveList
- Pickers: `customers/CustomerPicker`, `customers/PartyResolver`, `partners/TradePartnerSelector`
- Drafts: `src/lib/useDraft.ts`

Rules: build 360px first. Cards on mobile, tables from `lg`. No horizontal page scroll. Touch targets 44px, input text 16px or more. `dvh` and safe-area insets. Draft/autosave on multi-field forms. Show empty, loading, error and offline states. Lazy-load PDF, Excel, ZIP and scanner libraries. UI never imports `src/server`.

Large screens: add new UI as its own component under `src/components/<module>/` rather than growing the page file.
Screen specs: Grep the screen ID (S-nn) in `docs/02_DESIGN.md`.
Check the result in the built-in browser at 360 and 1440px.

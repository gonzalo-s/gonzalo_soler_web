# AI guide: managing the site's Google Drive content

Audience: any AI agent asked to create, edit, or fix the content shown on this site.
Content lives in a **Google Sheets workbook in Google Drive** (one tab per dataset). The site reads
each tab as a public CSV export **at build time** and bakes it into static HTML. There is no runtime
dependency on Drive.

If this file conflicts with the code, the code wins.

## 1. Where the schemas live

There is **no runtime schema library** (no zod, no JSON schema). The schema is spread across these files:

| What                                                                          | File                                                      | Enforced when                                                            |
| ----------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| Raw CSV row shape per tab (`Csv*Row` types, header names)                     | `src/lib/services/types/csvTypes.ts`                      | **Compile time only.** Nothing checks headers or enum values at runtime. |
| Parsed/rendered shape (`Section`, `Project`, ...)                             | `src/types/sections.ts`                                   | Compile time only                                                        |
| Enums: `ButtonVariant`, `ButtonHref`                                          | `src/types/ui.ts`                                         | Compile time only                                                        |
| Enums: `StackIconName`, `Size`                                                | `src/types/technology.ts`                                 | Compile time. `StackIconName` is also looked up at runtime (see 5).      |
| **Runtime validation and defaults**                                           | `src/lib/services/parsers/*.ts`                           | Build time. This is the real schema.                                     |
| Env var to tab mapping (one CSV URL per tab)                                  | `src/config/content.ts`, values in `.env.example`         | Build fails if a var is unset or empty                                   |
| Fetch and CSV parsing                                                         | `src/lib/services/utils/fetchCsv.ts`                      | `header: true, skipEmptyLines: true`, all values are strings             |
| Helpers: `toBoolean`, `replaceEscapedNewlines`, `getHrefGuard`, `resolveIcon` | `src/lib/services/utils/`                                 | Build time                                                               |
| Section order on the home page                                                | `src/lib/services/loadAllSections.ts`                     | n/a                                                                      |
| Contract tests for env and storytelling                                       | `tests/ui/env.test.mjs`, `tests/ui/storytelling.test.mjs` | `npm test`                                                               |

**Consequence: the TypeScript types describe what the code expects. They do not stop a bad sheet.**
A wrong enum value (for example `buttonVariant = "blue"`) passes straight through to the UI.

## 2. Strictness levels used in this document

| Level                       | Meaning                                                                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FAIL**                    | The parser throws or the build crashes. The deploy fails and the old site stays live.                                                                           |
| **CRASH-IF-COLUMN-MISSING** | An empty cell is fine, but a missing or renamed header column makes the value `undefined` and the code calls a method on it (a `TypeError`, so a failed build). |
| **FALLBACK**                | An empty cell uses a default. The default is stated.                                                                                                            |
| **OPTIONAL**                | An empty cell removes the feature or field. Nothing breaks.                                                                                                     |
| **UNVALIDATED**             | The value is passed through as-is. A wrong value gives broken or odd UI, not a build error.                                                                     |
| **SILENT-DROP**             | A wrong value is quietly ignored (for example an unmatched child row).                                                                                          |

## 3. Global rules

- **Header names are the contract.** Matching is exact and case-sensitive. A renamed header turns the
  field into `undefined` (see CRASH-IF-COLUMN-MISSING). Never rename, delete or retype headers. Adding
  extra columns is harmless, since unknown columns are ignored.
- **Single-row tabs (S):** only data row 1 is read. An empty tab throws `No <X> rows found` (**FAIL**).
  Never delete the data row.
- **List tabs (L):** every row is used, in sheet order. An empty list tab gives an empty list, not an error
  (except Storytelling).
- **Booleans** must be `TRUE` or `FALSE`. `toBoolean` is case-insensitive for `TRUE`, and **anything
  else, including empty, is `false`**. Write uppercase for consistency.
- **Line breaks:** type the two characters `\n` (backslash + n). They convert to real newlines **only in
  the fields marked `\n` below**. Elsewhere they stay literal.
- **`**phrase**`** in headings and prose keeps a phrase on one line and renders it in the tertiary colour
  (`CmsText`, see `docs/cms-text.md`). Paired markers only. Unpaired markers show literally. It is not
  Markdown, and HTML is never rendered.
- **Links** use a pair of columns, `hrefType` + `hrefValue`. `internal` means an anchor or path (`#projects`,
  `/projects/my-slug`). `external` means a full URL. If `hrefValue` is empty **or** `hrefType` is
  anything other than those two exact words, no link is created (**SILENT-DROP**).
- **Visible `title` of each section must be unique.** It is used as the React `key` on the home page.
- Don't put secrets or private data in the sheet. It is published publicly.

Shared enums (all **UNVALIDATED** at runtime):
`ButtonVariant`: `primary | secondary | accent`. `hrefType`: `internal | external`.
`*IconPre`: `TRUE | FALSE`.

### Shared section-metadata columns ("META")

Used by most S tabs.

| Column                  | Required     | Strictness                                                         | Notes                                                                     |
| ----------------------- | ------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `id`                    | no           | n/a                                                                | Not read by most parsers. Keep it filled for humans.                      |
| `type`                  | no           | n/a                                                                | Not read. The parser hardcodes the section type.                          |
| `title`                 | yes          | UNVALIDATED (empty gives an empty nav label and a duplicate `key`) | Nav and footer label. Unique across sections.                             |
| `hrefType`, `hrefValue` | no           | SILENT-DROP                                                        | The section's nav/footer link target, usually `internal` + `#section-id`. |
| `isMain`                | yes (column) | CRASH-IF-COLUMN-MISSING, empty means FALSE                         | TRUE renders the section on the home page.                                |
| `isNav`                 | yes (column) | same                                                               | TRUE adds it to the top navigation.                                       |
| `isFooter`              | yes (column) | same                                                               | TRUE adds it to the footer links.                                         |
| `buttonVariant`         | no           | OPTIONAL, UNVALIDATED                                              | Nav button style.                                                         |

## 4. Tab schemas

Legend: **S** = single row, **L** = list. "Req" = must be non-empty to avoid FAIL or a broken UI.
Env var names are from `src/config/content.ts`. Parser paths are under `src/lib/services/parsers/`.

### 4.1 Introduction. `INTRODUCTION_SECTION_CSV_URL`, S, `parseIntroducttionSection.ts` (sic)

META plus:

| Column                        | Req | Strictness                                                         | Notes                                  |
| ----------------------------- | --- | ------------------------------------------------------------------ | -------------------------------------- |
| `descriptionHighlightText`    | no  | OPTIONAL                                                           | Highlighted lead text. `**` supported. |
| `descriptionText`             | no  | OPTIONAL                                                           | Body text.                             |
| `ctaText`                     | yes | UNVALIDATED                                                        | Hero button label.                     |
| `ctaHrefType`, `ctaHrefValue` | yes | SILENT-DROP                                                        | Button target.                         |
| `ctaVariant`                  | no  | OPTIONAL, UNVALIDATED                                              |                                        |
| `ctaIconPre`, `ctaIconName`   | no  | OPTIONAL (unknown icon means no icon plus a warning)               | See 5.                                 |
| `imageSrc`                    | yes | UNVALIDATED. An empty or non-allowlisted host breaks `next/image`. | See 6.                                 |
| `imageAlt`                    | yes | UNVALIDATED                                                        | Accessibility text.                    |

### 4.2 About me. `ABOUT_ME_SECTION_CSV_URL`, S, `parseAboutMeSection.ts`

META plus: `headerHighlightText`, `headerText`, `descriptionHighlightText` (`\n`), `descriptionText` (`\n`).
All four are OPTIONAL (empty hides that part). `**` supported.

### 4.3 Technologies. S + L, `parseTechnologiesSection.ts`

- Section tab `TECHNOLOGIES_SECTION_CSV_URL` (S): META only.
- Items tab `STACK_ICON_PROPS_CSV_URL` (L). Every row renders, in sheet order. `technologiesSectionId`
  is **not** used for filtering.

| Column                  | Req          | Strictness                                                                                                | Notes                |
| ----------------------- | ------------ | --------------------------------------------------------------------------------------------------------- | -------------------- |
| `id`                    | no           | n/a                                                                                                       |                      |
| `technologiesSectionId` | no           | not read                                                                                                  |                      |
| `stackIconName`         | yes          | **UNVALIDATED at parse, SILENT at render.** A name not in the registry shows the text label with no icon. | Allowed values in 5. |
| `displayName`           | yes          | UNVALIDATED                                                                                               | Chip text.           |
| `size`                  | yes          | FALLBACK. `small`/`medium` render 32px, `large` 48px, anything else 32px.                                 |                      |
| `grayscale`             | yes (column) | Exactly `TRUE` is true. This parser compares with `=== 'TRUE'`, so **lowercase `true` is false**.         |                      |

### 4.4 Experience. S + L, `parseExperienceSection.ts`

- Section tab `EXPERIENCE_SECTION_CSV_URL` (S): META only.
- Items tab `EXPERIENCE_ITEMS_CSV_URL` (L). All rows render in sheet order. `experienceSectionId` is not
  used for filtering.

| Column                            | Req          | Strictness                                     | Notes           |
| --------------------------------- | ------------ | ---------------------------------------------- | --------------- |
| `id`, `experienceSectionId`       | no           | not read                                       |                 |
| `company`, `position`, `duration` | yes          | UNVALIDATED                                    | Free text.      |
| `description`                     | yes (column) | **CRASH-IF-COLUMN-MISSING** (empty cell is OK) | `\n` supported. |

### 4.5 Projects. 5 tabs, `parseProjectsSection.ts`, `parseProject.ts`, `src/app/projects/[slug]/page.tsx`

Tabs: `PROJECTS_SECTION_CSV_URL` (S), `PROJECT_CSV_URL` (L), `PROJECT_GOALS_CSV_URL` (L),
`PROJECT_STACK_CSV_URL` (L), `PROJECT_EXAMPLE_LINKS_CSV_URL` (L), plus `HIGHLIGHT_WORDS_CSV_URL` (L).

**Projects section (S):** META plus `description` (section intro text, UNVALIDATED).

**Project (L).** One row per project. **All rows render**. There is no filter on `projectsSectionId`
and no order column, so **row order is display order**.

| Column                        | Req          | Strictness                                                                                                                                                       | Notes                                                         |
| ----------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `projectId`                   | yes          | **Join key.** Child tabs match it exactly (string equality).                                                                                                     | Unique, stable, never reuse.                                  |
| `projectsSectionId`           | no           | not read                                                                                                                                                         |                                                               |
| `title`                       | yes          | UNVALIDATED                                                                                                                                                      | Highlight words apply.                                        |
| `slug`                        | yes          | **FAIL-adjacent.** Becomes the static route `/projects/<slug>` via `generateStaticParams`. Empty, duplicate or non-URL-safe slugs give a broken or missing page. | Lowercase, `a-z0-9-`, unique. Renaming breaks existing links. |
| `description`                 | yes (column) | **CRASH-IF-COLUMN-MISSING**                                                                                                                                      | `\n`, highlight words.                                        |
| `shortDescription`            | no           | OPTIONAL (card hides it if empty)                                                                                                                                |                                                               |
| `goalsDetail`                 | yes (column) | **CRASH-IF-COLUMN-MISSING**                                                                                                                                      | `\n`, highlight words.                                        |
| `imageSrc`                    | yes          | UNVALIDATED. Empty or non-allowlisted host breaks `next/image` at build.                                                                                         | See 6.                                                        |
| `imageAlt`                    | yes          | UNVALIDATED                                                                                                                                                      |                                                               |
| `ctaText`                     | yes          | UNVALIDATED                                                                                                                                                      |                                                               |
| `ctaHrefType`, `ctaHrefValue` | yes          | SILENT-DROP. **The project card links through this**, so it is normally `internal` + `/projects/<slug>`. Empty means the card goes to `/`.                       |                                                               |
| `ctaVariant`                  | no           | OPTIONAL                                                                                                                                                         |                                                               |
| `ctaIconPre`, `ctaIconName`   | no           | OPTIONAL                                                                                                                                                         |                                                               |

**Child tabs** attach to a project by `projectId`. A row whose `projectId` matches no project is
**SILENT-DROP**. Child rows render in sheet order.

| Tab           | Columns (Req in bold)                                                                                | Notes                                               |
| ------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Goals         | `id`, **`projectId`**, **`goal`**                                                                    | `goal` supports highlight words.                    |
| Stack         | `id`, **`projectId`**, **`stackIconName`**, **`displayName`**, **`size`**                            | Same enum rules as 4.3. No `grayscale` column here. |
| Example links | `id`, **`projectId`**, **`text`**, **`hrefType`**, **`hrefValue`**, `variant`, `iconPre`, `iconName` | Note `variant`, not `ctaVariant`.                   |

**Highlight words (L):** `id`, `word`. Empty words are filtered. Words are matched case-insensitively on
whole-word boundaries in project text only. Use for brand and tech terms.

**Adding a project** requires the same new `projectId` across the Project tab and (as needed) the three
child tabs. Match the existing rows' style.

### 4.6 Storytelling. `STORYTELLING_CSV_URL` (combined), `parseStorytellingSection.ts`

Documented in `docs/storytelling-content.md`. This is the **strictest** tab. It uses the shared `required()`
helper, which **throws a FAIL** on empty values.

One tab with a `recordType` column: `section` or `story`.

**Exactly one `section` row** (else FAIL `Expected exactly one storytelling section record.`):

| Column                                | Req | Strictness / default                       |
| ------------------------------------- | --- | ------------------------------------------ |
| `recordType`                          | yes | must equal `section`                       |
| `sectionId`                           | yes | FAIL if empty. Stories join on it.         |
| `sectionType`                         | no  | not used                                   |
| `sectionTitle`                        | no  | FALLBACK to `sectionSectionTitle`          |
| `sectionHrefType`, `sectionHrefValue` | no  | FALLBACK to `internal` + `#storytelling`   |
| `sectionIsMain`                       | no  | FALLBACK TRUE                              |
| `sectionIsNav`, `sectionIsFooter`     | no  | FALLBACK FALSE                             |
| `sectionButtonVariant`                | no  | OPTIONAL                                   |
| `sectionSectionTitle`                 | yes | FAIL (the heading)                         |
| `sectionIntroduction`                 | yes | FAIL                                       |
| `sectionClosingTitle`                 | no  | FALLBACK `Ownership beyond implementation` |
| `sectionClosingText`                  | yes | FAIL                                       |

**One or more `story` rows** (zero stories for the section is a FAIL):

| Column                              | Req | Strictness                                                                                 |
| ----------------------------------- | --- | ------------------------------------------------------------------------------------------ |
| `recordType`                        | yes | must equal `story`                                                                         |
| `id`                                | yes | FAIL if empty, FAIL on duplicate within the section                                        |
| `storytellingSectionId`             | yes | must equal the section's `sectionId`, otherwise **SILENT-DROP** (and a FAIL if none match) |
| `projectName`                       | yes | FAIL                                                                                       |
| `heading`                           | yes | FAIL                                                                                       |
| `challenge`, `ownership`, `outcome` | yes | FAIL. `\n` supported.                                                                      |
| `displayOrder`                      | yes | FAIL if empty or not numeric. Sorted ascending, and ties keep sheet order.                 |
| `linkText`                          | no  | FALLBACK `View <projectName> project`                                                      |
| `linkHrefType`                      | no  | FALLBACK `internal`                                                                        |
| `linkHrefValue`                     | no  | OPTIONAL. Empty means no link.                                                             |
| `narrative`                         | no  | reference only, not rendered                                                               |

Optional split-tab mode (`STORYTELLING_SECTION_CSV_URL` + `STORYTELLING_ITEMS_CSV_URL`, both or neither)
is described in `docs/storytelling-content.md`.

### 4.7 Contact. `CONTACT_SECTION_CSV_URL`, S, `parseContactSection.ts`

META plus:

| Column                                             | Req | Strictness                                                                                                 | Notes                                                                                                                             |
| -------------------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `sectionTitle`                                     | yes | UNVALIDATED                                                                                                | Heading text.                                                                                                                     |
| `email`                                            | yes | FALLBACK empty means no addresses                                                                          | Comma-separated list, trimmed.                                                                                                    |
| `description`                                      | no  | OPTIONAL                                                                                                   |                                                                                                                                   |
| `ctaText`, `ctaHrefType`, `ctaHrefValue`           | yes | SILENT-DROP link                                                                                           | Main contact button.                                                                                                              |
| `ctaVariant`, `ctaIconPre`, `ctaIconName`          | no  | OPTIONAL                                                                                                   |                                                                                                                                   |
| `iconPre`, `iconName`                              | no  | OPTIONAL                                                                                                   | Section icon.                                                                                                                     |
| `resumeHrefValue`                                  | no  | **Controls the whole resume button**: empty means no button.                                               | A Drive share link is converted to a direct download. See 6.                                                                      |
| `resumeHrefType`                                   | no  | FALLBACK `external`                                                                                        |                                                                                                                                   |
| `resumeText`                                       | no  | FALLBACK `Download Resume`                                                                                 | An empty cell is also treated as missing only if the column is absent. A present-but-empty cell gives an empty label, so fill it. |
| `resumeVariant`, `resumeIconPre`, `resumeIconName` | no  | OPTIONAL                                                                                                   |                                                                                                                                   |
| `spokenResumeUrl`                                  | no  | FALLBACK `/Gonzalo_Soler.m4a` (file in `public/`)                                                          | Must be a direct audio URL.                                                                                                       |
| `spokenResumeTitle`                                | no  | FALLBACK `Listen to my spoken Resume` (only when the column is absent; an empty cell gives an empty title) |                                                                                                                                   |
| `spokenResumeCaption`                              | no  | OPTIONAL                                                                                                   |                                                                                                                                   |

### 4.8 Social. `SOCIAL_SECTION_CSV_URL`, S, `parseSocialSection.ts`

`id, type (= Social), title, hrefType, hrefValue, buttonVariant, isNav, isFooter, isMain, iconPre, iconName`.
Same rules as META plus an icon. Social is **not rendered on the home page** (no `RenderSection` case). It
appears only in nav/footer through `isNav`/`isFooter`, with `iconName` (for example `linkedin`).

### 4.9 Logo. `LOGO_CSV_URL`, S, `parseLogo.ts` (used by `src/app/layout.tsx`)

`text` (req), `variant`, `hrefType`, `hrefValue`, `iconPre`, `iconName`. FAIL if the tab is empty.

### 4.10 Footer details. `FOOTER_DETAIL_CSV_URL`, S, `parseFooterDetails.ts` (used by `layout.tsx`)

`logoText, logoVariant, logoHrefType, logoHrefValue, logoIconPre, logoIconName` (not read by this
parser; the logo comes from the Logo tab), `description` (req), `email` and `emailLast` (req). The shown
address is `email` + `@` + `emailLast`, so enter the local part and the domain separately.
FAIL if the tab is empty.

### 4.11 Unused tab

`SECTION_TYPE_CSV_URL` must be set (the registry requires it), but no parser reads it. Don't edit it.

## 5. Enumerations that are tied to code

| Field                       | Valid values                                                                                                                                                                                                                                                                                         | Where defined                                                                                          | What happens if wrong                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `stackIconName`             | `reactjs, js, nextjs2, typescript, html5, css3, sass, jest, contentful, contentstack, algolia, commercetools, tailwindcss, ai, github, bitbucket, figma, jira, vercel`                                                                                                                               | `src/types/technology.ts`, registry `src/constants/StackIcon/lib/index.js`, SVGs `public/icons/stack/` | Chip renders text with no icon. No error.                                                      |
| `size`                      | `small, medium, large`                                                                                                                                                                                                                                                                               | `src/types/technology.ts`, `StackIcon.tsx`                                                             | Renders as `small`.                                                                            |
| `*Variant`, `buttonVariant` | `primary, secondary, accent`                                                                                                                                                                                                                                                                         | `src/types/ui.ts`                                                                                      | Passed to the Button, so unknown means unstyled or default.                                    |
| `*IconName`, `iconName`     | Curated: `linkedin, github, arrowAltRight, logo, menuOpen, menuClose, handSpock, caretRight, video, briefcase, stack, target, overview, link, play, pause, stop` (`src/constants/icons.tsx`). Or any `react-icons` export name with a supported prefix, e.g. `FaDownload`, `MdEmail`, `SiNextdotjs`. | `src/lib/services/utils/resolveIcon.tsx` (prefix to pack table)                                        | No icon and a one-time console warning. **Never fails the build.** Treated as untrusted input. |

Adding a new `stackIconName` is a **code change** (3 files plus an SVG). A new `react-icons` name needs no code.

## 6. Images and files from Drive

- `imageSrc` (Introduction, Projects) goes through `next/image`. The host must be in `images.remotePatterns`
  in `next.config.ts`. Currently allowed: `www.awxcdn.com`, `i.postimg.cc`, `fakeimg.pl`. **A Google Drive
  URL will not work as `imageSrc`.** Either host the image on an allowed host, or add a host to
  `next.config.ts` (a code change, so ask first). Local images live in `public/` (for example `/images/x.png`).
- **Local fallback copies.** `npm run build` first runs `npm run sync:images`
  (`scripts/syncDriveImages.mjs`, wired as `prebuild`). It reads `PROJECT_CSV_URL`, downloads each
  project's `imageSrc` (any `http(s)` URL, including Drive share links) into `public/images/projects/<slug>.<ext>`
  and writes `public/images/projects/manifest.json` (`slug` to local path).
  - At render time `parseProject` puts the manifest entry in `image.fallbackSrc`. `FallbackImage`
    (`src/components/atoms/FallbackImage/`) shows the live `imageSrc` first and switches to the local copy
    if it fails to load.
  - Drive share links in `imageSrc` are rewritten to `https://drive.google.com/uc?export=view&id=<ID>` and
    rendered unoptimized, so they no longer need an `images.remotePatterns` entry. The file must be shared
    "Anyone with the link".
  - The sync never fails the build. If a download fails it keeps the previous copy and logs a warning.
  - **After changing an image in the sheet: rebuild, then commit the updated `public/images/projects/`
    files**, so the committed fallback matches. The slug must be a safe name (`a-z0-9_-`), otherwise it is skipped.
- `imageAlt` should always be a meaningful description.
- The one supported Drive-file link is the resume (Contact `resumeHrefValue`). Use
  `https://drive.google.com/file/d/<ID>/view?...`. `toDriveDownloadUrl` (`src/lib/ui/driveDownloadUrl.ts`)
  rewrites it to `https://drive.google.com/uc?export=download&id=<ID>`. The file's sharing must be
  "Anyone with the link".

## 7. Workflow for an AI making a change

1. **Get access.** You need a Drive/Sheets tool for the workbook. Don't guess IDs. The published CSV
   URLs in `.env.example` identify the workbook and each tab's `gid`. With no write access, output the
   exact tab, row, column and new value for the user to paste.
2. **Read first.** Open the target tab, confirm the header row matches section 4, and read the existing
   rows to copy their style (tone, length, `\n` and `**` usage).
3. **Plan.** List each change (tab, row, column, old value, new value) and show it to the user for
   anything beyond a trivial text edit.
4. **Edit minimally.** Only the requested cells. New list item: append a row with a unique `id` and the
   correct parent ID.
5. **Validate** with the checklist below. Check every column you touched against its strictness.
6. **Rebuild.** The user presses the sheet's deploy button (Apps Script to Vercel Deploy Hook) or
   redeploys in Vercel. Locally: copy `.env.example` to `.env.local`, then `npm run build`. A build is
   the real validation, because the FAIL cases only occur there.
7. **Report** what changed, what you left alone, and anything uncertain.

### Validation checklist

- [ ] Headers untouched and exact.
- [ ] Single-row tabs have exactly one data row.
- [ ] Booleans are uppercase `TRUE`/`FALSE`. `grayscale` especially.
- [ ] Every Req column filled (see 4). Storytelling: every `required` field.
- [ ] `slug`, `projectId`, storytelling `id`, section `title` are unique.
- [ ] Child rows' `projectId` / `storytellingSectionId` match an existing parent.
- [ ] `hrefType` is exactly `internal` or `external` wherever `hrefValue` is set.
- [ ] `stackIconName` and `size` come from the lists in 5.
- [ ] `imageSrc` host is allowed (6).
- [ ] `\n` used for breaks only in fields that support it. `**` pairs balanced.
- [ ] No secrets or private data.

## 8. Failure modes

| Symptom                                                                                                                                                                                                  | Likely cause                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `Missing required environment variable: X`                                                                                                                                                               | Env var unset locally or in Vercel.                                                       |
| `No <X>Section rows found`                                                                                                                                                                               | Tab empty, wrong URL, or the URL returns an HTML sign-in or error page (tab unpublished). |
| `TypeError ... toUpperCase / replace of undefined`                                                                                                                                                       | A header was renamed or deleted (CRASH-IF-COLUMN-MISSING).                                |
| `Missing required storytelling field: ...`, `Duplicate storytelling item ID`, `Invalid storytelling displayOrder`, `Expected exactly one storytelling section record`, `No StorytellingItems rows found` | See 4.6.                                                                                  |
| `next/image` error about `src` or hostname                                                                                                                                                               | Empty `imageSrc`, or the host is not allowed (6).                                         |
| Field blank on the site                                                                                                                                                                                  | Header misspelled or cell empty.                                                          |
| Button has no link                                                                                                                                                                                       | Empty `hrefValue`, or `hrefType` not exactly `internal`/`external`.                       |
| Missing icon (no error)                                                                                                                                                                                  | Unknown `iconName` (check build log warnings) or unknown `stackIconName`.                 |
| Project missing goals/stack/links                                                                                                                                                                        | `projectId` mismatch in the child tab.                                                    |
| Site shows old content                                                                                                                                                                                   | No rebuild since the edit.                                                                |

## 9. Out of scope for content edits

A new section, column, tab, or `stackIconName` is a **code change**. Follow the maintenance matrix in
`AGENTS.md`:

1. Add types in `csvTypes.ts` and `src/types/sections.ts`.
2. Add the env var to `.env.example` and `src/config/content.ts`, and write the parser.
3. Register it in `loadAllSections.ts`, `sections_components.ts` and `RenderSection.tsx`.
4. Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm test`.

Never edit `.env*`, `package-lock.json`, `.next/`, or `next-env.d.ts`.

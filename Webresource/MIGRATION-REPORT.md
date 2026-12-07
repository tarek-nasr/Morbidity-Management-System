# Web resource migration report: Morbidity and Mortality

Generated: 2026-12-06 · Source: Power Apps Code App · Output: `Webresource/index.html` (1,722 KB, single file)

## Result
⚠️ **Ready to upload, with one item to check.** All features were transferred. Only the deep link in the new-case email needs a change (see "Could not transfer").

## How to upload
1. In **https://org319b4ea9.crm4.dynamics.com**, open **Solutions → your solution → New → More → Web resource**.
2. Display name: `Morbidity and Mortality`. Name: `<prefix>_/morbidity/index.html` (any name ending in `.html` works).
3. Type: **Webpage (HTML)**. Upload `Webresource/index.html`. Save, then **Publish**.
4. Open it directly at `https://org319b4ea9.crm4.dynamics.com/WebResources/<name>`, or add it to a model-driven app's site map (Subarea → Web resource).

## Cross-environment calls
The Code App runs in environment `cd78a59b-…` (org998df960), but it reads and writes its data in **https://org319b4ea9.crm4.dynamics.com**. It reaches that environment through 7 `…WithOrganization` call sites in `src/lib/dataverse.ts` (list, get, create, update-only, delete, file upload) and `src/lib/attachments.ts:130` (file download). In the web resource these calls go through the Dataverse Web API (`/api/data/v9.2/…`) to **the environment that hosts the web resource**. No cross-environment call is made.

> **Upload the web resource into https://org319b4ea9.crm4.dynamics.com.** That is where the app's data lives.
> If you upload it anywhere else, the app reads and writes that environment's tables instead.

**No source file is redirected.** `DATAVERSE_ORG_URL` in `src/lib/dataverse.ts` is used only as the `organization` argument of the connector operations, and the data shim ignores that argument. Because of that, the hard-coded URL never produces a call to another org (confirmed by the smoke test), and the whole data layer in `dataverse.ts` stays as it is: error mapping, formatted values, multi-select arrays and paging. `FILE_REDIRECTS` is empty.

## What was converted
| Code App piece | In the web resource |
|---|---|
| `@microsoft/power-apps/data`: generated table services (23 tables) and the Dataverse connector `…WithOrganization` operations | Dataverse Web API, same environment, the user's own session |
| `ListRecordsWithOrganization` paging (`$skiptoken`, `odata.maxpagesize=5000`, formatted-value annotations) | Same `Prefer` header and `$skiptoken` sent to the Web API. `dataverse.ts` reads the skip token from the real Dataverse `@odata.nextLink` |
| `UpdateEntityFileImageFieldContentWithOrganization` (attachment upload, base64) | `PATCH …/<column>` with the **decoded bytes**. The kit shim decodes the base64, as the connector did |
| `GetEntityFileImageFieldContentWithOrganization` (attachment download) | `GET …/<column>/$value`, which returns bytes (`Uint8Array`, a type `downloadAttachment` already handles). The `Range` header is not sent: the whole file is downloaded |
| `@microsoft/power-apps/app` `getContext()` (`src/App.tsx:25`) | `WhoAmI` + `systemusers` lookup: full name and Entra object id, so the header name and job title still work |
| `@microsoft/power-apps/data/metadata/dataverse` | Type-only import in the generated services. Nothing to convert |
| `public/vite.svg` favicon | Inlined as a data URL |

## Could not transfer
| What | Where in the code | What happens now | Suggested fix |
|---|---|---|---|
| Deep link from the new-case email (`?caseId=<guid>`) | `src/App.tsx:27-29` reads it; the link itself is built outside this app (the flow that sends the email) | Links that point to the Code App keep opening the Code App. A web resource only receives custom parameters through `data`, so `…/WebResources/<name>?caseId=…` will **not** open the case | Change the email link to `https://org319b4ea9.crm4.dynamics.com/WebResources/<name>?data=caseId%3D<guid>`. The shim unpacks `data` into `queryParams`, and the existing code then opens the case |

## Behaviour differences to check
- **Security now applies in the hosting environment.** The app acts as the signed-in user through their own session, not through a connection. Users need security roles in org319b4ea9 for every table the app uses: the 21 `morbidit_*` / `cr603_*` / `crd04_*` / `ipd_*` tables plus `systemuser`, `businessunit` and `role`. They also need Append/Append To for the lookups and file-column access on `morbidit_casescenarioattachment`. The app's existing "You don't have permission to … " messages keep working: they key off the 403 status and the `missing prv…` text, which the Web API returns too.
- **Permission error code.** The Web API error comes through as plain message text, without the connector's wrapped JSON `code`. Privilege errors are still recognised by HTTP 403 and the `missing prv…` text. Duplicate-key detection in `src/screens/NewRequest.tsx:184` matches on the Dataverse message text, which is unchanged.
- **Iframe.** Inside a model-driven app the page runs in an iframe. The app uses only in-app navigation and `target="_blank"` links (SharePoint copies of attachments, `ScenarioAttachments.tsx:245`), so nothing navigates the iframe away.
- **Attachment download** fetches the full file in one request. Very large files (over ~16 MB) are better served by the SharePoint copy (`morbidit_sharepointurl`).
- `context.app.appId` and `appSettings` are not available. The app doesn't use them.

## Files written
Everything is in one folder, `Webresource/`:
- `Webresource/index.html`: the web resource (upload this one file)
- `Webresource/MIGRATION-REPORT.md`: this report
- `Webresource/kit/`: build kit (shims + Vite config). Rebuild any time with `npm run build:webresource`.
  - Project-specific change: `kit/shims/power-apps-data.ts` decodes base64 file content before `UpdateEntityFileImageFieldContent`. Keep this change if you refresh the kit.

Outside the folder only `package.json` (and its lockfile) changed: the `build:webresource` script and the `vite-plugin-singlefile` dev dependency. The normal `build` script and the Code App are unchanged.

## Checks run
- Build: ok, one output file (`Webresource/index.html`, 1,762 KB raw / 501 KB gzip; well under the 5 MB web resource limit)
- Smoke test (headless browser, mocked Dataverse, two sample cases): rendered yes (Case Registry with both rows), console errors 0, page errors 0, calls to other orgs 0, external calls 0, external files referenced 0

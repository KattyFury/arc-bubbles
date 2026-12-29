# HANDOFF

Builder Arc VN: a board of Arc Vietnam builders and their projects. React + Vite on Cloudflare Workers, plus a small API on D1. No wallet UI, no contract.

State 2026-12-29: everything below is live, committed and pushed (live: 98 builders, 99 projects). Older notes: `docs/archive/HANDOFF-2026-12-08.md`.

## Basics
- Live: https://avnb.0xhieu.xyz. Admin: https://avnb.0xhieu.xyz/admin
- Repo: https://github.com/KattyFury/arc-bubbles (`main`)
- Deploy (a push does not deploy): `npx vite build` then `npx wrangler deploy` with `CLOUDFLARE_API_TOKEN=$CF_API_TOKEN CLOUDFLARE_ACCOUNT_ID=$CF_ACCOUNT_ID` from keys.env. PC has no bun: `npm i --legacy-peer-deps` (leaves an untracked `package-lock.json`).
- Local test: `npx wrangler dev --port 8799` serves `dist/` + worker + local D1 (`wrangler d1 execute avnb-reports --local --file worker/schema.sql` once). Restart it after every build: it keeps the old file list and answers 404.
- Right after a deploy, new API routes can 404 for about 30 s (propagation); and some visitors still get the old page; recheck before calling it broken.
- All UI text is Vietnamese (`lang="vi"`, title "Builder Arc VN"). Hiếu dislikes "bong bóng" in text.

## Data
- Base list: `src/data/members.json` (`tier` = stars; avatars in `public/avatars`, not auto-updated). `hidden: true` keeps a person in the file but off the board (7 people: not Vietnamese).
- Points are PRIVATE (Hiếu, 2026-12-29): only in D1 table `points` (member_id, points, updated_at). Never put them in members.json, `submissions.data`, the API, the docs or the page. `/api/additions` sends only `order` (ids, best first). The page shows stars only (Architect badge, not points). New values: `INSERT OR REPLACE INTO points ...` on the remote D1; live at once. 26 on the board still have the 2026-12-02 value (`WHERE updated_at='2026-12-02'`).
- Links: `src/data/links.json` = status, HTTP code and site description per link, checked 2026-12-29. Dead = red "!": Vietphin, Luckydraw 98, T-Rex Run Game (all three: private Netlify), Clean Privacy. The "96 websites" list Hiếu sent uses old links for 15 projects; the board already has the working ones, do not import those. Flowlend works only with www. Ho Anh nhat has no project shown: "Ví Chung" has no link yet. FusePay is alive at fusepay.space (the dead one was fusepayapp.space). Refresh: request every link again, rewrite the file, deploy.
- Automatic link check (`worker/links.ts`, hourly cron at :17, 8 links a run, so every link about twice a day; just-failed ones first). Results are in D1 `links` and override links.json. Dead after 3 failed runs in a row, alive again after one good one; 403/429 keep the old status. Run by hand: `POST /api/admin/check-links`. 2026-12-29: all 99 links agree with links.json (94 alive, 5 dead).
- `src/data/merge.ts` applies D1 on top of members.json, for the page and the worker. New files in `src/data` need `git add -f` (`.gitignore` has `data/`).
- D1 `avnb-reports` (`worker/schema.sql`) overrides it at runtime, no redeploy:
  - `submissions`: visitor adds/edits, `pending` until approved in /admin.
  - A submission of kind `link` = "Báo link mới" on a dead website's card; approving it writes a `changes` row `update` (old address to new) for every builder who lists it.
  - `changes`: applied in order after members.json: `add` (approved project), `replace` (approved profile edit), `remove`/`update` (old admin Sửa/Xoá, no longer written).
  - `reports`: unused since 2026-12-09 (Báo cáo removed); table left in place, empty.
- Add a person by hand: Arc House data is in local `data/arc-house-members.db` (X, picture, badges; no profile link: Arc House needs login, ask Hiếu). Stars = Architect badge tier, not points.
- Form-added people have no tier (the form has no field). After approving one, look up the X handle in the local DB (`badges` has "Architect Tier N") and set it: `wrangler d1 execute avnb-reports --remote --command "UPDATE submissions SET data = json_set(data,'$.tier',N) WHERE id=<id> AND kind='person'"`. Live at once, no deploy. Open: automate (needs a public handle→tier list; Hiếu has not agreed).
- `/api/additions` returns approved people (id `sub-<n>`) + changes. members.json is never rewritten by the site.

## Visitor features
- Hover a bubble 0.7 s (same for every bubble; `OPEN_DELAY_MS` in `App.tsx`) or click it: info card. Floating bubbles slip from under a still mouse; a slip under 260 ms does not restart the timer.
- Card button: Sửa (`EditDialog.tsx`: name, X, Arc House, up to 10 projects), goes to /admin. All fixes go through visitor Sửa + Duyệt (no report button, no direct admin edit: Hiếu found them useless).
- Big + button, bottom centre: add a person (name, X, Arc House, one project) or a project for someone. Goes to Chờ duyệt.
- Rate limit: 10 submissions per IP per hour. Same project link + same builder is refused (409) when sent and when approved; the same link for another builder is allowed (co-owner).
- Every card has its own address: `/?builder=<id>`, `/?project=<link without https>`; copy button in the card.
- Order: by the private points, best first (screen, picture, Word export); people with a dead website always last. The sort menu is gone.
- Footer: camera, Word export (`src/lib/exportDocx.ts`: one boxed table, a row per builder, columns STT, Tên, Sao, Profile Arc, Profile X, Dapp 1-3). Dead websites (`isDead` in `types.ts`: a dead project, or a builder with no working website) are pale red and always last: board, picture, Word file. Search stays top right on phones.
- Camera button: PNG export (`src/lib/exportBoard.ts`; icons via `/api/icon`).

## Admin (/admin, password)
- Chờ duyệt (`Pending.tsx`): Duyệt / Xoá for new people, new projects, profile edits. Same API works with curl: `POST /api/admin/submissions/<id>/approve`, `DELETE /api/admin/submissions/<id>`. Watch for the same person sent twice.
- Password (Hiếu, 2026-12-29): Worker secret `ADMIN_PASSWORD`, `AVNB_ADMIN_PASSWORD` in keys.env. Every `/api/admin/*` call needs `Authorization: Bearer <password>`, else 401. `ADMIN_KEY` (`AVNB_ADMIN_KEY`) is only the IP-hash salt.

## Gaps filled from evidence (2026-12-29, D1 only)
- Hau Alex: 1 star. Chaos: Arc House `bui-tuan-i62djn3d1c` + 1 star (same X, same GitHub `mrchaosdev` as his site, same points).
- New links from the owner's GitHub (account listed on their Arc House profile): ArcMap → arcmap-hq.vercel.app, Duy Giap → LinkFi (linkfi-two.vercel.app), Tran Thuy → ArcAgent Treasury (arc-agent-treasury.vercel.app).
- Still no project: Ho Anh nhat, Kay D, C Nga, Pu Pu, Mai Quoc Binh, Dai Nguyen (old sites down or not theirs, nothing for Arc on GitHub).
- No star = no Architect badge in the 12-02 data. Not in that data at all, so stars unknown: KoNami B, HongHoa Thai, Nam Djo Giang, Tran Thanh Son, Hong Son, Trí Quang, Nhã Trân, Nguyễn Thái Duy.

## Next steps
1. Hiếu will send more: remaining points, categories, the Ví Chung link, Arc House links of Nhã Trân, Nguyễn Thái Duy (then also stars; neither is in the local data), X of ngoc linh. Torin 559 has no X on purpose: the account is suspended (Hiếu, 2026-12-29), do not put it back.
2. Not verified yet: the hourly cron itself (D1 `links.checked_at` must move at :17; only the by-hand run was seen), "Báo link mới" sent and approved on the live site (tested locally), a Codex review of the 2026-12-29 code (needs `codex login`).
3. Phone layout with names (2026-12-29) not yet seen on Hiếu's iPhone (checked headless at 393 px).
4. 31 projects still show initials (no icon, down, bot-blocked or emoji icon): set `logo` by hand if Hiếu sends them.
5. Bubble size rule: still open.
6. List the 4 Circle staff? (Hiếu to decide.)

## Gotchas
- Approved visitor people use the X picture via unavatar unless `avatar` is set in `submissions.data` (sub-35: `/avatars/yiwijr.jpg`).
- unavatar.io limits anonymous requests per IP per day (429); fetch through the VPS when blocked. Never set `crossOrigin` on avatar images (skips their cache).
- Project icons: `/api/icon` (worker) tries Google, then the site's own `<link rel=icon>`/favicon.ico, skips template icons (`TEMPLATE_ICONS` hashes, vite.svg), caches 1 day (misses 6 h). 404 = initials. 2026-12-09: 51/82 have an icon; the rest have none, inline emoji icons, or block bots: set `logo` by hand.
- Hover style: blue fill + white text block at the end of `src/index.css`; keep it last.
- Projects tab: same URL (no www/https/trailing slash) = one bubble; other owners in `coOwners`, card shows all names (`buildItems` in `data/types.ts`). Header count = unique projects.
- Layout (`components/boardLayout.ts`): grid that fits everyone without scrolling. Compact mode (under 640 px, or cells under 70 px): name only, 9 px; otherwise name (+ builder on projects).
- Design: own "soft bubble" style (approved 2026-12-01), not the nguyen0xhieu design system. Accent `#1E6DF7`, ink `#16335F`, Baloo 2 + Nunito.
- `tsc --noEmit` has one known error in `scripts/compass-deploy.ts` (unused Studio script).
- Local only, gitignored (personal data, public repo): `data/arc-house-members.db` (313 Arc House VN profiles, 12-02) and `data/loc-vong-trong.csv`.

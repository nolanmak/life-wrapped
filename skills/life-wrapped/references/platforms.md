# What each platform gives

| | Dates | Counts | Pictures and videos | Screenshot | How it knows it reached January |
|---|---|---|---|---|---|
| Instagram | exact | exact, unless the user hides likes | all, every carousel item | yes | grid passes 1 January |
| LinkedIn | exact | exact | all videos; up to 5 pictures a post | yes, for public posts | feed passes 1 January, or creator analytics covers all 12 months |
| X | exact | exact | first picture only, no videos | yes | timeline passes 1 January |
| Facebook | the day | shares and views; likes only where Facebook labels them | none | none | timeline passes 1 January |

Sites change their pages. If a platform suddenly gives zero posts, its reader in `scripts/lib/platforms/` needs a look.

## LinkedIn

- The activity feed can fail on its second page: LinkedIn sends the browser to `/404/`. When it stops early, the script reads creator analytics one month at a time instead. Months it couldn't be sure of are listed as "check".
- Plain reposts are skipped. A repost with the user's own words counts as theirs.
- `morePictures: 16` in a post means LinkedIn hid that many. The same post on Instagram often has them all.
- Posts limited to connections have no public page, so they get no pictures or screenshot. The signed-in page isn't photographed because message windows sit on top of it.

## Instagram

- Posts by others that the user accepted as a collaborator are on their grid, so they are included and marked with the author. Judge whether it was really the user's moment.
- Posts that only tag the user are on their "tagged" tab, not their grid, and are not read. If something is missing, look there.
- `stories` reads the private story archive. Video stories give their first frame only. Highlights are not read.

## X

- Includes the user's own threads. Replies to others are not read.

## Facebook

- Facebook hides post links, so posts have none.
- Long posts are cut at "See more".

## Any other platform, or a post the script missed

For Instagram, LinkedIn, X and Facebook, use `LW add` (see `without-tabagent.md`); it works alongside a TabAgent capture too. For any other site, read the post with your browser tools, save its picture in a new folder under `posts/`, and add an entry to `posts` in `capture.json`:

```json
{ "id": "threads:1", "platform": "threads", "key": "1", "url": "https://...", "date": "2026-05-01T12:00:00Z", "own": true,
  "text": "...", "likes": 10, "comments": 2, "shares": null, "views": null,
  "folder": "posts/2026-05-01_threads_1", "files": [{ "type": "image", "file": "01.jpg" }], "problems": [] }
```

Use `null` for counts you can't see. Zero means nobody liked it.

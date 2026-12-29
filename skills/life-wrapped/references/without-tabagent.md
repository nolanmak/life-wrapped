# Without TabAgent

TabAgent is the best way to capture a year. This is the fallback for people who only have the Claude extension (`claude --chrome`) or the ChatGPT browser extension that Codex uses from the desktop app. You read the posts with that tool, write them to a file, and `LW add` does the rest.

## Tell the user first

Say this before you start, and let them choose:

> This works without TabAgent, but not as well. I have to scroll and read your posts myself, so it's slower, it can miss posts, and some photos may not come through. TabAgent is free and gets everything: https://github.com/nolanmak/tabagent. Want to set that up, or carry on without it?

## Read the posts

Use only their own signed-in accounts. Open, scroll and read. Don't like, comment, message or change anything. If the extension asks for permission on a site, or refuses, that is the user's call: don't look for a way around it. If it hits a login page or a CAPTCHA, ask the user to handle it.

1. Open their profile: Instagram `instagram.com/<handle>/`, LinkedIn `linkedin.com/in/me/recent-activity/all/`, X `x.com/<handle>`, Facebook `facebook.com/me`.
2. Scroll slowly, collecting post links as you go. Sites drop old posts from the page while you scroll, so write them down at every stop, not at the end.
3. Keep going until you see several posts in a row from last year. Pinned posts at the top are out of order and don't count.
4. If LinkedIn's feed stops early, its creator analytics page lists posts by month: `linkedin.com/analytics/creator/top-posts/?timeRange=custom&startDate=2026-04-01&endDate=2026-04-30&metricType=IMPRESSIONS`.
5. Open each post and note its words, counts and pictures.

Save after every 20 posts or so. `add` can be run as many times as you like, and it never makes a second copy.

## Write the file

```json
[
  { "url": "https://www.instagram.com/p/DhGuJGhkkf4/", "text": "Crouton moved in", "likes": 120, "comments": 9,
    "media": ["https://scontent.cdninstagram.com/...", "~/Downloads/crouton.jpg"] },
  { "url": "https://www.linkedin.com/posts/sam_we-opened-activity-7390000000000000000-aBcD", "text": "We opened." },
  { "platform": "facebook", "date": "2026-05-01", "text": "Ten years today" }
]
```

| Field | Notes |
|---|---|
| `url` | The post's own link. It gives the exact date, so don't work one out. Facebook has no links: give `platform` and `date`, plus a short `title` if the post has no words or repeats another from that day |
| `text` | Their words, in full. Open "see more" first |
| `likes`, `comments`, `shares`, `views` | Whole numbers. Leave out what you can't see, and never guess: "1.2K" isn't a count |
| `media` | Picture links from the page, or files on this computer, in order |
| `author` | Only when someone else posted it and the user is a collaborator |
| `own` | `false` for a plain repost, which is then skipped |

**Pictures**

- **LinkedIn:** leave `media` out. `add` gets them from the public page. Posts limited to connections have none.
- **Instagram, X:** pass the picture links if your tool can read them. They expire within days, so run `add` soon. Step through every photo of an album.
- **If you can't get the links:** ask the user to save the photos, or to point you to the originals. A post without pictures still counts, but its slide will be words only.

## Add them

```
LW add posts.json --year 2026 --handle instagram=sam
```

It lists anything it skipped or couldn't fetch. Fix those entries and run it again. The archive always says "may be incomplete": tell the user, along with the oldest post you reached, and ask whether anything big is missing.

Stories and screenshots need TabAgent. Everything after this, from judging to filming, works the same.

If they install TabAgent later, `LW capture` reads the same platforms again and replaces these posts with full ones. Any it can't find are kept.

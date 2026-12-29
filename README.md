# Life Wrapped

Your year on social media, as a short video. It's a skill for Claude Code and Codex: your agent reads your own posts in your browser, works out which ones mattered, and films the recap on your computer.

![Slides from a demo video: the year, then moments such as opening a bakery and getting a dog](docs/demo.jpg)

*Sam and Crouton are made up. [The demo's data](examples/demo) is in the repo.*

## What it does

1. **Collects the year.** It scrolls your LinkedIn, Instagram, X or Facebook back to 1 January and saves your posts: text, link, counts, and the pictures, videos and screenshots each platform allows. You keep this archive whether or not you make a video.
2. **Finds the moments.** The agent judges every post on what it meant, and engagement breaks the close calls. A new job beats a popular joke. The same news on two platforms becomes one moment.
3. **Films it.** Each moment gets a slide with up to six of its photos and clips, cut to the beat of a built-in soundtrack. You get an MP4 for phone, landscape or square.

Like counts and totals stay out unless you ask for them.

## Pick your video

| | What you get |
|---|---|
| **Instagram Reel** | Your highlights in 88 seconds, silent so you can add a song in the app |
| **Professional** | Work, launches, events and community, in about two minutes |
| **Deep dive** | Everything worth a slide |
| **Custom** | Your own length, focus, shape and music |

The agent asks which one you want, shows you a numbered list of scenes, and changes whatever you like: "cut 4 and 9", "use this photo instead", "make it a minute". One capture covers every version, so you can make several.

## Install

You need [TabAgent](https://github.com/nolanmak/tabagent) (it lets the agent use your signed-in Chrome; [you can go without](#without-tabagent)), Node 22 or newer, Google Chrome and ffmpeg. There are no npm packages to install.

**Claude Code**

```
/plugin marketplace add nolanmak/life-wrapped
/plugin install life-wrapped@life-wrapped
```

**Codex, or by hand**

```bash
git clone https://github.com/nolanmak/life-wrapped.git
mkdir -p ~/.codex/skills && cp -R life-wrapped/skills/life-wrapped ~/.codex/skills/
```

Then sign in to your accounts in Chrome and ask:

> Make my life wrapped

or be specific:

> Make a 90-second reel of my 2026 from Instagram and LinkedIn. My sister's wedding has to be in it.

## Without TabAgent

If you already have the Claude extension, or the ChatGPT extension that Codex uses from the desktop app, your agent can read your posts with that.

> **It won't work as well.** The agent has to scroll and copy your posts itself, so it's slower, it can miss posts, and some photos may not come through. Instagram stories and screenshots aren't available. Use TabAgent if you want the whole year.

| | TabAgent | Claude or Codex extension |
|---|---|---|
| Reading a year | a script does it | the agent scrolls and reads |
| Knows if it missed something | yes, it says so | no, always marked "may be incomplete" |
| Instagram photos | every one | the ones the agent can get |
| LinkedIn photos and videos | yes | yes, for public posts |
| Stories, screenshots | yes | no |

Just ask for your life wrapped as usual. The agent will explain this and let you choose.

## Try the demo

No accounts needed:

```bash
node skills/life-wrapped/scripts/life-wrapped.mjs render --out examples/demo --name Sam
```

## Privacy

- **It reads, and nothing else.** With TabAgent, the browser code can open, scroll and photograph pages. It has no way to post, like, comment or type. With another extension, the agent is told to only read, and that extension's own permissions apply.
- **Your archive and video stay on your computer.** Nothing is uploaded or posted. Your agent does read your posts to judge them, so they go to whichever model you use, like anything else you show it.
- **Hard moments wait for you.** Posts about a death, illness, a breakup or children are left out until you say yes.
- **It's for your own accounts.** Your archive will still contain other people's faces and words, so think before you share it.

Sites may limit automated reading in their terms. It goes slowly and only through your own session, but that's your call to make.

## Limits

| | Dates | Counts | Media |
|---|---|---|---|
| Instagram | exact | exact, unless you hide likes | everything in each post |
| LinkedIn | exact | exact | videos, and up to 5 pictures a post |
| X | exact | exact | first picture only, no videos |
| Facebook | the day | often no likes | none: words only |

Instagram stories are read only if you ask, and video stories give a still. When a feed stops loading before January, it says so rather than pretending the year is complete. [More on each platform](skills/life-wrapped/references/platforms.md).

These sites change often. If one stops working, please open an issue.

## Development

`npm test` runs everything, including a small real render when Chrome and ffmpeg are installed. Each platform is one file in `skills/life-wrapped/scripts/lib/platforms/`.

## License

MIT. The bundled Archivo font is under the [SIL Open Font License](skills/life-wrapped/template/fonts/OFL.txt).
